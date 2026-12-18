// 前端入口：加载宠物包 → 初始化渲染/交互/技能/行为引擎 → 接系统探针与 Rust 事件 → 帧循环

import './style.css';
import { Solar } from 'lunar-javascript';
import { listPets, loadManifest, ManifestError, type Manifest, type StyleMode } from './core/manifest';
import { PetRenderer } from './render/renderer';
import { Model3DRenderer } from './render/model3d';
import { Live2DRenderer } from './render/live2d';
import type { PetRendererApi } from './render/api';
import { InteractionController } from './core/interact';
import { bridge, type FlightPayload, type HitRegion, type LandPayload, type PetInfo, type RuntimeState, type SystemProbe } from './core/bridge';
import { MoodSystem } from './core/mood';
import { BehaviorEngine, type SystemSnapshot } from './core/behavior';
import { SkillsSystem } from './core/skills';
import { RulesLoader } from './core/rules';

const PET_KEY = 'folkpaw:pet';
const STYLE_KEY = 'folkpaw:style';
const GORE_KEY = 'folkpaw:gore';

/** 根据热点并集（外扩一圈覆盖帽子/道具等装饰）计算上报给 Rust 的交互热区 */
function computeHitRegion(manifest: Manifest, scale: number): HitRegion {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const h of manifest.hotspots) {
    if (h.shape === 'ellipse') {
      minX = Math.min(minX, h.x - h.rx);
      maxX = Math.max(maxX, h.x + h.rx);
      minY = Math.min(minY, h.y - h.ry);
      maxY = Math.max(maxY, h.y + h.ry);
    } else {
      minX = Math.min(minX, h.x);
      maxX = Math.max(maxX, h.x + h.w);
      minY = Math.min(minY, h.y);
      maxY = Math.max(maxY, h.y + h.h);
    }
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = manifest.canvas.width;
    maxY = manifest.canvas.height;
  }
  // 外扩 18 逻辑像素，覆盖帽翅、道具等视觉装饰
  const pad = 18;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(manifest.canvas.width, maxX + pad);
  maxY = Math.min(manifest.canvas.height, maxY + pad);
  return {
    x: minX * scale,
    y: minY * scale,
    w: (maxX - minX) * scale,
    h: (maxY - minY) * scale,
  };
}

/** manifest 加载失败时的可读错误卡片（不白屏） */
function showFatal(stage: HTMLElement, err: unknown): void {
  const box = document.createElement('div');
  box.className = 'fatal';
  const title = document.createElement('strong');
  title.textContent = 'FolkPaw 启动失败';
  const detail = document.createElement('pre');
  if (err instanceof ManifestError) {
    detail.textContent = err.errors.join('\n');
  } else if (err instanceof Error) {
    detail.textContent = err.message;
  } else {
    detail.textContent = String(err);
  }
  box.appendChild(title);
  box.appendChild(detail);
  stage.appendChild(box);
}

/** 生成公历/农历字符串（MM-DD） */
function dateParts(now: Date): { dateStr: string; lunarStr: string } {
  const pad = (n: number): string => String(n).padStart(2, '0');
  const dateStr = `${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  try {
    const lunar = Solar.fromDate(now).getLunar();
    const lm = Math.abs(lunar.getMonth());
    const ld = lunar.getDay();
    return { dateStr, lunarStr: `${pad(lm)}-${pad(ld)}` };
  } catch (err) {
    console.warn('[FolkPaw] 农历换算失败，降级为公历:', err);
    return { dateStr, lunarStr: dateStr };
  }
}

function buildSnapshot(now: Date, probe: SystemProbe, weather: string | null): SystemSnapshot {
  const { dateStr, lunarStr } = dateParts(now);
  return {
    now,
    minutes: now.getHours() * 60 + now.getMinutes(),
    dateStr,
    lunarStr,
    idleMinutes: probe.idleMinutes,
    processName: probe.foregroundProcess,
    windowTitle: probe.windowTitle,
    fullscreen: probe.fullscreen,
    onBattery: probe.onBattery,
    batteryPercent: probe.batteryPercent,
    weather,
  };
}

/** 开发模式调试徽标：角色 / 状态 / 能量 / 规则 / 特效 / FPS */
function setupDebug(
  renderer: PetRendererApi,
  manifest: Manifest,
  skills: SkillsSystem,
  behavior: BehaviorEngine,
  errors: string[],
): HTMLElement {
  const el = document.createElement('div');
  el.id = 'debug';
  document.body.appendChild(el);
  let latest: RuntimeState | null = null;
  void bridge.on<RuntimeState>('pet://state', (s) => {
    latest = s;
  });
  window.setInterval(() => {
    const morphs = Array.from(renderer.getMorphState())
      .map(([k, v]) => `${k}=${typeof v === 'number' ? v.toFixed(2) : v}`)
      .join(' ');
    const lines = [
      `${manifest.name['zh-CN'] ?? manifest.id}`,
      `FPS ${renderer.fps.toFixed(0)} anim=${renderer.rig.currentName}`,
      `state=${behavior.state} energy=${skills.getEnergy().toFixed(0)}/${skills.max}`,
      `rule=${behavior.lastRuleId || '-'} rules=${behavior.ruleCount}`,
      `morph ${morphs}`,
    ];
    if (errors.length > 0) lines.push(`规则错误: ${errors[0] ?? ''}`);
    if (latest) {
      const s: RuntimeState = latest;
      lines.push(`top=${s.alwaysOnTop} through=${s.manualClickThrough} scale=${s.scaleFactor}`);
    }
    el.textContent = lines.join('\n');
  }, 250);
  return el;
}

async function boot(): Promise<void> {
  const stage = document.getElementById('stage');
  if (!stage) throw new Error('页面缺少 #stage 容器');

  // 1) 读取宠物列表：优先上次选择的角色，否则用第一只
  const pets = await listPets();
  const saved = localStorage.getItem(PET_KEY);
  const petId = saved && pets.includes(saved) ? saved : pets[0] ?? 'ghost_captain';
  const baseUrl = `/${petId}`;

  // 2) 加载并校验 manifest；失败时显示错误卡片，不白屏
  let manifest: Manifest;
  try {
    manifest = await loadManifest(baseUrl);
  } catch (err) {
    console.error('[FolkPaw] manifest 加载失败:', err);
    showFatal(stage, err);
    return;
  }

  // 3) 初始化渲染器：Live2D / 3D（VRM·GLB）/ 2D 精灵，按 manifest 自动选择
  let renderer: PetRendererApi;
  if (manifest.live2d) {
    renderer = await Live2DRenderer.create({ stage, manifest, baseUrl });
  } else if (manifest.model3d) {
    renderer = await Model3DRenderer.create({ stage, manifest, baseUrl });
  } else {
    renderer = await PetRenderer.create({ stage, manifest, baseUrl });
  }

  // 4) 情绪 / 技能 / 行为引擎
  const mood = new MoodSystem(manifest.id);
  const skills = new SkillsSystem(
    manifest,
    renderer,
    mood,
    (_skill, durationMs) => {
      behavior.notifyExternalCast(durationMs);
      mood.addAffinity(2);
    },
    (type, detail) => mood.log(type, detail),
  );
  const behavior = new BehaviorEngine({
    manifest,
    renderer,
    mood,
    skills,
    moveToAnchor: (anchor, tweenMs) => void bridge.moveToAnchor(anchor, tweenMs),
    sayOfflineStory: () => void sayOfflineStory(),
    onLog: (type, detail) => mood.log(type, detail),
  });
  behavior.setPermissions(manifest.permissions);

  // 5) 风格 / 分级：默认暗黑怪谈（gore=1），支持防吓模式（0）与恐怖猎奇（2）
  let styleMode: StyleMode = (localStorage.getItem(STYLE_KEY) as StyleMode | null) ?? 'folklore_dark';
  let goreLevel: 0 | 1 | 2 = (Number(localStorage.getItem(GORE_KEY) ?? manifest.goreLevel ?? 1) as 0 | 1 | 2);
  if (goreLevel !== 0 && goreLevel !== 1 && goreLevel !== 2) goreLevel = manifest.goreLevel ?? 1;
  const applyStyle = (mode: StyleMode, gore: 0 | 1 | 2, persist = true): void => {
    styleMode = mode;
    goreLevel = gore;
    skills.styleMode = mode;
    skills.goreLevel = gore;
    renderer.setStyleMode(mode, gore);
    if (persist) {
      localStorage.setItem(STYLE_KEY, mode);
      localStorage.setItem(GORE_KEY, String(gore));
    }
  };
  applyStyle(styleMode, goreLevel, false);

  // 6) 规则文件：解析 + 热重载（失败回滚到上一版）
  const ruleErrors: string[] = [];
  let rulesReady = false;
  const loader = manifest.behaviors
    ? new RulesLoader(
        baseUrl,
        manifest.behaviors.file,
        (file) => {
          behavior.setRules(file);
          rulesReady = true;
          ruleErrors.length = 0;
          console.info(`[FolkPaw] 规则已加载: ${file.petId} (${file.rules.length} 条)`);
        },
        (errs) => {
          ruleErrors.length = 0;
          ruleErrors.push(...errs);
          console.warn('[FolkPaw] 规则加载/校验失败，保留上一版本:', errs);
        },
      )
    : null;
  if (loader) await loader.start();

  // 7) 离线兜底故事：按需读取 story/*.md，取前两段
  let offlineStory: string | null = null;
  async function sayOfflineStory(): Promise<void> {
    if (offlineStory === null) {
      const file = manifest.llm?.fallbackScripts?.[0];
      if (!file) {
        renderer.say('我还没准备好故事呢。');
        return;
      }
      try {
        const res = await fetch(`${baseUrl}/${file}`);
        const text = res.ok ? await res.text() : '';
        const body = text
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('——'))
          .join('');
        offlineStory = body.slice(0, 56) + (body.length > 56 ? '……' : '');
      } catch {
        offlineStory = '今天的故事藏在雾里，等会儿再讲给你听。';
      }
    }
    renderer.say(offlineStory, 4.5);
  }

  // 8) 交互控制（命中测试 / 拖拽 / 捏脸 / 摸头 / 双击 / 长按）
  let snapshot: SystemSnapshot = buildSnapshot(new Date(), await bridge.probeSystem(), null);
  const interact = new InteractionController(manifest, renderer, {
    onWake: () => behavior.wake(),
    onPat: () => {
      mood.applyDelta({ joy: 0.08, calm: 0.05 });
      mood.addAffinity(2);
      behavior.onEvent('pat', snapshot);
    },
    onPinchStart: () => {
      mood.applyDelta({ anger: 0.06 });
      behavior.onEvent('pinch', snapshot);
    },
    onPinchEnd: () => behavior.onEvent('pinch_end', snapshot),
    onDoubleClick: () => {
      behavior.wake();
      skills.tryGesture('double_click');
      behavior.onEvent('double_click', snapshot);
    },
    onLongPress: () => {
      behavior.wake();
      skills.tryGesture('long_press');
      behavior.onEvent('long_press', snapshot);
    },
  });

  // 9) 帧循环：伪骨骼 / 捏脸弹簧 / 特效 / 气泡 / 情绪 / 能量 / 自动大招
  renderer.app.ticker.add((ticker) => {
    const dt = Math.min(ticker.deltaMS / 1000, 0.05);
    renderer.update(dt);
    interact.update(dt);
    mood.tick(dt);
    skills.update(dt);
    if (behavior.canAutoCast()) {
      const auto = skills.getReadyAutoSkill();
      if (auto) skills.cast(auto.id, false);
    }
  });

  // 10) 把权限白名单与角色列表同步给 Rust（托盘切换角色）
  const state = await bridge.getState();
  await bridge.setPermissions(manifest.permissions);
  await bridge.setHitRegion(computeHitRegion(manifest, state.scaleFactor));
  const petInfos: PetInfo[] = [];
  for (const id of pets) {
    try {
      const m = id === manifest.id ? manifest : await loadManifest(`/${id}`);
      petInfos.push({ id, name: m.name['zh-CN'] ?? id });
    } catch {
      petInfos.push({ id, name: id });
    }
  }
  await bridge.setPetList(petInfos, manifest.id);

  // 11) 监听 Rust 侧事件：落地/飞行物理、全屏自动隐身、托盘切换角色、托盘风格分级
  await bridge.on<LandPayload>('pet://land', (p) => {
    renderer.playSquash(p.strength);
    renderer.setTilt(0);
  });
  await bridge.on<FlightPayload>('pet://flight', (p) => {
    renderer.setTilt(Math.max(-0.22, Math.min(0.22, p.vx / 2000)));
  });
  await bridge.on<boolean>('pet://fullscreen', (hidden) => {
    // 全屏应用时暂停渲染，退出后恢复
    if (hidden) renderer.app.ticker.stop();
    else renderer.app.ticker.start();
  });
  await bridge.on<boolean>('pet://click-through', (on) => {
    // 开启完全穿透后宠物点不到，必须明确告诉用户怎么恢复
    if (!on) return;
    renderer.say('已开启完全穿透：鼠标会直接穿过我，不再响应点击。想恢复：右键托盘图标 → 取消勾选「完全点击穿透」', 6);
  });
  await bridge.on<string>('pet://switch-pet', (id) => {
    if (typeof id !== 'string' || id.length === 0) return;
    localStorage.setItem(PET_KEY, id);
    window.location.reload();
  });
  await bridge.on<string>('pet://style', (cmd) => {
    if (cmd === 'safe') applyStyle('folklore_dark', 0);
    else if (cmd === 'dark') applyStyle('folklore_dark', 1);
    else if (cmd === 'gore') applyStyle('gothic_gore', 2);
    else if (cmd === 'cute') applyStyle('cute_counter', 1);
  });

  // 12) 系统探针轮询 + 行为引擎 tick（每秒）
  let probeBusy = false;
  window.setInterval(() => {
    if (probeBusy) return;
    probeBusy = true;
    void bridge
      .probeSystem()
      .then((probe) => {
        snapshot = buildSnapshot(new Date(), probe, null);
        if (rulesReady) behavior.tick(snapshot);
      })
      .catch((err: unknown) => console.warn('[FolkPaw] 系统探针失败:', err))
      .finally(() => {
        probeBusy = false;
      });
  }, 1000);
  // 先立刻跑一次，启动后不用等一秒
  behavior.tick(snapshot);

  // 13) 启动待机动画（缺失时保持静态，不崩溃）
  renderer.playAnimation('idle');

  // 14) 开发模式：控制台句柄（供自测与截图验证）；调试徽标默认不显示，加 ?debug 才显示
  if (import.meta.env.DEV) {
    if (new URLSearchParams(window.location.search).has('debug')) {
      setupDebug(renderer, manifest, skills, behavior, ruleErrors);
    }
    (window as unknown as { __folkpaw?: unknown }).__folkpaw = {
      renderer,
      interact,
      manifest,
      mood,
      skills,
      behavior,
      loader,
      applyStyle,
      snapshot: (): SystemSnapshot => snapshot,
      castSkill: (id: string): boolean => skills.cast(id, false),
      say: (text: string): void => renderer.say(text),
      playFx: (name: string): boolean => renderer.playFx(name),
    };
  }
}

boot().catch((err: unknown) => {
  console.error('[FolkPaw] 启动失败:', err);
  const stage = document.getElementById('stage');
  if (stage) showFatal(stage, err);
});
