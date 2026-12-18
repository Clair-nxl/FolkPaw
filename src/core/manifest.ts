// manifest.json 的类型定义、校验与加载。
// 校验器手写（不引第三方 schema 库），返回全部错误而不是遇错即抛，方便定位问题。

/** 固定槽位枚举：二创资产能互换的前提 */
export const SLOT_NAMES = ['body', 'face', 'hair', 'hat', 'top', 'bottom', 'prop', 'fx'] as const;
export type SlotName = (typeof SLOT_NAMES)[number];

/** 支持的混合模式 */
export const BLEND_MODES = ['normal', 'screen', 'multiply', 'add', 'overlay'] as const;
export type BlendMode = (typeof BLEND_MODES)[number];

/** 单个槽位定义 */
export interface SlotDef {
  layers: string[];
  z: number;
  optional?: boolean;
  morph?: string[];
  blend?: BlendMode;
}

/** 捏脸参数三类：enum / range / palette */
export type MorphDef =
  | { type: 'enum'; values: Record<string, number> }
  | { type: 'range'; min: number; max: number; default: number }
  | { type: 'palette'; default: string; colors?: string[] };

/** 动画定义（指向动画文件） */
export interface AnimationDef {
  file: string;
  loop: boolean;
  fps?: number;
  next?: string;
}

/** 热点可触发的动作 */
export type HotspotAction = 'pat' | 'pinch' | 'drag';

/** 热点形状：椭圆或矩形 */
export type HotspotDef =
  | { id: string; shape: 'ellipse'; x: number; y: number; rx: number; ry: number; action: HotspotAction }
  | { id: string; shape: 'rect'; x: number; y: number; w: number; h: number; action: HotspotAction };

/** 地区人格设定 */
export interface PersonaDef {
  personality?: string[];
  speechStyle?: string;
  dialect?: string;
  greetings?: Record<string, string[]>;
}

/** LLM 配置（默认关闭） */
export interface LlmDef {
  enabled: boolean;
  personaPrompt?: string;
  storyTags?: string[];
  maxTokens?: number;
  temperature?: number;
  fallbackScripts?: string[];
}

/** 技能触发手势：双击 / 长按 / 能量蓄满自动释放 */
export type SkillGesture = 'double_click' | 'long_press' | 'energy_full';

/** 单个技能定义（manifest.skills[]） */
export interface SkillDef {
  id: string;
  name: string;
  gesture: SkillGesture;
  /** 消耗能量 */
  cost: number;
  /** 冷却秒数 */
  cooldown: number;
  /** 施放时播放的动画（缺省用 skill） */
  animation?: string;
  /** 施放时播放的特效名（对应 src/render/fx.ts） */
  fx?: string;
  /** 特效持续时间（秒） */
  duration?: number;
  /** 随机台词池 */
  say?: string[];
  /** 施放时的情绪变化，如 { joy: "+0.1" } */
  mood?: Record<string, number | string>;
  /** 恐怖分级（gore_level=2 且风格为 gothic_gore）时替换的猎奇特效 */
  goreFx?: string;
  /** 防吓模式（gore_level=0）下优先使用的温和台词 */
  gentleSay?: string[];
  desc?: string;
}

/** 风格/分级变体：folklore_dark / gothic_gore / cute_counter */
export type StyleMode = 'folklore_dark' | 'gothic_gore' | 'cute_counter';
export interface StyleVariantDef {
  label: string;
  /** 画面染色（0xRRGGBB），缺省不染色 */
  tint?: number;
  /** 饱和度系数 1 为原样 */
  saturation?: number;
  /** 亮度系数 1 为原样 */
  brightness?: number;
  /** 该风格下是否允许猎奇血腥特效 */
  goreFx?: boolean;
  desc?: string;
}

/** 能量条配置 */
export interface EnergyDef {
  max: number;
  regenPerMinute: number;
  initial?: number;
}

/** 3D 模型配置（GLB / VRM） */
export interface Model3DDef {
  /** 模型文件相对路径，如 model/robot.glb 或 model/sample.vrm */
  file: string;
  /** vrm 走 three-vrm（人形/表情/视线/弹簧骨骼）；glb 走 GLTFLoader（可带动画片段） */
  format: 'vrm' | 'glb';
  /** 额外缩放倍率（默认按模型高度自动归一化） */
  scale?: number;
  /** 垂直偏移（逻辑像素，正数向下） */
  offsetY?: number;
  /** 绕 Y 轴旋转角度（度） */
  rotationY?: number;
  /** 动画名映射：行为动画名（idle/happy/annoyed/skill/sleep）→ 模型内置片段名 */
  animations?: Record<string, string>;
}

/** Live2D 模型配置（Cubism 4 .model3.json） */
export interface Live2DDef {
  /** model3.json 相对路径 */
  model: string;
  /** 额外缩放倍率（默认自动适配画布高度） */
  scale?: number;
  /** 垂直偏移（逻辑像素，正数向下） */
  offsetY?: number;
  /** 动作组映射：行为动画名 → model3.json 里的 Motions 组名 */
  motions?: Record<string, string>;
  /** 表情映射：行为动画名 → Expressions 名称 */
  expressions?: Record<string, string>;
}

/** 宠物包 manifest 完整结构 */
export interface Manifest {
  schemaVersion: string;
  id: string;
  name: Record<string, string>;
  version: string;
  author?: { name?: string; url?: string };
  license: string;
  minAppVersion?: string;
  region: string;
  tags?: string[];
  summary?: string;
  persona?: PersonaDef;
  canvas: { width: number; height: number; anchor: [number, number]; dpiScale?: boolean };
  slots: Partial<Record<SlotName, SlotDef>>;
  morph?: Record<string, MorphDef>;
  animations: Record<string, AnimationDef>;
  /** 可选：整图姿态精灵（姿态名 → 相对路径）。存在时渲染器走精灵模式，不叠加槽位图层 */
  sprites?: Record<string, string>;
  /** 可选：3D 模型（VRM / GLB）。存在时渲染器走 Three.js 模型模式 */
  model3d?: Model3DDef;
  /** 可选：Live2D Cubism 4 模型。存在时渲染器走 Live2D 模式 */
  live2d?: Live2DDef;
  hotspots: HotspotDef[];
  behaviors?: { file: string };
  llm?: LlmDef;
  /** 可选：能量与技能（没有技能的宠物也能正常运行） */
  energy?: EnergyDef;
  skills?: SkillDef[];
  /** 民俗出处说明（公版来源） */
  folkloreOrigin?: string;
  /** 内容分级提示（给用户看） */
  contentWarning?: string;
  /** 默认恐怖分级：0 温和 / 1 暗黑怪谈 / 2 恐怖猎奇 */
  goreLevel?: 0 | 1 | 2;
  /** 风格/分级变体配置 */
  styleVariants?: Partial<Record<StyleMode, StyleVariantDef>>;
  /** 可换装槽位说明（缺省为 slots 里声明的全部槽位） */
  skinSlots?: string[];
  permissions: string[];
  privacy: { sendsWindowTitle: boolean; sendsUserText: boolean };
}

/** manifest 加载/校验失败时抛出的错误，errors 里是逐条中文说明 */
export class ManifestError extends Error {
  readonly errors: string[];

  constructor(errors: string[]) {
    super(errors.join('；'));
    this.name = 'ManifestError';
    this.errors = errors;
  }
}

// ———————————————— 校验工具 ————————————————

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

function isBool(v: unknown): v is boolean {
  return typeof v === 'boolean';
}

function isStrArr(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === 'string');
}

/** 资源相对路径安全检查：禁止绝对路径、盘符、反斜杠、.. 穿越 */
function isSafeRelPath(p: string): boolean {
  if (p.length === 0) return false;
  if (p.startsWith('/') || p.startsWith('\\')) return false;
  if (/^[a-zA-Z]:/.test(p)) return false;
  if (p.includes('\\')) return false;
  return p.split('/').every((seg) => seg !== '' && seg !== '.' && seg !== '..');
}

function isSlotName(v: string): v is SlotName {
  return (SLOT_NAMES as readonly string[]).includes(v);
}

function isBlendMode(v: string): v is BlendMode {
  return (BLEND_MODES as readonly string[]).includes(v);
}

function isHotspotAction(v: unknown): v is HotspotAction {
  return v === 'pat' || v === 'pinch' || v === 'drag';
}

// ———————————————— 校验主函数 ————————————————

export type ParseResult =
  | { ok: true; manifest: Manifest }
  | { ok: false; errors: string[] };

/** 校验一份未知的 JSON 数据是否是合法 manifest */
export function parseManifest(raw: unknown): ParseResult {
  const errors: string[] = [];
  if (!isRec(raw)) {
    return { ok: false, errors: ['manifest 顶层必须是 JSON 对象'] };
  }

  // schemaVersion：只接受 1.x
  const schemaVersion = raw['schemaVersion'];
  if (!isStr(schemaVersion)) {
    errors.push('schemaVersion 必须是字符串');
  } else if (!schemaVersion.startsWith('1.')) {
    errors.push(`schemaVersion 主版本不受支持: ${schemaVersion}（当前只支持 1.x）`);
  }

  // 基础字段
  const id = raw['id'];
  if (!isStr(id) || id.length === 0) errors.push('id 必须是非空字符串');
  const name = raw['name'];
  if (!isRec(name) || Object.keys(name).length === 0 || !Object.values(name).every(isStr)) {
    errors.push('name 必须是 { 语言: 名称 } 的非空对象');
  }
  if (!isStr(raw['version'])) errors.push('version 必须是字符串');
  if (!isStr(raw['license']) || (raw['license'] as string).length === 0) errors.push('license 必须是 SPDX 许可字符串');
  if (!isStr(raw['region'])) errors.push('region 必须是字符串');

  // canvas
  const canvasRaw = raw['canvas'];
  let canvasOk = false;
  if (!isRec(canvasRaw)) {
    errors.push('canvas 必须是对象');
  } else {
    const { width, height, anchor } = canvasRaw;
    const anchorOk = Array.isArray(anchor) && anchor.length === 2 && anchor.every(isNum);
    if (!isNum(width) || width <= 0 || !isNum(height) || height <= 0) {
      errors.push('canvas.width / canvas.height 必须是正数');
    } else if (!anchorOk) {
      errors.push('canvas.anchor 必须是 [x, y] 两个数字');
    } else {
      canvasOk = true;
    }
  }

  // morph 定义（先校验，槽位校验要引用它）
  const morphRaw = raw['morph'];
  const morphDefs: Record<string, MorphDef> = {};
  if (morphRaw !== undefined) {
    if (!isRec(morphRaw)) {
      errors.push('morph 必须是对象');
    } else {
      for (const [mName, mDef] of Object.entries(morphRaw)) {
        if (!isRec(mDef) || !isStr(mDef['type'])) {
          errors.push(`morph.${mName} 缺少 type`);
          continue;
        }
        const type = mDef['type'];
        if (type === 'enum') {
          const values = mDef['values'];
          if (!isRec(values) || Object.values(values).some((v) => !isNum(v))) {
            errors.push(`morph.${mName}.values 必须是 { 名称: 数字 }`);
            continue;
          }
          morphDefs[mName] = { type: 'enum', values: values as Record<string, number> };
        } else if (type === 'range') {
          const { min, max, default: def } = mDef;
          if (!isNum(min) || !isNum(max) || !isNum(def) || min > max || def < min || def > max) {
            errors.push(`morph.${mName} 的 min/max/default 非法`);
            continue;
          }
          morphDefs[mName] = { type: 'range', min, max, default: def };
        } else if (type === 'palette') {
          if (!isStr(mDef['default'])) {
            errors.push(`morph.${mName} 的 default 必须是字符串`);
            continue;
          }
          const colors = mDef['colors'];
          if (colors !== undefined && !isStrArr(colors)) {
            errors.push(`morph.${mName}.colors 必须是字符串数组`);
            continue;
          }
          morphDefs[mName] = {
            type: 'palette',
            default: mDef['default'],
            ...(colors !== undefined ? { colors } : {}),
          };
        } else {
          errors.push(`morph.${mName}.type 不支持: ${String(type)}`);
        }
      }
    }
  }

  // slots
  const slotsRaw = raw['slots'];
  const slots: Partial<Record<SlotName, SlotDef>> = {};
  if (!isRec(slotsRaw)) {
    errors.push('slots 必须是对象');
  } else {
    for (const [slotName, slotRaw] of Object.entries(slotsRaw)) {
      if (!isSlotName(slotName)) {
        errors.push(`slots.${slotName} 不是合法槽位名（只能是 ${SLOT_NAMES.join('/')}）`);
        continue;
      }
      if (!isRec(slotRaw)) {
        errors.push(`slots.${slotName} 必须是对象`);
        continue;
      }
      const layers = slotRaw['layers'];
      if (!Array.isArray(layers) || !layers.every(isStr)) {
        errors.push(`slots.${slotName}.layers 必须是字符串数组`);
        continue;
      }
      const badLayer = layers.find((l) => !isSafeRelPath(l));
      if (badLayer !== undefined) {
        errors.push(`slots.${slotName}.layers 含非法路径: ${badLayer}`);
        continue;
      }
      const z = slotRaw['z'];
      if (!isNum(z)) {
        errors.push(`slots.${slotName}.z 必须是数字`);
        continue;
      }
      const def: SlotDef = { layers, z };
      if (slotRaw['optional'] !== undefined) {
        if (!isBool(slotRaw['optional'])) {
          errors.push(`slots.${slotName}.optional 必须是布尔值`);
          continue;
        }
        def.optional = slotRaw['optional'];
      }
      if (slotRaw['morph'] !== undefined) {
        if (!isStrArr(slotRaw['morph'])) {
          errors.push(`slots.${slotName}.morph 必须是字符串数组`);
          continue;
        }
        const unknown = slotRaw['morph'].find((m) => morphDefs[m] === undefined);
        if (unknown !== undefined) {
          errors.push(`slots.${slotName}.morph 引用了未定义的参数: ${unknown}`);
          continue;
        }
        def.morph = slotRaw['morph'];
      }
      if (slotRaw['blend'] !== undefined) {
        if (!isStr(slotRaw['blend']) || !isBlendMode(slotRaw['blend'])) {
          errors.push(`slots.${slotName}.blend 不支持: ${String(slotRaw['blend'])}`);
          continue;
        }
        def.blend = slotRaw['blend'];
      }
      slots[slotName] = def;
    }
  }
  // 使用精灵 / 3D / Live2D 渲染时不需要槽位分层图
  const hasModelRenderer = raw['sprites'] !== undefined || raw['live2d'] !== undefined || raw['model3d'] !== undefined;
  if (Object.keys(slots).length === 0 && !hasModelRenderer) {
    errors.push('slots 至少需要定义一个槽位');
  }

  // animations
  const animsRaw = raw['animations'];
  const animations: Record<string, AnimationDef> = {};
  if (!isRec(animsRaw)) {
    errors.push('animations 必须是对象');
  } else {
    for (const [aName, aRaw] of Object.entries(animsRaw)) {
      if (!isRec(aRaw) || !isStr(aRaw['file']) || !isSafeRelPath(aRaw['file'])) {
        errors.push(`animations.${aName}.file 必须是安全的相对路径`);
        continue;
      }
      if (!isBool(aRaw['loop'])) {
        errors.push(`animations.${aName}.loop 必须是布尔值`);
        continue;
      }
      const def: AnimationDef = { file: aRaw['file'], loop: aRaw['loop'] };
      if (aRaw['fps'] !== undefined) {
        if (!isNum(aRaw['fps'])) {
          errors.push(`animations.${aName}.fps 必须是数字`);
          continue;
        }
        def.fps = aRaw['fps'];
      }
      if (aRaw['next'] !== undefined) {
        if (!isStr(aRaw['next'])) {
          errors.push(`animations.${aName}.next 必须是字符串`);
          continue;
        }
        def.next = aRaw['next'];
      }
      animations[aName] = def;
    }
  }
  if (Object.keys(animations).length === 0) {
    errors.push('animations 至少需要定义一个动画');
  }
  // next 指向的动画必须存在
  for (const [aName, aDef] of Object.entries(animations)) {
    if (aDef.next !== undefined && animations[aDef.next] === undefined) {
      errors.push(`animations.${aName}.next 指向了不存在的动画: ${aDef.next}`);
    }
  }

  // energy（可选）：能量条配置
  let energy: EnergyDef | undefined;
  if (raw['energy'] !== undefined) {
    const e = raw['energy'];
    if (!isRec(e)) {
      errors.push('energy 必须是对象');
    } else {
      const max = e['max'];
      const regen = e['regenPerMinute'];
      const initial = e['initial'];
      if (!isNum(max) || max <= 0) {
        errors.push('energy.max 必须是正数');
      } else if (!isNum(regen) || regen < 0) {
        errors.push('energy.regenPerMinute 必须是非负数');
      } else if (initial !== undefined && (!isNum(initial) || initial < 0 || initial > max)) {
        errors.push('energy.initial 必须在 0 到 max 之间');
      } else {
        energy = { max, regenPerMinute: regen, ...(initial !== undefined ? { initial } : {}) };
      }
    }
  }

  // skills（可选）：技能列表
  const skills: SkillDef[] = [];
  if (raw['skills'] !== undefined) {
    const skillsRaw = raw['skills'];
    if (!Array.isArray(skillsRaw)) {
      errors.push('skills 必须是数组');
    } else {
      const seenSkillIds = new Set<string>();
      for (let i = 0; i < skillsRaw.length; i++) {
        const s = skillsRaw[i];
        if (!isRec(s) || !isStr(s['id']) || s['id'].length === 0) {
          errors.push(`skills[${i}] 缺少 id`);
          continue;
        }
        if (seenSkillIds.has(s['id'])) {
          errors.push(`skills[${i}].id 重复: ${s['id']}`);
          continue;
        }
        seenSkillIds.add(s['id']);
        if (!isStr(s['name']) || s['name'].length === 0) {
          errors.push(`skills[${i}].name 必须是非空字符串`);
          continue;
        }
        const gesture = s['gesture'];
        if (gesture !== 'double_click' && gesture !== 'long_press' && gesture !== 'energy_full') {
          errors.push(`skills[${i}].gesture 不支持: ${String(gesture)}`);
          continue;
        }
        const cost = s['cost'] ?? 0;
        const cooldown = s['cooldown'] ?? 0;
        if (!isNum(cost) || cost < 0) {
          errors.push(`skills[${i}].cost 必须是非负数`);
          continue;
        }
        if (!isNum(cooldown) || cooldown < 0) {
          errors.push(`skills[${i}].cooldown 必须是非负数`);
          continue;
        }
        const def: SkillDef = { id: s['id'], name: s['name'], gesture, cost, cooldown };
        if (s['animation'] !== undefined) {
          if (!isStr(s['animation']) || animations[s['animation']] === undefined) {
            errors.push(`skills[${i}].animation 指向了不存在的动画: ${String(s['animation'])}`);
            continue;
          }
          def.animation = s['animation'];
        }
        if (s['fx'] !== undefined) {
          if (!isStr(s['fx']) || s['fx'].length === 0) {
            errors.push(`skills[${i}].fx 必须是非空字符串`);
            continue;
          }
          def.fx = s['fx'];
        }
        if (s['duration'] !== undefined) {
          if (!isNum(s['duration']) || s['duration'] <= 0) {
            errors.push(`skills[${i}].duration 必须是正数`);
            continue;
          }
          def.duration = s['duration'];
        }
        if (s['say'] !== undefined) {
          if (!isStrArr(s['say'])) {
            errors.push(`skills[${i}].say 必须是字符串数组`);
            continue;
          }
          def.say = s['say'];
        }
        if (s['mood'] !== undefined) {
          const m = s['mood'];
          if (!isRec(m) || Object.values(m).some((v) => !isNum(v) && !isStr(v))) {
            errors.push(`skills[${i}].mood 必须是 { 情绪: 数字或"+0.1" }`);
            continue;
          }
          const mood: Record<string, number | string> = {};
          for (const [k, v] of Object.entries(m)) {
            if (isNum(v) || isStr(v)) mood[k] = v;
          }
          def.mood = mood;
        }
        if (isStr(s['desc'])) def.desc = s['desc'];
        if (isStr(s['goreFx'])) def.goreFx = s['goreFx'];
        if (isStrArr(s['gentleSay'])) def.gentleSay = s['gentleSay'];
        skills.push(def);
      }
    }
  }

  // sprites（可选）：整图姿态精灵，key 为姿态名（idle / happy ...）
  const spritesRaw = raw['sprites'];
  let sprites: Record<string, string> | undefined;
  if (spritesRaw !== undefined) {
    if (!isRec(spritesRaw)) {
      errors.push('sprites 必须是对象');
    } else {
      sprites = {};
      for (const [pose, file] of Object.entries(spritesRaw)) {
        if (!isStr(file) || !isSafeRelPath(file)) {
          errors.push(`sprites.${pose} 必须是安全的相对路径`);
          continue;
        }
        sprites[pose] = file;
      }
    }
  }

  // live2d（可选）：Cubism 4 模型配置
  let live2d: Live2DDef | undefined;
  const live2dRaw = raw['live2d'];
  if (live2dRaw !== undefined) {
    if (!isRec(live2dRaw)) {
      errors.push('live2d 必须是对象');
    } else if (!isStr(live2dRaw['model']) || !isSafeRelPath(live2dRaw['model'])) {
      errors.push('live2d.model 必须是安全的相对路径');
    } else {
      const def: Live2DDef = { model: live2dRaw['model'] };
      if (isNum(live2dRaw['scale'])) def.scale = live2dRaw['scale'];
      if (isNum(live2dRaw['offsetY'])) def.offsetY = live2dRaw['offsetY'];
      const motionsRaw = live2dRaw['motions'];
      if (isRec(motionsRaw)) {
        const motions: Record<string, string> = {};
        for (const [k, v] of Object.entries(motionsRaw)) if (isStr(v)) motions[k] = v;
        def.motions = motions;
      }
      const exprsRaw = live2dRaw['expressions'];
      if (isRec(exprsRaw)) {
        const expressions: Record<string, string> = {};
        for (const [k, v] of Object.entries(exprsRaw)) if (isStr(v)) expressions[k] = v;
        def.expressions = expressions;
      }
      live2d = def;
    }
  }

  // model3d（可选）：Three.js / VRM 模型配置
  let model3d: Model3DDef | undefined;
  const model3dRaw = raw['model3d'];
  if (model3dRaw !== undefined) {
    if (!isRec(model3dRaw)) {
      errors.push('model3d 必须是对象');
    } else {
      const file = model3dRaw['file'];
      const fmt = model3dRaw['format'];
      if (!isStr(file) || !isSafeRelPath(file)) {
        errors.push('model3d.file 必须是安全的相对路径');
      } else if (fmt !== 'vrm' && fmt !== 'glb') {
        errors.push('model3d.format 只能是 vrm 或 glb');
      } else {
        const def: Model3DDef = { file, format: fmt };
        if (isNum(model3dRaw['scale'])) def.scale = model3dRaw['scale'];
        if (isNum(model3dRaw['offsetY'])) def.offsetY = model3dRaw['offsetY'];
        if (isNum(model3dRaw['rotationY'])) def.rotationY = model3dRaw['rotationY'];
        const animsRaw = model3dRaw['animations'];
        if (isRec(animsRaw)) {
          const animations: Record<string, string> = {};
          for (const [k, v] of Object.entries(animsRaw)) if (isStr(v)) animations[k] = v;
          def.animations = animations;
        }
        model3d = def;
      }
    }
  }

  // hotspots
  const hotspotsRaw = raw['hotspots'];
  const hotspots: HotspotDef[] = [];
  if (!Array.isArray(hotspotsRaw)) {
    errors.push('hotspots 必须是数组');
  } else {
    const seenIds = new Set<string>();
    for (let i = 0; i < hotspotsRaw.length; i++) {
      const h = hotspotsRaw[i];
      if (!isRec(h) || !isStr(h['id']) || h['id'].length === 0) {
        errors.push(`hotspots[${i}] 缺少 id`);
        continue;
      }
      if (seenIds.has(h['id'])) {
        errors.push(`hotspots[${i}].id 重复: ${h['id']}`);
        continue;
      }
      seenIds.add(h['id']);
      if (!isHotspotAction(h['action'])) {
        errors.push(`hotspots[${i}].action 不支持: ${String(h['action'])}`);
        continue;
      }
      if (h['shape'] === 'ellipse') {
        const { x, y, rx, ry } = h;
        if (!isNum(x) || !isNum(y) || !isNum(rx) || !isNum(ry) || rx <= 0 || ry <= 0) {
          errors.push(`hotspots[${i}] 椭圆参数非法`);
          continue;
        }
        hotspots.push({ id: h['id'], shape: 'ellipse', x, y, rx, ry, action: h['action'] });
      } else if (h['shape'] === 'rect') {
        const { x, y, w, h: hh } = h;
        if (!isNum(x) || !isNum(y) || !isNum(w) || !isNum(hh) || w <= 0 || hh <= 0) {
          errors.push(`hotspots[${i}] 矩形参数非法`);
          continue;
        }
        hotspots.push({ id: h['id'], shape: 'rect', x, y, w, h: hh, action: h['action'] });
      } else {
        errors.push(`hotspots[${i}].shape 不支持: ${String(h['shape'])}`);
      }
    }
  }

  // permissions
  const permissions = raw['permissions'];
  if (!isStrArr(permissions)) {
    errors.push('permissions 必须是字符串数组');
  }

  // privacy：缺失时按最保守的 false 处理
  const privacyRaw = raw['privacy'];
  let privacy: { sendsWindowTitle: boolean; sendsUserText: boolean } = {
    sendsWindowTitle: false,
    sendsUserText: false,
  };
  if (privacyRaw !== undefined) {
    if (!isRec(privacyRaw)) {
      errors.push('privacy 必须是对象');
    } else {
      const swt = privacyRaw['sendsWindowTitle'];
      const sut = privacyRaw['sendsUserText'];
      if (swt !== undefined && !isBool(swt)) errors.push('privacy.sendsWindowTitle 必须是布尔值');
      if (sut !== undefined && !isBool(sut)) errors.push('privacy.sendsUserText 必须是布尔值');
      privacy = {
        sendsWindowTitle: swt === true,
        sendsUserText: sut === true,
      };
    }
  }

  // behaviors（可选）
  let behaviors: { file: string } | undefined;
  if (raw['behaviors'] !== undefined) {
    const b = raw['behaviors'];
    if (!isRec(b) || !isStr(b['file']) || !isSafeRelPath(b['file'])) {
      errors.push('behaviors.file 必须是安全的相对路径');
    } else {
      behaviors = { file: b['file'] };
    }
  }

  // llm（可选）
  let llm: LlmDef | undefined;
  if (raw['llm'] !== undefined) {
    const l = raw['llm'];
    if (!isRec(l) || !isBool(l['enabled'])) {
      errors.push('llm.enabled 必须是布尔值');
    } else {
      llm = { enabled: l['enabled'] };
      if (isStr(l['personaPrompt'])) llm.personaPrompt = l['personaPrompt'];
      if (isStrArr(l['storyTags'])) llm.storyTags = l['storyTags'];
      if (isNum(l['maxTokens'])) llm.maxTokens = l['maxTokens'];
      if (isNum(l['temperature'])) llm.temperature = l['temperature'];
      if (isStrArr(l['fallbackScripts'])) {
        const bad = l['fallbackScripts'].find((f) => !isSafeRelPath(f));
        if (bad !== undefined) errors.push(`llm.fallbackScripts 含非法路径: ${bad}`);
        else llm.fallbackScripts = l['fallbackScripts'];
      }
    }
  }

  if (errors.length > 0 || !canvasOk) {
    return { ok: false, errors: errors.length > 0 ? errors : ['manifest 校验失败'] };
  }

  // 校验通过后组装成强类型对象
  const canvasRaw2 = raw['canvas'] as Rec;
  const anchorArr = canvasRaw2['anchor'] as [number, number];
  const manifest: Manifest = {
    schemaVersion: schemaVersion as string,
    id: id as string,
    name: name as Record<string, string>,
    version: raw['version'] as string,
    license: raw['license'] as string,
    region: raw['region'] as string,
    canvas: {
      width: canvasRaw2['width'] as number,
      height: canvasRaw2['height'] as number,
      anchor: [anchorArr[0], anchorArr[1]],
      ...(canvasRaw2['dpiScale'] === true ? { dpiScale: true } : {}),
    },
    slots,
    ...(Object.keys(morphDefs).length > 0 ? { morph: morphDefs } : {}),
    animations,
    ...(sprites ? { sprites } : {}),
    ...(model3d ? { model3d } : {}),
    ...(live2d ? { live2d } : {}),
    hotspots,
    permissions: permissions as string[],
    privacy,
  };
  if (isStr(raw['minAppVersion'])) manifest.minAppVersion = raw['minAppVersion'];
  if (isStrArr(raw['tags'])) manifest.tags = raw['tags'];
  if (isStr(raw['summary'])) manifest.summary = raw['summary'];
  if (isRec(raw['author'])) {
    const author: { name?: string; url?: string } = {};
    if (isStr(raw['author']['name'])) author.name = raw['author']['name'];
    if (isStr(raw['author']['url'])) author.url = raw['author']['url'];
    manifest.author = author;
  }
  if (isRec(raw['persona'])) {
    const p = raw['persona'];
    const persona: PersonaDef = {};
    if (isStrArr(p['personality'])) persona.personality = p['personality'];
    if (isStr(p['speechStyle'])) persona.speechStyle = p['speechStyle'];
    if (isStr(p['dialect'])) persona.dialect = p['dialect'];
    if (isRec(p['greetings'])) {
      const greetings: Record<string, string[]> = {};
      for (const [k, v] of Object.entries(p['greetings'])) {
        if (isStrArr(v)) greetings[k] = v;
      }
      persona.greetings = greetings;
    }
    manifest.persona = persona;
  }
  if (behaviors) manifest.behaviors = behaviors;
  if (llm) manifest.llm = llm;
  if (energy) manifest.energy = energy;
  if (skills.length > 0) manifest.skills = skills;

  // —— 暗黑分级 / 风格变体（可选） ——
  if (isStr(raw['folklore_origin'])) manifest.folkloreOrigin = raw['folklore_origin'];
  if (isStr(raw['content_warning'])) manifest.contentWarning = raw['content_warning'];
  const goreRaw = raw['gore_level'];
  if (goreRaw !== undefined) {
    if (goreRaw === 0 || goreRaw === 1 || goreRaw === 2) manifest.goreLevel = goreRaw;
    else errors.push('gore_level 只能是 0 / 1 / 2');
  }
  const variantsRaw = raw['style_variants'];
  if (variantsRaw !== undefined) {
    if (!isRec(variantsRaw)) {
      errors.push('style_variants 必须是对象');
    } else {
      const variants: Partial<Record<StyleMode, StyleVariantDef>> = {};
      for (const mode of ['folklore_dark', 'gothic_gore', 'cute_counter'] as StyleMode[]) {
        const v = variantsRaw[mode];
        if (v === undefined) continue;
        if (!isRec(v) || !isStr(v['label'])) {
          errors.push(`style_variants.${mode}.label 必须是字符串`);
          continue;
        }
        const def: StyleVariantDef = { label: v['label'] };
        if (isNum(v['tint'])) def.tint = v['tint'];
        if (isNum(v['saturation'])) def.saturation = v['saturation'];
        if (isNum(v['brightness'])) def.brightness = v['brightness'];
        if (isBool(v['goreFx'])) def.goreFx = v['goreFx'];
        if (isStr(v['desc'])) def.desc = v['desc'];
        variants[mode] = def;
      }
      manifest.styleVariants = variants;
    }
  }
  if (raw['skin_slots'] !== undefined) {
    if (!isStrArr(raw['skin_slots'])) errors.push('skin_slots 必须是字符串数组');
    else manifest.skinSlots = raw['skin_slots'];
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, manifest };
}

// ———————————————— 加载入口 ————————————————

/** 读取宠物列表（packages/index.json） */
export async function listPets(): Promise<string[]> {
  try {
    const res = await fetch('/index.json');
    if (!res.ok) return [];
    const raw: unknown = await res.json();
    if (isRec(raw) && isStrArr(raw['pets'])) return raw['pets'];
    return [];
  } catch {
    return [];
  }
}

/** 从宠物包目录加载并校验 manifest.json */
export async function loadManifest(baseUrl: string): Promise<Manifest> {
  const url = `${baseUrl.replace(/\/$/, '')}/manifest.json`;
  let raw: unknown;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    raw = await res.json();
  } catch (err) {
    throw new ManifestError([`无法读取 ${url}: ${err instanceof Error ? err.message : String(err)}`]);
  }
  const parsed = parseManifest(raw);
  if (!parsed.ok) throw new ManifestError(parsed.errors);
  return parsed.manifest;
}
