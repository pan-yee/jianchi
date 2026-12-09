import './styles.css';
import { AudioEngine } from './audio/audioEngine';
import { JianchiEngine, verifyReplayBySimulation } from './core/engine';
import { loadMetaSave, persistMetaSave } from './core/meta';
import type { Doctrine } from './core/types';
import { InputAdapter } from './platform/inputAdapter';
import { LifecycleAdapter } from './platform/lifecycleAdapter';
import { PerfGovernor } from './platform/perfGovernor';
import { ViewportAdapter } from './platform/viewportAdapter';
import { createPlatformStorage, detectPlatform, triggerLightHaptic } from './platform/wechatAdapter';
import { JianchiRenderer } from './render/renderer';
import { HudController } from './ui/hud';

declare global {
  interface Window {
    __OHMYGAME_PLAYTEST__?: {
      snapshot: () => ReturnType<JianchiEngine['getSnapshot']>;
      telemetry: () => {
        perf: ReturnType<PerfGovernor['getTelemetry']>;
        pools: ReturnType<JianchiEngine['getPoolTelemetry']>;
        viewport: ViewportAdapter['metrics'];
      };
      reset: () => void;
      setSeed: (seed: number) => void;
      step: (ms: number) => void;
      getFeelConfig: () => JianchiEngine['feel'];
      startLevel: (levelId: string) => void;
      summon: (doc?: Doctrine) => ReturnType<JianchiEngine['summonTower']>;
      mergeBest: () => boolean;
      triggerDash: () => void;
      triggerBreaker: () => void;
      verifyReplay: () => ReturnType<typeof verifyReplayBySimulation>;
    };
  }
}

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const uiRoot = document.getElementById('ui-root');
  if (!canvas || !uiRoot) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const storage = createPlatformStorage();
  const meta = loadMetaSave(storage);
  const viewport = new ViewportAdapter();
  const perf = new PerfGovernor();
  const initialVp = viewport.update(canvas, perf.getDprCap());

  const engine = new JianchiEngine(meta, initialVp.orientation);
  const renderer = new JianchiRenderer();
  const audio = new AudioEngine();
  const platform = detectPlatform();

  engine.onEvent((ev) => {
    audio.handleEvent(ev);
    if (platform.hasTouch) {
      if (ev.type === 'merge' || (ev.type === 'breaker' && ev.outcome === 'break')) {
        triggerLightHaptic('heavy');
      } else if (ev.type === 'dash' || ev.type === 'summon') {
        triggerLightHaptic('light');
      }
    }
    if (ev.type === 'victory') {
      persistMetaSave(storage, engine.meta);
    }
  });

  let input: InputAdapter;
  const hud = new HudController(uiRoot, engine, storage, {
    onStartLevel: (levelId, seedCode) => {
      audio.unlock();
      const vp = viewport.update(canvas, perf.getDprCap());
      engine.loadLevel(levelId, seedCode, true, vp.orientation);
      hud.forceRender();
    },
    onSummon: () => {
      audio.unlock();
      engine.summonTower();
    },
    onDash: () => {
      input.triggerDash();
    },
    onBreaker: () => {
      input.triggerBreaker();
    },
    onSellSelected: () => {
      if (engine.selectedSlotId) {
        engine.sellTower(engine.selectedSlotId);
      }
    },
    onTogglePause: () => {
      if (engine.phase === 'playing') {
        engine.phase = 'paused';
        input.clearState();
      } else if (engine.phase === 'paused') {
        engine.phase = 'playing';
      }
      hud.forceRender();
    },
    onToggleMute: () => {
      audio.unlock();
      audio.setMuted(!audio.isMuted());
    },
    onReturnTitle: () => {
      engine.phase = 'title';
      input.clearState();
      hud.forceRender();
    },
    isMuted: () => audio.isMuted(),
  });

  input = new InputAdapter(canvas, engine, viewport, {
    onFirstGesture: () => audio.unlock(),
    onSummonHotkey: () => engine.summonTower(),
    onQuickMergeHotkey: () => engine.tryMergeBestPair(),
    onPauseToggle: () => {
      if (engine.phase === 'playing') {
        engine.phase = 'paused';
        input.clearState();
      } else if (engine.phase === 'paused') {
        engine.phase = 'playing';
      }
      hud.forceRender();
    },
    onFeelLabToggle: () => hud.toggleFeelLab(),
  });

  const onResize = (): void => {
    const vp = viewport.update(canvas, perf.getDprCap());
    engine.setOrientation(vp.orientation);
  };
  window.addEventListener('resize', onResize);
  onResize();

  new LifecycleAdapter({
    onSuspend: () => {
      audio.suspend();
      input.clearState();
      if (engine.phase === 'playing') {
        engine.phase = 'paused';
        hud.forceRender();
      }
    },
    onResume: () => {
      audio.resume();
    },
  });

  window.__OHMYGAME_PLAYTEST__ = {
    snapshot: () => engine.getSnapshot(),
    telemetry: () => ({
      perf: perf.getTelemetry(),
      pools: engine.getPoolTelemetry(),
      viewport: viewport.metrics,
    }),
    reset: () => {
      const vp = viewport.update(canvas, perf.getDprCap());
      engine.loadLevel(engine.level.id, engine.seedCode, true, vp.orientation);
      hud.forceRender();
    },
    setSeed: (seed: number) => {
      const vp = viewport.update(canvas, perf.getDprCap());
      engine.loadLevel(
        engine.level.id,
        `JC-${Math.abs(Math.floor(seed)).toString(36).toUpperCase().padStart(6, '0')}`,
        true,
        vp.orientation,
      );
      hud.forceRender();
    },
    step: (ms: number) => {
      const ticks = Math.max(1, Math.round(ms / (1000 / 60)));
      for (let i = 0; i < ticks; i++) {
        engine.stepFixedTick(input.pollCommand(), true);
      }
      renderer.render(ctx, engine, viewport.metrics, input.joystick);
      hud.sync(engine.getSnapshot());
    },
    getFeelConfig: () => engine.feel,
    startLevel: (levelId: string) => {
      const vp = viewport.update(canvas, perf.getDprCap());
      engine.loadLevel(levelId, undefined, true, vp.orientation);
      hud.forceRender();
    },
    summon: (doc?: Doctrine) => engine.summonTower(doc),
    mergeBest: () => engine.tryMergeBestPair(),
    triggerDash: () => input.triggerDash(),
    triggerBreaker: () => input.triggerBreaker(),
    verifyReplay: () => {
      const tape = engine.getReplayTape();
      const digest = engine.getReplayDigest(false);
      return verifyReplayBySimulation(tape, digest);
    },
  };

  let lastTs = performance.now();
  const loop = (ts: number): void => {
    const frameMs = ts - lastTs;
    lastTs = ts;
    const dt = Math.min(0.05, Math.max(0.001, frameMs / 1000));

    if (perf.recordFrame(frameMs, dt)) {
      engine.setParticleDensity(perf.getParticleScale());
      viewport.update(canvas, perf.getDprCap());
    }

    const cmd = input.pollCommand();
    engine.step(dt, cmd);
    renderer.render(ctx, engine, viewport.metrics, input.joystick);
    hud.sync(engine.getSnapshot());

    requestAnimationFrame(loop);
  };

  hud.sync(engine.getSnapshot());
  requestAnimationFrame(loop);
}

bootstrap();
