// 技能系统：能量回复、手势触发（双击/长按）、能量满自动大招、冷却、台词、特效与情绪
// 技能数据全部来自 manifest.skills / manifest.energy，新增角色只写 JSON 即可。

import type { Manifest, SkillDef, SkillGesture, StyleMode } from './manifest';
import type { MoodDelta, MoodSystem } from './mood';
import type { PetRendererApi } from '../render/api';

export type GestureName = Exclude<SkillGesture, 'energy_full'>;

export class SkillsSystem {
  readonly petId: string;
  /** 当前风格与分级（由 main.ts 同步） */
  styleMode: StyleMode = 'folklore_dark';
  goreLevel: 0 | 1 | 2 = 1;

  private readonly manifest: Manifest;
  private readonly renderer: PetRendererApi;
  private readonly mood: MoodSystem;
  private readonly onCast: (skill: SkillDef, durationMs: number) => void;
  private readonly onLog: (type: string, detail: string) => void;
  private energy: number;
  private cooldowns = new Map<string, number>();
  private lastSave = 0;

  constructor(
    manifest: Manifest,
    renderer: PetRendererApi,
    mood: MoodSystem,
    onCast: (skill: SkillDef, durationMs: number) => void,
    onLog: (type: string, detail: string) => void,
  ) {
    this.manifest = manifest;
    this.renderer = renderer;
    this.mood = mood;
    this.onCast = onCast;
    this.onLog = onLog;
    this.petId = manifest.id;
    this.energy = manifest.energy?.initial ?? (manifest.energy?.max ?? 100) * 0.4;
    this.loadEnergy();
  }

  get max(): number {
    return this.manifest.energy?.max ?? 100;
  }

  getEnergy(): number {
    return this.energy;
  }

  get skills(): SkillDef[] {
    return this.manifest.skills ?? [];
  }

  private loadEnergy(): void {
    try {
      const raw = localStorage.getItem(`folkpaw:energy:${this.petId}`);
      if (raw === null) return;
      const n = Number(raw);
      if (Number.isFinite(n)) this.energy = Math.min(this.max, Math.max(0, n));
    } catch {
      // 读取失败就用默认值
    }
  }

  private saveEnergy(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastSave < 2000) return;
    this.lastSave = now;
    try {
      localStorage.setItem(`folkpaw:energy:${this.petId}`, String(Math.round(this.energy)));
    } catch {
      // 写不进去也不影响运行
    }
  }

  /** 每帧回复能量 */
  update(dt: number): void {
    const regen = this.manifest.energy?.regenPerMinute ?? 0;
    if (regen > 0 && this.energy < this.max) {
      this.energy = Math.min(this.max, this.energy + (regen / 60) * dt);
    }
    this.saveEnergy();
  }

  /** 按手势找技能（双击 = 主动，长按 = 第二主动） */
  private skillByGesture(gesture: SkillGesture): SkillDef | undefined {
    return this.skills.find((s) => s.gesture === gesture);
  }

  /** 交互手势触发技能，返回是否成功施放 */
  tryGesture(gesture: GestureName): boolean {
    const skill = this.skillByGesture(gesture);
    if (!skill) return false;
    return this.cast(skill.id, false);
  }

  /** 能量蓄满且冷却就绪的大招（由 main 每帧检查后调用 cast） */
  getReadyAutoSkill(): SkillDef | null {
    const skill = this.skillByGesture('energy_full');
    if (!skill) return null;
    if (this.energy < skill.cost) return null;
    if ((this.cooldowns.get(skill.id) ?? 0) > Date.now()) return null;
    return skill;
  }

  /** 根据风格/分级选择特效名：恐怖猎奇 + gore_level=2 才使用 goreFx */
  private pickFx(skill: SkillDef): string | undefined {
    if (skill.goreFx && this.goreLevel >= 2 && this.styleMode === 'gothic_gore') return skill.goreFx;
    return skill.fx;
  }

  /** 根据分级选择台词：防吓模式（gore_level=0）优先温和台词 */
  private pickSay(skill: SkillDef): string | undefined {
    const pool = this.goreLevel === 0 && skill.gentleSay && skill.gentleSay.length > 0 ? skill.gentleSay : skill.say;
    if (!pool || pool.length === 0) return undefined;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /**
   * 施放技能。
   * @param skillId 技能 id
   * @param free 规则触发时为 true：不消耗能量，但依然受冷却约束
   */
  cast(skillId: string, free: boolean): boolean {
    const skill = this.skills.find((s) => s.id === skillId);
    if (!skill) return false;
    const now = Date.now();
    const cdUntil = this.cooldowns.get(skill.id) ?? 0;
    if (cdUntil > now) {
      if (!free) this.renderer.say(`让我缓一缓，${Math.ceil((cdUntil - now) / 1000)} 秒后再来。`);
      return false;
    }
    if (!free && this.energy < skill.cost) {
      this.renderer.say('能量还不够，再等等我……');
      return false;
    }
    if (!free) this.energy = Math.max(0, this.energy - skill.cost);
    this.cooldowns.set(skill.id, now + skill.cooldown * 1000);

    // 执行：动画 → 特效 → 台词 → 情绪
    this.renderer.setDefaultFxVisible(true);
    this.renderer.playAnimation(skill.animation ?? 'skill');
    const fx = this.pickFx(skill);
    const durationMs = (skill.duration ?? 2.2) * 1000;
    if (fx) this.renderer.playFx(fx, durationMs);
    const line = this.pickSay(skill);
    if (line) this.renderer.say(line);
    if (skill.mood) this.mood.applyDelta(skill.mood as MoodDelta);

    this.saveEnergy(true);
    this.onLog('skill', skill.name);
    this.onCast(skill, durationMs);
    return true;
  }
}
