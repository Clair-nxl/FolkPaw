// 与 Rust 侧通信的薄封装：统一 invoke / listen 的类型，
// 并在纯浏览器调试（pnpm dev）时提供安全的 no-op 降级。

import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

/** 宠物热区（物理像素，相对窗口左上角） */
export interface HitRegion {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Rust 侧广播的运行时状态 */
export interface RuntimeState {
  visible: boolean;
  alwaysOnTop: boolean;
  manualClickThrough: boolean;
  scaleFactor: number;
}

/** drag_end 的返回：区分点击与拖动 */
export interface DragEndResult {
  moved: boolean;
  vx: number;
  vy: number;
}

/** 落地/回弹事件负载 */
export interface LandPayload {
  strength: number;
  bounce: boolean;
}

/** 飞行中事件负载 */
export interface FlightPayload {
  vx: number;
  vy: number;
}

/** 抛掷开始事件负载 */
export interface ThrowPayload {
  vx: number;
  vy: number;
}

/** 系统探针结果（未授权的字段为 null） */
export interface SystemProbe {
  foregroundProcess: string | null;
  windowTitle: string | null;
  idleMinutes: number | null;
  fullscreen: boolean | null;
  onBattery: boolean | null;
  batteryPercent: number | null;
}

/** 托盘里的角色列表项 */
export interface PetInfo {
  id: string;
  name: string;
}

/** 判断当前是否运行在 Tauri 容器里（浏览器里调试时为 false） */
export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** 浏览器调试时用于模拟探针的全局覆盖（仅测试用） */
interface DebugWindow extends Window {
  __folkpawProbe?: Partial<SystemProbe>;
}

/** 带类型的 IPC 封装 */
export const bridge = {
  /** 读取运行时状态（置顶、穿透开关、DPI 缩放） */
  async getState(): Promise<RuntimeState> {
    if (!isTauri()) {
      // 浏览器调试：返回合理默认值
      return {
        visible: true,
        alwaysOnTop: true,
        manualClickThrough: false,
        scaleFactor: window.devicePixelRatio || 1,
      };
    }
    return invoke<RuntimeState>('get_state');
  },

  /** 上报宠物热区，供 Rust 侧做智能点击穿透 */
  async setHitRegion(region: HitRegion): Promise<void> {
    if (!isTauri()) return;
    await invoke('set_hit_region', { region });
  },

  /** 开始拖拽（Rust 侧记录抓取偏移并启动跟手循环） */
  async dragStart(): Promise<void> {
    if (!isTauri()) return;
    await invoke('drag_start');
  },

  /** 结束拖拽（Rust 侧计算速度，决定是否抛掷） */
  async dragEnd(): Promise<DragEndResult> {
    if (!isTauri()) return { moved: false, vx: 0, vy: 0 };
    return invoke<DragEndResult>('drag_end');
  },

  /** 手动切换"完全点击穿透" */
  async setManualClickThrough(enabled: boolean): Promise<void> {
    if (!isTauri()) return;
    await invoke('set_manual_click_through', { enabled });
  },

  /** 手动切换"窗口置顶" */
  async setAlwaysOnTop(enabled: boolean): Promise<void> {
    if (!isTauri()) return;
    await invoke('set_always_on_top', { enabled });
  },

  /** 上报 manifest 声明的权限白名单（Rust 侧据此门控探针字段） */
  async setPermissions(permissions: string[]): Promise<void> {
    if (!isTauri()) return;
    await invoke('set_permissions', { permissions });
  },

  /** 把角色列表交给 Rust 侧构建托盘“切换角色”子菜单 */
  async setPetList(pets: PetInfo[], current: string): Promise<void> {
    if (!isTauri()) return;
    await invoke('set_pet_list', { pets, current });
  },

  /** 轮询系统探针（前台进程/标题/空闲分钟/全屏/电量），未授权字段为 null */
  async probeSystem(): Promise<SystemProbe> {
    if (!isTauri()) {
      // 浏览器调试：允许用 window.__folkpawProbe 覆盖，默认全部不可用
      const override = (window as DebugWindow).__folkpawProbe ?? {};
      return {
        foregroundProcess: override.foregroundProcess ?? null,
        windowTitle: override.windowTitle ?? null,
        idleMinutes: override.idleMinutes ?? 0,
        fullscreen: override.fullscreen ?? false,
        onBattery: override.onBattery ?? false,
        batteryPercent: override.batteryPercent ?? 100,
      };
    }
    return invoke<SystemProbe>('probe_system');
  },

  /** 在宠物身上点右键时弹出原生菜单 */
  async showContextMenu(): Promise<void> {
    if (!isTauri()) return;
    await invoke('show_context_menu');
  },

  /** 把窗口平滑移动到屏幕锚点（bottom-right / bottom-left / top-right / top-left / center） */
  async moveToAnchor(anchor: string, tweenMs: number): Promise<void> {
    if (!isTauri()) return;
    await invoke('move_to_anchor', { anchor, tweenMs });
  },

  /** 监听 Rust 侧事件，返回取消监听函数 */
  async on<T>(event: string, handler: (payload: T) => void): Promise<UnlistenFn> {
    if (!isTauri()) return () => undefined;
    return listen<T>(event, (e) => handler(e.payload));
  },
};
