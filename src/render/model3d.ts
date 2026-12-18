// 3D 模型渲染器：Three.js + @pixiv/three-vrm。
// 支持 VRM（人形骨骼、表情、弹簧骨骼、视线跟随）与带骨骼动画片段的 GLB。
// 模型文件放在宠物包内，由 manifest.model3d 声明路径与动画映射；气泡 / 爱心 / 技能粒子走 2D 叠加层。

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
import type { Manifest, StyleMode } from '../core/manifest';
import { RafTicker, type PetAppLike, type PetRendererApi } from './api';
import { Overlay2D } from './overlay2d';

interface Keyframe {
  t: number;
  y?: number;
  sx?: number;
  sy?: number;
  rot?: number;
  spin?: number;
}

interface AnimKeys {
  duration: number;
  loop: boolean;
  keys: Keyframe[];
}

/** 程序化果冻动画关键帧：y / sx / sy 相对模型，rot 为弧度，spin 为绕 Y 轴旋转 */
const ANIM_KEYS: Record<string, AnimKeys> = {
  idle: {
    duration: 2.6,
    loop: true,
    keys: [
      { t: 0, y: 0, sx: 1, sy: 1, rot: 0 },
      { t: 1.3, y: 0.014, sx: 0.992, sy: 1.018, rot: 0.01 },
      { t: 2.6, y: 0, sx: 1, sy: 1, rot: 0 },
    ],
  },
  happy: {
    duration: 1.5,
    loop: false,
    keys: [
      { t: 0, y: 0, sx: 1, sy: 1, rot: 0 },
      { t: 0.14, y: 0, sx: 1.1, sy: 0.86, rot: 0 },
      { t: 0.34, y: 0.22, sx: 0.9, sy: 1.12, rot: -0.1 },
      { t: 0.58, y: 0.3, sx: 1, sy: 1, rot: 0.1 },
      { t: 0.86, y: 0, sx: 1.14, sy: 0.82, rot: 0 },
      { t: 1.04, y: 0.06, sx: 0.94, sy: 1.07, rot: -0.04 },
      { t: 1.22, y: 0, sx: 1.05, sy: 0.95, rot: 0.02 },
      { t: 1.5, y: 0, sx: 1, sy: 1, rot: 0 },
    ],
  },
  annoyed: {
    duration: 1.3,
    loop: false,
    keys: [
      { t: 0, y: 0, sx: 1, sy: 1, rot: 0 },
      { t: 0.1, y: 0, sx: 1.07, sy: 1.07, rot: -0.1 },
      { t: 0.26, y: 0, sx: 1.07, sy: 1.07, rot: 0.1 },
      { t: 0.42, y: 0, sx: 1.06, sy: 1.06, rot: -0.08 },
      { t: 0.6, y: 0, sx: 1.04, sy: 1.04, rot: 0.07 },
      { t: 0.8, y: 0, sx: 1.02, sy: 1.02, rot: -0.04 },
      { t: 1.3, y: 0, sx: 1, sy: 1, rot: 0 },
    ],
  },
  skill: {
    duration: 1.8,
    loop: false,
    keys: [
      { t: 0, y: 0, sx: 1, sy: 1, rot: 0, spin: 0 },
      { t: 0.18, y: 0, sx: 1.16, sy: 0.8, rot: 0, spin: 0 },
      { t: 0.4, y: 0.26, sx: 0.88, sy: 1.12, rot: -0.12, spin: 0 },
      { t: 0.64, y: 0.32, sx: 0.98, sy: 1.02, rot: 0.14, spin: Math.PI },
      { t: 0.9, y: 0.24, sx: 0.94, sy: 1.06, rot: -0.08, spin: Math.PI * 2 },
      { t: 1.12, y: 0, sx: 1.18, sy: 0.8, rot: 0, spin: Math.PI * 2 },
      { t: 1.3, y: 0.07, sx: 0.92, sy: 1.08, rot: 0.05, spin: Math.PI * 2 },
      { t: 1.5, y: 0, sx: 1.06, sy: 0.95, rot: -0.02, spin: Math.PI * 2 },
      { t: 1.8, y: 0, sx: 1, sy: 1, rot: 0, spin: Math.PI * 2 },
    ],
  },
  sleep: {
    duration: 4.2,
    loop: true,
    keys: [
      { t: 0, y: 0, sx: 1.03, sy: 0.92, rot: 0.1 },
      { t: 2.1, y: 0, sx: 1.05, sy: 0.9, rot: 0.12 },
      { t: 4.2, y: 0, sx: 1.03, sy: 0.92, rot: 0.1 },
    ],
  },
};

interface SampledKeys {
  y: number;
  sx: number;
  sy: number;
  rot: number;
  spin: number;
}

function sampleKeys(keys: Keyframe[], t: number): SampledKeys {
  const first = keys[0] ?? { t: 0 };
  const out: SampledKeys = { y: first.y ?? 0, sx: first.sx ?? 1, sy: first.sy ?? 1, rot: first.rot ?? 0, spin: first.spin ?? 0 };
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
        spin: lerp(prev.spin ?? 0, cur.spin ?? prev.spin ?? 0),
      };
    }
    prev = cur;
  }
  return { y: prev.y ?? 0, sx: prev.sx ?? 1, sy: prev.sy ?? 1, rot: prev.rot ?? 0, spin: prev.spin ?? 0 };
}

function normalizeAnimName(name: string): string {
  return name === 'happy' || name === 'annoyed' || name === 'skill' || name === 'sleep' ? name : 'idle';
}

export class Model3DRenderer implements PetRendererApi {
  readonly app: PetAppLike;
  readonly rig = { currentName: 'idle' };

  private readonly manifest: Manifest;
  private readonly baseUrl: string;
  private readonly canvas: HTMLCanvasElement;
  private readonly overlay: Overlay2D;
  private readonly ticker = new RafTicker();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly stageGroup: THREE.Group;
  private readonly innerGroup: THREE.Group;
  private readonly lookTarget: THREE.Object3D;
  private readonly morphs = new Map<string, number | string>();
  private readonly width: number;
  private readonly height: number;

  private vrm: VRM | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private readonly clips = new Map<string, THREE.AnimationClip>();
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private activeClip = '';
  private armLeft: THREE.Object3D | null = null;
  private armRight: THREE.Object3D | null = null;
  private headBone: THREE.Object3D | null = null;
  private spineBone: THREE.Object3D | null = null;
  private armRaise = 0;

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

  private constructor(manifest: Manifest, baseUrl: string, stage: HTMLElement) {
    this.manifest = manifest;
    this.baseUrl = baseUrl;
    this.width = manifest.canvas.width;
    this.height = manifest.canvas.height;

    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
    stage.appendChild(canvas);
    this.canvas = canvas;
    this.overlay = new Overlay2D(this.width, this.height);
    stage.appendChild(this.overlay.canvas);
    this.app = { canvas, ticker: this.ticker };

    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, this.width / this.height, 0.05, 60);
    this.camera.position.set(0, 0.95, 3.9);
    this.camera.lookAt(0, 0.8, 0);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x445566, 1.7);
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(1.8, 2.6, 2.8);
    const rim = new THREE.DirectionalLight(0x8fb8ff, 1.5);
    rim.position.set(-2.2, 1.8, -2.2);
    const fill = new THREE.DirectionalLight(0xffd9b3, 0.5);
    fill.position.set(-1.5, 1.0, 2.0);
    this.scene.add(hemi, key, rim, fill);

    this.stageGroup = new THREE.Group();
    this.innerGroup = new THREE.Group();
    this.stageGroup.add(this.innerGroup);
    this.scene.add(this.stageGroup);

    this.lookTarget = new THREE.Object3D();
    this.lookTarget.position.set(0, 1.05, 3.2);
    this.scene.add(this.lookTarget);
    canvas.addEventListener('pointermove', (e) => this.onPointerMove(e));
  }

  static async create(opts: { stage: HTMLElement; manifest: Manifest; baseUrl: string }): Promise<Model3DRenderer> {
    const r = new Model3DRenderer(opts.manifest, opts.baseUrl, opts.stage);
    await r.loadModel();
    r.playAnimation('idle');
    return r;
  }

  get fps(): number {
    return this.fpsVal;
  }

  private async loadModel(): Promise<void> {
    const def = this.manifest.model3d;
    if (!def) throw new Error('manifest 缺少 model3d 配置');
    const loader = new GLTFLoader();
    if (def.format === 'vrm') loader.register((parser) => new VRMLoaderPlugin(parser));
    const gltf = await loader.loadAsync(`${this.baseUrl}/${def.file}`);

    const rawVrm = gltf.userData['vrm'] as VRM | undefined;
    let vrm: VRM | null = rawVrm ?? null;
    const modelScene = vrm ? vrm.scene : gltf.scene;
    if (vrm) {
      VRMUtils.removeUnnecessaryVertices(modelScene);
      VRMUtils.combineSkeletons(modelScene);
      if (vrm.meta?.metaVersion === '0') VRMUtils.rotateVRM0(vrm);
      modelScene.traverse((obj) => {
        obj.frustumCulled = false;
      });
    }

    // 归一化：模型高度缩放到 1.55 个世界单位，脚底落在 y=0，水平居中
    modelScene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(modelScene);
    const size = box.getSize(new THREE.Vector3());
    const fit = 1.55 / Math.max(size.y, 1e-4);
    modelScene.scale.multiplyScalar(fit);
    modelScene.updateMatrixWorld(true);
    const box2 = new THREE.Box3().setFromObject(modelScene);
    modelScene.position.x -= (box2.min.x + box2.max.x) / 2;
    modelScene.position.z -= (box2.min.z + box2.max.z) / 2;
    modelScene.position.y -= box2.min.y;

    const tweak = def.scale ?? 1;
    this.innerGroup.scale.setScalar(tweak);
    this.innerGroup.rotation.y = THREE.MathUtils.degToRad(def.rotationY ?? 0);
    this.innerGroup.add(modelScene);

    if (vrm) {
      this.vrm = vrm;
      if (vrm.lookAt) vrm.lookAt.target = this.lookTarget;
      this.armLeft = vrm.humanoid.getNormalizedBoneNode('leftUpperArm');
      this.armRight = vrm.humanoid.getNormalizedBoneNode('rightUpperArm');
      this.headBone = vrm.humanoid.getNormalizedBoneNode('head');
      this.spineBone = vrm.humanoid.getNormalizedBoneNode('spine');
      // 从 T-pose 放下双臂
      this.applyVrmPose(0, 0);
    }

    // GLB 内置动画片段
    if (gltf.animations.length > 0) {
      for (const clip of gltf.animations) this.clips.set(clip.name.toLowerCase(), clip);
      this.mixer = new THREE.AnimationMixer(modelScene);
    }
  }

  private findClip(anim: string): THREE.AnimationClip | null {
    if (this.clips.size === 0) return null;
    const def = this.manifest.model3d;
    const mapped = def?.animations?.[anim];
    const candidates: string[] = [];
    if (mapped) candidates.push(mapped.toLowerCase());
    const heuristic: Record<string, string[]> = {
      idle: ['idle', 'stand', 'breath', 'wait'],
      happy: ['jump', 'dance', 'wave', 'thumbsup', 'happy', 'run'],
      annoyed: ['punch', 'angry', 'death', 'attack', 'no'],
      skill: ['dance', 'thumbsup', 'wave', 'jump'],
      sleep: ['sitting', 'sit', 'stand', 'idle'],
    };
    candidates.push(...(heuristic[anim] ?? []));
    for (const c of candidates) {
      const exact = this.clips.get(c);
      if (exact) return exact;
    }
    for (const c of candidates) {
      for (const [name, clip] of this.clips) {
        if (name.includes(c)) return clip;
      }
    }
    if (anim === 'idle') return this.clips.values().next().value ?? null;
    return null;
  }

  private playClip(anim: string): void {
    if (!this.mixer) return;
    const clip = this.findClip(anim);
    if (!clip) return;
    const key = clip.name;
    let action = this.actions.get(key);
    if (!action) {
      action = this.mixer.clipAction(clip);
      this.actions.set(key, action);
    }
    if (this.activeClip === key && action.isRunning()) return;
    for (const [k, a] of this.actions) {
      if (k !== key && a.isRunning()) a.fadeOut(0.18);
    }
    action.reset();
    action.setLoop(anim === 'idle' || anim === 'sleep' ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    action.clampWhenFinished = anim !== 'idle' && anim !== 'sleep';
    action.fadeIn(0.18);
    action.play();
    this.activeClip = key;
  }

  playAnimation(name: string): boolean {
    const anim = normalizeAnimName(name);
    this.currentAnim = anim;
    this.animTime = 0;
    this.rig.currentName = anim;
    if (this.mixer) this.playClip(anim);
    this.applyExpressions(anim);
    return true;
  }

  private applyExpressions(anim: string): void {
    const em = this.vrm?.expressionManager;
    if (!em) return;
    const set = (key: string, v: number): void => {
      if (em.getExpression(key)) em.setValue(key, v);
    };
    set('happy', anim === 'happy' || anim === 'skill' ? 1 : 0);
    set('angry', anim === 'annoyed' ? 1 : 0);
    set('relaxed', anim === 'sleep' ? 1 : 0);
    set('surprised', anim === 'skill' ? 0.6 : 0);
    set('sad', 0);
  }

  private onPointerMove(e: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    this.lookTarget.position.set(nx * 1.4, 1.05 - ny * 1.2, 3.2);
  }

  /** VRM 人形程序化姿态：armRaise 0=双臂下垂，1=双臂高举；shake 用于生气摇头 */
  private applyVrmPose(armRaise: number, shake: number): void {
    const t = this.time;
    if (this.armLeft) {
      this.armLeft.rotation.z = -1.15 + armRaise * 2.0 + Math.sin(t * 2.1) * 0.04 * (1 - armRaise);
      this.armLeft.rotation.x = Math.sin(t * 1.3) * 0.03;
    }
    if (this.armRight) {
      this.armRight.rotation.z = 1.15 - armRaise * 2.0 - Math.sin(t * 2.1) * 0.04 * (1 - armRaise);
      this.armRight.rotation.x = Math.sin(t * 1.3 + 1) * 0.03;
    }
    if (this.headBone) {
      const sleep = this.currentAnim === 'sleep';
      this.headBone.rotation.x = Math.sin(t * 0.9) * 0.035 + (sleep ? 0.24 : 0);
      this.headBone.rotation.y = Math.sin(t * 0.6) * 0.09 + Math.sin(t * 15) * 0.22 * shake;
      this.headBone.rotation.z = Math.sin(t * 0.5) * 0.03;
    }
    if (this.spineBone) {
      const sleep = this.currentAnim === 'sleep';
      this.spineBone.rotation.x = Math.sin(t * 1.1) * 0.02 + (sleep ? 0.12 : 0);
      this.spineBone.rotation.z = Math.sin(t * 0.8) * 0.03;
    }
  }

  update(dt: number): void {
    this.time += dt;
    if (dt > 0.0001) {
      const inst = Math.min(1 / dt, 240);
      this.fpsVal = this.fpsVal * 0.9 + inst * 0.1;
    }

    // 动画时间推进：非循环动画播完自动回待机
    const def = ANIM_KEYS[this.currentAnim] ?? ANIM_KEYS['idle'];
    if (!def) return;
    this.animTime += dt;
    if (!def.loop && this.animTime >= def.duration && this.currentAnim !== 'idle') {
      this.playAnimation('idle');
    }
    const cur = ANIM_KEYS[this.currentAnim] ?? ANIM_KEYS['idle'];
    if (!cur) return;
    const k = sampleKeys(cur.keys, this.animTime);

    // 落地挤压弹簧 + 倾斜平滑 + 捏脸微形变
    this.squashVel += (-220 * this.squash - 16 * this.squashVel) * dt;
    this.squash += this.squashVel * dt;
    this.squash = Math.max(-0.55, Math.min(0.55, this.squash));
    this.tilt += (this.tiltTarget - this.tilt) * Math.min(1, dt * 10);

    const sqx = 1 + this.squash * 0.32;
    const sqy = 1 - this.squash * 0.28;
    const pinchX = 1 + this.pinchStrength * 0.06;
    const pinchY = 1 - this.pinchStrength * 0.05;
    this.stageGroup.position.set(this.pinchShift, k.y, 0);
    this.stageGroup.scale.set(k.sx * sqx * pinchX, k.sy * sqy * pinchY, 1);
    this.stageGroup.rotation.z = -(this.tilt * 1.2) + k.rot;
    this.stageGroup.rotation.y = k.spin;

    // VRM 人形姿态：无内置动画片段时走程序化骨骼动画
    if (this.vrm) {
      const targetRaise = this.currentAnim === 'happy' || this.currentAnim === 'skill' ? 1 : 0;
      this.armRaise += (targetRaise - this.armRaise) * Math.min(1, dt * 10);
      const shake = this.currentAnim === 'annoyed' ? 1 : 0;
      this.applyVrmPose(this.armRaise, shake);
      // 捏脸 / 摸头参数覆盖（如 eyeOpen → blink）
      this.applyVrmMorphs();
      this.vrm.update(dt);
    }
    this.mixer?.update(dt);
    this.overlay.update(dt);
    this.renderer.render(this.scene, this.camera);
  }

  private applyVrmMorphs(): void {
    const em = this.vrm?.expressionManager;
    if (!em) return;
    const eye = this.morphs.get('eyeOpen');
    if (typeof eye === 'number') {
      const blink = Math.max(0, Math.min(1, 1 - eye));
      if (em.getExpression('blink')) em.setValue('blink', blink);
    } else if (em.getExpression('blink')) {
      em.setValue('blink', 0);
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
    // 3D 模式下没有默认 fx 图层，粒子由技能/规则触发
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
    this.pinchShift = dx * strength * 0.08;
    void canvasY;
  }
}
