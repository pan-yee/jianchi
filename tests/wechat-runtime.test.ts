import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

function createMockCanvas2DContext(): Record<string, unknown> {
  const noop = () => {};
  const grad = { addColorStop: noop };
  return new Proxy(
    {
      save: noop,
      restore: noop,
      setTransform: noop,
      translate: noop,
      scale: noop,
      rotate: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      quadraticCurveTo: noop,
      arc: noop,
      ellipse: noop,
      rect: noop,
      roundRect: noop,
      fill: noop,
      stroke: noop,
      clip: noop,
      fillRect: noop,
      strokeRect: noop,
      fillText: noop,
      strokeText: noop,
      setLineDash: noop,
      drawImage: noop,
      createLinearGradient: () => grad,
      createRadialGradient: () => grad,
    },
    {
      get(target, prop) {
        return prop in target ? target[prop as keyof typeof target] : noop;
      },
      set(target, prop, val) {
        (target as Record<string | symbol, unknown>)[prop] = val;
        return true;
      },
    },
  );
}

describe('Zero-DOM WeChat Mini Game Runtime (dist-wechat/game.js)', () => {
  it('boots dist-wechat/game.js with ZERO browser DOM, plays first session, handles touch cancel/hide/show, and verifies replay', () => {
    const distWechat = path.resolve(process.cwd(), 'dist-wechat');
    const gameJsPath = path.join(distWechat, 'game.js');
    expect(fs.existsSync(gameJsPath)).toBe(true);

    const storage = new Map<string, string>();
    const touchHandlers: Record<string, (ev: unknown) => void> = {};
    const lifecycleHandlers: Record<string, () => void> = {};
    const shares: unknown[] = [];
    let audioPaused = false;
    let audioPlayed = false;

    const wxMock = {
      getSystemInfoSync: () => ({
        windowWidth: 390,
        windowHeight: 844,
        pixelRatio: 2,
        safeArea: { top: 44, bottom: 810 },
      }),
      createCanvas: () => ({
        width: 780,
        height: 1688,
        getContext: () => createMockCanvas2DContext(),
      }),
      getStorageSync: (k: string) => storage.get(k) ?? '',
      setStorageSync: (k: string, v: string) => storage.set(k, v),
      onTouchStart: (cb: (ev: unknown) => void) => {
        touchHandlers.start = cb;
      },
      onTouchMove: (cb: (ev: unknown) => void) => {
        touchHandlers.move = cb;
      },
      onTouchEnd: (cb: (ev: unknown) => void) => {
        touchHandlers.end = cb;
      },
      onTouchCancel: (cb: (ev: unknown) => void) => {
        touchHandlers.cancel = cb;
      },
      onShow: (cb: () => void) => {
        lifecycleHandlers.show = cb;
      },
      onHide: (cb: () => void) => {
        lifecycleHandlers.hide = cb;
      },
      vibrateShort: () => {},
      createInnerAudioContext: () => ({
        src: '',
        loop: false,
        volume: 1,
        play: () => {
          audioPlayed = true;
          audioPaused = false;
        },
        pause: () => {
          audioPaused = true;
        },
        destroy: () => {},
      }),
      showShareMenu: () => {},
      onShareAppMessage: () => {},
      shareAppMessage: (opts: unknown) => shares.push(opts),
    };

    // Pure Zero-DOM VM context: NO `document`, NO `window`!
    const sandbox: Record<string, unknown> = {
      wx: wxMock,
      console,
      Math,
      Date,
      Number,
      String,
      Boolean,
      Array,
      Object,
      Map,
      Set,
      JSON,
      Error,
      setTimeout,
      clearTimeout,
      module: { exports: {} },
      exports: {},
    };
    sandbox.globalThis = sandbox;
    sandbox.require = (rel: string) => {
      const resolved = path.resolve(distWechat, rel);
      const code = fs.readFileSync(resolved, 'utf8');
      const mod = { exports: {} };
      const fn = vm.runInNewContext(`(function(exports, require, module){ ${code}\n })`, sandbox) as (
        exp: Record<string, unknown>,
        req: unknown,
        m: { exports: Record<string, unknown> },
      ) => void;
      fn(mod.exports, sandbox.require, mod);
      return mod.exports;
    };

    // Execute dist-wechat/game.js in pure no-DOM sandbox!
    const entryCode = fs.readFileSync(gameJsPath, 'utf8');
    vm.runInNewContext(entryCode, sandbox);

    const runtime = sandbox.__WX_GAME_RUNTIME__ as {
      engine: {
        phase: string;
        orientation: string;
        hero: { x: number; y: number };
        towers: unknown[];
        drag: { active: boolean };
        slots: { x: number; y: number }[];
      };
      stepFrame: (dtMs: number) => void;
      getState: () => { phase: string; orientation: string; score: number };
      verifyReplay: () => { ok: boolean };
    };

    expect(runtime).toBeDefined();
    expect(runtime.getState().phase).toBe('title');
    expect(runtime.getState().orientation).toBe('portrait');

    // Tap the center Start button on Title Canvas
    touchHandlers.start({ changedTouches: [{ identifier: 1, clientX: 195, clientY: 460 }] });
    touchHandlers.end({ changedTouches: [{ identifier: 1, clientX: 195, clientY: 460 }] });
    expect(runtime.getState().phase).toBe('playing');
    expect(audioPlayed).toBe(true);

    // Step gameplay & drag virtual joystick on open ground -> Hero must move!
    const startX = runtime.engine.hero.x;
    touchHandlers.start({ changedTouches: [{ identifier: 2, clientX: 80, clientY: 650 }] });
    touchHandlers.move({ changedTouches: [{ identifier: 2, clientX: 130, clientY: 650 }] });
    for (let i = 0; i < 20; i++) runtime.stepFrame(16.67);
    touchHandlers.cancel({ changedTouches: [{ identifier: 2, clientX: 130, clientY: 650 }] });
    expect(runtime.engine.hero.x).toBeGreaterThan(startX + 15);

    // Background hide pauses cleanly & suspends audio; onShow resumes audio
    lifecycleHandlers.hide();
    expect(runtime.getState().phase).toBe('paused');
    expect(audioPaused).toBe(true);
    lifecycleHandlers.show();
    expect(audioPaused).toBe(false);

    // Deterministic replay verifies cleanly inside WeChat runtime!
    expect(runtime.verifyReplay().ok).toBe(true);
  });
});
