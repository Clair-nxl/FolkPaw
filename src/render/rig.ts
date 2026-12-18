// 自研"参数化伪骨骼"：
// - 图层变换节点（平移 / 旋转 / 缩放 / 透明度）
// - 关键帧轨道（smoothstep 缓动）
// - 程序化呼吸（正弦，不依赖手绘帧）
// - 落地挤压弹簧 + 飞行倾斜（物理互动反馈）
// 不依赖 Live2D Cubism / Spine 运行时。

import type { Container } from 'pixi.js';

/** 单个关键帧：所有字段都可省略，省略时取默认值（位移 0、旋转 0、缩放 1、透明度 1） */
export interface Keyframe {
  t: number;
  x?: number;
  y?: number;
  r?: number;
  sx?: number;
  sy?: number;
  alpha?: number;
}

/** 一条轨道：作用在 'root' 或某个槽位名上；pivot 可选，默认用节点基准枢轴 */
export interface Track {
  target: string;
  pivot?: [number, number];
  keys: Keyframe[];
}

/** 程序化呼吸参数 */
export interface BreathSpec {
  type: 'breath';
  period: number;
  scaleY?: number;
  scaleX?: number;
  y?: number;
}

/** 动画文件（anim/*.json）结构 */
export interface AnimationFile {
  name: string;
  duration: number;
  loop: boolean;
  procedural?: BreathSpec;
  tracks?: Track[];
  /** 播放期间覆盖的 morph 参数；缺省则使用 manifest 默认值 */
  morphs?: Record<string, number | string>;
}

/** Rig 与渲染器之间的宿主接口 */
export interface RigHost {
  /** 按名字取节点：'root' 或槽位名 */
  getNode(target: string): Container | undefined;
  /** 遍历所有可变换节点（每帧重置用） */
  forEachNode(visit: (target: string, node: Container) => void): void;
  /** 节点的基准枢轴：root 是画布锚点，槽位默认 (0,0) */
  basePivot(target: string): [number, number];
  /** 应用动画自带的 morph 覆盖（null 表示全部恢复默认） */
  applyMorphs(morphs: Record<string, number | string> | null): void;
}

/** 某一时刻采样出的变换量 */
interface Sample {
  x: number;
  y: number;
  r: number;
  sx: number;
  sy: number;
  alpha: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** 对一条轨道的关键帧做时间采样（smoothstep 缓动） */
function sampleTrack(keys: Keyframe[], time: number): Sample {
  const base: Sample = { x: 0, y: 0, r: 0, sx: 1, sy: 1, alpha: 1 };
  const first = keys[0];
  if (!first) return base;
  const last = keys[keys.length - 1] ?? first;

  const toSample = (k: Keyframe): Sample => ({
    x: k.x ?? 0,
    y: k.y ?? 0,
    r: k.r ?? 0,
    sx: k.sx ?? 1,
    sy: k.sy ?? 1,
    alpha: k.alpha ?? 1,
  });

  // 时间在首帧之前 / 末帧之后：直接取端点
  if (time <= first.t) return toSample(first);
  if (time >= last.t) return toSample(last);

  // 找到 time 落在的区间并插值
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (!a || !b) continue;
    if (time >= a.t && time <= b.t) {
      const span = b.t - a.t;
      const raw = span > 1e-6 ? (time - a.t) / span : 1;
      // smoothstep 缓动：两端速度为 0，动作更柔和
      const k = raw * raw * (3 - 2 * raw);
      return {
        x: lerp(a.x ?? 0, b.x ?? 0, k),
        y: lerp(a.y ?? 0, b.y ?? 0, k),
        r: lerp(a.r ?? 0, b.r ?? 0, k),
        sx: lerp(a.sx ?? 1, b.sx ?? 1, k),
        sy: lerp(a.sy ?? 1, b.sy ?? 1, k),
        alpha: lerp(a.alpha ?? 1, b.alpha ?? 1, k),
      };
    }
  }
  return base;
}

export class Rig {
  private readonly host: RigHost;
  private anim: AnimationFile | null = null;
  private animName = '';
  private elapsed = 0;
  private completion: ((name: string) => void) | null = null;

  // 落地挤压弹簧：squash > 0 表示被压扁
  private squash = 0;
  private squashVel = 0;
  // 飞行倾斜（弧度）与平滑跟随目标
  private tilt = 0;
  private tiltTarget = 0;

  constructor(host: RigHost) {
    this.host = host;
  }

  /** 当前动画名 */
  get currentName(): string {
    return this.animName;
  }

  /** 播放一个动画；completion 在非循环动画播完时回调 */
  play(name: string, anim: AnimationFile, completion?: (name: string) => void): void {
    this.anim = anim;
    this.animName = name;
    this.elapsed = 0;
    this.completion = completion ?? null;
    // 应用动画自带的 morph 覆盖
    this.host.applyMorphs(anim.morphs ?? null);
  }

  /** 落地冲击：给挤压弹簧一个初始压缩量（strength 约 0.15–1.3） */
  impulse(strength: number): void {
    this.squash = Math.min(1.2, Math.max(this.squash, strength * 0.5));
    this.squashVel = 0;
  }

  /** 设置飞行倾斜目标（弧度）；0 表示回正 */
  setTiltTarget(rad: number): void {
    this.tiltTarget = rad;
  }

  /** 每帧更新（dt 单位：秒） */
  update(dt: number): void {
    // 1) 挤压弹簧：欠阻尼回 0，产生"压缩 → 过冲拉伸 → 回弹"的 Q 弹感
    const sk = 260;
    const sc = 18;
    this.squashVel += (-sk * this.squash - sc * this.squashVel) * dt;
    this.squash += this.squashVel * dt;
    if (Math.abs(this.squash) < 0.0005 && Math.abs(this.squashVel) < 0.0005) {
      this.squash = 0;
      this.squashVel = 0;
    }
    // 2) 倾斜平滑跟随
    this.tilt += (this.tiltTarget - this.tilt) * Math.min(1, dt * 9);

    const anim = this.anim;
    if (!anim) return;

    // 3) 时间推进与结束判定
    this.elapsed += dt;
    let time = this.elapsed;
    let finished = false;
    if (anim.loop) {
      if (anim.duration > 0) time = time % anim.duration;
    } else if (time >= anim.duration) {
      time = anim.duration;
      finished = true;
    }

    // 4) 所有节点先重置到基准变换，避免上一个动画的残留
    this.host.forEachNode((target, node) => {
      const base = this.host.basePivot(target);
      node.pivot.set(base[0], base[1]);
      node.position.set(base[0], base[1]);
      node.rotation = 0;
      node.scale.set(1, 1);
      node.alpha = 1;
    });

    // 5) 应用关键帧轨道
    for (const track of anim.tracks ?? []) {
      const node = this.host.getNode(track.target);
      if (!node) continue;
      const s = sampleTrack(track.keys, time);
      const base = this.host.basePivot(track.target);
      const px = track.pivot ? track.pivot[0] : base[0];
      const py = track.pivot ? track.pivot[1] : base[1];
      node.pivot.set(px, py);
      node.position.set(px + s.x, py + s.y);
      node.rotation = s.r;
      node.scale.set(s.sx, s.sy);
      node.alpha = s.alpha;
    }

    // 6) 程序化呼吸 + 挤压 + 倾斜（统一作用在 root 上）
    const root = this.host.getNode('root');
    if (root) {
      const breath = anim.procedural;
      if (breath && breath.type === 'breath') {
        const period = breath.period > 0 ? breath.period : 2.8;
        const phase = Math.sin((this.elapsed / period) * Math.PI * 2);
        root.scale.x *= 1 + (breath.scaleX ?? 0) * phase;
        root.scale.y *= 1 + (breath.scaleY ?? 0) * phase;
        root.position.y += (breath.y ?? 0) * phase;
      }
      // 落地挤压：水平变宽、竖直压扁
      root.scale.x *= 1 + this.squash * 0.42;
      root.scale.y *= 1 - this.squash * 0.5;
      // 飞行倾斜
      root.rotation += this.tilt;
    }

    // 7) 非循环动画结束：先清空回调再触发，防止重复调用
    if (finished) {
      const cb = this.completion;
      this.completion = null;
      if (cb) cb(this.animName);
    }
  }
}
