// 2D 叠加层（Canvas2D）：给 3D / Live2D 模型模式提供对话气泡、摸头爱心、技能粒子。
// 坐标统一使用 manifest.canvas 的逻辑尺寸（默认 200×240），与 hotspots / 交互坐标一致。

type FxShape = 'circle' | 'coin' | 'spark' | 'petal' | 'smoke' | 'drop' | 'bat';

interface Heart {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  hue: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  shape: FxShape;
  gravity: number;
  spin: number;
  angle: number;
}

interface FxPreset {
  colors: string[];
  shapes: FxShape[];
  count: number;
  from: 'center' | 'top' | 'bottom' | 'head';
  spread: number;
  vyMin: number;
  vyMax: number;
  vx: number;
  gravity: number;
  sizeMin: number;
  sizeMax: number;
  life: number;
}

const FX_PRESETS: Record<string, FxPreset> = {
  coins: { colors: ['#ffd54a', '#ffb300', '#fff1a8'], shapes: ['coin'], count: 26, from: 'top', spread: 160, vyMin: 20, vyMax: 80, vx: 40, gravity: 150, sizeMin: 3, sizeMax: 5.5, life: 1.6 },
  money_tree: { colors: ['#ffd54a', '#7ed957', '#ff6b6b', '#fff1a8'], shapes: ['coin', 'coin', 'petal'], count: 34, from: 'head', spread: 150, vyMin: -120, vyMax: -20, vx: 70, gravity: 180, sizeMin: 3, sizeMax: 5.5, life: 1.8 },
  ingots: { colors: ['#ffe066', '#ffb300'], shapes: ['coin'], count: 18, from: 'center', spread: 90, vyMin: -80, vyMax: -30, vx: 45, gravity: 140, sizeMin: 4, sizeMax: 6.5, life: 1.5 },
  fog: { colors: ['rgba(190,200,220,0.5)'], shapes: ['smoke'], count: 10, from: 'bottom', spread: 150, vyMin: -22, vyMax: -6, vx: 18, gravity: -4, sizeMin: 12, sizeMax: 24, life: 2.4 },
  smoke: { colors: ['rgba(90,90,100,0.55)'], shapes: ['smoke'], count: 10, from: 'bottom', spread: 120, vyMin: -30, vyMax: -8, vx: 16, gravity: -5, sizeMin: 10, sizeMax: 20, life: 2.2 },
  blood: { colors: ['#b3121b', '#7a0a10', '#e63946'], shapes: ['drop'], count: 22, from: 'center', spread: 90, vyMin: -60, vyMax: 40, vx: 60, gravity: 260, sizeMin: 2.5, sizeMax: 5, life: 1.4 },
  moon: { colors: ['rgba(255,245,200,0.85)'], shapes: ['circle'], count: 1, from: 'top', spread: 0, vyMin: 0, vyMax: 0, vx: 0, gravity: 0, sizeMin: 16, sizeMax: 16, life: 2.2 },
  frost: { colors: ['#dff4ff', '#9fd8ff', '#ffffff'], shapes: ['spark', 'petal'], count: 26, from: 'top', spread: 170, vyMin: 20, vyMax: 60, vx: 25, gravity: 40, sizeMin: 2, sizeMax: 4.5, life: 2.2 },
  fire: { colors: ['#ff7b00', '#ffb703', '#ff3d00'], shapes: ['circle', 'spark'], count: 28, from: 'bottom', spread: 90, vyMin: -140, vyMax: -40, vx: 40, gravity: -60, sizeMin: 2.5, sizeMax: 6, life: 1.2 },
  ghostfire: { colors: ['#7dffd4', '#3ee6c1', '#c8fff2'], shapes: ['circle', 'spark'], count: 24, from: 'center', spread: 80, vyMin: -90, vyMax: -20, vx: 40, gravity: -40, sizeMin: 2.5, sizeMax: 5.5, life: 1.6 },
  web: { colors: ['rgba(240,240,250,0.8)'], shapes: ['spark'], count: 20, from: 'center', spread: 120, vyMin: -30, vyMax: 30, vx: 60, gravity: 30, sizeMin: 2, sizeMax: 3.5, life: 1.4 },
  water: { colors: ['#4fc3f7', '#81d4fa', '#e1f5fe'], shapes: ['drop'], count: 26, from: 'bottom', spread: 120, vyMin: -160, vyMax: -50, vx: 60, gravity: 320, sizeMin: 2.5, sizeMax: 5.5, life: 1.5 },
  bats: { colors: ['#1b1b24', '#3a2a44'], shapes: ['bat'], count: 12, from: 'center', spread: 150, vyMin: -70, vyMax: 20, vx: 70, gravity: 0, sizeMin: 4, sizeMax: 7, life: 1.8 },
  sand: { colors: ['#d9c08c', '#c2a36b', '#efe0bd'], shapes: ['circle'], count: 30, from: 'center', spread: 110, vyMin: -30, vyMax: 50, vx: 80, gravity: 60, sizeMin: 1.5, sizeMax: 3.5, life: 1.5 },
  staff: { colors: ['#ffd54a', '#ff6b35', '#fff1a8'], shapes: ['spark'], count: 22, from: 'center', spread: 100, vyMin: -60, vyMax: 40, vx: 80, gravity: 60, sizeMin: 2.5, sizeMax: 5, life: 1.4 },
  cloud: { colors: ['rgba(255,255,255,0.7)', 'rgba(255,230,160,0.6)'], shapes: ['smoke'], count: 10, from: 'bottom', spread: 130, vyMin: -28, vyMax: -8, vx: 30, gravity: -4, sizeMin: 10, sizeMax: 20, life: 2 },
  runes: { colors: ['#c58cff', '#8f5cff', '#f0d8ff'], shapes: ['spark'], count: 24, from: 'center', spread: 100, vyMin: -70, vyMax: 30, vx: 60, gravity: -10, sizeMin: 2.5, sizeMax: 4.5, life: 1.6 },
  eyes: { colors: ['#ff4d4d', '#ffd54a'], shapes: ['spark'], count: 16, from: 'center', spread: 90, vyMin: -40, vyMax: 20, vx: 50, gravity: 0, sizeMin: 2.5, sizeMax: 4, life: 1.6 },
  golden: { colors: ['#ffd54a', '#fff1a8', '#ffb300'], shapes: ['spark'], count: 28, from: 'center', spread: 120, vyMin: -80, vyMax: 20, vx: 70, gravity: 20, sizeMin: 2.5, sizeMax: 5.5, life: 1.6 },
  sparkle: { colors: ['#ffffff', '#ffe9a8', '#bfe8ff'], shapes: ['spark'], count: 22, from: 'center', spread: 110, vyMin: -60, vyMax: 20, vx: 60, gravity: 10, sizeMin: 2, sizeMax: 4.5, life: 1.4 },
};
const sparklePreset = FX_PRESETS['sparkle'];
if (sparklePreset) FX_PRESETS['sparkles'] = sparklePreset;

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of text) {
    if (ch === '\n') {
      lines.push(line);
      line = '';
      continue;
    }
    const next = line + ch;
    if (ctx.measureText(next).width > maxWidth && line.length > 0) {
      lines.push(line);
      line = ch;
    } else {
      line = next;
    }
  }
  if (line.length > 0) lines.push(line);
  return lines.slice(0, 6);
}

export class Overlay2D {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly width: number;
  private readonly height: number;
  private time = 0;
  private bubble: { text: string; until: number } | null = null;
  private readonly hearts: Heart[] = [];
  private readonly particles: Particle[] = [];

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:5;';
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法创建 2D 叠加画布');
    ctx.scale(dpr, dpr);
    this.canvas = canvas;
    this.ctx = ctx;
  }

  say(text: string, holdSeconds = 3.2): void {
    this.bubble = { text, until: this.time + holdSeconds };
  }

  spawnHeart(x: number, y: number): void {
    this.hearts.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 22,
      vy: -26 - Math.random() * 18,
      life: 0,
      max: 1.1 + Math.random() * 0.4,
      size: 5 + Math.random() * 2.5,
      hue: 335 + Math.random() * 20,
    });
  }

  playFx(name: string, durationMs?: number): boolean {
    const preset = FX_PRESETS[name] ?? FX_PRESETS['sparkle'];
    if (!preset) return false;
    const lifeScale = durationMs ? Math.max(0.6, Math.min(2, durationMs / 1800)) : 1;
    const cx = this.width / 2;
    const headY = this.height * 0.26;
    for (let i = 0; i < preset.count; i++) {
      let x = cx + (Math.random() - 0.5) * preset.spread;
      let y = this.height * 0.55;
      if (preset.from === 'top') y = 6 + Math.random() * 14;
      else if (preset.from === 'bottom') y = this.height - 6 - Math.random() * 10;
      else if (preset.from === 'head') y = headY + (Math.random() - 0.5) * 24;
      if (preset.from === 'head') x = cx + (Math.random() - 0.5) * preset.spread;
      this.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 2 * preset.vx,
        vy: preset.vyMin + Math.random() * (preset.vyMax - preset.vyMin),
        life: 0,
        max: (preset.life * lifeScale) * (0.75 + Math.random() * 0.5),
        size: preset.sizeMin + Math.random() * (preset.sizeMax - preset.sizeMin),
        color: preset.colors[Math.floor(Math.random() * preset.colors.length)] ?? '#ffffff',
        shape: preset.shapes[Math.floor(Math.random() * preset.shapes.length)] ?? 'circle',
        gravity: preset.gravity,
        spin: (Math.random() - 0.5) * 6,
        angle: Math.random() * Math.PI * 2,
      });
    }
    // 粒子太多时丢掉最旧的
    if (this.particles.length > 260) this.particles.splice(0, this.particles.length - 260);
    return true;
  }

  update(dt: number): void {
    this.time += dt;
    for (let i = this.hearts.length - 1; i >= 0; i--) {
      const h = this.hearts[i];
      if (!h) continue;
      h.life += dt;
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      h.vy += 18 * dt;
      if (h.life >= h.max) this.hearts.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      if (!p) continue;
      p.life += dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.spin * dt;
      if (p.life >= p.max || p.y < -40 || p.y > this.height + 40 || p.x < -40 || p.x > this.width + 40) {
        this.particles.splice(i, 1);
      }
    }
    this.draw();
  }

  private draw(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);
    for (const p of this.particles) this.drawParticle(ctx, p);
    for (const h of this.hearts) this.drawHeart(ctx, h);
    this.drawBubble(ctx);
  }

  private drawParticle(ctx: CanvasRenderingContext2D, p: Particle): void {
    const t = p.life / p.max;
    const alpha = Math.max(0, Math.min(1, (1 - t) * 1.4)) * Math.min(1, t * 8);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = p.color;
    const s = p.size;
    switch (p.shape) {
      case 'coin':
        ctx.beginPath();
        ctx.arc(0, 0, s, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(120,80,0,0.55)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.55, 0, Math.PI * 2);
        ctx.stroke();
        break;
      case 'spark':
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const r = i % 2 === 0 ? s * 1.8 : s * 0.6;
          const a = (Math.PI / 4) * i;
          const px = Math.cos(a) * r;
          const py = Math.sin(a) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        break;
      case 'petal':
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 1.5, s * 0.75, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'smoke':
        ctx.globalAlpha = alpha * 0.55;
        ctx.beginPath();
        ctx.arc(0, 0, s * (0.8 + t * 0.6), 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'drop':
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 0.7, s * 1.3, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'bat':
        ctx.beginPath();
        ctx.moveTo(-s * 1.6, 0);
        ctx.quadraticCurveTo(-s * 0.6, -s * 1.1, 0, -s * 0.2);
        ctx.quadraticCurveTo(s * 0.6, -s * 1.1, s * 1.6, 0);
        ctx.quadraticCurveTo(s * 0.5, -s * 0.2, 0, s * 0.5);
        ctx.quadraticCurveTo(-s * 0.5, -s * 0.2, -s * 1.6, 0);
        ctx.closePath();
        ctx.fill();
        break;
      default:
        ctx.beginPath();
        ctx.arc(0, 0, s, 0, Math.PI * 2);
        ctx.fill();
        break;
    }
    ctx.restore();
  }

  private drawHeart(ctx: CanvasRenderingContext2D, h: Heart): void {
    const t = h.life / h.max;
    const alpha = Math.min(1, t * 6) * (1 - t);
    const s = h.size * (0.8 + 0.4 * Math.min(1, t * 3));
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.translate(h.x, h.y);
    ctx.fillStyle = `hsl(${h.hue}, 85%, 66%)`;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.35);
    ctx.bezierCurveTo(-s * 1.1, -s * 0.5, -s * 0.45, -s * 1.25, 0, -s * 0.45);
    ctx.bezierCurveTo(s * 0.45, -s * 1.25, s * 1.1, -s * 0.5, 0, s * 0.35);
    ctx.fill();
    ctx.restore();
  }

  private drawBubble(ctx: CanvasRenderingContext2D): void {
    if (!this.bubble) return;
    if (this.time >= this.bubble.until) {
      this.bubble = null;
      return;
    }
    const fontSize = 10;
    ctx.save();
    ctx.font = `${fontSize}px "Microsoft YaHei", "PingFang SC", sans-serif`;
    const maxTextWidth = this.width - 36;
    const lines = wrapText(ctx, this.bubble.text, maxTextWidth);
    const lineH = 13;
    const padX = 7;
    const padY = 5;
    let textW = 0;
    for (const line of lines) textW = Math.max(textW, ctx.measureText(line).width);
    const bw = Math.min(this.width - 8, textW + padX * 2);
    const bh = lines.length * lineH + padY * 2;
    const bx = (this.width - bw) / 2;
    const by = 6;
    const fade = Math.min(1, (this.bubble.until - this.time) / 0.35);
    ctx.globalAlpha = Math.max(0, fade);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(ctx, bx + 1, by + 1.5, bw, bh, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(18,20,30,0.9)';
    roundRect(ctx, bx, by, bw, bh, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1;
    roundRect(ctx, bx, by, bw, bh, 8);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(this.width / 2 - 5, by + bh - 0.5);
    ctx.lineTo(this.width / 2, by + bh + 5);
    ctx.lineTo(this.width / 2 + 5, by + bh - 0.5);
    ctx.closePath();
    ctx.fillStyle = 'rgba(18,20,30,0.9)';
    ctx.fill();
    ctx.fillStyle = '#f4f5fa';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => {
      ctx.fillText(line, this.width / 2, by + padY + lineH * (i + 0.5) + 0.5);
    });
    ctx.restore();
  }
}
