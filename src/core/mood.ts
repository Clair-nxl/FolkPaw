// 情绪向量 / 亲密度 / 事件日志：
// - 情绪：joy / anger / sad / fear / calm，0..1，随时间缓慢回落
// - 亲密度：0..100，互动与触发规则会缓慢增长
// - 日志：追加式记录，存 localStorage（纯本地，不联网）

export interface MoodState {
  joy: number;
  anger: number;
  sad: number;
  fear: number;
  calm: number;
}

export type MoodDelta = Record<string, number | string>;

export interface LogEntry {
  t: number;
  type: string;
  detail: string;
}

const MOOD_KEYS: (keyof MoodState)[] = ['joy', 'anger', 'sad', 'fear', 'calm'];
const MOOD_BASE: MoodState = { joy: 0.35, anger: 0, sad: 0, fear: 0, calm: 0.5 };
const MAX_LOG = 200;

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/** 解析情绪增量："+0.4" / "-0.1" / 0.2 都支持 */
function parseDelta(raw: number | string): number {
  if (typeof raw === 'number') return raw;
  const n = Number(raw.trim());
  return Number.isFinite(n) ? n : 0;
}

export class MoodSystem {
  readonly petId: string;
  mood: MoodState = { ...MOOD_BASE };
  affinity = 20;
  private saveTimer: number | null = null;

  constructor(petId: string) {
    this.petId = petId;
    this.load();
  }

  private storageKey(): string {
    return `folkpaw:state:${this.petId}`;
  }

  /** 从本地读取上次的情绪与亲密度（损坏时安全回退默认值） */
  private load(): void {
    try {
      const raw = localStorage.getItem(this.storageKey());
      if (!raw) return;
      const obj: unknown = JSON.parse(raw);
      if (typeof obj !== 'object' || obj === null) return;
      const rec = obj as Record<string, unknown>;
      const m = rec['mood'];
      if (typeof m === 'object' && m !== null) {
        for (const k of MOOD_KEYS) {
          const v = (m as Record<string, unknown>)[k];
          if (typeof v === 'number' && Number.isFinite(v)) this.mood[k] = clamp01(v);
        }
      }
      const a = rec['affinity'];
      if (typeof a === 'number' && Number.isFinite(a)) this.affinity = Math.min(100, Math.max(0, a));
    } catch (err) {
      console.warn('[FolkPaw] 读取本地情绪状态失败，使用默认值:', err);
    }
  }

  /** 延迟写入本地存储，避免高频触发 */
  private scheduleSave(): void {
    if (this.saveTimer !== null) return;
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      try {
        localStorage.setItem(
          this.storageKey(),
          JSON.stringify({ mood: this.mood, affinity: this.affinity }),
        );
      } catch (err) {
        console.warn('[FolkPaw] 保存本地情绪状态失败:', err);
      }
    }, 800);
  }

  /** 应用情绪变化，如 { anger: "+0.4", joy: -0.1 } */
  applyDelta(delta: MoodDelta): void {
    for (const [key, raw] of Object.entries(delta)) {
      if (!(MOOD_KEYS as string[]).includes(key)) continue;
      const k = key as keyof MoodState;
      this.mood[k] = clamp01(this.mood[k] + parseDelta(raw));
    }
    this.scheduleSave();
  }

  /** 增加亲密度（0..100） */
  addAffinity(delta: number): void {
    this.affinity = Math.min(100, Math.max(0, this.affinity + delta));
    this.scheduleSave();
  }

  /** 每帧衰减：情绪慢慢回到基线，避免一直处于暴怒/狂喜 */
  tick(dt: number): void {
    const rate = 0.012 * dt;
    for (const k of MOOD_KEYS) {
      const target = MOOD_BASE[k];
      const cur = this.mood[k];
      if (Math.abs(cur - target) <= rate) this.mood[k] = target;
      else this.mood[k] = cur + Math.sign(target - cur) * rate;
    }
  }

  /** 追加一条本地事件日志（最多保留 200 条） */
  log(type: string, detail: string): void {
    try {
      const key = `folkpaw:events:${this.petId}`;
      const raw = localStorage.getItem(key);
      const list: LogEntry[] = [];
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (typeof item === 'object' && item !== null) {
              const r = item as Record<string, unknown>;
              if (typeof r['t'] === 'number' && typeof r['type'] === 'string' && typeof r['detail'] === 'string') {
                list.push({ t: r['t'], type: r['type'], detail: r['detail'] });
              }
            }
          }
        }
      }
      list.push({ t: Date.now(), type, detail });
      while (list.length > MAX_LOG) list.shift();
      localStorage.setItem(key, JSON.stringify(list));
    } catch (err) {
      console.warn('[FolkPaw] 写入事件日志失败:', err);
    }
  }
}
