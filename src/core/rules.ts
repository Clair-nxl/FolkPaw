// 行为规则 DSL：YAML 解析 + 校验 + 热重载（加载失败回滚到上一版本）

import { parse } from 'yaml';

/** 单条规则（校验后的强类型结构） */
export interface RuleDef {
  id: string;
  when?: Record<string, unknown>;
  on?: { event: string; count: number; withinMs: number };
  do: Record<string, unknown>[];
  weight: number;
  priority: number;
  cooldownMs: number;
  chance: number;
  interrupt: 'soft' | 'hard';
  requiresPermission?: string;
  intent?: string;
}

export interface RuleFile {
  schema: number;
  petId: string;
  intents: Record<string, { interrupt: 'soft' | 'hard' }>;
  rules: RuleDef[];
}

export type ParseRulesResult = { ok: true; file: RuleFile } | { ok: false; errors: string[] };

type Rec = Record<string, unknown>;

function isRec(v: unknown): v is Rec {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isStr(v: unknown): v is string {
  return typeof v === 'string';
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** 解析时长："30s" / "20m" / "1h" / "1.2s" / "800ms" → 毫秒 */
export function parseDuration(raw: unknown): number | null {
  if (isNum(raw)) return raw * 1000;
  if (!isStr(raw)) return null;
  const m = /^\s*(\d+(?:\.\d+)?)\s*(ms|s|m|h)?\s*$/.exec(raw);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2] ?? 's';
  const mul = unit === 'ms' ? 1 : unit === 's' ? 1000 : unit === 'm' ? 60000 : 3600000;
  return n * mul;
}

const TIME_RE = /^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/;
const DATE_RE = /^\d{2}-\d{2}$/;
const COMP_RE = /^(>=|<=|>|<|==|=)\s*(-?\d+(?:\.\d+)?)$/;
const GESTURE_ACTIONS = new Set(['anim', 'morph', 'say', 'fx', 'move', 'mood', 'skill', 'llm.story', 'llm.qa']);

/** 校验条件节点（all / any / not / 原子条件） */
function validateCondition(node: unknown, errors: string[], path: string): void {
  if (!isRec(node)) {
    errors.push(`${path} 必须是对象`);
    return;
  }
  const keys = Object.keys(node);
  if (keys.length === 0) {
    errors.push(`${path} 不能为空`);
    return;
  }
  if ('all' in node || 'any' in node) {
    const key = 'all' in node ? 'all' : 'any';
    const list = node[key];
    if (!Array.isArray(list) || list.length === 0) {
      errors.push(`${path}.${key} 必须是非空数组`);
      return;
    }
    list.forEach((item, i) => validateCondition(item, errors, `${path}.${key}[${i}]`));
    return;
  }
  if ('not' in node) {
    validateCondition(node['not'], errors, `${path}.not`);
    return;
  }
  // 原子条件：同一个对象里多个键按“与”处理
  for (const [key, val] of Object.entries(node)) {
    if (key === 'time') {
      const ok = isStr(val) && TIME_RE.test(val);
      if (!ok) errors.push(`${path}.time 必须是 "HH:MM-HH:MM"`);
    } else if (key === 'date' || key === 'lunar') {
      const ok = isStr(val) ? DATE_RE.test(val) : Array.isArray(val) && val.every((v) => isStr(v) && DATE_RE.test(v));
      if (!ok) errors.push(`${path}.${key} 必须是 "MM-DD" 或数组`);
    } else if (key === 'weather') {
      const ok = isStr(val) || (Array.isArray(val) && val.every(isStr));
      if (!ok) errors.push(`${path}.weather 必须是字符串或字符串数组`);
    } else if (key === 'user.idle_minutes' || key === 'pet.affinity' || key.startsWith('pet.mood.')) {
      const ok = isNum(val) || (isStr(val) && COMP_RE.test(val));
      if (!ok) errors.push(`${path}.${key} 必须是数字或 ">= 10" 这样的比较式`);
    } else if (key === 'window.process_in') {
      const ok = isStr(val) || (Array.isArray(val) && val.every(isStr));
      if (!ok) errors.push(`${path}.window.process_in 必须是字符串或字符串数组`);
    } else if (key === 'window.title_regex') {
      if (!isStr(val)) {
        errors.push(`${path}.window.title_regex 必须是字符串`);
      } else {
        try {
          new RegExp(val, 'i');
        } catch {
          errors.push(`${path}.window.title_regex 不是合法正则: ${val}`);
        }
      }
    } else if (key === 'pet.state') {
      const ok = isStr(val) || (Array.isArray(val) && val.every(isStr));
      if (!ok) errors.push(`${path}.pet.state 必须是字符串或字符串数组`);
    } else if (key === 'system.on_battery' || key === 'system.fullscreen') {
      if (typeof val !== 'boolean') errors.push(`${path}.${key} 必须是布尔值`);
    } else if (key === 'random.roll') {
      if (!isNum(val) || val < 0 || val > 1) errors.push(`${path}.random.roll 必须是 0..1 的数字`);
    } else {
      errors.push(`${path} 含未知条件: ${key}`);
    }
  }
}

/** 校验动作列表 */
function validateActions(actions: unknown, errors: string[], path: string): void {
  if (!Array.isArray(actions) || actions.length === 0) {
    errors.push(`${path} 必须是非空数组`);
    return;
  }
  actions.forEach((act, i) => {
    if (!isRec(act)) {
      errors.push(`${path}[${i}] 必须是对象`);
      return;
    }
    for (const [key, val] of Object.entries(act)) {
      if (!GESTURE_ACTIONS.has(key)) {
        errors.push(`${path}[${i}] 含未知动作: ${key}`);
        continue;
      }
      if (key === 'anim' || key === 'say' || key === 'fx' || key === 'skill') {
        if (!isStr(val)) errors.push(`${path}[${i}].${key} 必须是字符串`);
      } else if (key === 'morph' || key === 'mood') {
        if (!isRec(val)) errors.push(`${path}[${i}].${key} 必须是对象`);
      } else if (key === 'move') {
        if (!isRec(val)) errors.push(`${path}[${i}].move 必须是对象`);
      } else if (key.startsWith('llm.')) {
        if (typeof val !== 'boolean') errors.push(`${path}[${i}].${key} 必须是布尔值`);
      }
    }
  });
}

/** 解析并校验一份 rules.yaml 文本 */
export function parseRules(text: string): ParseRulesResult {
  const errors: string[] = [];
  let raw: unknown;
  try {
    raw = parse(text);
  } catch (err) {
    return { ok: false, errors: [`YAML 解析失败: ${err instanceof Error ? err.message : String(err)}`] };
  }
  if (!isRec(raw)) return { ok: false, errors: ['rules 顶层必须是对象'] };

  const schema = raw['schema'];
  if (schema !== 1) errors.push('schema 只支持 1');
  const petId = raw['petId'];
  if (!isStr(petId)) errors.push('petId 必须是字符串');

  // intents
  const intents: Record<string, { interrupt: 'soft' | 'hard' }> = {};
  if (raw['intents'] !== undefined) {
    if (!isRec(raw['intents'])) {
      errors.push('intents 必须是对象');
    } else {
      for (const [name, def] of Object.entries(raw['intents'])) {
        if (!isRec(def) || (def['interrupt'] !== 'soft' && def['interrupt'] !== 'hard')) {
          errors.push(`intents.${name}.interrupt 只能是 soft / hard`);
          continue;
        }
        intents[name] = { interrupt: def['interrupt'] };
      }
    }
  }

  // rules
  const rules: RuleDef[] = [];
  const rawRules = raw['rules'];
  if (!Array.isArray(rawRules)) {
    errors.push('rules 必须是数组');
  } else {
    const seen = new Set<string>();
    rawRules.forEach((r, i) => {
      const p = `rules[${i}]`;
      if (!isRec(r)) {
        errors.push(`${p} 必须是对象`);
        return;
      }
      const id = r['id'];
      if (!isStr(id) || id.length === 0) {
        errors.push(`${p} 缺少 id`);
        return;
      }
      if (seen.has(id)) {
        errors.push(`${p}.id 重复: ${id}`);
        return;
      }
      seen.add(id);

      if (r['when'] !== undefined) validateCondition(r['when'], errors, `${p}.when`);
      let on: RuleDef['on'];
      if (r['on'] !== undefined) {
        const o = r['on'];
        if (!isRec(o) || !isStr(o['event'])) {
          errors.push(`${p}.on 需要 event 字段`);
        } else {
          const count = o['count'] ?? 1;
          const withinMs = parseDuration(o['within'] ?? '60s');
          if (!isNum(count) || count < 1) errors.push(`${p}.on.count 必须是正整数`);
          if (withinMs === null || withinMs <= 0) errors.push(`${p}.on.within 时长非法`);
          on = {
            event: o['event'],
            count: isNum(count) ? Math.floor(count) : 1,
            withinMs: withinMs ?? 60000,
          };
        }
      }
      if (r['when'] === undefined && on === undefined) {
        errors.push(`${p} 至少需要 when 或 on`);
      }
      validateActions(r['do'], errors, `${p}.do`);

      const weight = r['weight'] ?? 0.5;
      if (!isNum(weight) || weight < 0) errors.push(`${p}.weight 必须是非负数`);
      const priority = r['priority'] ?? 0;
      if (!isNum(priority)) errors.push(`${p}.priority 必须是数字`);
      const cooldownMs = parseDuration(r['cooldown'] ?? '0s');
      if (cooldownMs === null || cooldownMs < 0) errors.push(`${p}.cooldown 时长非法`);
      const chance = r['chance'] ?? 1;
      if (!isNum(chance) || chance < 0 || chance > 1) errors.push(`${p}.chance 必须在 0..1 之间`);
      const interruptRaw = r['interrupt'] ?? 'soft';
      if (interruptRaw !== 'soft' && interruptRaw !== 'hard') errors.push(`${p}.interrupt 只能是 soft / hard`);
      if (r['requiresPermission'] !== undefined && !isStr(r['requiresPermission'])) {
        errors.push(`${p}.requiresPermission 必须是字符串`);
      }

      if (errors.length === 0) {
        const def: RuleDef = {
          id,
          do: r['do'] as Record<string, unknown>[],
          weight: weight as number,
          priority: priority as number,
          cooldownMs: cooldownMs ?? 0,
          chance: chance as number,
          interrupt: interruptRaw === 'hard' ? 'hard' : 'soft',
        };
        if (r['when'] !== undefined) def.when = r['when'] as Record<string, unknown>;
        if (on) def.on = on;
        if (isStr(r['requiresPermission'])) def.requiresPermission = r['requiresPermission'];
        if (isStr(r['intent'])) def.intent = r['intent'];
        rules.push(def);
      }
    });
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, file: { schema: 1, petId: petId as string, intents, rules } };
}

/** 规则热重载器：轮询规则文件，校验通过才替换，失败保留上一版并上报错误 */
export class RulesLoader {
  private lastText = '';
  private timer: number | null = null;
  private current: RuleFile | null = null;
  private readonly baseUrl: string;
  private readonly file: string;
  private readonly onLoad: (file: RuleFile) => void;
  private readonly onError: (errors: string[]) => void;

  constructor(
    baseUrl: string,
    file: string,
    onLoad: (file: RuleFile) => void,
    onError: (errors: string[]) => void,
  ) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.file = file;
    this.onLoad = onLoad;
    this.onError = onError;
  }

  get rules(): RuleFile | null {
    return this.current;
  }

  async start(): Promise<void> {
    await this.poll();
    this.timer = window.setInterval(() => void this.poll(), 1500);
  }

  stop(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** 立刻拉取一次规则文件 */
  async poll(): Promise<void> {
    const url = `${this.baseUrl}/${this.file}`;
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (text === this.lastText) return;
      const parsed = parseRules(text);
      if (!parsed.ok) {
        // 校验失败：回滚，保留上一版规则
        this.onError(parsed.errors);
        return;
      }
      this.lastText = text;
      this.current = parsed.file;
      this.onLoad(parsed.file);
    } catch (err) {
      this.onError([`规则文件加载失败: ${err instanceof Error ? err.message : String(err)}`]);
    }
  }
}
