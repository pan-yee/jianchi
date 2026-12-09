import type { JianchiEngine } from '../core/engine';
import type { Doctrine, Enemy, Tower, TowerSlot, Vec2 } from '../core/types';
import type { VirtualJoystickState } from '../platform/inputAdapter';
import type { ViewportMetrics } from '../platform/viewportAdapter';

interface LotusProp {
  x: number;
  y: number;
  r: number;
  rot: number;
  hasFlower: boolean;
}

interface StaticSurface {
  width: number;
  height: number;
  getContext(type: '2d'): CanvasRenderingContext2D | null;
}

function createOffscreenSurface(w: number, h: number): StaticSurface | null {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  const wxAny = (globalThis as unknown as { wx?: { createCanvas?: () => StaticSurface } }).wx;
  if (wxAny && typeof wxAny.createCanvas === 'function') {
    const c = wxAny.createCanvas();
    c.width = w;
    c.height = h;
    return c;
  }
  return null;
}

export class JianchiRenderer {
  private staticCacheKey = '';
  private staticCanvas: StaticSurface | null = null;
  private lotusProps: LotusProp[] = [];

  public render(
    ctx: CanvasRenderingContext2D,
    engine: JianchiEngine,
    vp: ViewportMetrics,
    joystick: VirtualJoystickState,
  ): void {
    const { cssWidth, cssHeight, dpr, scale, offsetX, offsetY } = vp;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Outer serene Jiangnan spring mist backdrop (70% calm low-contrast resting area)
    const outerGrad = ctx.createLinearGradient(0, 0, 0, cssHeight);
    outerGrad.addColorStop(0, '#c8e4df');
    outerGrad.addColorStop(0.5, '#a8d3cc');
    outerGrad.addColorStop(1, '#8fbeb9');
    ctx.fillStyle = outerGrad;
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    const camX = engine.lookAheadX + engine.shakeX;
    const camY = engine.lookAheadY + engine.shakeY;

    ctx.save();
    ctx.translate(offsetX - camX * scale, offsetY - camY * scale);
    ctx.scale(scale, scale);

    this.ensureStaticBackdrop(engine);
    if (this.staticCanvas) {
      ctx.drawImage(this.staticCanvas as unknown as CanvasImageSource, 0, 0);
    }

    this.drawDynamicWaterEffects(ctx, engine);
    this.drawGateSigilsAndCore(ctx, engine);
    this.drawFlamePatches(ctx, engine);
    this.drawShrines(ctx, engine);
    this.drawSlots(ctx, engine);
    this.drawHazards(ctx, engine);
    this.drawThunderNetLinks(ctx, engine);
    this.drawTowers(ctx, engine);
    this.drawHeroAfterimages(ctx, engine);
    this.drawHero(ctx, engine);
    this.drawEnemies(ctx, engine);
    this.drawProjectiles(ctx, engine);
    this.drawLightningArcs(ctx, engine);
    this.drawParticles(ctx, engine);
    this.drawDragPreview(ctx, engine);
    this.drawFloatingTexts(ctx, engine);

    ctx.restore();

    if (joystick.active && engine.phase === 'playing') {
      this.drawVirtualJoystick(ctx, joystick);
    }

    ctx.restore();
  }

  /** Pre-bakes rich painterly Jiangnan pond, mountains, eaves, willow fronds, stone bridges & flagstones */
  private ensureStaticBackdrop(engine: JianchiEngine): void {
    const key = `${engine.level.id}:${engine.orientation}`;
    if (this.staticCacheKey === key && this.staticCanvas) return;
    this.staticCacheKey = key;

    const { worldWidth: W, worldHeight: H, pondCenter, paths, slots } = engine.layout;
    const off = createOffscreenSurface(W, H);
    if (!off) return;
    const g = off.getContext('2d');
    if (!g) return;

    // 1. Deep serene celadon-jade pond with sunlit northwest glow (calm 70% luminance band)
    const pondGrad = g.createRadialGradient(
      pondCenter.x - W * 0.14,
      pondCenter.y - H * 0.18,
      30,
      pondCenter.x,
      pondCenter.y,
      Math.max(W, H) * 0.72,
    );
    pondGrad.addColorStop(0, '#c2e4dc');
    pondGrad.addColorStop(0.55, '#92cbc2');
    pondGrad.addColorStop(1, '#6fa9a3');

    g.fillStyle = pondGrad;
    this.roundedRect(g, 14, 18, W - 28, H - 36, 28);
    g.fill();

    // Clip scenic layers inside pond courtyard frame
    g.save();
    this.roundedRect(g, 14, 18, W - 28, H - 36, 28);
    g.clip();

    // Subtle distant Jiangnan ink-wash hills along upper mist horizon
    g.fillStyle = 'rgba(72, 128, 126, 0.13)';
    g.beginPath();
    g.moveTo(0, H * 0.24);
    g.quadraticCurveTo(W * 0.22, H * 0.06, W * 0.45, H * 0.18);
    g.quadraticCurveTo(W * 0.72, H * 0.04, W, H * 0.2);
    g.lineTo(W, 0);
    g.lineTo(0, 0);
    g.closePath();
    g.fill();

    // Subtle sunlit water caustics (low-frequency calm texture)
    g.strokeStyle = 'rgba(235, 250, 246, 0.22)';
    g.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const cx = (W * (0.14 + i * 0.15)) % W;
      const cy = H * (0.18 + ((i * 37) % 62) / 100);
      g.beginPath();
      g.ellipse(cx, cy, 55 + (i % 3) * 18, 18 + (i % 2) * 8, 0.12, 0, Math.PI * 2);
      g.stroke();
    }

    // 2. Architectural Jiangnan Stone Bridges (hand-laid flagstones, curbs, stone railings, water shadows)
    this.bakeStoneBridges(g, paths);

    // 3. Organic multi-scale lotus clusters avoiding paths & slots
    this.lotusProps = this.buildLotusClusters(W, H, paths, slots);
    for (const lp of this.lotusProps) {
      this.drawStaticLotus(g, lp);
    }

    // 4. Corner Jiangnan dark-tile upturned eaves & weeping willow framing (echoing cover art!)
    this.drawCornerArchitecture(g, W, H);

    g.restore();

    // Carved courtyard stone perimeter border
    g.strokeStyle = '#6f9694';
    g.lineWidth = 5;
    this.roundedRect(g, 14, 18, W - 28, H - 36, 28);
    g.stroke();

    g.strokeStyle = 'rgba(246, 244, 234, 0.85)';
    g.lineWidth = 2.2;
    this.roundedRect(g, 17, 21, W - 34, H - 42, 25);
    g.stroke();

    this.staticCanvas = off;
  }

  private bakeStoneBridges(g: CanvasRenderingContext2D, paths: Vec2[][]): void {
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';

    // Pass 1: Cool translucent teal-slate water drop shadows underneath every bridge
    for (const path of paths) {
      if (path.length < 2) continue;
      g.strokeStyle = 'rgba(30, 80, 92, 0.34)';
      g.lineWidth = 60;
      this.strokePolyline(g, path, 4, 11);
    }

    // Pass 2: Outer carved granite bridge curb / stone railing base
    for (const path of paths) {
      if (path.length < 2) continue;
      g.strokeStyle = '#9db3ad';
      g.lineWidth = 54;
      this.strokePolyline(g, path, 0, 2);

      g.strokeStyle = '#c9d1c8';
      g.lineWidth = 50;
      this.strokePolyline(g, path, 0, 0);
    }

    // Pass 3: Warm ivory stone bridge deck
    for (const path of paths) {
      if (path.length < 2) continue;
      g.strokeStyle = '#ebe6d8';
      g.lineWidth = 40;
      this.strokePolyline(g, path, 0, -1);
    }

    // Pass 4: Hand-laid limestone flagstone slab seams + stone balustrade posts (望柱)!
    for (const path of paths) {
      for (let i = 0; i < path.length - 1; i++) {
        const a = path[i];
        const b = path[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        if (len < 1) continue;
        const ux = dx / len;
        const uy = dy / len;
        const nx = -uy;
        const ny = ux;

        // Flagstone transverse joints every 26px
        const slabStep = 26;
        for (let d = slabStep; d < len - 10; d += slabStep) {
          const px = a.x + ux * d;
          const py = a.y + uy * d - 1;
          g.strokeStyle = 'rgba(130, 146, 140, 0.35)';
          g.lineWidth = 1.2;
          g.beginPath();
          g.moveTo(px - nx * 18, py - ny * 18);
          g.lineTo(px + nx * 18, py + ny * 18);
          g.stroke();

          // Subtle alternating warm limestone block shading
          if (Math.floor(d / slabStep) % 2 === 0) {
            g.fillStyle = 'rgba(255, 252, 240, 0.36)';
            g.beginPath();
            g.moveTo(px - nx * 17, py - ny * 17);
            g.lineTo(px + nx * 17, py + ny * 17);
            g.lineTo(px + nx * 17 - ux * 12, py + ny * 17 - uy * 12);
            g.lineTo(px - nx * 17 - ux * 12, py - ny * 17 - uy * 12);
            g.closePath();
            g.fill();
          }
        }

        // Carved balustrade stone posts (望柱) along bridge edges every 64px
        const postStep = 64;
        for (let d = 18; d < len - 12; d += postStep) {
          const px = a.x + ux * d;
          const py = a.y + uy * d;
          for (const side of [-1, 1]) {
            const bx = px + nx * side * 23;
            const by = py + ny * side * 23;
            g.fillStyle = '#dce0d7';
            g.strokeStyle = '#7e9692';
            g.lineWidth = 1.2;
            g.beginPath();
            g.arc(bx, by, 3.8, 0, Math.PI * 2);
            g.fill();
            g.stroke();
          }
        }
      }
    }

    g.restore();
  }

  private buildLotusClusters(
    W: number,
    H: number,
    paths: Vec2[][],
    slots: { x: number; y: number }[],
  ): LotusProp[] {
    const anchors: Vec2[] = [
      { x: W * 0.1, y: H * 0.12 },
      { x: W * 0.9, y: H * 0.12 },
      { x: W * 0.1, y: H * 0.88 },
      { x: W * 0.9, y: H * 0.88 },
      { x: W * 0.5, y: H * 0.08 },
      { x: W * 0.5, y: H * 0.92 },
      { x: W * 0.25, y: H * 0.52 },
      { x: W * 0.76, y: H * 0.5 },
    ];
    const props: LotusProp[] = [];
    anchors.forEach((an, idx) => {
      const cluster = [
        { dx: 0, dy: 0, r: 24, rot: idx * 0.9, hasFlower: idx % 2 === 0 },
        { dx: 26, dy: 14, r: 15, rot: idx * 1.7 + 1.2, hasFlower: false },
        { dx: -20, dy: 16, r: 12, rot: idx * 2.1 + 2.4, hasFlower: idx % 3 === 1 },
      ];
      for (const c of cluster) {
        const x = an.x + c.dx;
        const y = an.y + c.dy;
        if (x < 34 || x > W - 34 || y < 38 || y > H - 38) continue;
        let blocked = false;
        for (const s of slots) {
          if (Math.hypot(x - s.x, y - s.y) < 56) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;
        for (const path of paths) {
          for (let i = 0; i < path.length - 1; i++) {
            if (this.pointToSegDist(x, y, path[i].x, path[i].y, path[i + 1].x, path[i + 1].y) < 46) {
              blocked = true;
              break;
            }
          }
          if (blocked) break;
        }
        if (!blocked) props.push({ x, y, r: c.r, rot: c.rot, hasFlower: c.hasFlower });
      }
    });
    return props;
  }

  private drawStaticLotus(g: CanvasRenderingContext2D, lp: LotusProp): void {
    g.save();
    g.translate(lp.x, lp.y);

    // Translucent jade-slate water shadow
    g.fillStyle = 'rgba(28, 78, 86, 0.24)';
    g.beginPath();
    g.arc(3, 5, lp.r, 0, Math.PI * 2);
    g.fill();

    g.rotate(lp.rot);
    const leafGrad = g.createRadialGradient(-3, -3, 2, 0, 0, lp.r);
    leafGrad.addColorStop(0, '#74c69d');
    leafGrad.addColorStop(1, '#40916c');
    g.fillStyle = leafGrad;
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, lp.r, 0.24, Math.PI * 2 - 0.24);
    g.closePath();
    g.fill();

    g.strokeStyle = 'rgba(209, 250, 229, 0.35)';
    g.lineWidth = 1;
    for (let k = 0; k < 5; k++) {
      const a = 0.7 + k * 1.1;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a) * lp.r * 0.78, Math.sin(a) * lp.r * 0.78);
      g.stroke();
    }

    if (lp.hasFlower) {
      g.fillStyle = '#f9a8d4';
      for (let k = 0; k < 7; k++) {
        g.save();
        g.rotate((Math.PI * 2 * k) / 7);
        g.beginPath();
        g.ellipse(6.5, 0, 7, 3.2, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      g.fillStyle = '#fce7f3';
      for (let k = 0; k < 5; k++) {
        g.save();
        g.rotate((Math.PI * 2 * k) / 5 + 0.3);
        g.beginPath();
        g.ellipse(4, 0, 4.5, 2.2, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      g.fillStyle = '#fde047';
      g.beginPath();
      g.arc(0, 0, 2.8, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  /** Subtle Jiangnan dark-tile pavilion eaves & weeping willow boughs in outer margins */
  private drawCornerArchitecture(g: CanvasRenderingContext2D, W: number, H: number): void {
    // Top-right dark-tile upturned Jiangnan pavilion eave
    g.save();
    g.fillStyle = '#334e58';
    g.strokeStyle = '#1e323a';
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(W - 115, 18);
    g.quadraticCurveTo(W - 60, 56, W - 14, 72);
    g.lineTo(W - 14, 18);
    g.closePath();
    g.fill();
    g.stroke();

    // Tile ridge ribs
    g.strokeStyle = 'rgba(203, 224, 226, 0.25)';
    g.lineWidth = 1.2;
    for (let i = 1; i <= 5; i++) {
      g.beginPath();
      g.moveTo(W - 110 + i * 18, 18);
      g.lineTo(W - 95 + i * 16, 28 + i * 7);
      g.stroke();
    }
    g.restore();

    // Top-left weeping willow & soft peach blossom bough
    g.save();
    g.strokeStyle = '#5c4b43';
    g.lineWidth = 3.5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(14, 40);
    g.quadraticCurveTo(56, 46, 98, 28);
    g.stroke();

    const blossoms = [
      { x: 42, y: 42, r: 5 },
      { x: 66, y: 38, r: 4.5 },
      { x: 86, y: 31, r: 4 },
      { x: 28, y: 54, r: 4 },
    ];
    for (const b of blossoms) {
      g.fillStyle = '#fbcfe8';
      g.beginPath();
      g.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#fef08a';
      g.beginPath();
      g.arc(b.x, b.y, 1.5, 0, Math.PI * 2);
      g.fill();
    }

    // Bottom-left subtle willow fronds
    g.strokeStyle = 'rgba(78, 148, 114, 0.48)';
    g.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const sx = 24 + i * 14;
      g.beginPath();
      g.moveTo(sx, H - 18);
      g.quadraticCurveTo(sx + 6, H - 52, sx + 14, H - 68 + i * 6);
      g.stroke();
    }
    g.restore();
  }

  private drawDynamicWaterEffects(ctx: CanvasRenderingContext2D, engine: JianchiEngine): void {
    const t = engine.worldTime;
    const { pondCenter, paths } = engine.layout;

    // Gentle expanding pond ripples
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) {
      const phase = (t * 0.2 + i * 0.33) % 1;
      const rx = 70 + phase * 210;
      const ry = 45 + phase * 120;
      ctx.globalAlpha = (1 - phase) * 0.32;
      ctx.beginPath();
      ctx.ellipse(pondCenter.x, pondCenter.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Subtle animated directional path shimmer along stone bridge centerlines
    ctx.strokeStyle = 'rgba(15, 118, 110, 0.24)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 14]);
    ctx.lineDashOffset = -t * 26;
    for (const path of paths) {
      if (path.length >= 2) this.strokePolyline(ctx, path, 0, -1);
    }
    ctx.setLineDash([]);

    // Gentle drifting Jiangnan peach-blossom petals (low density, calm atmosphere)
    const { worldWidth: W, worldHeight: H } = engine.layout;
    for (let i = 0; i < 7; i++) {
      const px = ((t * (14 + (i % 3) * 5) + i * 173) % (W - 40)) + 20;
      const py = ((t * (8 + (i % 2) * 4) + i * 131 + Math.sin(t * 1.4 + i) * 18) % (H - 40)) + 20;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(t * 0.9 + i);
      ctx.fillStyle = 'rgba(251, 207, 232, 0.72)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 4.2, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawGateSigilsAndCore(ctx: CanvasRenderingContext2D, engine: JianchiEngine): void {
    const waveDef = engine.level.waves[Math.max(0, (engine.waveIndex || 1) - 1)];
    const featuredIdx = waveDef?.featuredPathIndex ?? 0;

    engine.layout.paths.forEach((path, idx) => {
      if (path.length < 2) return;
      const start = path[0];
      const isFeatured = engine.layout.paths.length > 1 && idx === featuredIdx;
      ctx.save();
      ctx.translate(start.x, start.y);

      const pulse = Math.sin(engine.worldTime * 4) * 2.5;
      ctx.fillStyle = isFeatured ? 'rgba(245, 158, 11, 0.22)' : 'rgba(225, 29, 72, 0.16)';
      ctx.beginPath();
      ctx.arc(0, 0, 24 + pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isFeatured ? '#f59e0b' : 'rgba(225, 29, 72, 0.65)';
      ctx.lineWidth = isFeatured ? 3 : 2;
      ctx.beginPath();
      ctx.arc(0, 0, 19, 0, Math.PI * 2);
      ctx.stroke();

      if (isFeatured) {
        ctx.font = '700 10px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#92400e';
        ctx.fillText('主攻门', 0, -24);
      }
      ctx.restore();
    });

    const goal = engine.layout.paths[0][engine.layout.paths[0].length - 1];
    this.drawSwordPondCore(ctx, goal.x, goal.y, engine);
  }

  private drawSwordPondCore(ctx: CanvasRenderingContext2D, x: number, y: number, engine: JianchiEngine): void {
    const t = engine.worldTime;
    ctx.save();
    ctx.translate(x, y);

    const grad = ctx.createRadialGradient(0, 0, 8, 0, 0, 46);
    grad.addColorStop(0, 'rgba(77, 226, 204, 0.6)');
    grad.addColorStop(1, 'rgba(77, 226, 204, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 46, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(24, 72, 82, 0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 11, 31, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ecfdf5';
    ctx.strokeStyle = '#0f766e';
    ctx.lineWidth = 2.6;
    this.drawOctagon(ctx, 26);
    ctx.fill();
    ctx.stroke();

    const bob = Math.sin(t * 2.8) * 3;
    ctx.translate(0, bob);
    this.drawSwordBlade(ctx, 0, 0, 1.05, '#14b8a6', '#ccfbf1', '#0f766e');
    ctx.restore();
  }

  private drawFlamePatches(ctx: CanvasRenderingContext2D, engine: JianchiEngine): void {
    for (const fp of engine.flamePatches) {
      const a = Math.min(1, fp.life / fp.maxLife);
      ctx.save();
      ctx.globalAlpha = a * 0.45;
      const g = ctx.createRadialGradient(fp.x, fp.y, 4, fp.x, fp.y, fp.radius);
      g.addColorStop(0, '#fef08a');
      g.addColorStop(0.55, '#f97316');
      g.addColorStop(1, 'rgba(234, 88, 12, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(fp.x, fp.y, fp.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawShrines(ctx: CanvasRenderingContext2D, engine: JianchiEngine): void {
    for (const sh of engine.shrines) {
      ctx.save();
      ctx.translate(sh.x, sh.y);

      const ready = sh.cooldown <= 0;
      const pulse = Math.sin(engine.worldTime * 3.5) * 2;

      ctx.fillStyle = ready ? 'rgba(20, 184, 166, 0.16)' : 'rgba(100, 116, 139, 0.12)';
      ctx.beginPath();
      ctx.arc(0, 0, sh.radius + pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = ready ? 'rgba(15, 118, 110, 0.6)' : 'rgba(100, 116, 139, 0.35)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, sh.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      if (sh.charge > 0) {
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(0, 0, sh.radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * sh.charge);
        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(26, 76, 86, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 11, 16, 9, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = ready ? '#5eead4' : '#cbd5e1';
      ctx.strokeStyle = '#115e59';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, -20);
      ctx.lineTo(10, -7);
      ctx.lineTo(8, 9);
      ctx.lineTo(-8, 9);
      ctx.lineTo(-10, -7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 10px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = ready ? '#115e59' : '#475569';
      ctx.fillText(ready ? '灵泉碑' : `${Math.ceil(sh.cooldown)}s`, 0, 24);
      ctx.restore();
    }
  }

  private drawSlots(ctx: CanvasRenderingContext2D, engine: JianchiEngine): void {
    const draggedTower = engine.drag.active ? engine.towers.find((t) => t.id === engine.drag.towerId) ?? null : null;

    for (const slot of engine.slots) {
      const isHovered = engine.hoveredSlotId === slot.id || engine.drag.hoveredSlotId === slot.id;
      const isSelected = engine.selectedSlotId === slot.id;
      const slotTower = slot.towerId ? engine.towers.find((t) => t.id === slot.towerId) ?? null : null;

      const isMergePartner =
        Boolean(draggedTower) &&
        Boolean(slotTower) &&
        slotTower!.id !== draggedTower!.id &&
        slotTower!.doctrine === draggedTower!.doctrine &&
        slotTower!.tier === draggedTower!.tier &&
        slotTower!.tier < 4;

      ctx.save();
      ctx.translate(slot.x, slot.y);

      // Grounded water/courtyard plinth shadow
      ctx.fillStyle = 'rgba(24, 72, 84, 0.3)';
      ctx.beginPath();
      ctx.ellipse(2, 9, 32, 21, 0, 0, Math.PI * 2);
      ctx.fill();

      // Lower carved stone step
      ctx.fillStyle = '#aebfb9';
      ctx.strokeStyle = '#668280';
      ctx.lineWidth = 1.6;
      this.drawOctagon(ctx, 30);
      ctx.fill();
      ctx.stroke();

      // Upper sunlit stone platform
      ctx.fillStyle = isHovered ? '#fef9e7' : '#f1ede0';
      ctx.strokeStyle = isMergePartner
        ? '#f59e0b'
        : isSelected
          ? '#0d9488'
          : isHovered
            ? '#0284c7'
            : '#8ea8a3';
      ctx.lineWidth = isMergePartner || isSelected ? 3 : 1.8;
      ctx.save();
      ctx.translate(0, -2);
      this.drawOctagon(ctx, 25);
      ctx.fill();
      ctx.stroke();

      // Engraved jade Bagua rune ring
      ctx.strokeStyle = 'rgba(15, 118, 110, 0.28)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      if (isMergePartner) {
        const p = 0.5 + 0.5 * Math.sin(engine.worldTime * 8);
        ctx.strokeStyle = `rgba(245, 158, 11, ${0.55 + p * 0.45})`;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(0, 0, 34 + p * 5, 0, Math.PI * 2);
        ctx.stroke();
      }

      if ((isSelected || isHovered) && slotTower && !engine.drag.active) {
        ctx.fillStyle = this.hexAlpha(engine.doctrineColor(slotTower.doctrine), 0.08);
        ctx.strokeStyle = this.hexAlpha(engine.doctrineColor(slotTower.doctrine), 0.5);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, slotTower.range, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private drawThunderNetLinks(ctx: CanvasRenderingContext2D, engine: JianchiEngine): void {
    const thunders = engine.towers.filter((t) => t.doctrine === 'thunder');
    if (thunders.length < 4) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.42)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([7, 7]);
    ctx.lineDashOffset = -engine.worldTime * 36;
    for (let i = 0; i < thunders.length; i++) {
      const a = thunders[i];
      const b = thunders[(i + 1) % thunders.length];
      if (Math.hypot(a.x - b.x, a.y - b.y) <= 380) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y - 10);
        ctx.lineTo(b.x, b.y - 10);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawTowers(ctx: CanvasRenderingContext2D, engine: JianchiEngine): void {
    for (const t of engine.towers) {
      const isDragged = engine.drag.active && engine.drag.towerId === t.id;
      ctx.save();
      ctx.globalAlpha = isDragged ? 0.34 : 1;
      this.drawSingleTower(ctx, t, t.x, t.y, engine.worldTime);
      ctx.restore();
    }
  }

  private drawSingleTower(
    ctx: CanvasRenderingContext2D,
    t: Tower,
    x: number,
    y: number,
    worldTime: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(t.spring.sx, t.spring.sy);

    const palette = this.getDoctrinePalette(t.doctrine);
    const bob = Math.sin(worldTime * 3.1 + x * 0.05) * (1.2 + t.tier * 0.55);

    // Subtle doctrine rune glow under plinth
    const aura = ctx.createRadialGradient(0, -2, 4, 0, -2, 24 + t.tier * 4);
    aura.addColorStop(0, palette.glow);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -2, 24 + t.tier * 4, 0, Math.PI * 2);
    ctx.fill();

    // Grounded contact shadow
    ctx.fillStyle = 'rgba(22, 62, 74, 0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 7, 19 + t.tier * 1.5, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // Carved stone collar base
    ctx.fillStyle = palette.base;
    ctx.strokeStyle = palette.stroke;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, 2, 16 + t.tier, 9.5 + t.tier * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.translate(0, -7 + bob);

    if (t.tier === 1) {
      // Tier 1: Carved Guofeng Sword Stele
      ctx.fillStyle = palette.base;
      ctx.strokeStyle = palette.stroke;
      ctx.lineWidth = 1.6;
      ctx.fillRect(-10, 1, 20, 7);
      ctx.strokeRect(-10, 1, 20, 7);
      this.drawSwordBlade(ctx, 0, -4, 1.05, palette.main, palette.highlight, palette.stroke);
    } else if (t.tier === 2) {
      // Tier 2: Twin-Blade Jade Altar
      ctx.fillStyle = palette.base;
      ctx.strokeStyle = palette.stroke;
      ctx.beginPath();
      ctx.moveTo(-14, 7);
      ctx.lineTo(14, 7);
      ctx.lineTo(10, -6);
      ctx.lineTo(-10, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      this.drawSwordBlade(ctx, -8, -7, 0.92, palette.main, palette.highlight, palette.stroke);
      this.drawSwordBlade(ctx, 8, -7, 0.92, palette.main, palette.highlight, palette.stroke);
    } else if (t.tier === 3) {
      // Tier 3: Upturned-Eave Guofeng Pavilion Tower (matching cover art!)
      ctx.fillStyle = palette.base;
      ctx.strokeStyle = palette.stroke;
      ctx.beginPath();
      ctx.moveTo(-17, 7);
      ctx.lineTo(17, 7);
      ctx.lineTo(12, -8);
      ctx.lineTo(-12, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Upturned eaves
      ctx.fillStyle = palette.main;
      ctx.beginPath();
      ctx.moveTo(-22, -6);
      ctx.quadraticCurveTo(0, -18, 22, -6);
      ctx.lineTo(14, -2);
      ctx.lineTo(-14, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      this.drawSwordBlade(ctx, 0, -16, 1.15, palette.highlight, '#ffffff', palette.stroke);
    } else {
      // Tier 4: Celestial Double-Eave Pagoda Sanctuary + Dharma Halo + 3 Orbiting Blades!
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, -12, 24, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = palette.base;
      ctx.strokeStyle = palette.stroke;
      ctx.beginPath();
      ctx.moveTo(-18, 7);
      ctx.lineTo(18, 7);
      ctx.lineTo(13, -10);
      ctx.lineTo(-13, -10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Double upturned golden-trimmed eaves
      ctx.fillStyle = palette.main;
      ctx.beginPath();
      ctx.moveTo(-23, -3);
      ctx.quadraticCurveTo(0, -13, 23, -3);
      ctx.lineTo(14, 0);
      ctx.lineTo(-14, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.moveTo(-20, -11);
      ctx.quadraticCurveTo(0, -23, 20, -11);
      ctx.lineTo(11, -8);
      ctx.lineTo(-11, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      for (let k = 0; k < 3; k++) {
        const ang = worldTime * 2.8 + (Math.PI * 2 * k) / 3;
        this.drawSwordBlade(ctx, Math.cos(ang) * 17, -15 + Math.sin(ang) * 6, 0.72, palette.highlight, '#ffffff', palette.stroke);
      }
      this.drawSwordBlade(ctx, 0, -20, 1.28, '#fef08a', '#ffffff', palette.stroke);
    }

    // Firing muzzle flash
    if (t.muzzleFlash > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${t.muzzleFlash * 0.85})`;
      ctx.beginPath();
      ctx.arc(Math.cos(t.aimAngle) * 14, Math.sin(t.aimAngle) * 14 - 4, 8 * t.muzzleFlash, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Tier indicator pips
    for (let i = 0; i < t.tier; i++) {
      const px = (i - (t.tier - 1) / 2) * 7.5;
      ctx.fillStyle = t.tier === 4 ? '#f59e0b' : palette.main;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(px, 16, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawSwordBlade(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scale: number,
    fill: string,
    highlight: string,
    stroke: string,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(5.2, -5);
    ctx.lineTo(3.2, 6);
    ctx.lineTo(-3.2, 6);
    ctx.lineTo(-5.2, -5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = highlight;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(0, 4);
    ctx.stroke();

    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-7.5, 5, 15, 3);
    ctx.fillRect(-2, 8, 4, 4.2);
    ctx.restore();
  }

  private drawHeroAfterimages(ctx: CanvasRenderingContext2D, engine: JianchiEngine): void {
    engine.afterimages.forEachActive((img) => {
      ctx.save();
      ctx.translate(img.x, img.y);
      ctx.globalAlpha = Math.max(0, img.alpha * 0.55);
      ctx.fillStyle = img.color;
      ctx.beginPath();
      ctx.arc(0, -4, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  private drawHero(ctx: CanvasRenderingContext2D, engine: JianchiEngine): void {
    const h = engine.hero;
    const t = engine.worldTime;

    ctx.save();
    ctx.translate(h.x, h.y);

    // Exact directional cone Breaker Slash VFX matching true cone hitbox (3 outcomes: whiff / hit / break!)
    if (h.slashAnimTimer > 0) {
      const ratio = h.slashAnimTimer / Math.max(0.05, h.slashAnimMax);
      const isBreak = h.lastSlashOutcome === 'break';
      const isHit = h.lastSlashOutcome === 'hit';
      const r = h.slashRange * (1.06 - ratio * 0.14);

      ctx.save();
      ctx.rotate(h.slashAngle);

      // Translucent cone fill showing exact hit area
      const coneGrad = ctx.createRadialGradient(0, 0, 12, 0, 0, r);
      if (isBreak) {
        coneGrad.addColorStop(0, `rgba(254, 240, 138, ${ratio * 0.12})`);
        coneGrad.addColorStop(0.7, `rgba(251, 191, 36, ${ratio * 0.42})`);
        coneGrad.addColorStop(1, `rgba(255, 255, 255, ${ratio * 0.85})`);
      } else if (isHit) {
        coneGrad.addColorStop(0, `rgba(94, 234, 212, ${ratio * 0.08})`);
        coneGrad.addColorStop(0.7, `rgba(45, 212, 191, ${ratio * 0.34})`);
        coneGrad.addColorStop(1, `rgba(254, 249, 195, ${ratio * 0.72})`);
      } else {
        coneGrad.addColorStop(0, 'rgba(204, 251, 241, 0)');
        coneGrad.addColorStop(1, `rgba(204, 251, 241, ${ratio * 0.32})`);
      }

      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, -h.slashHalfAngle, h.slashHalfAngle);
      ctx.closePath();
      ctx.fill();

      // Leading razor edge arc
      ctx.strokeStyle = isBreak ? '#fef08a' : isHit ? '#5eead4' : 'rgba(255,255,255,0.65)';
      ctx.lineWidth = (isBreak ? 14 : isHit ? 10 : 5) * ratio;
      ctx.beginPath();
      ctx.arc(0, 0, r, -h.slashHalfAngle, h.slashHalfAngle);
      ctx.stroke();
      ctx.restore();
    }

    // Soft jade-slate ground shadow
    ctx.fillStyle = 'rgba(22, 68, 80, 0.32)';
    ctx.beginPath();
    ctx.ellipse(0, 17, 18, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle hero spotlight ring so the player never loses track of themselves in busy fights
    ctx.strokeStyle = h.thunderCharged ? 'rgba(192, 132, 252, 0.88)' : 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = h.thunderCharged ? 2.8 : 1.8;
    ctx.beginPath();
    ctx.ellipse(0, 14, 23, 12, 0, 0, Math.PI * 2);
    ctx.stroke();

    // 5 hovering flying spirit swords (matches cover art!)
    for (let i = 0; i < 5; i++) {
      const ang = h.orbitAngle + (Math.PI * 2 * i) / 5;
      const sx = Math.cos(ang) * 30;
      const sy = Math.sin(ang) * 19 - 5;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(ang + Math.PI / 2);
      ctx.fillStyle = h.thunderCharged ? '#e9d5ff' : '#ccfbf1';
      ctx.strokeStyle = h.thunderCharged ? '#7e22ce' : '#0f766e';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(2.8, 2);
      ctx.lineTo(0, 6.5);
      ctx.lineTo(-2.8, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    const bob = Math.sin(t * 4.2) * 2.2;
    ctx.translate(0, bob);
    ctx.scale(h.spring.sx, h.spring.sy);

    // Trailing cyan silk scarf responding to hero velocity
    const lagX = -h.vx * 0.045;
    const lagY = -h.vy * 0.045;
    ctx.strokeStyle = '#14b8a6';
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, 3);
    ctx.quadraticCurveTo(-15 + lagX, 11 + lagY, -21 + lagX * 1.4, 15 + lagY);
    ctx.stroke();

    // Wide flowing hanfu sleeves & white-teal robes
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#134e4a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(16, 9);
    ctx.lineTo(12, 14);
    ctx.quadraticCurveTo(0, 18, -12, 14);
    ctx.lineTo(-16, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Teal crossed collar & waist sash
    ctx.strokeStyle = '#0d9488';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-4, -3);
    ctx.lineTo(3, 4);
    ctx.moveTo(4, -3);
    ctx.lineTo(-2, 4);
    ctx.stroke();
    ctx.fillStyle = '#14b8a6';
    ctx.fillRect(-10, 4, 20, 4);

    // Chibi Head
    ctx.fillStyle = '#ffedd5';
    ctx.strokeStyle = '#5c2d16';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, -12, 10.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Flowing dark hair & jade topknot crown
    ctx.fillStyle = '#1f2937';
    ctx.beginPath();
    ctx.arc(0, -14.5, 11.2, Math.PI * 0.98, Math.PI * 2.02);
    ctx.closePath();
    ctx.fill();
    // Hair side locks
    ctx.fillRect(-11, -14, 3.2, 10);
    ctx.fillRect(7.8, -14, 3.2, 10);

    // Jade topknot & pin
    ctx.fillStyle = '#2dd4bf';
    ctx.strokeStyle = '#0f766e';
    ctx.lineWidth = 1.2;
    ctx.fillRect(-4, -27, 8, 5.5);
    ctx.strokeRect(-4, -27, 8, 5.5);

    const lookX = Math.cos(h.facing) * 2.4;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(-3.6 + lookX, -11, 1.7, 0, Math.PI * 2);
    ctx.arc(3.6 + lookX, -11, 1.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawEnemies(ctx: CanvasRenderingContext2D, engine: JianchiEngine): void {
    for (const e of engine.enemies) {
      if (!e.alive) continue;
      this.drawSingleEnemy(ctx, e, engine.worldTime);
    }
  }

  private drawSingleEnemy(ctx: CanvasRenderingContext2D, e: Enemy, t: number): void {
    ctx.save();
    ctx.translate(e.x, e.y);

    // Ground shadow
    ctx.fillStyle = 'rgba(22, 62, 74, 0.3)';
    ctx.beginPath();
    ctx.ellipse(0, e.radius * 0.74, e.radius * 0.95, e.radius * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();

    // Exposed (+65% vulnerability) golden broken-ring indicator
    if (e.exposedTimer > 0) {
      ctx.save();
      ctx.rotate(t * 3.5);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, e.radius + 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.scale(e.spring.sx, e.spring.sy);
    const flash = e.hitFlash > 0;
    const frozen = e.frozenTimer > 0;
    const flipX = Math.cos(e.facing) < -0.1 ? -1 : 1;

    if (e.kind === 'fox') {
      // Sleek spirit fox with animated twin flame-tipped tails & white ruff
      const hop = Math.abs(Math.sin(t * 10 + e.x * 0.05)) * 3.5;
      ctx.translate(0, -hop);
      ctx.scale(flipX, 1);

      // Twin swaying tails
      const sway = Math.sin(t * 12 + e.y) * 4;
      ctx.fillStyle = flash ? '#ffffff' : frozen ? '#7dd3fc' : '#be123c';
      ctx.strokeStyle = '#4c0519';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-8, 2);
      ctx.quadraticCurveTo(-22, -6 + sway, -18, -14 + sway);
      ctx.quadraticCurveTo(-11, -7, -6, 0);
      ctx.fill();
      ctx.stroke();

      // Body
      ctx.fillStyle = flash ? '#ffffff' : frozen ? '#bae6fd' : '#e11d48';
      ctx.beginPath();
      ctx.ellipse(-1, 2, 13, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // White chest ruff
      ctx.fillStyle = '#fff1f2';
      ctx.beginPath();
      ctx.arc(7, 3, 6, 0, Math.PI * 2);
      ctx.fill();

      // Pointed fox head & ears
      ctx.fillStyle = flash ? '#ffffff' : frozen ? '#7dd3fc' : '#e11d48';
      ctx.beginPath();
      ctx.moveTo(3, -10);
      ctx.lineTo(16, -2);
      ctx.lineTo(4, 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(2, -9);
      ctx.lineTo(-1, -19);
      ctx.lineTo(8, -10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(9, -3, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'wisp') {
      // Ink-indigo lantern spirit with gossamer wings & fluttering paper talisman
      const hover = Math.sin(t * 8 + e.x) * 4;
      const wing = Math.sin(t * 18 + e.x) * 6;
      ctx.translate(0, hover - 4);

      // Gossamer wings
      ctx.fillStyle = 'rgba(129, 140, 248, 0.55)';
      ctx.strokeStyle = '#312e81';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.quadraticCurveTo(-22, -10 + wing, -16, 6 + wing);
      ctx.closePath();
      ctx.moveTo(4, 0);
      ctx.quadraticCurveTo(22, -10 + wing, 16, 6 + wing);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Lantern core
      ctx.fillStyle = flash ? '#ffffff' : frozen ? '#7dd3fc' : '#4f46e5';
      ctx.beginPath();
      ctx.ellipse(0, 0, 11, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Yellow talisman strip
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(-3.5, -10, 7, 13);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(-1.2, -7, 2.4, 7);
    } else if (e.kind === 'shield') {
      // Heavy bronze-iron armored vanguard with crested helm & curved tower shield
      ctx.scale(flipX, 1);
      ctx.fillStyle = flash ? '#ffffff' : frozen ? '#7dd3fc' : '#78350f';
      ctx.strokeStyle = '#291506';
      ctx.lineWidth = 2;
      this.drawOctagon(ctx, e.radius * 0.92);
      ctx.fill();
      ctx.stroke();

      // Crested bronze helmet
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.arc(0, -8, 10, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-2, -23, 4, 7);

      // Embossed front tower shield
      if (e.shield > 0) {
        ctx.fillStyle = '#d97706';
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.roundRect(8, -14, 9, 28, 4);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(2, -4, 4, 2.5);
    } else if (e.kind === 'boss_ink') {
      // Ch1 Boss: Ink-Sword General with crimson cape, horned helm & twin orbiting dark greatswords
      ctx.fillStyle = '#9f1239';
      ctx.beginPath();
      ctx.moveTo(-18, -8);
      ctx.lineTo(-30, 22);
      ctx.lineTo(30, 22);
      ctx.lineTo(18, -8);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = flash ? '#ffffff' : frozen ? '#7dd3fc' : '#1e1b4b';
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 3;
      this.drawOctagon(ctx, e.radius);
      ctx.fill();
      ctx.stroke();

      // Horned general crown
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(-16, -24);
      ctx.lineTo(-26, -40);
      ctx.lineTo(-6, -26);
      ctx.moveTo(16, -24);
      ctx.lineTo(26, -40);
      ctx.lineTo(6, -26);
      ctx.fill();

      // Twin floating dark blades
      for (const side of [-1, 1]) {
        const yOff = Math.sin(t * 5 + side) * 4;
        this.drawSwordBlade(ctx, side * 32, -6 + yOff, 1.0, '#4c1d95', '#f43f5e', '#fbbf24');
      }
      this.drawBossFaceAndShield(ctx, e, t);
    } else if (e.kind === 'boss_phoenix') {
      // Ch2 Boss: Winged Vermilion Phoenix Lord
      const flap = Math.sin(t * 9) * 10;
      ctx.fillStyle = '#ea580c';
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.quadraticCurveTo(-48, -24 + flap, -42, 12 + flap);
      ctx.lineTo(-10, 12);
      ctx.moveTo(12, 0);
      ctx.quadraticCurveTo(48, -24 + flap, 42, 12 + flap);
      ctx.lineTo(10, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = flash ? '#ffffff' : frozen ? '#7dd3fc' : '#9a3412';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Golden phoenix plume crest
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(0, -e.radius - 16);
      ctx.lineTo(10, -e.radius + 4);
      ctx.lineTo(-10, -e.radius + 4);
      ctx.closePath();
      ctx.fill();
      this.drawBossFaceAndShield(ctx, e, t);
    } else {
      // Ch3 Boss: Sinuous Horned Abyssal Jade Dragon
      for (let seg = 3; seg >= 1; seg--) {
        const sx = -Math.cos(e.facing) * seg * 14 + Math.sin(t * 6 + seg) * 6;
        const sy = -Math.sin(e.facing) * seg * 14 + Math.cos(t * 6 + seg) * 6;
        ctx.fillStyle = seg % 2 === 0 ? '#581c87' : '#3b0764';
        ctx.strokeStyle = '#a855f7';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, sy, e.radius * (0.85 - seg * 0.14), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = flash ? '#ffffff' : frozen ? '#7dd3fc' : '#4c1d95';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 3.2;
      this.drawOctagon(ctx, e.radius);
      ctx.fill();
      ctx.stroke();

      // Antler horns
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-14, -24);
      ctx.lineTo(-26, -42);
      ctx.moveTo(14, -24);
      ctx.lineTo(26, -42);
      ctx.stroke();
      this.drawBossFaceAndShield(ctx, e, t);
    }

    // Status overlays
    if (frozen) {
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 2.6;
      ctx.strokeRect(-e.radius * 0.85, -e.radius * 0.85, e.radius * 1.7, e.radius * 1.7);
    }
    if (e.burnTimer > 0) {
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(Math.sin(t * 14) * 6, -e.radius - 4, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Compact crisp HP + Shield bar
    const barW = e.isBoss ? 72 : 34;
    const barH = e.isBoss ? 6.5 : 4;
    const barY = -e.radius - (e.isBoss ? 24 : 14);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
    ctx.fillRect(-barW / 2, barY, barW, barH);
    ctx.fillStyle = e.isBoss ? '#fb7185' : '#22c55e';
    ctx.fillRect(-barW / 2, barY, barW * Math.max(0, e.hp / e.maxHp), barH);
    if (e.shield > 0 && e.maxShield > 0) {
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-barW / 2, barY - 3.5, barW * Math.max(0, e.shield / e.maxShield), 2.8);
    }

    if (e.bossChanneling) {
      ctx.font = '800 11px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.fillText('举盾蓄力 · 速破招!', 0, barY - 8);
    } else if (e.exposedTimer > 0) {
      ctx.font = '800 11px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde047';
      ctx.fillText('破防易伤 +65%', 0, barY - 8);
    }

    ctx.restore();
  }

  private drawBossFaceAndShield(ctx: CanvasRenderingContext2D, e: Enemy, t: number): void {
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(-8, -3, 3.6, 0, Math.PI * 2);
    ctx.arc(8, -3, 3.6, 0, Math.PI * 2);
    ctx.fill();

    if (e.bossChanneling || e.shield > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 13);
      ctx.fillStyle = e.bossChanneling ? `rgba(251, 191, 36, ${0.22 + pulse * 0.2})` : 'rgba(251, 191, 36, 0.14)';
      ctx.strokeStyle = e.bossChanneling ? '#fef08a' : '#f59e0b';
      ctx.lineWidth = e.bossChanneling ? 4.2 : 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius + 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  private drawHazards(ctx: CanvasRenderingContext2D, engine: JianchiEngine): void {
    for (const hz of engine.hazards) {
      if (hz.resolved) continue;
      const ratio = Math.min(1, hz.elapsed / hz.duration);
      ctx.save();
      ctx.translate(hz.x, hz.y);

      ctx.fillStyle = 'rgba(225, 29, 72, 0.14)';
      ctx.beginPath();
      ctx.arc(0, 0, hz.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(225, 29, 72, 0.3)';
      ctx.beginPath();
      ctx.arc(0, 0, hz.radius * ratio, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = ratio > 0.72 ? '#fef08a' : '#f43f5e';
      ctx.lineWidth = ratio > 0.72 ? 3.5 : 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, hz.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D, engine: JianchiEngine): void {
    engine.projectiles.forEachActive((p) => {
      const col = engine.doctrineColor(p.doctrine);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.atan2(p.vy, p.vx));

      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(p.radius * 1.7, 0);
      ctx.lineTo(-p.radius, p.radius * 0.78);
      ctx.lineTo(-p.radius * 0.5, 0);
      ctx.lineTo(-p.radius, -p.radius * 0.78);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(2, 0, p.radius * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  private drawLightningArcs(ctx: CanvasRenderingContext2D, engine: JianchiEngine): void {
    engine.lightningArcs.forEachActive((arc) => {
      const alpha = arc.life / arc.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = arc.color;
      ctx.lineWidth = arc.width;
      ctx.beginPath();
      ctx.moveTo(arc.x1, arc.y1);
      const segs = 4;
      for (let i = 1; i < segs; i++) {
        const u = i / segs;
        const mx = arc.x1 + (arc.x2 - arc.x1) * u + Math.sin(engine.worldTime * 90 + i * 7) * 10;
        const my = arc.y1 + (arc.y2 - arc.y1) * u + Math.cos(engine.worldTime * 80 + i * 5) * 10;
        ctx.lineTo(mx, my);
      }
      ctx.lineTo(arc.x2, arc.y2);
      ctx.stroke();
      ctx.restore();
    });
  }

  private drawParticles(ctx: CanvasRenderingContext2D, engine: JianchiEngine): void {
    engine.particles.forEachActive((p) => {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.kind === 'ring') {
        const r = p.size * (1 - alpha * 0.65);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3.8 * alpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        if (p.kind === 'shard') {
          ctx.beginPath();
          ctx.moveTo(0, -p.size);
          ctx.lineTo(p.size * 0.6, 0);
          ctx.lineTo(0, p.size);
          ctx.lineTo(-p.size * 0.6, 0);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * alpha + 1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    });
  }

  private drawDragPreview(ctx: CanvasRenderingContext2D, engine: JianchiEngine): void {
    if (!engine.drag.active) return;
    const tower = engine.towers.find((t) => t.id === engine.drag.towerId);
    const srcSlot = engine.slots.find((s) => s.id === engine.drag.sourceSlotId);
    if (!tower || !srcSlot) return;

    const targetSlot: TowerSlot | null = engine.drag.hoveredSlotId
      ? engine.slots.find((s) => s.id === engine.drag.hoveredSlotId) ?? null
      : null;

    const previewX = targetSlot ? targetSlot.x : engine.drag.worldX;
    const previewY = targetSlot ? targetSlot.y : engine.drag.worldY;

    const stateColor =
      engine.drag.actionPreview === 'merge'
        ? '#f59e0b'
        : engine.drag.actionPreview === 'move'
          ? '#0d9488'
          : engine.drag.actionPreview === 'swap'
            ? '#0284c7'
            : '#e11d48';

    ctx.save();
    ctx.strokeStyle = stateColor;
    ctx.lineWidth = 2.6;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.moveTo(srcSlot.x, srcSlot.y);
    ctx.lineTo(previewX, previewY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = this.hexAlpha(stateColor, 0.11);
    ctx.strokeStyle = this.hexAlpha(stateColor, 0.6);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(previewX, previewY, tower.range, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.globalAlpha = 0.94;
    this.drawSingleTower(ctx, tower, previewX, previewY - 8, engine.worldTime);

    const badge =
      engine.drag.actionPreview === 'merge'
        ? `合成 ${tower.tier + 1}阶!`
        : engine.drag.actionPreview === 'move'
          ? '移至此台'
          : engine.drag.actionPreview === 'swap'
            ? '互换位置'
            : '拖到剑台';

    ctx.font = '800 12px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.strokeText(badge, previewX, previewY - 42);
    ctx.fillStyle = stateColor;
    ctx.fillText(badge, previewX, previewY - 42);
    ctx.restore();
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, engine: JianchiEngine): void {
    engine.floatingTexts.forEachActive((ft) => {
      const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${Math.round(14 * ft.scale)}px "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(15, 38, 44, 0.78)';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    });
  }

  private drawVirtualJoystick(ctx: CanvasRenderingContext2D, joy: VirtualJoystickState): void {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.strokeStyle = 'rgba(13, 148, 136, 0.72)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(joy.originX, joy.originY, joy.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(13, 148, 136, 0.78)';
    ctx.beginPath();
    ctx.arc(joy.knobX, joy.knobY, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private getDoctrinePalette(d: Doctrine): { base: string; main: string; highlight: string; stroke: string; glow: string } {
    switch (d) {
      case 'frost':
        return {
          base: '#cffafe',
          main: '#06b6d4',
          highlight: '#a5f3fc',
          stroke: '#0e7490',
          glow: 'rgba(6, 182, 212, 0.42)',
        };
      case 'flame':
        return {
          base: '#ffedd5',
          main: '#ea580c',
          highlight: '#fed7aa',
          stroke: '#9a3412',
          glow: 'rgba(234, 88, 12, 0.42)',
        };
      case 'thunder':
        return {
          base: '#f3e8ff',
          main: '#9333ea',
          highlight: '#e9d5ff',
          stroke: '#581c87',
          glow: 'rgba(147, 51, 234, 0.42)',
        };
    }
  }

  private strokePolyline(ctx: CanvasRenderingContext2D, pts: Vec2[], dx: number, dy: number): void {
    ctx.beginPath();
    ctx.moveTo(pts[0].x + dx, pts[0].y + dy);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x + dx, pts[i].y + dy);
    }
    ctx.stroke();
  }

  private drawOctagon(ctx: CanvasRenderingContext2D, r: number): void {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * 2 * i) / 8 + Math.PI / 8;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  private roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  private pointToSegDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  private hexAlpha(hex: string, alpha: number): string {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
}
