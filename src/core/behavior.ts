// 行为引擎：系统快照 → 条件求值 → Utility 打分（priority + weight）→ 冷却/抢占 → 执行动作
// 状态机：idle（待机）/ busy（非循环动作播放中）/ rest（循环状态，如打盹）

import type { Manifest } from './manifest';
import type { RuleDef, RuleFile } from './rules';
import { parseDuration } from './rules';
import type { MoodDelta, MoodSystem } from './mood';
import type { SkillsSystem } from './skills';
import type { PetRendererApi } from '../render/api';

/** 系统探针快照（由 main.ts 定时采集） */
export interface SystemSnapshot {
  now: Date;
  /** 当天分钟数 0..1439 */
  minutes: number;
  /** 公历 MM-DD */
  dateStr: string;
  /** 农历 MM-DD */
  lunarStr: string;
  idleMinutes: number | null;
  processName: string | null;
  windowTitle: string | null;
  fullscreen: boolean | null;
  onBattery: boolean | null;
  batteryPercent: number | null;
  weather: string | null;
}

export type PetStateName = 'idle' | 'busy' | 'rest';

export interface BehaviorDeps {
  manifest: Manifest;
  renderer: PetRendererApi;
  mood: MoodSystem;
  skills: SkillsSystem;
  moveToAnchor(anchor: string, tweenMs: number): void;
  sayOfflineStory(): void;
  onLog(type: string, detail: string): void;
}

type Rec = Record<string, unknown>;

function isRec(v: unknown): v is Rec {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** 解析比较式：">= 10" / "< 5" / 30 */
function compare(actual: number, raw: unknown): boolean {
  if (isNum(raw)) return actual === raw;
  if (typeof raw !== 'string') return false;
  const m = /^(>=|<=|>|<|==|=)\s*(-?\d+(?:\.\d+)?)$/.exec(raw.trim());
  if (!m) return false;
  const op = m[1];
  const target = Number(m[2]);
  switch (op) {
    case '>=': return actual >= target;
    case '<=': return actual <= target;
    case '>': return actual > target;
    case '<': return actual < target;
    default: return actual === target;
  }
}

/** 解析 "HH:MM" 为分钟数 */
function hhmm(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 24 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

/** 判断当前分钟是否落在时间窗口（支持跨零点，如 22:30-06:00） */
function inTimeWindow(minutes: number, raw: string): boolean {
  const m = /^(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/.exec(raw);
  if (!m) return false;
  const start = hhmm(m[1] ?? '');
  const end = hhmm(m[2] ?? '');
  if (start === null || end === null) return false;
  if (start <= end) return minutes >= start && minutes < end;
  return minutes >= start || minutes < end;
}

export class BehaviorEngine {
  state: PetStateName = 'idle';
  lastRuleId = '';
  private rules: RuleDef[] = [];
  private intents: Record<string, { interrupt: 'soft' | 'hard' }> = {};
  private cooldownUntil = new Map<string, number>();
  private eventTimes = new Map<string, number[]>();
  private busyUntil = 0;
  private restRule: RuleDef | null = null;
  private allowedPermissions = new Set<string>();
  private snapshot: SystemSnapshot | null = null;
  private readonly deps: BehaviorDeps;

  constructor(deps: BehaviorDeps) {
    this.deps = deps;
  }

  /** 由 manifest.permissions 授权；未声明的权限规则一律不触发 */
  setPermissions(perms: string[]): void {
    this.allowedPermissions = new Set(perms);
  }

  /** 热重载规则：只替换规则表，保留冷却与当前状态 */
  setRules(file: RuleFile): void {
    this.rules = file.rules;
    this.intents = file.intents;
  }

  get ruleCount(): number {
    return this.rules.length;
  }

  /** 规则声明的有效打断级别（intent 表优先于规则自身 interrupt） */
  private interruptOf(rule: RuleDef): 'soft' | 'hard' {
    const fromIntent = rule.intent ? this.intents[rule.intent]?.interrupt : undefined;
    return fromIntent ?? rule.interrupt;
  }

  /** 当前状态是否允许执行这条规则 */
  private canRun(rule: RuleDef, now: number): boolean {
    if (rule.requiresPermission && !this.allowedPermissions.has(rule.requiresPermission)) return false;
    if ((this.cooldownUntil.get(rule.id) ?? 0) > now) return false;
    if (this.state === 'idle') return true;
    if (this.state === 'busy' && now >= this.busyUntil) return true;
    // rest 或 busy 中：只有 hard 可以抢占
    return this.interruptOf(rule) === 'hard';
  }

  /** 求值条件节点 */
  evalCondition(node: unknown, snap: SystemSnapshot): boolean {
    if (!isRec(node)) return false;
    if ('all' in node) {
      const list = node['all'];
      return Array.isArray(list) && list.every((n) => this.evalCondition(n, snap));
    }
    if ('any' in node) {
      const list = node['any'];
      return Array.isArray(list) && list.some((n) => this.evalCondition(n, snap));
    }
    if ('not' in node) return !this.evalCondition(node['not'], snap);

    for (const [key, val] of Object.entries(node)) {
      if (!this.evalAtom(key, val, snap)) return false;
    }
    return true;
  }

  private evalAtom(key: string, val: unknown, snap: SystemSnapshot): boolean {
    const mood = this.deps.mood;
    if (key === 'time') return typeof val === 'string' && inTimeWindow(snap.minutes, val);
    if (key === 'date') {
      const list = Array.isArray(val) ? val : [val];
      return list.some((v) => v === snap.dateStr);
    }
    if (key === 'lunar') {
      const list = Array.isArray(val) ? val : [val];
      return list.some((v) => v === snap.lunarStr);
    }
    if (key === 'weather') {
      if (snap.weather === null) return false;
      const list = Array.isArray(val) ? val : [val];
      return list.some((v) => v === snap.weather || v === 'rain_or_thunder' && (snap.weather === 'rain' || snap.weather === 'thunder'));
    }
    if (key === 'user.idle_minutes') return snap.idleMinutes !== null && compare(snap.idleMinutes, val);
    if (key === 'window.process_in') {
      if (!snap.processName) return false;
      const list = Array.isArray(val) ? val : [val];
      const cur = snap.processName.toLowerCase();
      return list.some((v) => typeof v === 'string' && v.toLowerCase() === cur);
    }
    if (key === 'window.title_regex') {
      if (!snap.windowTitle || typeof val !== 'string') return false;
      try {
        return new RegExp(val, 'i').test(snap.windowTitle);
      } catch {
        return false;
      }
    }
    if (key === 'pet.state') {
      const list = Array.isArray(val) ? val : [val];
      return list.some((v) => v === this.state);
    }
    if (key === 'pet.affinity') return compare(mood.affinity, val);
    if (key.startsWith('pet.mood.')) {
      const name = key.slice('pet.mood.'.length) as keyof typeof mood.mood;
      const cur = mood.mood[name];
      return typeof cur === 'number' && compare(cur, val);
    }
    if (key === 'system.on_battery') return snap.onBattery !== null && snap.onBattery === val;
    if (key === 'system.fullscreen') return snap.fullscreen !== null && snap.fullscreen === val;
    if (key === 'random.roll') return isNum(val) && Math.random() < val;
    return false;
  }

  /** 每个 tick（约 1 秒）调用一次：先维护状态，再挑选可执行规则 */
  tick(snap: SystemSnapshot): void {
    this.snapshot = snap;
    const now = Date.now();

    // busy 播放完回到 idle
    if (this.state === 'busy' && now >= this.busyUntil) {
      this.state = 'idle';
    }

    // rest 状态：条件不再满足就自动醒来
    if (this.state === 'rest' && this.restRule) {
      const rule = this.restRule;
      const still = rule.when ? this.evalCondition(rule.when, snap) : false;
      if (!still) this.exitRest();
    }

    // 候选规则：条件型（非事件驱动）
    const candidates = this.rules.filter((r) => r.when !== undefined && r.on === undefined);
    const eligible: { rule: RuleDef; score: number }[] = [];
    for (const rule of candidates) {
      if (rule.id === this.restRule?.id) continue;
      if (!this.canRun(rule, now)) continue;
      if (!this.evalCondition(rule.when, snap)) continue;
      // Utility 打分：priority 优先，weight 加权并带一点随机扰动
      const score = rule.priority * 10 + rule.weight * (0.9 + Math.random() * 0.2);
      eligible.push({ rule, score });
    }
    eligible.sort((a, b) => b.score - a.score);
    for (const { rule } of eligible) {
      if (rule.chance < 1 && Math.random() > rule.chance) continue;
      this.execute(rule, snap, now);
      break;
    }
  }

  /** 交互/技能事件：驱动 on: { event, count, within } 规则 */
  onEvent(eventName: string, snap?: SystemSnapshot): void {
    const now = Date.now();
    const list = this.eventTimes.get(eventName) ?? [];
    list.push(now);
    // 只保留最近 5 分钟
    while (list.length > 0 && now - (list[0] ?? 0) > 300000) list.shift();
    this.eventTimes.set(eventName, list);

    const curSnap = snap ?? this.snapshot;
    if (!curSnap) return;

    const candidates: { rule: RuleDef; score: number }[] = [];
    for (const rule of this.rules) {
      if (!rule.on || rule.on.event !== eventName) continue;
      const times = list.filter((t) => now - t <= (rule.on?.withinMs ?? 60000));
      if (times.length < (rule.on.count ?? 1)) continue;
      if (!this.canRun(rule, now)) continue;
      candidates.push({ rule, score: rule.priority * 10 + rule.weight });
    }
    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    if (best) {
      // 触发后清空该事件计数，避免同一次连点重复触发
      this.eventTimes.set(eventName, []);
      this.execute(best.rule, curSnap, now);
    }
  }

  /** 用户交互唤醒：从 rest 状态醒来 */
  wake(): void {
    if (this.state === 'rest') this.exitRest();
  }

  /** 技能/外部动作占用了宠物一段时间（期间 soft 规则不抢占） */
  notifyExternalCast(durationMs: number): void {
    if (this.state === 'rest') this.exitRest(false);
    this.state = 'busy';
    this.busyUntil = Date.now() + Math.max(600, durationMs);
    this.restRule = null;
  }

  /** 是否允许自动释放大招（待机或忙完） */
  canAutoCast(): boolean {
    const now = Date.now();
    return this.state === 'idle' || (this.state === 'busy' && now >= this.busyUntil);
  }

  private exitRest(playIdle = true): void {
    this.restRule = null;
    if (this.state === 'rest') this.state = 'idle';
    if (playIdle) {
      this.deps.renderer.setDefaultFxVisible(true);
      this.deps.renderer.playAnimation('idle');
    }
  }

  /** 执行一条规则的全部动作并更新状态机 */
  private execute(rule: RuleDef, snap: SystemSnapshot, now: number): void {
    const wasRest = this.state === 'rest';
    if (wasRest) this.exitRest(false);
    this.lastRuleId = rule.id;
    this.cooldownUntil.set(rule.id, now + rule.cooldownMs);

    let loopAnim = false;
    for (const action of rule.do) {
      if ('anim' in action) {
        const name = String(action.anim);
        this.deps.renderer.setDefaultFxVisible(true);
        this.deps.renderer.playAnimation(name);
        if (this.deps.manifest.animations[name]?.loop === true) loopAnim = true;
      } else if ('morph' in action && isRec(action['morph'])) {
        for (const [k, v] of Object.entries(action['morph'])) {
          if (typeof v === 'number' || typeof v === 'string') this.deps.renderer.setMorph(k, v);
        }
      } else if ('say' in action) {
        this.deps.renderer.say(String(action['say']));
      } else if ('fx' in action) {
        const name = String(action['fx']);
        if (name === 'off' || name === 'none' || name.endsWith('_off')) {
          this.deps.renderer.setDefaultFxVisible(false);
        } else {
          this.deps.renderer.setDefaultFxVisible(true);
          this.deps.renderer.playFx(name);
        }
      } else if ('move' in action && isRec(action['move'])) {
        const anchor = typeof action['move']['anchor'] === 'string' ? action['move']['anchor'] : 'bottom-right';
        const tweenMs = parseDuration(action['move']['tween'] ?? '800ms') ?? 800;
        this.deps.moveToAnchor(anchor, tweenMs);
      } else if ('mood' in action && isRec(action['mood'])) {
        this.deps.mood.applyDelta(action['mood'] as MoodDelta);
      } else if ('skill' in action) {
        this.deps.skills.cast(String(action['skill']), true);
      } else if ('llm.story' in action && action['llm.story'] === true) {
        this.deps.sayOfflineStory();
      } else if ('llm.qa' in action && action['llm.qa'] === true) {
        this.deps.renderer.say('（离线模式）我先把答案记在小本本上，联网后再告诉你。');
      }
    }

    this.deps.mood.addAffinity(1);
    this.deps.onLog('rule', rule.id);

    if (loopAnim) {
      this.state = 'rest';
      this.restRule = rule;
      this.busyUntil = 0;
    } else if (this.state !== 'busy' || now >= this.busyUntil) {
      // 技能动作内部会调用 notifyExternalCast 延长 busy；这里只保证至少有 1.4 秒忙碌期
      this.state = 'busy';
      this.busyUntil = Math.max(this.busyUntil, now + 1400);
      this.restRule = null;
    }
    void snap;
  }
}
