// PIXI 分层渲染器：
// - 按 manifest 的 z 值叠加槽位图层（body/face/hair/hat/top/bottom/prop/fx）
// - 应用 morph 参数（enum / range / palette 三类约定）
// - 驱动伪骨骼动画、捏脸滤镜、爱心粒子
// - 资源缺失时用占位图降级，不白屏、不崩溃

import { Application, Assets, CanvasSource, ColorMatrixFilter, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import type { Manifest, MorphDef, SlotName, SlotDef, StyleMode } from '../core/manifest';
import { SLOT_NAMES } from '../core/manifest';
import { PinchFilter } from './pinchFilter';
import { Rig, type AnimationFile, type Keyframe, type RigHost, type Track } from './rig';
import type { PetRendererApi } from './api';
import { FxSystem } from './fx';

/** morph 图层绑定：把逻辑值映射到图层的显隐/透明度 */
interface MorphBinding {
  set(value: number | string): void;
}

/** 爱心粒子 */
interface HeartParticle {
  node: Text;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  baseScale: number;
  sway: number;
}

export interface PetRendererOptions {
  stage: HTMLElement;
  manifest: Manifest;
  baseUrl: string;
}

/** 生成"资源缺失"占位贴图：洋红/深灰棋盘格 */
function createMissingTexture(width: number, height: number): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cell = 28;
    for (let y = 0; y < height; y += cell) {
      for (let x = 0; x < width; x += cell) {
        const even = (x / cell + y / cell) % 2 === 0;
        ctx.fillStyle = even ? 'rgba(255,0,200,0.35)' : 'rgba(40,40,40,0.35)';
        ctx.fillRect(x, y, cell, cell);
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('missing layer', width / 2, height / 2);
  }
  return new Texture({ source: new CanvasSource({ resource: canvas }) });
}

/**
 * 精灵模式下的程序化动画：所有动作都是"蓄力压扁 → 弹射拉伸 → 落地压扁 → 回弹"的果冻手感，
 * 全部作用在脚底枢轴上；跳跃高度与拉伸幅度都控制在窗口内，不会被裁切。
 */
function synthSpriteAnimation(name: string): AnimationFile {
  const track = (keys: Keyframe[]): Track => ({ target: 'sprite', keys });
  switch (name) {
    case 'sleep':
      return {
        name,
        duration: 4.2,
        loop: true,
        procedural: { type: 'breath', period: 4.2, scaleY: 0.04, scaleX: 0.02 },
        tracks: [
          track([
            { t: 0, r: 0.2, sx: 1.04, sy: 0.9 },
            { t: 2.1, r: 0.24, sx: 1.06, sy: 0.88 },
            { t: 4.2, r: 0.2, sx: 1.04, sy: 0.9 },
          ]),
        ],
      };
    case 'happy':
      return {
        name,
        duration: 1.5,
        loop: false,
        tracks: [
          track([
            { t: 0, sx: 1, sy: 1, y: 0, r: 0 },
            { t: 0.12, sx: 1.14, sy: 0.84, y: 0, r: 0 }, // 下蹲蓄力
            { t: 0.3, sx: 0.9, sy: 1.1, y: -12, r: -0.08 }, // 起跳拉伸
            { t: 0.5, sx: 1, sy: 1, y: -26, r: 0.08 }, // 最高点
            { t: 0.7, sx: 1.12, sy: 0.82, y: 0, r: 0 }, // 落地压扁
            { t: 0.86, sx: 0.94, sy: 1.06, y: -6, r: -0.04 }, // 回弹
            { t: 1.02, sx: 1.06, sy: 0.94, y: 0, r: 0.02 },
            { t: 1.2, sx: 0.98, sy: 1.03, y: 0, r: 0 },
            { t: 1.5, sx: 1, sy: 1, y: 0, r: 0 },
          ]),
        ],
      };
    case 'annoyed':
      return {
        name,
        duration: 1.3,
        loop: false,
        tracks: [
          track([
            { t: 0, sx: 1, sy: 1, r: 0 },
            { t: 0.1, sx: 1.08, sy: 1.08, r: -0.12 }, // 鼓气
            { t: 0.26, sx: 1.08, sy: 1.08, r: 0.12 },
            { t: 0.42, sx: 1.07, sy: 1.06, r: -0.1 },
            { t: 0.58, sx: 1.06, sy: 1.05, r: 0.08 },
            { t: 0.76, sx: 1.04, sy: 1.03, r: -0.05 },
            { t: 1.0, sx: 1.02, sy: 1.01, r: 0.02 },
            { t: 1.3, sx: 1, sy: 1, r: 0 },
          ]),
        ],
      };
    case 'skill':
      return {
        name,
        duration: 1.7,
        loop: false,
        tracks: [
          track([
            { t: 0, sx: 1, sy: 1, y: 0, r: 0 },
            { t: 0.16, sx: 1.2, sy: 0.78, y: 0, r: 0 }, // 深蹲蓄力
            { t: 0.36, sx: 0.86, sy: 1.1, y: -14, r: -0.14 }, // 弹射
            { t: 0.6, sx: 0.97, sy: 1.02, y: -28, r: 0.14 }, // 滞空摇晃
            { t: 0.82, sx: 0.92, sy: 1.06, y: -18, r: -0.08 },
            { t: 1.0, sx: 1.15, sy: 0.8, y: 0, r: 0 }, // 重重落地
            { t: 1.16, sx: 0.9, sy: 1.1, y: -8, r: 0.05 }, // 大回弹
            { t: 1.32, sx: 1.08, sy: 0.93, y: 0, r: -0.03 },
            { t: 1.5, sx: 0.98, sy: 1.03, y: 0, r: 0 },
            { t: 1.7, sx: 1, sy: 1, y: 0, r: 0 },
          ]),
        ],
      };
    default:
      // idle：呼吸 + 轻微果冻摇摆
      return {
        name,
        duration: 3,
        loop: true,
        procedural: { type: 'breath', period: 3, scaleY: 0.024, scaleX: 0.014, y: 1.2 },
        tracks: [
          track([
            { t: 0, r: 0 },
            { t: 0.75, r: 0.035 },
            { t: 1.5, r: 0 },
            { t: 2.25, r: -0.035 },
            { t: 3, r: 0 },
          ]),
        ],
      };
  }
}

export class PetRenderer implements PetRendererApi {
  readonly app: Application;
  readonly manifest: Manifest;
  readonly baseUrl: string;
  readonly rig: Rig;

  private readonly root: Container;
  private readonly slotNodes = new Map<SlotName, Container>();
  private spriteNode: Container | null = null;
  private readonly spriteMap = new Map<string, Sprite>();
  private readonly rootBasePivot: [number, number];
  private readonly morphBindings = new Map<string, MorphBinding>();
  private readonly morphState = new Map<string, number | string>();
  private readonly animations = new Map<string, AnimationFile>();
  private animMorphs: Record<string, number | string> = {};
  private readonly missingTexture: Texture;
  private readonly pinchFilter = new PinchFilter();
  private pinchActive = false;
  private readonly hearts: HeartParticle[] = [];
  private readonly fxBehind: Container;
  private readonly fxFront: Container;
  private readonly bubbleLayer: Container;
  private readonly fx: FxSystem;
  private bubble: { node: Container; elapsed: number; hold: number } | null = null;
  private readonly styleFilter = new ColorMatrixFilter();
  private styleFilterActive = false;

  private constructor(app: Application, manifest: Manifest, baseUrl: string) {
    this.app = app;
    this.manifest = manifest;
    this.baseUrl = baseUrl;

    // 锚点：默认 [0.5, 1.0] = 脚底中点，旋转/缩放都绕脚底
    const anchorX = manifest.canvas.anchor[0] * manifest.canvas.width;
    const anchorY = manifest.canvas.anchor[1] * manifest.canvas.height;
    this.rootBasePivot = [anchorX, anchorY];
    // 图层顺序：身后特效 → 宠物本体 → 身前特效 → 对话气泡
    this.fxBehind = new Container();
    this.fxBehind.label = 'fx-behind';
    app.stage.addChild(this.fxBehind);
    this.root = new Container();
    this.root.label = 'pet-root';
    this.root.pivot.set(anchorX, anchorY);
    this.root.position.set(anchorX, anchorY);
    app.stage.addChild(this.root);
    this.fxFront = new Container();
    this.fxFront.label = 'fx-front';
    app.stage.addChild(this.fxFront);
    this.bubbleLayer = new Container();
    this.bubbleLayer.label = 'bubble-layer';
    app.stage.addChild(this.bubbleLayer);
    this.fx = new FxSystem({
      behind: this.fxBehind,
      front: this.fxFront,
      width: manifest.canvas.width,
      height: manifest.canvas.height,
    });
    this.missingTexture = createMissingTexture(manifest.canvas.width, manifest.canvas.height);

    // 给伪骨骼提供节点访问能力
    const host: RigHost = {
      getNode: (target) => {
        if (target === 'root') return this.root;
        if (target === 'sprite' && this.spriteNode) return this.spriteNode;
        return this.slotNodes.get(target as SlotName);
      },
      forEachNode: (visit) => {
        visit('root', this.root);
        if (this.spriteNode) visit('sprite', this.spriteNode);
        for (const [name, node] of this.slotNodes) visit(name, node);
      },
      basePivot: (target) => {
        if (target === 'root' || target === 'sprite') return this.rootBasePivot;
        return [0, 0];
      },
      applyMorphs: (morphs) => this.applyMorphs(morphs),
    };
    this.rig = new Rig(host);
  }

  /** 创建 PIXI 应用、挂载 canvas、加载所有资源 */
  static async create(opts: PetRendererOptions): Promise<PetRenderer> {
    const { stage, manifest, baseUrl } = opts;
    const app = new Application();
    await app.init({
      width: manifest.canvas.width,
      height: manifest.canvas.height,
      // 透明背景：桌宠要浮在桌面上
      backgroundAlpha: 0,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 3),
      autoDensity: true,
      preference: 'webgl',
      powerPreference: 'low-power',
      hello: false,
    });
    // 把 PIXI 的 canvas 挂进页面
    stage.appendChild(app.canvas);
    const renderer = new PetRenderer(app, manifest, baseUrl);
    // manifest.sprites 存在时走整图精灵模式，否则走分层槽位模式
    const spriteMode = await renderer.buildSprites();
    if (!spriteMode) await renderer.buildSlots();
    await renderer.loadAnimations();
    return renderer;
  }

  /** 整图姿态精灵模式：加载 sprites 里的各姿态贴图，返回是否成功启用 */
  private async buildSprites(): Promise<boolean> {
    const sprites = this.manifest.sprites;
    if (!sprites || Object.keys(sprites).length === 0) return false;
    const node = new Container();
    node.label = 'sprite';
    for (const [pose, file] of Object.entries(sprites)) {
      const tex = await this.loadTexture(`${this.baseUrl}/${file}`);
      if (!tex) continue;
      const sprite = new Sprite(tex);
      sprite.scale.set(
        this.manifest.canvas.width / Math.max(1, tex.width),
        this.manifest.canvas.height / Math.max(1, tex.height),
      );
      sprite.visible = pose === 'idle';
      node.addChild(sprite);
      this.spriteMap.set(pose, sprite);
    }
    if (this.spriteMap.size === 0) return false;
    this.spriteNode = node;
    this.root.addChild(node);
    return true;
  }

  /** 切换当前显示的姿态（找不到就退回 idle） */
  private showPose(pose: string): void {
    const target = this.spriteMap.get(pose) ?? this.spriteMap.get('idle');
    for (const sprite of this.spriteMap.values()) sprite.visible = sprite === target;
  }

  /** 当前帧率（供调试徽标 / 验收用） */
  get fps(): number {
    return this.app.ticker.FPS;
  }

  /** 当前 morph 状态快照（调试用） */
  getMorphState(): ReadonlyMap<string, number | string> {
    return this.morphState;
  }

  /** 加载一张贴图；失败返回 null，由调用方降级 */
  private async loadTexture(url: string): Promise<Texture | null> {
    try {
      const tex = await Assets.load<Texture>(url);
      return tex ?? null;
    } catch (err) {
      console.warn(`[FolkPaw] 资源缺失，已降级为占位图: ${url}`, err);
      return null;
    }
  }

  /** 按 z 值从小到大创建槽位节点并加载图层 */
  private async buildSlots(): Promise<void> {
    const slots = this.manifest.slots;
    // 只接受固定槽位枚举，按 z 排序（z 小的先画，在下面）
    const entries: { name: SlotName; def: SlotDef }[] = [];
    for (const name of SLOT_NAMES) {
      const def = slots[name];
      if (def) entries.push({ name, def });
    }
    entries.sort((a, b) => a.def.z - b.def.z);

    for (const { name, def } of entries) {
      const node = new Container();
      node.label = `slot-${name}`;

      // 槽位自带图层
      for (const layer of def.layers) {
        const tex = await this.loadTexture(`${this.baseUrl}/${layer}`);
        let sprite: Sprite;
        if (tex) {
          sprite = new Sprite(tex);
          // 贴图可以是 1x/2x，按 manifest 逻辑画布尺寸自动缩放
          sprite.scale.set(
            this.manifest.canvas.width / Math.max(1, tex.width),
            this.manifest.canvas.height / Math.max(1, tex.height),
          );
        } else {
          // 缺失资源：半透明占位，不崩溃、不白屏
          sprite = new Sprite(this.missingTexture);
          sprite.alpha = 0.35;
        }
        if (def.blend && def.blend !== 'normal') sprite.blendMode = def.blend;
        node.addChild(sprite);
      }

      // 这个槽位声明的 morph 图层
      if (def.morph) {
        for (const morphName of def.morph) {
          const mdef = this.manifest.morph?.[morphName];
          if (!mdef) {
            console.warn(`[FolkPaw] 槽位 ${name} 声明了未定义的 morph: ${morphName}`);
            continue;
          }
          const binding = await this.createMorphBinding(name, node, morphName, mdef);
          if (binding) {
            this.morphBindings.set(morphName, binding);
            this.morphState.set(morphName, this.defaultMorphValue(morphName));
          }
        }
      }

      this.root.addChild(node);
      this.slotNodes.set(name, node);
    }

    // 初始化所有已绑定的 morph 到默认值
    for (const [name, value] of this.morphState) {
      this.morphBindings.get(name)?.set(value);
    }
  }

  /** 按 morph 类型创建图层绑定 */
  private async createMorphBinding(
    slotName: SlotName,
    node: Container,
    morphName: string,
    def: MorphDef,
  ): Promise<MorphBinding | null> {
    const dir = `${this.baseUrl}/${slotName}`;

    // —— enum：每个取值一张 {morph}-{value}.png，只显示命中的那张 ——
    if (def.type === 'enum') {
      const sprites = new Map<string, Sprite>();
      for (const valueName of Object.keys(def.values)) {
        const tex = await this.loadTexture(`${dir}/${morphName}-${valueName}.png`);
        if (!tex) continue;
        const sprite = new Sprite(tex);
        sprite.scale.set(
          this.manifest.canvas.width / Math.max(1, tex.width),
          this.manifest.canvas.height / Math.max(1, tex.height),
        );
        sprite.visible = false;
        node.addChild(sprite);
        sprites.set(valueName, sprite);
      }
      if (sprites.size === 0) return null;
      const firstKey = sprites.keys().next().value ?? '';
      return {
        set: (value) => {
          // 允许直接传枚举名，或传 values 里的数字映射
          let key = typeof value === 'string' ? value : this.enumNameOf(def.values, value);
          if (!key || !sprites.has(key)) key = firstKey;
          for (const [name, sprite] of sprites) sprite.visible = name === key;
        },
      };
    }

    // —— range：优先 {morph}-1 / {morph}-0 两张图交叉淡入淡出 ——
    if (def.type === 'range') {
      const texOne = await this.loadTexture(`${dir}/${morphName}-1.png`);
      const texZero = await this.loadTexture(`${dir}/${morphName}-0.png`);
      if (texOne && texZero) {
        const high = new Sprite(texOne);
        const low = new Sprite(texZero);
        for (const sp of [high, low]) {
          sp.scale.set(
            this.manifest.canvas.width / Math.max(1, sp.texture.width),
            this.manifest.canvas.height / Math.max(1, sp.texture.height),
          );
        }
        node.addChild(low);
        node.addChild(high);
        return {
          set: (value) => {
            const v = this.rangeValue(def, value);
            high.alpha = v;
            low.alpha = 1 - v;
          },
        };
      }
      // 退而求其次：单张 {morph}.png，用透明度表示强度
      const tex = await this.loadTexture(`${dir}/${morphName}.png`);
      if (!tex) return null;
      const sprite = new Sprite(tex);
      sprite.scale.set(
        this.manifest.canvas.width / Math.max(1, tex.width),
        this.manifest.canvas.height / Math.max(1, tex.height),
      );
      node.addChild(sprite);
      return {
        set: (value) => {
          sprite.alpha = this.rangeValue(def, value);
        },
      };
    }

    // palette：阶段 5（捏脸色板）再实现
    return null;
  }

  /** 在 enum 的 values 里反查数字对应的名字 */
  private enumNameOf(values: Record<string, number>, raw: number): string | null {
    for (const [name, num] of Object.entries(values)) {
      if (num === raw) return name;
    }
    return null;
  }

  /** 把 range 值夹到 [min, max] 并归一化到 0..1 */
  private rangeValue(def: Extract<MorphDef, { type: 'range' }>, value: number | string): number {
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n)) return 0;
    const clamped = Math.min(def.max, Math.max(def.min, n));
    const span = def.max - def.min;
    return span > 0 ? (clamped - def.min) / span : 0;
  }

  /** 某个 morph 的默认值 */
  private defaultMorphValue(name: string): number | string {
    const def = this.manifest.morph?.[name];
    if (!def) return 0;
    if (def.type === 'enum') {
      // 优先取映射值为 0 的那个，否则取第一个
      for (const [key, num] of Object.entries(def.values)) {
        if (num === 0) return key;
      }
      return Object.keys(def.values)[0] ?? 0;
    }
    return def.default;
  }

  /** 直接设置某个 morph 参数 */
  setMorph(name: string, value: number | string): void {
    const binding = this.morphBindings.get(name);
    if (!binding) return;
    this.morphState.set(name, value);
    binding.set(value);
  }

  /** 把某个 morph 恢复成"当前动画覆盖值或默认值"（摸头结束时调用） */
  resetMorph(name: string): void {
    const override = this.animMorphs[name];
    this.setMorph(name, override ?? this.defaultMorphValue(name));
  }

  /** 动画切换时批量应用 morph 覆盖（由 Rig 调用） */
  private applyMorphs(overrides: Record<string, number | string> | null): void {
    this.animMorphs = overrides ?? {};
    for (const name of this.morphBindings.keys()) {
      const override = this.animMorphs[name];
      this.setMorph(name, override ?? this.defaultMorphValue(name));
    }
  }

  /** 读取并校验所有动画文件；单个失败只跳过不崩溃 */
  private async loadAnimations(): Promise<void> {
    // 精灵模式：不读关键帧文件，直接用程序化果冻动画
    if (this.spriteNode) {
      for (const name of Object.keys(this.manifest.animations)) {
        this.animations.set(name, synthSpriteAnimation(name));
      }
      return;
    }
    for (const [name, def] of Object.entries(this.manifest.animations)) {
      try {
        const res = await fetch(`${this.baseUrl}/${def.file}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw: unknown = await res.json();
        if (typeof raw !== 'object' || raw === null) throw new Error('不是对象');
        const obj = raw as Partial<AnimationFile>;
        if (typeof obj.duration !== 'number' || obj.duration <= 0) throw new Error('duration 非法');
        if (obj.tracks !== undefined && !Array.isArray(obj.tracks)) throw new Error('tracks 非法');
        const file: AnimationFile = {
          name: typeof obj.name === 'string' ? obj.name : name,
          duration: obj.duration,
          // manifest 的 loop 为准
          loop: def.loop,
          ...(obj.procedural ? { procedural: obj.procedural } : {}),
          tracks: obj.tracks ?? [],
          ...(obj.morphs ? { morphs: obj.morphs } : {}),
        };
        this.animations.set(name, file);
      } catch (err) {
        console.warn(`[FolkPaw] 动画 ${name} 加载失败，已跳过:`, err);
      }
    }
  }

  /** 播放指定动画；不存在时返回 false */
  playAnimation(name: string): boolean {
    if (this.spriteNode) {
      // 开心 / 技能用"动作"姿态，生气用"愤怒"姿态，其余用待机姿态
      const pose = name === 'happy' || name === 'skill' ? 'happy' : name === 'annoyed' ? 'angry' : 'idle';
      this.showPose(pose);
    }
    const anim = this.animations.get(name);
    if (!anim) {
      console.warn(`[FolkPaw] 找不到动画: ${name}`);
      return false;
    }
    this.rig.play(name, anim, (finished) => {
      // 非循环动画播完后按 manifest 的 next 回到 idle（或指定动画）
      const next = this.manifest.animations[finished]?.next ?? 'idle';
      if (next !== finished) this.playAnimation(next);
    });
    return true;
  }

  /** 落地冲击 → 挤压弹簧 */
  playSquash(strength: number): void {
    this.rig.impulse(strength);
  }

  /** 飞行倾斜目标（弧度） */
  setTilt(radians: number): void {
    this.rig.setTiltTarget(radians);
  }

  /** 应用捏脸形变（canvas 坐标 + 强度 + 半径） */
  applyPinch(canvasX: number, canvasY: number, strength: number, radius: number): void {
    const face = this.spriteNode ?? this.slotNodes.get('face') ?? this.root;
    // 强度接近 0：摘掉滤镜，省掉每帧额外的离屏渲染
    if (Math.abs(strength) < 0.002) {
      if (this.pinchActive) {
        face.filters = null;
        this.pinchActive = false;
      }
      return;
    }
    if (!this.pinchActive) {
      face.filters = [this.pinchFilter];
      this.pinchActive = true;
    }
    // 用 face 节点局部边界换算 UV，图层尺寸不同的宠物也能对上
    const b = face.getLocalBounds();
    const bw = Math.max(1, b.width);
    const bh = Math.max(1, b.height);
    const u = (canvasX - b.x) / bw;
    const v = (canvasY - b.y) / bh;
    this.pinchFilter.setPinch(u, v, radius / bw, radius / bh, strength);
  }

  /** 在 canvas 坐标 (x, y) 附近冒一颗爱心 */
  spawnHeart(x: number, y: number): void {
    const node = new Text({
      text: '♥',
      style: {
        fontFamily: 'Segoe UI Symbol, Arial, sans-serif',
        fontSize: 24,
        fontWeight: 'bold',
        fill: 0xff6b9a,
        stroke: { color: 0xffffff, width: 3 },
      },
    });
    node.anchor.set(0.5);
    node.position.set(x + (Math.random() - 0.5) * 44, y + (Math.random() - 0.5) * 18);
    this.root.addChild(node);
    this.hearts.push({
      node,
      vx: (Math.random() - 0.5) * 36,
      vy: -70 - Math.random() * 50,
      life: 0,
      maxLife: 1.0 + Math.random() * 0.5,
      baseScale: 0.8 + Math.random() * 0.5,
      sway: Math.random() * Math.PI * 2,
    });
  }

  /** 播放程序化特效（名字见 fx.ts 的 BUILDERS），返回是否成功 */
  playFx(name: string, durationMs?: number): boolean {
    return this.fx.play(name, durationMs);
  }

  /** 控制默认 fx 槽位图层显隐（规则里的 steam_off 之类会用到） */
  setDefaultFxVisible(visible: boolean): void {
    const node = this.slotNodes.get('fx');
    if (node) node.visible = visible;
  }

  /**
   * 切换风格/分级：
   * - folklore_dark：原味（不调色）
   * - gothic_gore：更浓烈、略暗
   * - cute_counter：更亮更饱和
   * - goreLevel=0（防吓模式）：整体柔和提亮
   */
  setStyleMode(mode: StyleMode, goreLevel: 0 | 1 | 2): void {
    let sat = 1;
    let bri = 1;
    if (mode === 'gothic_gore') {
      sat = 1.25;
      bri = 0.92;
    } else if (mode === 'cute_counter') {
      sat = 1.35;
      bri = 1.12;
    }
    if (goreLevel === 0) {
      sat *= 0.92;
      bri *= 1.08;
    }
    if (Math.abs(sat - 1) < 0.01 && Math.abs(bri - 1) < 0.01) {
      if (this.styleFilterActive) {
        this.root.filters = null;
        this.styleFilterActive = false;
      }
      return;
    }
    const lr = 0.2126;
    const lg = 0.7152;
    const lb = 0.0722;
    const inv = 1 - sat;
    // 饱和度矩阵 × 亮度系数
    const m = [
      (lr * inv + sat) * bri, lg * inv * bri, lb * inv * bri, 0, 0,
      lr * inv * bri, (lg * inv + sat) * bri, lb * inv * bri, 0, 0,
      lr * inv * bri, lg * inv * bri, (lb * inv + sat) * bri, 0, 0,
      0, 0, 0, 1, 0,
    ];
    (this.styleFilter as unknown as { matrix: number[] }).matrix = m;
    this.root.filters = [this.styleFilter];
    this.styleFilterActive = true;
  }

  /** 冒一个对话气泡（自动换行、自动消失） */
  say(text: string, holdSeconds?: number): void {
    if (this.bubble) {
      this.bubble.node.destroy({ children: true });
      this.bubble = null;
    }
    const cw = this.manifest.canvas.width;
    const maxW = cw - 20;
    const txt = new Text({
      text,
      style: {
        fontFamily: '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif',
        fontSize: 11.5,
        fill: 0x2a2028,
        wordWrap: true,
        wordWrapWidth: maxW - 16,
        breakWords: true,
        lineHeight: 15,
        align: 'center',
      },
    });
    txt.anchor.set(0.5, 0);
    const w = Math.min(maxW, Math.ceil(txt.width) + 18);
    const h = Math.ceil(txt.height) + 12;
    const bg = new Graphics();
    bg.roundRect(-w / 2, 0, w, h, 8).fill({ color: 0xfffaf2, alpha: 0.96 }).stroke({ width: 1.5, color: 0x3a2a34, alpha: 0.85 });
    bg.poly([-6, h - 1, 6, h - 1, 0, h + 7]).fill({ color: 0xfffaf2, alpha: 0.96 }).stroke({ width: 1.5, color: 0x3a2a34, alpha: 0.85 });
    txt.position.set(0, 6);
    const node = new Container();
    node.addChild(bg);
    node.addChild(txt);
    const totalH = h + 8;
    node.position.set(cw / 2, Math.max(2, 60 - totalH));
    node.alpha = 0;
    this.bubbleLayer.addChild(node);
    const hold = holdSeconds ?? 2.8 + Math.min(2.2, text.length * 0.05);
    this.bubble = { node, elapsed: 0, hold };
  }

  /** 每帧更新：伪骨骼 + 爱心粒子 + 特效 + 气泡 */
  update(dt: number): void {
    this.rig.update(dt);
    this.fx.update(dt);
    // 对话气泡：弹出 → 停留 → 淡出
    if (this.bubble) {
      const b = this.bubble;
      b.elapsed += dt;
      const total = b.hold + 0.45;
      if (b.elapsed >= total) {
        b.node.destroy({ children: true });
        this.bubble = null;
      } else {
        const inK = Math.min(1, b.elapsed / 0.18);
        const outK = Math.min(1, Math.max(0, (total - b.elapsed) / 0.3));
        b.node.alpha = Math.min(inK, outK);
        const s = b.elapsed < 0.2 ? 0.82 + 0.24 * (b.elapsed / 0.2) : 1.06 - 0.06 * Math.min(1, (b.elapsed - 0.2) / 0.12);
        b.node.scale.set(s);
      }
    }
    // 爱心粒子：上飘、左右轻摆、淡出
    for (let i = this.hearts.length - 1; i >= 0; i--) {
      const p = this.hearts[i];
      if (!p) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.node.destroy();
        this.hearts.splice(i, 1);
        continue;
      }
      const k = p.life / p.maxLife;
      p.node.x += (p.vx + Math.sin(p.sway + p.life * 6) * 22) * dt;
      p.node.y += p.vy * dt;
      p.vy *= 0.985;
      p.node.alpha = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
      const s = p.baseScale * (0.7 + 0.5 * Math.min(1, k * 3));
      p.node.scale.set(s);
    }
  }
}
