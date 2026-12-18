// 程序化特效系统：全部用 PIXI Graphics 现画，不依赖额外素材
// 每个预设返回一个 Effect（容器 + 每帧 update），播完自动销毁。
// 支持：coins / money_tree / ingots / fog / moon / frost / fire / ghostfire / web /
//       water / bats / sand / smoke / blood / staff / cloud / runes / eyes / golden / sparkle

import { Container, Graphics } from 'pixi.js';

export interface FxHost {
  behind: Container;
  front: Container;
  width: number;
  height: number;
}

type LayerName = 'behind' | 'front';

interface Effect {
  layer: LayerName;
  container: Container;
  duration: number;
  elapsed: number;
  update(dt: number, t: number): void;
}

type ShapeKind = 'circle' | 'star' | 'rect' | 'streak' | 'flake' | 'coin' | 'bat' | 'rune' | 'drop';

function rand(a: number, b: number): number {
  return a + Math.random() * (b - a);
}

function pickColor(color: number | number[]): number {
  if (typeof color === 'number') return color;
  return color[Math.floor(Math.random() * color.length)] ?? 0xffffff;
}

/** 生成一个粒子形状（局部原点） */
function makeShape(kind: ShapeKind, color: number, size: number): Graphics {
  const g = new Graphics();
  switch (kind) {
    case 'circle':
      g.circle(0, 0, size).fill({ color });
      break;
    case 'star': {
      const k = size * 0.28;
      g.poly([0, -size, k, -k, size, 0, k, k, 0, size, -k, k, -size, 0, -k, -k]).fill({ color });
      break;
    }
    case 'rect':
      g.roundRect(-size, -size * 0.5, size * 2, size, size * 0.2).fill({ color });
      break;
    case 'streak':
      g.roundRect(-size * 0.14, -size * 1.7, size * 0.28, size * 3.4, size * 0.12).fill({ color });
      break;
    case 'flake':
      g.moveTo(-size, 0).lineTo(size, 0)
        .moveTo(0, -size).lineTo(0, size)
        .moveTo(-size * 0.7, -size * 0.7).lineTo(size * 0.7, size * 0.7)
        .moveTo(size * 0.7, -size * 0.7).lineTo(-size * 0.7, size * 0.7)
        .stroke({ width: Math.max(0.8, size * 0.22), color });
      break;
    case 'coin':
      g.circle(0, 0, size).fill({ color }).stroke({ width: Math.max(1, size * 0.2), color: 0xb8862a });
      g.rect(-size * 0.3, -size * 0.3, size * 0.6, size * 0.6).fill({ color: 0x8a5a1e });
      g.circle(-size * 0.36, -size * 0.36, size * 0.18).fill({ color: 0xffffff, alpha: 0.75 });
      break;
    case 'bat':
      g.poly([0, -size * 0.3, -size, -size * 0.75, -size * 0.6, 0, -size * 1.15, size * 0.5, -size * 0.3, size * 0.3,
        0, size * 0.65, size * 0.3, size * 0.3, size * 1.15, size * 0.5, size * 0.6, 0, size, -size * 0.75]).fill({ color });
      break;
    case 'rune':
      g.roundRect(-size * 0.5, -size * 0.9, size, size * 1.8, size * 0.12).fill({ color: 0xf2e3a0 }).stroke({ width: 1, color: 0xb89a4a });
      g.moveTo(-size * 0.22, -size * 0.4).lineTo(size * 0.2, size * 0.4)
        .moveTo(size * 0.22, -size * 0.35).lineTo(-size * 0.18, size * 0.35)
        .stroke({ width: Math.max(0.8, size * 0.12), color: 0xb3261e });
      break;
    case 'drop':
      g.circle(0, size * 0.2, size * 0.6).fill({ color });
      g.poly([0, -size, -size * 0.42, size * 0.1, size * 0.42, size * 0.1]).fill({ color });
      break;
  }
  return g;
}

interface ParticleCfg {
  layer: LayerName;
  kind: ShapeKind;
  color: number | number[];
  count: number;
  size: [number, number];
  x: [number, number];
  y: [number, number];
  vx?: [number, number];
  vy?: [number, number];
  gravity?: number;
  drag?: number;
  spin?: [number, number];
  bounceY?: number;
  life: [number, number];
  delay?: [number, number];
  alpha?: number;
  coinSpin?: boolean;
  wobble?: number;
  fadeIn?: number;
  fadeOut?: number;
}

interface Particle {
  node: Graphics;
  active: boolean;
  x0: number;
  y0: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  phase: number;
  delay: number;
  life: number;
  scale: number;
  alpha: number;
}

/** 通用粒子特效 */
function particles(_host: FxHost, cfg: ParticleCfg, durationOverride?: number): Effect {
  const container = new Container();
  const list: Particle[] = [];
  let maxEnd = 0;
  for (let i = 0; i < cfg.count; i++) {
    const size = rand(cfg.size[0], cfg.size[1]);
    const color = pickColor(cfg.color);
    const node = makeShape(cfg.kind, color, size);
    node.visible = false;
    container.addChild(node);
    const delay = cfg.delay ? rand(cfg.delay[0], cfg.delay[1]) : 0;
    const life = rand(cfg.life[0], cfg.life[1]);
    maxEnd = Math.max(maxEnd, delay + life);
    list.push({
      node,
      active: false,
      x0: rand(cfg.x[0], cfg.x[1]),
      y0: rand(cfg.y[0], cfg.y[1]),
      vx: cfg.vx ? rand(cfg.vx[0], cfg.vx[1]) : 0,
      vy: cfg.vy ? rand(cfg.vy[0], cfg.vy[1]) : 0,
      rot: cfg.spin ? rand(0, Math.PI * 2) : 0,
      spin: cfg.spin ? rand(cfg.spin[0], cfg.spin[1]) : 0,
      phase: rand(0, Math.PI * 2),
      delay,
      life,
      scale: size,
      alpha: cfg.alpha ?? 1,
    });
  }
  const duration = durationOverride ?? maxEnd + 0.05;
  return {
    layer: cfg.layer,
    container,
    duration,
    elapsed: 0,
    update(dt, t) {
      for (const p of list) {
        if (t < p.delay) continue;
        if (!p.active) {
          p.active = true;
          p.node.visible = true;
          p.node.position.set(p.x0, p.y0);
        }
        const local = t - p.delay;
        if (local > p.life) {
          p.node.visible = false;
          continue;
        }
        p.vy += (cfg.gravity ?? 0) * dt;
        if (cfg.drag) {
          const k = Math.max(0, 1 - cfg.drag * dt);
          p.vx *= k;
          p.vy *= k;
        }
        let nx = p.node.x + p.vx * dt;
        let ny = p.node.y + p.vy * dt;
        if (cfg.wobble) nx += Math.sin(p.phase + t * 4) * cfg.wobble * dt;
        if (cfg.bounceY !== undefined && ny > cfg.bounceY && p.vy > 0) {
          ny = cfg.bounceY;
          p.vy = -p.vy * 0.45;
          p.vx *= 0.82;
        }
        p.node.position.set(nx, ny);
        p.rot += p.spin * dt;
        p.node.rotation = p.rot;
        if (cfg.coinSpin) {
          const sx = Math.cos(p.phase + t * 9);
          p.node.scale.set(Math.abs(sx) < 0.25 ? 0.25 : sx, 1);
        }
        const fin = cfg.fadeIn ?? 0.12;
        const fout = cfg.fadeOut ?? 0.4;
        const aIn = fin > 0 ? Math.min(1, local / fin) : 1;
        const aOut = fout > 0 ? Math.min(1, Math.max(0, (p.life - local) / fout)) : 1;
        p.node.alpha = p.alpha * aIn * aOut;
      }
    },
  };
}

/** 通用软雾/烟团特效 */
function mist(host: FxHost, layer: LayerName, colors: number[], count: number, yRange: [number, number], rise: number, durationOverride?: number): Effect {
  const container = new Container();
  const blobs: { node: Graphics; vx: number; vy: number; phase: number; life: number; delay: number; baseAlpha: number }[] = [];
  let maxEnd = 0;
  for (let i = 0; i < count; i++) {
    const r = rand(18, 42);
    const g = new Graphics();
    g.circle(0, 0, r).fill({ color: pickColor(colors), alpha: 1 });
    g.circle(r * 0.6, r * 0.2, r * 0.7).fill({ color: pickColor(colors), alpha: 1 });
    g.circle(-r * 0.55, r * 0.25, r * 0.6).fill({ color: pickColor(colors), alpha: 1 });
    g.visible = false;
    container.addChild(g);
    const life = rand(1.6, 2.6);
    const delay = rand(0, 0.5);
    maxEnd = Math.max(maxEnd, delay + life);
    blobs.push({ node: g, vx: rand(-16, 16), vy: rise * rand(0.7, 1.3), phase: rand(0, 6.28), life, delay, baseAlpha: rand(0.1, 0.22) });
  }
  const duration = durationOverride ?? maxEnd + 0.05;
  return {
    layer,
    container,
    duration,
    elapsed: 0,
    update(dt, t) {
      for (const b of blobs) {
        if (t < b.delay) continue;
        const local = t - b.delay;
        if (local > b.life) {
          b.node.visible = false;
          continue;
        }
        if (!b.node.visible) {
          b.node.visible = true;
          b.node.x = rand(-10, host.width + 10);
          b.node.y = rand(yRange[0], yRange[1]);
        }
        b.node.x += (b.vx + Math.sin(b.phase + t * 1.6) * 10) * dt;
        b.node.y += b.vy * dt;
        const aIn = Math.min(1, local / 0.5);
        const aOut = Math.min(1, Math.max(0, (b.life - local) / 0.7));
        b.node.alpha = b.baseAlpha * aIn * aOut;
      }
    },
  };
}

/** 摇钱树：从宠物身后长出来，挂满铜钱与红包，金币叮当落下 */
function moneyTree(host: FxHost, durationOverride?: number): Effect {
  const layer: LayerName = 'behind';
  const container = new Container();
  const tree = new Container();
  tree.position.set(host.width / 2, host.height - 4);
  tree.pivot.set(0, 0);
  tree.scale.set(1, 0.05);
  container.addChild(tree);

  // 树干与枝杈（树冠抬高到宠物头顶两侧，避免被身体挡住）
  const trunk = new Graphics();
  trunk.moveTo(0, 0).lineTo(0, -150).stroke({ width: 11, color: 0x7a4a24 });
  trunk.moveTo(0, -84).lineTo(-46, -118).moveTo(0, -100).lineTo(46, -130)
    .moveTo(0, -126).lineTo(-30, -156).moveTo(0, -134).lineTo(30, -160)
    .stroke({ width: 6, color: 0x8a5a2e });
  tree.addChild(trunk);

  // 树冠铜钱 + 红包
  const canopy = new Container();
  canopy.position.set(0, -174);
  tree.addChild(canopy);
  for (let i = 0; i < 32; i++) {
    const ang = (i / 32) * Math.PI * 2;
    const rad = i % 3 === 0 ? rand(0.3, 0.55) : rand(0.62, 1);
    const coin = makeShape('coin', 0xffd75e, rand(5.5, 8.5));
    coin.position.set(Math.cos(ang) * 64 * rad, Math.sin(ang) * 40 * rad);
    canopy.addChild(coin);
  }
  for (let i = 0; i < 8; i++) {
    const env = new Graphics();
    env.roundRect(-5, -8, 10, 16, 2).fill({ color: 0xd83a32 }).stroke({ width: 1, color: 0xffd75e });
    env.circle(0, 0, 2).fill({ color: 0xffd75e });
    env.position.set(rand(-58, 58), rand(-34, 34));
    env.rotation = rand(-0.3, 0.3);
    canopy.addChild(env);
  }

  // 落下的金币
  const fall = new Container();
  container.addChild(fall);
  const drops: { node: Graphics; x: number; y: number; vx: number; vy: number; delay: number; phase: number }[] = [];
  for (let i = 0; i < 18; i++) {
    const node = makeShape('coin', 0xffd75e, rand(4.5, 7));
    node.visible = false;
    fall.addChild(node);
    drops.push({ node, x: host.width / 2 + rand(-48, 48), y: rand(48, 96), vx: rand(-18, 18), vy: rand(-20, 20), delay: 0.35 + i * 0.07, phase: rand(0, 6.28) });
  }

  const duration = durationOverride ?? 3.6;
  return {
    layer,
    container,
    duration,
    elapsed: 0,
    update(dt, t) {
      // 树体弹性生长
      const g = Math.min(1, t / 0.5);
      const back = 1 + 2.2 * Math.pow(g - 1, 3) + 1.2 * Math.pow(g - 1, 2);
      tree.scale.set(0.7 + 0.3 * g, Math.max(0.05, g < 1 ? back : 1));
      canopy.rotation = Math.sin(t * 2.2) * 0.07;
      const fadeOut = Math.min(1, Math.max(0, (duration - t) / 0.6));
      container.alpha = fadeOut;
      for (const d of drops) {
        if (t < d.delay) continue;
        if (!d.node.visible) d.node.visible = true;
        d.vy += 420 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        if (d.y > host.height - 10 && d.vy > 0) {
          d.y = host.height - 10;
          d.vy = -d.vy * 0.42;
          d.vx *= 0.8;
        }
        d.node.position.set(d.x, d.y);
        d.node.scale.x = Math.max(0.25, Math.abs(Math.cos(d.phase + t * 8)));
      }
    },
  };
}

/** 聚宝盆：盆里咕嘟咕嘟冒金元宝 */
function ingots(host: FxHost, durationOverride?: number): Effect {
  const layer: LayerName = 'front';
  const container = new Container();
  const cx = host.width / 2;
  const bowlY = host.height - 18;

  // 聚宝盆
  const bowl = new Graphics();
  bowl.poly([cx - 34, bowlY - 20, cx + 34, bowlY - 20, cx + 24, bowlY + 6, cx - 24, bowlY + 6]).fill({ color: 0xb3261e }).stroke({ width: 2, color: 0xffd75e });
  bowl.ellipse(cx, bowlY - 20, 34, 9).fill({ color: 0x7a1a16 }).stroke({ width: 2, color: 0xffd75e });
  bowl.roundRect(cx - 34, bowlY - 24, 68, 8, 4).fill({ color: 0xffd75e });
  container.addChild(bowl);

  // 元宝：用梯形+椭圆组合
  const makeIngot = (s: number): Graphics => {
    const g = new Graphics();
    g.poly([-s, s * 0.15, -s * 0.62, s * 0.62, s * 0.62, s * 0.62, s, s * 0.15, s * 0.74, s * 0.86, -s * 0.74, s * 0.86]).fill({ color: 0xffd75e }).stroke({ width: 1.4, color: 0xb8862a });
    g.ellipse(0, -s * 0.02, s * 0.82, s * 0.36).fill({ color: 0xffeaa0 }).stroke({ width: 1.2, color: 0xb8862a });
    g.ellipse(0, -s * 0.2, s * 0.34, s * 0.24).fill({ color: 0xffd75e });
    return g;
  };

  const items: { node: Graphics; vx: number; vy: number; delay: number; phase: number; size: number }[] = [];
  for (let i = 0; i < 12; i++) {
    const s = rand(7, 11);
    const node = makeIngot(s);
    node.visible = false;
    container.addChild(node);
    items.push({ node, vx: rand(-46, 46), vy: rand(-250, -170), delay: 0.15 + i * 0.12, phase: rand(0, 6.28), size: s });
  }
  const stars = particles(host, { layer, kind: 'star', color: [0xffeaa0, 0xffd75e], count: 10, size: [2.5, 4.5], x: [cx - 50, cx + 50], y: [bowlY - 110, bowlY - 40], vx: [-12, 12], vy: [-30, -8], life: [0.7, 1.2], delay: [0.1, 0.8] }, durationOverride);
  // 把星星合并进同一个容器，由本 effect 统一销毁
  const starsProxy = stars.container;
  container.addChild(starsProxy);

  const duration = durationOverride ?? 2.4;
  return {
    layer,
    container,
    duration,
    elapsed: 0,
    update(dt, t) {
      starsProxy.visible = true;
      stars.update(dt, t);
      for (const it of items) {
        if (t < it.delay) continue;
        if (!it.node.visible) {
          it.node.visible = true;
          it.node.position.set(cx + rand(-16, 16), bowlY - 22);
        }
        it.vy += 520 * dt;
        it.node.x += it.vx * dt;
        it.node.y += it.vy * dt;
        it.node.rotation = Math.sin(it.phase + t * 6) * 0.25;
        if (it.node.y > bowlY - 18 && it.vy > 0) {
          it.node.visible = false;
        }
      }
      container.alpha = Math.min(1, Math.max(0, (duration - t) / 0.35));
    },
  };
}

/** 血月：从宠物身后升起的大红月 + 薄雾 + 蝙蝠剪影 */
function bloodMoon(host: FxHost, durationOverride?: number): Effect {
  const layer: LayerName = 'behind';
  const container = new Container();
  const cx = host.width / 2;
  const moon = new Graphics();
  moon.circle(0, 0, 46).fill({ color: 0xd83a2e, alpha: 0.28 });
  moon.circle(0, 0, 36).fill({ color: 0xe8503a, alpha: 0.55 });
  moon.circle(0, 0, 28).fill({ color: 0xff6b4a });
  moon.circle(-8, -8, 6).fill({ color: 0xd83a2e, alpha: 0.5 });
  moon.circle(9, 6, 4).fill({ color: 0xd83a2e, alpha: 0.45 });
  moon.position.set(cx, 150);
  moon.alpha = 0;
  container.addChild(moon);

  const fog = mist(host, layer, [0x5a1418, 0x3a0e14], 8, [110, 220], -10, durationOverride);
  container.addChild(fog.container);

  const bats = particles(host, { layer, kind: 'bat', color: 0x1a0c12, count: 12, size: [5, 9], x: [-10, host.width + 10], y: [30, 140], vx: [-140, 140], vy: [-18, 18], wobble: 26, life: [1.2, 2.0], delay: [0.1, 0.9], spin: [-1, 1] }, durationOverride);
  container.addChild(bats.container);

  const duration = durationOverride ?? 2.8;
  return {
    layer,
    container,
    duration,
    elapsed: 0,
    update(dt, t) {
      const rise = Math.min(1, t / 0.6);
      moon.y = 160 - rise * 78 + Math.sin(t * 1.4) * 2;
      moon.alpha = Math.min(1, t / 0.4) * Math.min(1, Math.max(0, (duration - t) / 0.5));
      fog.update(dt, t);
      bats.update(dt, t);
    },
  };
}

/** 冰霜：屏幕边缘结霜 + 飘雪 + 冰晶 */
function frost(host: FxHost, durationOverride?: number): Effect {
  const layer: LayerName = 'front';
  const container = new Container();
  const snow = particles(host, { layer, kind: 'flake', color: [0xffffff, 0xcdefff, 0xa8e0ff], count: 26, size: [2.5, 5], x: [-10, host.width + 10], y: [-10, 40], vx: [-14, 14], vy: [26, 60], wobble: 14, life: [1.8, 2.8], delay: [0, 0.6], alpha: 0.85, spin: [-1.2, 1.2], fadeOut: 0.6 }, durationOverride);
  container.addChild(snow.container);

  const crystals = particles(host, { layer, kind: 'star', color: [0xd8f6ff, 0x9fe4ff], count: 8, size: [3, 6], x: [10, host.width - 10], y: [20, host.height - 20], vx: [-6, 6], vy: [-10, 4], life: [1.0, 1.8], delay: [0, 0.5], alpha: 0.9 }, durationOverride);
  container.addChild(crystals.container);

  // 四角结霜
  const corners = new Graphics();
  const edge = (x: number, y: number, dx: number, dy: number): void => {
    corners.moveTo(x, y).lineTo(x + dx * 34, y + dy * 10).lineTo(x + dx * 16, y + dy * 22).lineTo(x + dx * 6, y + dy * 40).lineTo(x, y).fill({ color: 0xcdefff, alpha: 0.35 });
  };
  edge(0, 0, 1, 1);
  edge(host.width, 0, -1, 1);
  edge(0, host.height, 1, -1);
  edge(host.width, host.height, -1, -1);
  corners.alpha = 0;
  container.addChild(corners);

  const duration = durationOverride ?? 2.8;
  return {
    layer,
    container,
    duration,
    elapsed: 0,
    update(dt, t) {
      snow.update(dt, t);
      crystals.update(dt, t);
      corners.alpha = Math.min(1, t / 0.4) * Math.min(1, Math.max(0, (duration - t) / 0.6)) * 0.9;
    },
  };
}

/** 火焰/鬼火：中心火苗 + 上升火星（palette 可换色） */
function fireEffect(host: FxHost, durationOverride: number | undefined, palette: { core: number[]; ember: number[]; y: [number, number]; spread: number }): Effect {
  const layer: LayerName = 'front';
  const container = new Container();
  const cx = host.width / 2;
  const flames = particles(host, {
    layer, kind: 'circle', color: palette.core, count: 18, size: [7, 15],
    x: [cx - palette.spread, cx + palette.spread], y: [palette.y[0], palette.y[1]],
    vx: [-10, 10], vy: [-110, -50], gravity: -30, wobble: 22, life: [0.5, 1.0], delay: [0, 0.9], alpha: 0.7, fadeIn: 0.15, fadeOut: 0.35,
  }, durationOverride);
  container.addChild(flames.container);
  const embers = particles(host, {
    layer, kind: 'circle', color: palette.ember, count: 16, size: [1.4, 2.8],
    x: [cx - palette.spread - 12, cx + palette.spread + 12], y: [palette.y[0] - 8, palette.y[1]],
    vx: [-22, 22], vy: [-130, -60], gravity: -18, wobble: 18, life: [0.7, 1.4], delay: [0.1, 1.0], alpha: 0.95,
  }, durationOverride);
  container.addChild(embers.container);
  const duration = durationOverride ?? 2.6;
  return {
    layer,
    container,
    duration,
    elapsed: 0,
    update(dt, t) {
      flames.update(dt, t);
      embers.update(dt, t);
    },
  };
}

/** 蛛网：角落织网 + 小蜘蛛爬动 */
function web(host: FxHost, durationOverride?: number): Effect {
  const layer: LayerName = 'behind';
  const container = new Container();
  const g = new Graphics();
  const ox = 0;
  const oy = 0;
  const spokes = 6;
  const rings = [26, 48, 70, 92];
  for (let s = 0; s <= spokes; s++) {
    const ang = (s / spokes) * (Math.PI / 2);
    g.moveTo(ox, oy).lineTo(ox + Math.cos(ang) * 100, oy + Math.sin(ang) * 100);
  }
  for (const r of rings) {
    for (let s = 0; s < spokes; s++) {
      const a1 = (s / spokes) * (Math.PI / 2);
      const a2 = ((s + 1) / spokes) * (Math.PI / 2);
      g.moveTo(ox + Math.cos(a1) * r, oy + Math.sin(a1) * r).lineTo(ox + Math.cos(a2) * r, oy + Math.sin(a2) * r);
    }
  }
  g.stroke({ width: 1.2, color: 0xd8d2e8, alpha: 0.75 });
  g.alpha = 0;
  container.addChild(g);

  // 右下角第二张网
  const g2 = new Graphics();
  for (let s = 0; s <= 4; s++) {
    const ang = Math.PI + (s / 4) * (Math.PI / 2);
    g2.moveTo(host.width, host.height).lineTo(host.width + Math.cos(ang) * 70, host.height + Math.sin(ang) * 70);
  }
  for (const r of [20, 38, 56]) {
    for (let s = 0; s < 4; s++) {
      const a1 = Math.PI + (s / 4) * (Math.PI / 2);
      const a2 = Math.PI + ((s + 1) / 4) * (Math.PI / 2);
      g2.moveTo(host.width + Math.cos(a1) * r, host.height + Math.sin(a1) * r).lineTo(host.width + Math.cos(a2) * r, host.height + Math.sin(a2) * r);
    }
  }
  g2.stroke({ width: 1.2, color: 0xd8d2e8, alpha: 0.65 });
  g2.alpha = 0;
  container.addChild(g2);

  const spider = new Graphics();
  spider.circle(0, 0, 4).fill({ color: 0x1c1420 });
  spider.circle(0, -4, 2.4).fill({ color: 0x2a1e30 });
  for (let i = 0; i < 3; i++) {
    const off = -3 + i * 3;
    spider.moveTo(-2, off).lineTo(-9, off - 2).moveTo(2, off).lineTo(9, off - 2).stroke({ width: 1.2, color: 0x1c1420 });
  }
  container.addChild(spider);

  const duration = durationOverride ?? 2.6;
  return {
    layer,
    container,
    duration,
    elapsed: 0,
    update(_dt, t) {
      const k = Math.min(1, t / 0.5) * Math.min(1, Math.max(0, (duration - t) / 0.5));
      g.alpha = k * 0.9;
      g2.alpha = k * 0.8;
      spider.visible = t > 0.4 && t < duration - 0.4;
      spider.position.set(18 + Math.sin(t * 1.2) * 14, 18 + Math.cos(t * 1.2) * 10);
      spider.rotation = Math.sin(t * 1.2) * 0.6;
    },
  };
}

/** 水波/水漫：三层波浪从底部涨起再退去 */
function water(host: FxHost, durationOverride?: number): Effect {
  const layer: LayerName = 'front';
  const container = new Container();
  const waves: { g: Graphics; base: number; color: number; alpha: number; speed: number; amp: number }[] = [
    { g: new Graphics(), base: host.height - 30, color: 0x2f7fc4, alpha: 0.78, speed: 2.2, amp: 5 },
    { g: new Graphics(), base: host.height - 18, color: 0x4fa6e0, alpha: 0.6, speed: 3.1, amp: 6 },
    { g: new Graphics(), base: host.height - 6, color: 0x9bdcf7, alpha: 0.45, speed: 4.0, amp: 4 },
  ];
  for (const w of waves) container.addChild(w.g);
  const drops = particles(host, { layer, kind: 'drop', color: [0xcdefff, 0x8fd4f5], count: 14, size: [2, 4], x: [20, host.width - 20], y: [150, 220], vx: [-30, 30], vy: [-150, -80], gravity: 380, life: [0.6, 1.0], delay: [0.2, 0.8], alpha: 0.85 }, durationOverride);
  container.addChild(drops.container);

  const duration = durationOverride ?? 3.0;
  return {
    layer,
    container,
    duration,
    elapsed: 0,
    update(dt, t) {
      // 涨潮 0.5s → 维持 → 退潮
      const riseIn = Math.min(1, t / 0.5);
      const riseOut = Math.min(1, Math.max(0, (duration - t) / 1.0));
      const level = Math.min(riseIn, riseOut);
      const swell = level * 74;
      for (const w of waves) {
        w.g.clear();
        const yBase = w.base - swell;
        const pts: number[] = [0, host.height];
        for (let x = 0; x <= host.width; x += 8) {
          const y = yBase + Math.sin(x * 0.07 + t * w.speed) * w.amp + Math.sin(x * 0.15 - t * w.speed * 1.3) * w.amp * 0.4;
          pts.push(x, y);
        }
        pts.push(host.width, host.height);
        w.g.poly(pts).fill({ color: w.color, alpha: w.alpha });
        // 浪尖白沫
        for (let x = 10; x <= host.width - 10; x += 26) {
          const y = yBase + Math.sin(x * 0.07 + t * w.speed) * w.amp;
          w.g.circle(x, y, 2.2).fill({ color: 0xffffff, alpha: 0.55 * level });
        }
        w.g.alpha = Math.min(1, level * 1.6);
      }
      drops.update(dt, t);
    },
  };
}

/** 如意金箍棒：金色神针从天而降 + 冲击波 + 星光 */
function staff(host: FxHost, durationOverride?: number): Effect {
  const layer: LayerName = 'front';
  const container = new Container();
  const cx = host.width / 2;
  const rod = new Graphics();
  rod.roundRect(-5, -95, 10, 190, 5).fill({ color: 0xffcf4a }).stroke({ width: 2, color: 0xb8741a });
  rod.roundRect(-6, -95, 12, 16, 4).fill({ color: 0xffe9a0 }).stroke({ width: 1.5, color: 0xb8741a });
  rod.roundRect(-6, 79, 12, 16, 4).fill({ color: 0xffe9a0 }).stroke({ width: 1.5, color: 0xb8741a });
  rod.position.set(cx, -140);
  rod.alpha = 0;
  container.addChild(rod);

  const ring = new Graphics();
  ring.circle(0, 0, 10).stroke({ width: 3, color: 0xffe9a0 });
  ring.position.set(cx, host.height - 16);
  ring.alpha = 0;
  container.addChild(ring);

  const stars = particles(host, { layer, kind: 'star', color: [0xffe9a0, 0xffcf4a, 0xffffff], count: 18, size: [2.5, 5], x: [cx - 40, cx + 40], y: [70, 210], vx: [-110, 110], vy: [-110, 40], drag: 1.6, life: [0.6, 1.2], delay: [0.3, 0.6], alpha: 0.95 }, durationOverride);
  container.addChild(stars.container);

  const duration = durationOverride ?? 1.9;
  return {
    layer,
    container,
    duration,
    elapsed: 0,
    update(dt, t) {
      // 落下 → 顿一下 → 收回
      let y = -140;
      if (t < 0.28) {
        const k = t / 0.28;
        y = -140 + 290 * (1 - Math.pow(1 - k, 3));
      } else if (t < 1.0) {
        y = 150 + Math.sin((t - 0.28) * 18) * 2;
      } else {
        const k = Math.min(1, (t - 1.0) / 0.45);
        y = 150 - 290 * k * k;
      }
      rod.y = y;
      rod.alpha = t < 0.12 ? t / 0.12 : t > duration - 0.3 ? Math.max(0, (duration - t) / 0.3) : 1;
      const rk = Math.max(0, Math.min(1, (t - 0.28) / 0.7));
      ring.alpha = rk > 0 ? (1 - rk) * 0.9 : 0;
      ring.scale.set(1 + rk * 8);
      stars.update(dt, t);
    },
  };
}

/** 筋斗云：脚下翻涌的云团 + 金色星点 */
function cloud(host: FxHost, durationOverride?: number): Effect {
  const layer: LayerName = 'behind';
  const container = new Container();
  const cx = host.width / 2;
  const puffs: { node: Graphics; phase: number; r: number }[] = [];
  for (let i = 0; i < 9; i++) {
    const r = rand(12, 22);
    const g = new Graphics();
    g.circle(0, 0, r).fill({ color: i % 2 === 0 ? 0xf2f6ff : 0xd8e6ff, alpha: 0.9 });
    g.position.set(cx + rand(-46, 46), host.height - 12 + rand(-10, 6));
    container.addChild(g);
    puffs.push({ node: g, phase: rand(0, 6.28), r });
  }
  const swirl = particles(host, { layer, kind: 'star', color: [0xffe9a0, 0xffcf4a], count: 12, size: [2, 4], x: [cx - 50, cx + 50], y: [host.height - 60, host.height - 10], vx: [-26, 26], vy: [-60, -18], life: [0.8, 1.4], delay: [0, 0.7], alpha: 0.9 }, durationOverride);
  container.addChild(swirl.container);
  const duration = durationOverride ?? 2.2;
  return {
    layer,
    container,
    duration,
    elapsed: 0,
    update(dt, t) {
      const k = Math.min(1, t / 0.35) * Math.min(1, Math.max(0, (duration - t) / 0.5));
      for (const p of puffs) {
        p.node.y += Math.sin(p.phase + t * 5) * 0.4;
        p.node.x += Math.cos(p.phase + t * 3) * 0.25;
        p.node.alpha = 0.9 * k;
        p.node.scale.set(0.8 + 0.25 * Math.sin(p.phase + t * 4));
      }
      swirl.update(dt, t);
    },
  };
}

/** 多眼：黑暗中若干只发光的眼睛眨动 */
function manyEyes(host: FxHost, durationOverride?: number): Effect {
  const layer: LayerName = 'front';
  const container = new Container();
  const pairs: { node: Container; phase: number; delay: number }[] = [];
  const colors = [0xffd75e, 0xff5a4a, 0x9fffe0];
  for (let i = 0; i < 7; i++) {
    const pair = new Container();
    const color = colors[i % colors.length] ?? 0xffd75e;
    const scale = rand(0.7, 1.2);
    for (const dx of [-6, 6]) {
      const eye = new Graphics();
      eye.ellipse(0, 0, 4.5, 3).fill({ color });
      eye.ellipse(0, 0, 1.2, 3).fill({ color: 0x140c12 });
      eye.position.set(dx, 0);
      pair.addChild(eye);
    }
    pair.position.set(rand(24, host.width - 24), rand(40, host.height - 60));
    pair.scale.set(scale);
    pair.visible = false;
    container.addChild(pair);
    pairs.push({ node: pair, phase: rand(0, 6.28), delay: rand(0, 0.8) });
  }
  const duration = durationOverride ?? 2.4;
  return {
    layer,
    container,
    duration,
    elapsed: 0,
    update(_dt, t) {
      for (const p of pairs) {
        if (t < p.delay) continue;
        const local = t - p.delay;
        const blink = Math.max(0.08, Math.abs(Math.cos(local * 2.2 + p.phase)));
        p.node.visible = true;
        p.node.scale.y = blink;
        p.node.alpha = Math.min(1, local / 0.2) * Math.min(1, Math.max(0, (duration - t) / 0.4));
      }
    },
  };
}

/** 金光：旋转光芒 + 扩散光环 + 星点 */
function golden(host: FxHost, durationOverride?: number): Effect {
  const layer: LayerName = 'front';
  const container = new Container();
  const cx = host.width / 2;
  const cy = host.height * 0.46;
  const rays = new Graphics();
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const a1 = ang - 0.09;
    const a2 = ang + 0.09;
    rays.poly([0, 0, Math.cos(a1) * 120, Math.sin(a1) * 120, Math.cos(a2) * 120, Math.sin(a2) * 120]).fill({ color: 0xffe9a0, alpha: 0.42 });
  }
  rays.position.set(cx, cy);
  rays.alpha = 0;
  container.addChild(rays);

  const halo = new Graphics();
  halo.circle(0, 0, 22).stroke({ width: 3, color: 0xffe9a0 });
  halo.position.set(cx, cy);
  halo.alpha = 0;
  container.addChild(halo);

  const stars = particles(host, { layer, kind: 'star', color: [0xffe9a0, 0xffffff, 0xffd75e], count: 20, size: [2.5, 5.5], x: [cx - 30, cx + 30], y: [cy - 30, cy + 30], vx: [-110, 110], vy: [-120, 60], drag: 1.4, life: [0.6, 1.2], delay: [0.05, 0.5], alpha: 0.95 }, durationOverride);
  container.addChild(stars.container);

  const duration = durationOverride ?? 2.0;
  return {
    layer,
    container,
    duration,
    elapsed: 0,
    update(dt, t) {
      const k = Math.min(1, t / 0.35) * Math.min(1, Math.max(0, (duration - t) / 0.5));
      rays.rotation = t * 0.9;
      rays.alpha = k * 0.9;
      rays.scale.set(0.7 + 0.3 * Math.min(1, t / 0.5));
      const hk = Math.max(0, Math.min(1, (t - 0.1) / 1.0));
      halo.alpha = hk > 0 && hk < 1 ? (1 - hk) * 0.9 : 0;
      halo.scale.set(1 + hk * 5);
      stars.update(dt, t);
    },
  };
}

/** 符纸：黄色符纸打着旋飘落 + 朱砂星点 */
function runes(host: FxHost, durationOverride?: number): Effect {
  const layer: LayerName = 'front';
  const container = new Container();
  const papers = particles(host, { layer, kind: 'rune', color: 0xf2e3a0, count: 12, size: [6, 9], x: [-10, host.width + 10], y: [-20, 60], vx: [-24, 24], vy: [40, 80], wobble: 24, spin: [-2.4, 2.4], life: [1.6, 2.4], delay: [0, 0.7], alpha: 0.95, fadeOut: 0.5 }, durationOverride);
  container.addChild(papers.container);
  const sparks = particles(host, { layer, kind: 'star', color: [0xff5a4a, 0xffd75e], count: 10, size: [2, 4], x: [30, host.width - 30], y: [40, host.height - 40], vx: [-16, 16], vy: [-26, 8], life: [0.6, 1.1], delay: [0.1, 0.8], alpha: 0.9 }, durationOverride);
  container.addChild(sparks.container);
  const duration = durationOverride ?? 2.6;
  return {
    layer,
    container,
    duration,
    elapsed: 0,
    update(dt, t) {
      papers.update(dt, t);
      sparks.update(dt, t);
    },
  };
}

/** 幽灵火：青绿色鬼火在宠物周围游荡 */
function ghostfire(host: FxHost, durationOverride?: number): Effect {
  const layer: LayerName = 'front';
  const container = new Container();
  const cx = host.width / 2;
  const orbs: { node: Graphics; phase: number; x: number; y: number; delay: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const g = new Graphics();
    g.circle(0, 0, 9).fill({ color: 0x5ff0d0, alpha: 0.35 });
    g.circle(0, 0, 5).fill({ color: 0xa8fff0, alpha: 0.85 });
    g.circle(0, -1, 2.2).fill({ color: 0xffffff, alpha: 0.95 });
    g.visible = false;
    container.addChild(g);
    orbs.push({ node: g, phase: rand(0, 6.28), x: cx + rand(-52, 52), y: rand(70, 190), delay: rand(0, 0.5) });
  }
  const duration = durationOverride ?? 2.4;
  return {
    layer,
    container,
    duration,
    elapsed: 0,
    update(_dt, t) {
      const fade = Math.min(1, Math.max(0, (duration - t) / 0.4));
      for (const o of orbs) {
        if (t < o.delay) continue;
        o.node.visible = true;
        o.node.x = o.x + Math.sin(o.phase + t * 1.8) * 14;
        o.node.y = o.y + Math.cos(o.phase * 1.3 + t * 2.4) * 12 - t * 6;
        o.node.alpha = (0.7 + 0.3 * Math.sin(t * 9 + o.phase)) * Math.min(1, (t - o.delay) / 0.25) * fade;
        o.node.scale.set(0.85 + 0.2 * Math.sin(t * 7 + o.phase));
      }
    },
  };
}

type Builder = (host: FxHost, duration?: number) => Effect;

const BUILDERS: Record<string, Builder> = {
  coins: (h, d) => {
    const front = particles(h, { layer: 'front', kind: 'coin', color: 0xffd75e, count: 26, size: [5, 8], x: [12, h.width - 12], y: [-14, -4], vx: [-26, 26], vy: [70, 150], gravity: 380, bounceY: h.height - 12, life: [1.4, 2.2], delay: [0, 0.8], coinSpin: true, alpha: 0.98 }, d);
    return front;
  },
  money_tree: (h, d) => moneyTree(h, d),
  ingots: (h, d) => ingots(h, d),
  fog: (h, d) => mist(h, 'behind', [0x9fb4c8, 0x7a90a8, 0xc8d8e8], 12, [100, 230], -8, d),
  smoke: (h, d) => mist(h, 'behind', [0x2a2430, 0x3a3038, 0x1c1822], 12, [120, 235], -26, d),
  blood: (h, d) => {
    const drops = particles(h, { layer: 'front', kind: 'drop', color: [0x8a1a1a, 0xb3261e, 0x5a0e12], count: 18, size: [3, 6], x: [16, h.width - 16], y: [-10, 30], vx: [-14, 14], vy: [60, 130], gravity: 320, bounceY: h.height - 10, life: [1.2, 1.8], delay: [0, 0.7], alpha: 0.9 }, d);
    const m = mist(h, 'front', [0x6a1014, 0x8a1a1a], 8, [100, 230], -10, d);
    m.container.addChild(drops.container);
    const duration = d ?? 2.4;
    return {
      layer: 'front',
      container: m.container,
      duration,
      elapsed: 0,
      update(dt, t) {
        m.update(dt, t);
        drops.update(dt, t);
      },
    };
  },
  moon: (h, d) => bloodMoon(h, d),
  frost: (h, d) => frost(h, d),
  fire: (h, d) => fireEffect(h, d, { core: [0xff6a2a, 0xffa23a, 0xffd75e], ember: [0xffd75e, 0xff8a3a], y: [h.height - 26, h.height - 6], spread: 34 }),
  ghostfire: (h, d) => {
    const orbs = ghostfire(h, d);
    const flames = fireEffect(h, d, { core: [0x3ad8c0, 0x6ff0e0, 0xa8fff0], ember: [0x9fffe0, 0xffffff], y: [h.height - 24, h.height - 4], spread: 26 });
    orbs.container.addChild(flames.container);
    return orbs;
  },
  web: (h, d) => web(h, d),
  water: (h, d) => water(h, d),
  bats: (h, d) => particles(h, { layer: 'front', kind: 'bat', color: [0x1c1420, 0x2a1e30], count: 16, size: [5, 10], x: [-16, h.width + 16], y: [20, 150], vx: [-170, 170], vy: [-26, 26], wobble: 30, life: [1.2, 2.0], delay: [0, 0.8], spin: [-1.4, 1.4], alpha: 0.95 }, d),
  sand: (h, d) => particles(h, { layer: 'front', kind: 'streak', color: [0xd8b46a, 0xb8934a, 0xf0d090], count: 28, size: [3, 6], x: [-20, h.width + 20], y: [30, h.height - 20], vx: [120, 240], vy: [-24, 24], wobble: 30, life: [0.7, 1.2], delay: [0, 0.9], alpha: 0.65, spin: [0, 1.5] }, d),
  staff: (h, d) => staff(h, d),
  cloud: (h, d) => cloud(h, d),
  runes: (h, d) => runes(h, d),
  eyes: (h, d) => manyEyes(h, d),
  golden: (h, d) => golden(h, d),
  sparkle: (h, d) => particles(h, { layer: 'front', kind: 'star', color: [0xffe9a0, 0xffffff, 0xffd75e], count: 18, size: [2.5, 5], x: [h.width / 2 - 20, h.width / 2 + 20], y: [h.height * 0.45 - 20, h.height * 0.45 + 20], vx: [-90, 90], vy: [-100, 50], drag: 2.2, life: [0.6, 1.2], delay: [0, 0.4], alpha: 0.95 }, d),
};

/** 特效管理器：管理所有正在播放的特效 */
export class FxSystem {
  private readonly host: FxHost;
  private effects: Effect[] = [];

  constructor(host: FxHost) {
    this.host = host;
  }

  /** 播放一个特效；名字不存在时只告警不崩溃 */
  play(name: string, durationMs?: number): boolean {
    const builder = BUILDERS[name];
    if (!builder) {
      console.warn(`[FolkPaw] 未知特效: ${name}`);
      return false;
    }
    try {
      const effect = builder(this.host, durationMs !== undefined ? durationMs / 1000 : undefined);
      const target = effect.layer === 'behind' ? this.host.behind : this.host.front;
      target.addChild(effect.container);
      this.effects.push(effect);
      return true;
    } catch (err) {
      console.warn(`[FolkPaw] 特效 ${name} 创建失败:`, err);
      return false;
    }
  }

  /** 每帧更新所有特效，播完自动销毁 */
  update(dt: number): void {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      if (!e) continue;
      e.elapsed += dt;
      try {
        e.update(dt, e.elapsed);
      } catch (err) {
        console.warn('[FolkPaw] 特效更新失败，已移除:', err);
        e.container.destroy({ children: true });
        this.effects.splice(i, 1);
        continue;
      }
      if (e.elapsed >= e.duration) {
        e.container.destroy({ children: true });
        this.effects.splice(i, 1);
      }
    }
  }

  /** 清空所有正在播放的特效 */
  clear(): void {
    for (const e of this.effects) e.container.destroy({ children: true });
    this.effects = [];
  }
}
