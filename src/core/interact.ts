// 交互控制：
// - 命中测试（用 manifest 的 hotspots，不用整窗矩形）
// - 拖拽：交给 Rust 侧做窗口跟手与抛掷物理
// - 捏脸：按住脸颊产生径向形变，松开弹簧回弹
// - 摸头：光标在头部热区移动 → 眯眼 + 冒爱心；点头部 → happy 动画
// - 手势：双击 = 主动技能，长按 = 第二主动技能（交给外部回调）

import type { HotspotDef, Manifest } from './manifest';
import { bridge } from './bridge';
import type { PetRendererApi } from '../render/api';

/** 交互事件回调（由 main.ts 接到情绪、行为引擎与技能系统） */
export interface InteractionEvents {
  onWake(): void;
  onPat(): void;
  onPinchStart(): void;
  onPinchEnd(): void;
  onDoubleClick(): void;
  onLongPress(): void;
}

export class InteractionController {
  private readonly manifest: Manifest;
  private readonly renderer: PetRendererApi;
  private readonly canvas: HTMLCanvasElement;
  private readonly events: InteractionEvents;

  // 指针按下状态
  private pointerDown = false;
  private downHotspot: HotspotDef | null = null;
  private activePointerId: number | null = null;
  private downX = 0;
  private downY = 0;
  private pointerMoved = false;
  private longPressTimer: number | null = null;
  private longPressFired = false;

  // 单击/双击判定
  private pendingClickTimer: number | null = null;
  private lastClickAt = 0;

  // 捏脸状态（弹簧）
  private pinching = false;
  private pinchX = 0;
  private pinchY = 0;
  private pinchStrength = 0;
  private pinchVelocity = 0;
  private pinchTarget = 0;
  private readonly pinchRadius = 38;

  // 摸头状态
  private patting = false;
  private lastHeartAt = 0;
  private lastHoverX = 0;
  private lastHoverY = 0;

  constructor(manifest: Manifest, renderer: PetRendererApi, events: InteractionEvents) {
    this.manifest = manifest;
    this.renderer = renderer;
    this.events = events;
    this.canvas = renderer.app.canvas;
    this.bindEvents();
  }

  /** 绑定 canvas 指针事件 */
  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    this.canvas.addEventListener('pointermove', (e) => this.onPointerMove(e));
    this.canvas.addEventListener('pointerup', (e) => this.onPointerUp(e));
    this.canvas.addEventListener('pointercancel', () => this.onPointerCancel());
    this.canvas.addEventListener('pointerleave', () => this.stopPatting());
    // 右键：弹出原生菜单（切换角色 / 内容分级 / 显示隐藏等）
    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      void bridge.showContextMenu();
    });
  }

  /** 把指针事件的客户端坐标换算成 canvas 逻辑坐标（manifest.canvas 尺寸） */
  private toCanvas(e: PointerEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * this.manifest.canvas.width;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * this.manifest.canvas.height;
    return { x, y };
  }

  /** 命中测试：按 manifest 里 hotspots 的顺序，先命中先返回 */
  private hitTest(x: number, y: number): HotspotDef | null {
    for (const h of this.manifest.hotspots) {
      if (h.shape === 'ellipse') {
        const dx = (x - h.x) / h.rx;
        const dy = (y - h.y) / h.ry;
        if (dx * dx + dy * dy <= 1) return h;
      } else if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) {
        return h;
      }
    }
    return null;
  }

  private clearLongPress(): void {
    if (this.longPressTimer !== null) {
      window.clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  private onPointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    const { x, y } = this.toCanvas(e);
    const hotspot = this.hitTest(x, y);
    this.pointerDown = true;
    this.downHotspot = hotspot;
    this.activePointerId = e.pointerId;
    this.downX = x;
    this.downY = y;
    this.pointerMoved = false;
    this.longPressFired = false;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // 某些环境不支持捕获，忽略即可
    }
    // 任何点击都先唤醒宠物
    this.events.onWake();

    if (hotspot?.action === 'pinch') {
      // 捏脸：不拖动窗口，进入形变模式
      this.pinching = true;
      this.pinchX = x;
      this.pinchY = y;
      this.pinchTarget = 0.5;
      this.events.onPinchStart();
      return;
    }

    // 其它区域：交给 Rust 侧做窗口拖拽跟手
    void bridge.dragStart();

    // 长按检测：按住 520ms 且没有移动 → 触发第二主动技能
    this.clearLongPress();
    this.longPressTimer = window.setTimeout(() => {
      this.longPressTimer = null;
      if (this.pointerDown && !this.pinching && !this.pointerMoved) {
        this.longPressFired = true;
        this.events.onLongPress();
      }
    }, 520);
  }

  private onPointerMove(e: PointerEvent): void {
    const { x, y } = this.toCanvas(e);
    if (this.pointerDown) {
      if (this.pinching) {
        // 捏脸过程中形变中心跟随光标
        this.pinchX = x;
        this.pinchY = y;
        return;
      }
      // 判定是否已经拖起来
      if (Math.hypot(x - this.downX, y - this.downY) > 5) {
        this.pointerMoved = true;
        this.clearLongPress();
      }
      return;
    }
    // 悬停：摸头检测
    const hotspot = this.hitTest(x, y);
    if (hotspot?.action === 'pat') {
      this.updatePatting(x, y);
    } else {
      this.stopPatting();
    }
  }

  /** 摸头悬停：眯眼 + 冒爱心 */
  private updatePatting(x: number, y: number): void {
    if (!this.patting) {
      this.patting = true;
      this.renderer.setMorph('eyeOpen', 0.3);
    }
    const moved = Math.hypot(x - this.lastHoverX, y - this.lastHoverY);
    const now = performance.now();
    if (moved > 1.5 && now - this.lastHeartAt > 160) {
      this.lastHeartAt = now;
      this.lastHoverX = x;
      this.lastHoverY = y;
      this.renderer.spawnHeart(x, y - 10);
    }
  }

  private stopPatting(): void {
    if (!this.patting) return;
    this.patting = false;
    this.renderer.resetMorph('eyeOpen');
  }

  private onPointerUp(e: PointerEvent): void {
    if (!this.pointerDown) return;
    this.clearLongPress();
    const wasPinching = this.pinching;
    const hotspot = this.downHotspot;
    const longPressFired = this.longPressFired;
    this.pointerDown = false;
    this.downHotspot = null;
    this.pinching = false;
    if (this.activePointerId !== null) {
      try {
        this.canvas.releasePointerCapture(this.activePointerId);
      } catch {
        // 忽略
      }
      this.activePointerId = null;
    }
    if (wasPinching) {
      // 松开：目标归零，弹簧带过冲恢复
      this.pinchTarget = 0;
      this.events.onPinchEnd();
      return;
    }
    // 问 Rust：这次是点击还是拖动
    void bridge.dragEnd().then((res) => {
      if (res.moved || this.pointerMoved || longPressFired) return;
      this.handleClick(hotspot);
    });
    void e;
  }

  /** 单击 / 双击判定：双击触发主动技能，单击触发摸头或唤醒 */
  private handleClick(hotspot: HotspotDef | null): void {
    const now = performance.now();
    if (now - this.lastClickAt < 360) {
      // 双击：取消待触发的单击
      if (this.pendingClickTimer !== null) {
        window.clearTimeout(this.pendingClickTimer);
        this.pendingClickTimer = null;
      }
      this.lastClickAt = 0;
      this.events.onDoubleClick();
      return;
    }
    this.lastClickAt = now;
    this.pendingClickTimer = window.setTimeout(() => {
      this.pendingClickTimer = null;
      if (hotspot?.action === 'pat') {
        this.patReaction();
        this.events.onPat();
      }
    }, 280);
  }

  private onPointerCancel(): void {
    this.clearLongPress();
    this.pointerDown = false;
    this.downHotspot = null;
    this.activePointerId = null;
    if (this.pinching) {
      this.pinching = false;
      this.pinchTarget = 0;
      this.events.onPinchEnd();
    }
  }

  /** 点头部：播 happy 动画 + 冒一圈爱心 */
  private patReaction(): void {
    this.renderer.playAnimation('happy');
    const cx = this.manifest.canvas.width / 2;
    const cy = this.manifest.canvas.height * 0.25;
    for (let i = 0; i < 5; i++) {
      this.renderer.spawnHeart(cx + (Math.random() - 0.5) * 60, cy + (Math.random() - 0.5) * 30);
    }
  }

  /** 每帧更新捏脸弹簧 */
  update(dt: number): void {
    const k = 190;
    const c = 13;
    this.pinchVelocity += (-k * (this.pinchStrength - this.pinchTarget) - c * this.pinchVelocity) * dt;
    this.pinchStrength += this.pinchVelocity * dt;
    if (this.pinchTarget === 0 && Math.abs(this.pinchStrength) < 0.002 && Math.abs(this.pinchVelocity) < 0.002) {
      this.pinchStrength = 0;
      this.pinchVelocity = 0;
    }
    this.renderer.applyPinch(this.pinchX, this.pinchY, this.pinchStrength, this.pinchRadius);
  }
}
