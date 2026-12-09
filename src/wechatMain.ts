import { JianchiEngine, verifyReplayBySimulation } from './core/engine';
import { LANDSCAPE_H, LANDSCAPE_W, PORTRAIT_H, PORTRAIT_W } from './core/levels';
import { loadMetaSave, persistMetaSave } from './core/meta';
import type { BoardOrientation } from './core/types';
import type { VirtualJoystickState } from './platform/inputAdapter';
import { PerfGovernor } from './platform/perfGovernor';
import type { StorageAdapter } from './platform/storageAdapter';
import type { ViewportMetrics } from './platform/viewportAdapter';
import { JianchiRenderer } from './render/renderer';

interface WxTouch {
  identifier: number;
  clientX: number;
  clientY: number;
}

interface WxTouchEvent {
  changedTouches: WxTouch[];
}

interface WxCanvas {
  width: number;
  height: number;
  getContext(type: '2d'): CanvasRenderingContext2D | null;
}

interface WxApi {
  createCanvas(): WxCanvas;
  getSystemInfoSync(): {
    windowWidth: number;
    windowHeight: number;
    pixelRatio?: number;
    safeArea?: { top: number; bottom: number };
  };
  getStorageSync?(key: string): string;
  setStorageSync?(key: string, value: string): void;
  onTouchStart?(cb: (ev: WxTouchEvent) => void): void;
  onTouchMove?(cb: (ev: WxTouchEvent) => void): void;
  onTouchEnd?(cb: (ev: WxTouchEvent) => void): void;
  onTouchCancel?(cb: (ev: WxTouchEvent) => void): void;
  onShow?(cb: () => void): void;
  onHide?(cb: () => void): void;
  vibrateShort?(opts: { type: 'light' | 'medium' | 'heavy' }): void;
  createInnerAudioContext?(): {
    src: string;
    loop: boolean;
    volume: number;
    play(): void;
    pause(): void;
    destroy(): void;
  };
  showShareMenu?(opts: { withShareTicket?: boolean }): void;
  shareAppMessage?(opts: { title: string; query?: string; imageUrl?: string }): void;
}

interface ButtonRect {
  id: 'start' | 'summon' | 'dash' | 'breaker' | 'pause' | 'restart' | 'share';
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Zero-DOM WeChat Mini Game runtime — runs strictly on wx APIs + pure Canvas 2D! */
export function bootstrapWeChatMiniGame(wxApi: WxApi, primaryCanvas?: WxCanvas): {
  engine: JianchiEngine;
  perf: PerfGovernor;
  stepFrame: (dtMs: number) => void;
  getState: () => ReturnType<JianchiEngine['getSnapshot']>;
  verifyReplay: () => ReturnType<typeof verifyReplayBySimulation>;
} {
  const sys = wxApi.getSystemInfoSync();
  const cssWidth = Math.max(320, sys.windowWidth || 390);
  const cssHeight = Math.max(240, sys.windowHeight || 844);
  const dpr = Math.min(sys.pixelRatio || 2, 2);
  const safeTop = Math.max(0, sys.safeArea?.top ?? 24);
  const safeBottom = Math.max(0, cssHeight - (sys.safeArea?.bottom ?? cssHeight));

  const canvas = primaryCanvas ?? wxApi.createCanvas();
  canvas.width = Math.round(cssWidth * dpr);
  canvas.height = Math.round(cssHeight * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('WeChat Canvas 2D context unavailable');

  const storage: StorageAdapter = {
    getItem: (key) => {
      try {
        const val = wxApi.getStorageSync?.(key);
        return typeof val === 'string' && val.length > 0 ? val : null;
      } catch {
        return null;
      }
    },
    setItem: (key, value) => {
      try {
        wxApi.setStorageSync?.(key, value);
      } catch {
        // ignore
      }
    },
  };

  const isPortrait = cssHeight > cssWidth * 1.05;
  const orientation: BoardOrientation = isPortrait ? 'portrait' : 'landscape';
  const worldWidth = isPortrait ? PORTRAIT_W : LANDSCAPE_W;
  const worldHeight = isPortrait ? PORTRAIT_H : LANDSCAPE_H;

  const topSafePx = (isPortrait ? 64 : 46) + safeTop;
  const bottomSafePx = (isPortrait ? 118 : 68) + safeBottom;
  const availW = Math.max(220, cssWidth - 12);
  const availH = Math.max(180, cssHeight - topSafePx - bottomSafePx);
  const scale = Math.min(availW / worldWidth, availH / worldHeight);
  const boardW = worldWidth * scale;
  const boardH = worldHeight * scale;
  const offsetX = (cssWidth - boardW) * 0.5;
  const offsetY = topSafePx + (availH - boardH) * 0.5;

  const vp: ViewportMetrics = {
    cssWidth,
    cssHeight,
    dpr,
    orientation,
    worldWidth,
    worldHeight,
    scale,
    offsetX,
    offsetY,
    boardRect: { x: offsetX, y: offsetY, width: boardW, height: boardH },
    isPortrait,
    isCompact: cssWidth < 700 || cssHeight < 500,
    topSafePx,
    bottomSafePx,
  };

  const meta = loadMetaSave(storage);
  const engine = new JianchiEngine(meta, orientation);
  const renderer = new JianchiRenderer();
  const perf = new PerfGovernor();

  let bgm: ReturnType<NonNullable<WxApi['createInnerAudioContext']>> | null = null;
  let audioStarted = false;
  const startAudioOnce = (): void => {
    if (audioStarted) return;
    audioStarted = true;
    try {
      if (wxApi.createInnerAudioContext) {
        bgm = wxApi.createInnerAudioContext();
        bgm.src = 'assets/bgm-jianchi.mp3';
        bgm.loop = true;
        bgm.volume = 0.28;
        bgm.play();
      }
    } catch {
      // ignore in mock runtime
    }
  };

  engine.onEvent((ev) => {
    if (ev.type === 'victory') {
      persistMetaSave(storage, engine.meta);
    }
    try {
      if (ev.type === 'merge' || (ev.type === 'breaker' && ev.outcome === 'break')) {
        wxApi.vibrateShort?.({ type: 'heavy' });
      } else if (ev.type === 'dash' || ev.type === 'summon') {
        wxApi.vibrateShort?.({ type: 'light' });
      }
    } catch {
      // ignore
    }
  });

  const joystick: VirtualJoystickState = {
    active: false,
    pointerId: -1,
    originX: 0,
    originY: 0,
    knobX: 0,
    knobY: 0,
    radius: 52,
    vecX: 0,
    vecY: 0,
  };

  let dragTouchId: number | null = null;
  let queuedDash = false;
  let queuedBreaker = false;
  let activeButtons: ButtonRect[] = [];

  const screenToWorld = (x: number, y: number, touchOffset = 0): { x: number; y: number } => ({
    x: (x - vp.offsetX) / vp.scale + engine.lookAheadX + engine.shakeX,
    y: (y - touchOffset - vp.offsetY) / vp.scale + engine.lookAheadY + engine.shakeY,
  });

  const hitButton = (x: number, y: number): ButtonRect | null => {
    for (const b of activeButtons) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
    }
    return null;
  };

  wxApi.onTouchStart?.((ev) => {
    startAudioOnce();
    for (const t of ev.changedTouches || []) {
      const btn = hitButton(t.clientX, t.clientY);
      if (btn) {
        if (btn.id === 'start') {
          engine.loadLevel('lotus-bridge', undefined, true, orientation);
        } else if (btn.id === 'summon') {
          engine.summonTower();
        } else if (btn.id === 'dash') {
          queuedDash = true;
        } else if (btn.id === 'breaker') {
          queuedBreaker = true;
        } else if (btn.id === 'pause') {
          engine.cancelDrag();
          engine.phase = engine.phase === 'playing' ? 'paused' : 'playing';
        } else if (btn.id === 'restart') {
          engine.loadLevel(engine.level.id, engine.seedCode, true, orientation);
        } else if (btn.id === 'share') {
          const digest = engine.getReplayDigest(true);
          wxApi.shareAppMessage?.({
            title: `剑池灵阵 ${digest.score}分 · 试炼种子 ${digest.seedCode}`,
            query: `seed=${digest.seedCode}`,
            imageUrl: 'assets/cover-jianchi.jpg',
          });
        }
        continue;
      }

      if (engine.phase !== 'playing') continue;

      const world = screenToWorld(t.clientX, t.clientY, 0);
      if (engine.beginDrag(world.x, world.y, t.clientX, t.clientY, true)) {
        dragTouchId = t.identifier;
      } else if (!joystick.active) {
        joystick.active = true;
        joystick.pointerId = t.identifier;
        joystick.originX = t.clientX;
        joystick.originY = t.clientY;
        joystick.knobX = t.clientX;
        joystick.knobY = t.clientY;
        joystick.vecX = 0;
        joystick.vecY = 0;
      }
    }
  });

  wxApi.onTouchMove?.((ev) => {
    for (const t of ev.changedTouches || []) {
      if (dragTouchId === t.identifier && engine.drag.active) {
        const offY = engine.feel.mobileDragOffsetY;
        const w = screenToWorld(t.clientX, t.clientY, offY);
        engine.updateDrag(w.x, w.y, t.clientX, t.clientY - offY);
      } else if (joystick.active && joystick.pointerId === t.identifier) {
        const dx = t.clientX - joystick.originX;
        const dy = t.clientY - joystick.originY;
        const dist = Math.hypot(dx, dy);
        const clamped = Math.min(dist, joystick.radius);
        const ang = Math.atan2(dy, dx);
        joystick.knobX = joystick.originX + Math.cos(ang) * clamped;
        joystick.knobY = joystick.originY + Math.sin(ang) * clamped;
        const norm = clamped / joystick.radius;
        if (norm < engine.feel.joystickDeadzone) {
          joystick.vecX = 0;
          joystick.vecY = 0;
        } else {
          const rescaled = (norm - engine.feel.joystickDeadzone) / (1 - engine.feel.joystickDeadzone);
          joystick.vecX = Math.cos(ang) * rescaled;
          joystick.vecY = Math.sin(ang) * rescaled;
        }
      }
    }
  });

  wxApi.onTouchEnd?.((ev) => {
    for (const t of ev.changedTouches || []) {
      if (dragTouchId === t.identifier) {
        dragTouchId = null;
        engine.endDrag();
      } else if (joystick.active && joystick.pointerId === t.identifier) {
        joystick.active = false;
        joystick.pointerId = -1;
        joystick.vecX = 0;
        joystick.vecY = 0;
      }
    }
  });

  wxApi.onTouchCancel?.((ev) => {
    for (const t of ev.changedTouches || []) {
      if (dragTouchId === t.identifier) {
        dragTouchId = null;
        engine.cancelDrag();
      } else if (joystick.active && joystick.pointerId === t.identifier) {
        joystick.active = false;
        joystick.pointerId = -1;
        joystick.vecX = 0;
        joystick.vecY = 0;
      }
    }
  });

  wxApi.onHide?.(() => {
    bgm?.pause();
    engine.cancelDrag();
    joystick.active = false;
    joystick.vecX = 0;
    joystick.vecY = 0;
    if (engine.phase === 'playing') engine.phase = 'paused';
  });

  wxApi.onShow?.(() => {
    if (audioStarted) bgm?.play();
  });

  wxApi.showShareMenu?.({ withShareTicket: true });

  const drawCanvasHud = (): void => {
    const snap = engine.getSnapshot();
    activeButtons = [];

    ctx.save();
    ctx.setTransform(vp.dpr, 0, 0, vp.dpr, 0, 0);

    if (snap.phase === 'title') {
      // Pure-Canvas Title overlay card
      const cardW = Math.min(340, cssWidth - 36);
      const cardH = 220;
      const cx = (cssWidth - cardW) * 0.5;
      const cy = (cssHeight - cardH) * 0.5;
      ctx.fillStyle = 'rgba(248, 253, 251, 0.94)';
      ctx.fillRect(cx, cy, cardW, cardH);
      ctx.fillStyle = '#133b42';
      ctx.font = '800 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('剑池灵阵', cssWidth * 0.5, cy + 56);
      ctx.fillStyle = '#42696f';
      ctx.font = '600 13px sans-serif';
      ctx.fillText('江南青玉 · 微信休闲合成动作塔防', cssWidth * 0.5, cy + 88);

      const startBtn: ButtonRect = { id: 'start', x: cx + 24, y: cy + 128, w: cardW - 48, h: 52 };
      activeButtons.push(startBtn);
      ctx.fillStyle = '#0d9488';
      ctx.fillRect(startBtn.x, startBtn.y, startBtn.w, startBtn.h);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 17px sans-serif';
      ctx.fillText('开始镇守 · 青莲曲桥', cssWidth * 0.5, startBtn.y + 32);
      ctx.restore();
      return;
    }

    // Top HUD pill
    const topY = safeTop + 8;
    ctx.fillStyle = 'rgba(248, 253, 251, 0.9)';
    ctx.fillRect(10, topY, cssWidth - 76, 36);
    ctx.fillStyle = '#133b42';
    ctx.font = '700 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      `${snap.levelName} ${snap.wave}/${snap.totalWaves}  ♥${snap.lives}  ◆${snap.spirit}`,
      20,
      topY + 23,
    );

    const pauseBtn: ButtonRect = { id: 'pause', x: cssWidth - 54, y: topY, w: 44, h: 36 };
    activeButtons.push(pauseBtn);
    ctx.fillStyle = 'rgba(248, 253, 251, 0.9)';
    ctx.fillRect(pauseBtn.x, pauseBtn.y, pauseBtn.w, pauseBtn.h);
    ctx.fillStyle = '#133b42';
    ctx.textAlign = 'center';
    ctx.fillText(snap.phase === 'paused' ? '▶' : '❚❚', pauseBtn.x + 22, pauseBtn.y + 23);

    if (snap.phase === 'playing') {
      const btnY = cssHeight - safeBottom - 62;
      const gap = 8;
      const bw = Math.floor((cssWidth - 20 - gap * 2) / 3);
      const defs: { id: ButtonRect['id']; label: string; color: string }[] = [
        { id: 'summon', label: `铸剑 ${snap.summonCost}`, color: '#0d9488' },
        { id: 'dash', label: '瞬步', color: '#0284c7' },
        { id: 'breaker', label: '破招斩', color: '#d97706' },
      ];
      defs.forEach((d, i) => {
        const r: ButtonRect = { id: d.id, x: 10 + i * (bw + gap), y: btnY, w: bw, h: 50 };
        activeButtons.push(r);
        ctx.fillStyle = d.color;
        ctx.fillRect(r.x, r.y, r.w, r.h);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(d.label, r.x + r.w * 0.5, r.y + 30);
      });
    } else if (snap.phase === 'victory' || snap.phase === 'defeat') {
      const cardW = Math.min(340, cssWidth - 36);
      const cardH = 220;
      const cx = (cssWidth - cardW) * 0.5;
      const cy = (cssHeight - cardH) * 0.5;
      ctx.fillStyle = 'rgba(248, 253, 251, 0.96)';
      ctx.fillRect(cx, cy, cardW, cardH);
      ctx.fillStyle = '#133b42';
      ctx.font = '800 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(snap.phase === 'victory' ? '镇守大捷' : '镇守失败', cssWidth * 0.5, cy + 48);
      ctx.font = '600 14px sans-serif';
      ctx.fillText(`评分 ${snap.score} · 种子 ${snap.seedCode}`, cssWidth * 0.5, cy + 84);

      const restartBtn: ButtonRect = { id: 'restart', x: cx + 20, y: cy + 112, w: cardW - 40, h: 44 };
      const shareBtn: ButtonRect = { id: 'share', x: cx + 20, y: cy + 164, w: cardW - 40, h: 40 };
      activeButtons.push(restartBtn, shareBtn);
      ctx.fillStyle = '#0d9488';
      ctx.fillRect(restartBtn.x, restartBtn.y, restartBtn.w, restartBtn.h);
      ctx.fillStyle = '#ffffff';
      ctx.fillText('同种再战', cssWidth * 0.5, restartBtn.y + 27);

      ctx.fillStyle = '#0284c7';
      ctx.fillRect(shareBtn.x, shareBtn.y, shareBtn.w, shareBtn.h);
      ctx.fillStyle = '#ffffff';
      ctx.fillText('分享战报给好友', cssWidth * 0.5, shareBtn.y + 25);
    }

    ctx.restore();
  };

  const stepFrame = (dtMs: number): void => {
    const dtSec = Math.min(0.05, Math.max(0.001, dtMs / 1000));
    perf.recordFrame(dtMs, dtSec);
    const cmd = {
      moveX: joystick.active ? joystick.vecX : 0,
      moveY: joystick.active ? joystick.vecY : 0,
      dashPressed: queuedDash,
      breakerPressed: queuedBreaker,
    };
    queuedDash = false;
    queuedBreaker = false;
    engine.step(dtSec, cmd);
    renderer.render(ctx, engine, vp, joystick);
    drawCanvasHud();
  };

  // Render initial frame immediately
  stepFrame(16.67);

  // Start native rAF loop when available in WeChat Mini Game runtime
  const raf = (globalThis as unknown as { requestAnimationFrame?: (cb: (ts: number) => void) => void })
    .requestAnimationFrame;
  if (typeof raf === 'function') {
    let lastTs = Date.now();
    const tick = (ts: number): void => {
      const now = ts || Date.now();
      const frameMs = Math.max(1, now - lastTs);
      lastTs = now;
      stepFrame(frameMs);
      raf(tick);
    };
    raf(tick);
  }

  return {
    engine,
    perf,
    stepFrame,
    getState: () => engine.getSnapshot(),
    verifyReplay: () => {
      const tape = engine.getReplayTape();
      const digest = engine.getReplayDigest(false);
      return verifyReplayBySimulation(tape, digest);
    },
  };
}

// Auto-bootstrap when loaded inside WeChat Mini Game runtime (miniprogram/game.js)
const g = globalThis as unknown as {
  wx?: WxApi;
  __WX_PRIMARY_CANVAS__?: WxCanvas;
  __WX_GAME_RUNTIME__?: ReturnType<typeof bootstrapWeChatMiniGame>;
};
if (g.wx && typeof g.wx.createCanvas === 'function') {
  g.__WX_GAME_RUNTIME__ = bootstrapWeChatMiniGame(g.wx, g.__WX_PRIMARY_CANVAS__);
}
