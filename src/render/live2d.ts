// Live2D 渲染器：Cubism 4 模型（.model3.json / .moc3 / 动作 / 表情 / 物理）。
// 运行时先加载本地 Cubism Core（packages/_lib/live2dcubismcore.min.js），再动态载入 PIXI v6 与 pixi-live2d-display，
// 避免 PIXI v8 与 Live2D 插件不兼容；气泡 / 爱心 / 技能粒子仍走 2D 叠加层。

import type { Manifest, StyleMode } from '../core/manifest';
import { RafTicker, type PetAppLike, type PetRendererApi } from './api';
import { Overlay2D } from './overlay2d';
import type { Live2DModel } from 'pixi-live2d-display/cubism4';
import type { Container as Pixi6Container } from 'pixi6';

interface CubismCoreModelLike {
  setParameterValueById(id: string, value: number, weight?: number): void;
}

interface Keyframe {
  t: number;
  y?: number;
  sx?: number;
  sy?: number;
  rot?: number;
}

interface AnimKeys {
  duration: number;
  loop: boolean;
  keys: Keyframe[];
}

/** 与 3D 渲染器一致的果冻关键帧；y 为相对量，实际像素 = y * 110 */
const ANIM_KEYS: Record<string, AnimKeys> = {
  idle: {
    duration: 2.6,
    loop: true,
    keys: [
      { t: 0, y: 0, sx: 1, sy: 1, rot: 0 },
      { t: 1.3, y: 0.012, sx: 0.994, sy: 1.014, rot: 0.01 },
      { t: 2.6, y: 0, sx: 1, sy: 1, rot: 0 },
    ],
  },
  happy: {
    duration: 1.5,
    loop: false,
    keys: [
      { t: 0, y: 0, sx: 1, sy: 1, rot: 0 },
      { t: 0.14, y: 0, sx: 1.08, sy: 0.88, rot: 0 },
      { t: 0.34, y: 0.2, sx: 0.92, sy: 1.1, rot: -0.09 },
      { t: 0.58, y: 0.28, sx: 1, sy: 1, rot: 0.09 },
      { t: 0.86, y: 0, sx: 1.12, sy: 0.84, rot: 0 },
      { t: 1.04, y: 0.05, sx: 0.95, sy: 1.06, rot: -0.04 },
      { t: 1.22, y: 0, sx: 1.04, sy: 0.96, rot: 0.02 },
      { t: 1.5, y: 0, sx: 1, sy: 1, rot: 0 },
    ],
  },
  annoyed: {
    duration: 1.3,
    loop: false,
    keys: [
      { t: 0, y: 0, sx: 1, sy: 1, rot: 0 },
      { t: 0.1, y: 0, sx: 1.06, sy: 1.06, rot: -0.09 },
      { t: 0.26, y: 0, sx: 1.06, sy: 1.06, rot: 0.09 },
      { t: 0.42, y: 0, sx: 1.05, sy: 1.05, rot: -0.07 },
      { t: 0.6, y: 0, sx: 1.04, sy: 1.04, rot: 0.06 },
      { t: 0.8, y: 0, sx: 1.02, sy: 1.02, rot: -0.03 },
      { t: 1.3, y: 0, sx: 1, sy: 1, rot: 0 },
    ],
  },
  skill: {
    duration: 1.8,
    loop: false,
    keys: [
      { t: 0, y: 0, sx: 1, sy: 1, rot: 0 },
      { t: 0.18, y: 0, sx: 1.14, sy: 0.82, rot: 0 },
      { t: 0.4, y: 0.24, sx: 0.9, sy: 1.1, rot: -0.1 },
      { t: 0.64, y: 0.3, sx: 0.98, sy: 1.02, rot: 0.12 },
      { t: 0.9, y: 0.22, sx: 0.95, sy: 1.05, rot: -0.06 },
      { t: 1.12, y: 0, sx: 1.15, sy: 0.82, rot: 0 },
      { t: 1.3, y: 0.06, sx: 0.93, sy: 1.07, rot: 0.04 },
      { t: 1.5, y: 0, sx: 1.05, sy: 0.96, rot: -0.02 },
      { t: 1.8, y: 0, sx: 1, sy: 1, rot: 0 },
    ],
  },
  sleep: {
    duration: 4.2,
    loop: true,
    keys: [
      { t: 0, y: 0, sx: 1.03, sy: 0.93, rot: 0.08 },
      { t: 2.1, y: 0, sx: 1.05, sy: 0.91, rot: 0.1 },
      { t: 4.2, y: 0, sx: 1.03, sy: 0.93, rot: 0.08 },
    ],
  },
};

interface SampledKeys {
  y: number;
  sx: number;
  sy: number;
  rot: number;
}

function sampleKeys(keys: Keyframe[], t: number): SampledKeys {
  const first = keys[0] ?? { t: 0 };
  const out: SampledKeys = { y: first.y ?? 0, sx: first.sx ?? 1, sy: first.sy ?? 1, rot: first.rot ?? 0 };
  if (keys.length === 0) return out;
  const clamped = Math.max(0, Math.min(t, keys[keys.length - 1]?.t ?? 0));
  let prev = first;
  for (let i = 1; i < keys.length; i++) {
    const cur = keys[i];
    if (!cur) break;
    if (clamped <= cur.t) {
      const span = Math.max(1e-6, cur.t - prev.t);
      const k = (clamped - prev.t) / span;
      const lerp = (a: number, b: number): number => a + (b - a) * k;
      return {
        y: lerp(prev.y ?? 0, cur.y ?? prev.y ?? 0),
        sx: lerp(prev.sx ?? 1, cur.sx ?? prev.sx ?? 1),
        sy: lerp(prev.sy ?? 1, cur.sy ?? prev.sy ?? 1),
        rot: lerp(prev.rot ?? 0, cur.rot ?? prev.rot ?? 0),
      };
    }
    prev = cur;
  }
  return { y: prev.y ?? 0, sx: prev.sx ?? 1, sy: prev.sy ?? 1, rot: prev.rot ?? 0 };
}

function normalizeAnimName(name: string): string {
  return name === 'happy' || name === 'annoyed' || name === 'skill' || name === 'sleep' ? name : 'idle';
}

let corePromise: Promise<void> | null = null;

function ensureCubismCore(): Promise<void> {
  const win = window as unknown as { Live2DCubismCore?: unknown };
  if (win.Live2DCubismCore) return Promise.resolve();
  if (!corePromise) {
    corePromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '/_lib/live2dcubismcore.min.js';
      script.async = true;
      script.onload = () => {
        if ((window as unknown as { Live2DCubismCore?: unknown }).Live2DCubismCore) resolve();
        else reject(new Error('Live2D Cubism Core 已加载但未注册全局对象'));
      };
      script.onerror = () => reject(new Error('Live2D Cubism Core 脚本加载失败'));
      document.head.appendChild(script);
    });
  }
  return corePromise;
}

export class Live2DRenderer implements PetRendererApi {
  readonly app: PetAppLike;
  readonly rig = { currentName: 'idle' };
  readonly canvas: HTMLCanvasElement;

  private readonly manifest: Manifest;
  private readonly overlay: Overlay2D;
  private readonly ticker = new RafTicker();
  private readonly width: number;
  private readonly height: number;
  private readonly morphs = new Map<string, number | string>();

  private model: Live2DModel | null = null;
  private stageRoot: Pixi6Container | null = null;
  private baseY = 0;

  private currentAnim = 'idle';
  private animTime = 0;
  private time = 0;
  private fpsVal = 60;
  private squash = 0;
  private squashVel = 0;
  private tilt = 0;
  private tiltTarget = 0;
  private pinchStrength = 0;
  private pinchShift = 0;

  private constructor(manifest: Manifest, stage: HTMLElement) {
    this.manifest = manifest;
    this.width = manifest.canvas.width;
    this.height = manifest.canvas.height;
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
    stage.appendChild(canvas);
    this.canvas = canvas;
    this.overlay = new Overlay2D(this.width, this.height);
    stage.appendChild(this.overlay.canvas);
    this.app = { canvas, ticker: this.ticker };
  }

  static async create(opts: { stage: HTMLElement; manifest: Manifest; baseUrl: string }): Promise<Live2DRenderer> {
    const def = opts.manifest.live2d;
    if (!def) throw new Error('manifest 缺少 live2d 配置');
    await ensureCubismCore();
    const pixi6 = await import('pixi6');
    const live2d = await import('pixi-live2d-display/cubism4');
    live2d.Live2DModel.registerTicker(pixi6.Ticker);

    const r = new Live2DRenderer(opts.manifest, opts.stage);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const app = new pixi6.Application({
      view: r.canvas,
      width: r.width,
      height: r.height,
      backgroundAlpha: 0,
      antialias: true,
      resolution: dpr,
      autoDensity: true,
      autoStart: true,
    });

    const model = await live2d.Live2DModel.from(`${opts.baseUrl}/${def.model}`, { autoInteract: false });
    model.interactive = false;
    model.interactiveChildren = false;
    const fit = (r.height * 0.94) / Math.max(1, model.height);
    model.scale.set(fit * (def.scale ?? 1));
    const root = new pixi6.Container();
    root.position.set(r.width / 2, r.height + (def.offsetY ?? 0));
    model.x = -model.width / 2;
    model.y = -model.height;
    root.addChild(model);
    app.stage.addChild(root);
    r.model = model;
    r.stageRoot = root;
    r.baseY = r.height + (def.offsetY ?? 0);
    r.attachPointer();
    r.playAnimation('idle');
    return r;
  }

  get fps(): number {
    return this.fpsVal;
  }

  private attachPointer(): void {
    this.canvas.addEventListener('pointermove', (e) => {
      const model = this.model;
      const root = this.stageRoot;
      if (!model || !root) return;
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const px = ((e.clientX - rect.left) / rect.width) * this.width;
      const py = ((e.clientY - rect.top) / rect.height) * this.height;
      const sx = Math.max(0.001, root.scale.x);
      const sy = Math.max(0.001, root.scale.y);
      const localX = (px - root.x) / sx + model.width / 2;
      const localY = (py - root.y) / sy + model.height;
      model.focus(localX, localY);
    });
  }

  playAnimation(name: string): boolean {
    const anim = normalizeAnimName(name);
    this.currentAnim = anim;
    this.animTime = 0;
    this.rig.currentName = anim;
    const def = this.manifest.live2d;
    const model = this.model;
    if (model) {
      const group = def?.motions?.[anim] ?? (anim === 'idle' || anim === 'sleep' ? 'Idle' : 'TapBody');
      void model.motion(group).catch(() => undefined);
      const expr = def?.expressions?.[anim];
      if (expr) void model.expression(expr).catch(() => undefined);
    }
    return true;
  }

  update(dt: number): void {
    this.time += dt;
    if (dt > 0.0001) {
      const inst = Math.min(1 / dt, 240);
      this.fpsVal = this.fpsVal * 0.9 + inst * 0.1;
    }
    const cur = ANIM_KEYS[this.currentAnim] ?? ANIM_KEYS['idle'];
    if (!cur) return;
    this.animTime += dt;
    if (!cur.loop && this.animTime >= cur.duration && this.currentAnim !== 'idle') {
      this.playAnimation('idle');
    }
    const active = ANIM_KEYS[this.currentAnim] ?? ANIM_KEYS['idle'];
    if (!active) return;
    const k = sampleKeys(active.keys, this.animTime);

    this.squashVel += (-220 * this.squash - 16 * this.squashVel) * dt;
    this.squash += this.squashVel * dt;
    this.squash = Math.max(-0.55, Math.min(0.55, this.squash));
    this.tilt += (this.tiltTarget - this.tilt) * Math.min(1, dt * 10);

    const root = this.stageRoot;
    if (root) {
      const sqx = 1 + this.squash * 0.32;
      const sqy = 1 - this.squash * 0.28;
      const pinchX = 1 + this.pinchStrength * 0.06;
      const pinchY = 1 - this.pinchStrength * 0.05;
      root.position.set(this.width / 2 + this.pinchShift, this.baseY + k.y * 110);
      root.scale.set(k.sx * sqx * pinchX, k.sy * sqy * pinchY);
      root.rotation = -(this.tilt * 1.2) + k.rot;
    }

    this.applyMorphOverrides();
    this.overlay.update(dt);
  }

  private applyMorphOverrides(): void {
    const model = this.model;
    if (!model) return;
    const core = model.internalModel.coreModel as unknown as CubismCoreModelLike;
    const eye = this.morphs.get('eyeOpen');
    if (typeof eye === 'number') {
      const v = Math.max(0, Math.min(1, eye));
      core.setParameterValueById('ParamEyeLOpen', v);
      core.setParameterValueById('ParamEyeROpen', v);
    }
    const blush = this.morphs.get('blush');
    if (typeof blush === 'number') {
      core.setParameterValueById('ParamCheek', Math.max(0, Math.min(1, blush)));
    }
  }

  getMorphState(): ReadonlyMap<string, number | string> {
    return this.morphs;
  }

  setMorph(name: string, value: number | string): void {
    this.morphs.set(name, value);
  }

  resetMorph(name: string): void {
    this.morphs.delete(name);
  }

  setStyleMode(mode: StyleMode, goreLevel: 0 | 1 | 2): void {
    let filter = '';
    if (mode === 'gothic_gore') filter = 'saturate(1.2) contrast(1.08) hue-rotate(-8deg) brightness(0.95)';
    else if (mode === 'cute_counter') filter = 'saturate(1.08) brightness(1.08)';
    else if (goreLevel === 0) filter = 'saturate(0.8) brightness(1.06)';
    this.canvas.style.filter = filter;
  }

  say(text: string, holdSeconds?: number): void {
    this.overlay.say(text, holdSeconds);
  }

  spawnHeart(x: number, y: number): void {
    this.overlay.spawnHeart(x, y);
  }

  playFx(name: string, durationMs?: number): boolean {
    return this.overlay.playFx(name, durationMs);
  }

  setDefaultFxVisible(_visible: boolean): void {
    // Live2D 模式下没有默认 fx 图层
  }

  playSquash(strength: number): void {
    this.squashVel += Math.max(-1, Math.min(1, strength)) * 8;
  }

  setTilt(radians: number): void {
    this.tiltTarget = radians;
  }

  applyPinch(canvasX: number, canvasY: number, strength: number, radius: number): void {
    this.pinchStrength = strength;
    const dx = (canvasX - this.width / 2) / Math.max(1, radius);
    this.pinchShift = dx * strength * 8;
    void canvasY;
  }
}
