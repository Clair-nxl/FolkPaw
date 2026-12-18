// 渲染器统一接口：2D 精灵（PIXI v8）、3D（Three.js VRM/GLB）、Live2D（Cubism 4）三种后端共用同一套 API，
// 交互 / 技能 / 行为引擎只依赖这里的接口，不关心底层是哪一种渲染后端。

import type { StyleMode } from '../core/manifest';

export interface TickerLike {
  add(fn: (ticker: { deltaMS: number }) => void): void;
  stop(): void;
  start(): void;
}

export interface PetAppLike {
  canvas: HTMLCanvasElement;
  ticker: TickerLike;
}

export interface PetRendererApi {
  readonly app: PetAppLike;
  readonly fps: number;
  /** 兼容 2D 伪骨骼的当前动画名（3D / Live2D 里用于调试展示） */
  readonly rig: { currentName: string };
  getMorphState(): ReadonlyMap<string, number | string>;
  setStyleMode(mode: StyleMode, goreLevel: 0 | 1 | 2): void;
  say(text: string, holdSeconds?: number): void;
  update(dt: number): void;
  playSquash(strength: number): void;
  setTilt(radians: number): void;
  playAnimation(name: string): boolean;
  setMorph(name: string, value: number | string): void;
  resetMorph(name: string): void;
  spawnHeart(x: number, y: number): void;
  applyPinch(canvasX: number, canvasY: number, strength: number, radius: number): void;
  setDefaultFxVisible(visible: boolean): void;
  playFx(name: string, durationMs?: number): boolean;
}

/** 轻量 rAF 定时器：给 3D / Live2D 渲染器提供与 PIXI Ticker 相同的 add/stop/start 接口 */
export class RafTicker implements TickerLike {
  private readonly callbacks: Array<(ticker: { deltaMS: number }) => void> = [];
  private running = false;
  private rafId = 0;
  private last = 0;

  add(fn: (ticker: { deltaMS: number }) => void): void {
    this.callbacks.push(fn);
    if (!this.running) this.start();
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now: number): void => {
      if (!this.running) return;
      const deltaMS = Math.min(Math.max(now - this.last, 0), 100);
      this.last = now;
      for (const cb of this.callbacks) cb({ deltaMS });
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }
}
