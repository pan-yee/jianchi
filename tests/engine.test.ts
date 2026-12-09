import { describe, expect, it } from 'vitest';
import { JianchiEngine, verifyReplayBySimulation } from '../src/core/engine';
import { LEVELS } from '../src/core/levels';
import {
  buyUpgrade,
  isFeatureUnlocked,
  loadMetaSave,
  persistMetaSave,
  selectStance,
  UPGRADE_DEFS,
} from '../src/core/meta';
import { PerfGovernor } from '../src/platform/perfGovernor';
import { MemoryStorageAdapter } from '../src/platform/storageAdapter';

const IDLE = { moveX: 0, moveY: 0, dashPressed: false, breakerPressed: false };

function pointToSegDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

describe('Game Feel & Input Forgiveness Regression Suite', () => {
  it('applies separate acceleration, turnaround boost, and crisp deceleration', () => {
    const engine = new JianchiEngine();
    engine.loadLevel('lotus-bridge', 'JC-FEEL01', true);

    for (let i = 0; i < 15; i++) engine.stepFixedTick({ ...IDLE, moveX: 1 });
    const vxRight = engine.hero.vx;
    expect(vxRight).toBeGreaterThan(200);

    engine.stepFixedTick({ ...IDLE, moveX: -1 });
    const dvTurnaround = vxRight - engine.hero.vx;
    expect(dvTurnaround).toBeGreaterThan(engine.feel.accel * (1 / 60) * 1.8);

    for (let i = 0; i < 30; i++) engine.stepFixedTick(IDLE);
    expect(engine.hero.vx).toBe(0);
    expect(engine.hero.vy).toBe(0);
  });

  it('honors 130ms input buffer AND still fires immediately when inputBufferMs is 0', () => {
    // 1. Buffer > 0
    const engine = new JianchiEngine();
    engine.loadLevel('lotus-bridge', 'JC-BUFF01', true);
    engine.hero.dashCooldown = 0.08;
    engine.stepFixedTick({ ...IDLE, moveX: 1, dashPressed: true });
    expect(engine.hero.dashing).toBe(false);
    for (let i = 0; i < 6; i++) engine.stepFixedTick({ ...IDLE, moveX: 1 });
    expect(engine.hero.dashing).toBe(true);

    // 2. Regression for Codex bug: inputBufferMs === 0 MUST still fire ready Dash & Breaker!
    const eZero = new JianchiEngine();
    eZero.feel.inputBufferMs = 0;
    eZero.loadLevel('lotus-bridge', 'JC-ZERO01', true);
    eZero.stepFixedTick({ ...IDLE, moveX: 1, dashPressed: true });
    expect(eZero.hero.dashing).toBe(true);

    eZero.stepFixedTick({ ...IDLE, breakerPressed: true });
    expect(eZero.hero.breakerCooldown).toBeGreaterThan(0);
  });

  it('cancels Breaker Slash recovery immediately when Dash is triggered', () => {
    const engine = new JianchiEngine();
    engine.loadLevel('lotus-bridge', 'JC-CNCL01', true);
    engine.stepFixedTick({ ...IDLE, breakerPressed: true });
    expect(engine.hero.slashRecoveryTimer).toBeGreaterThan(0);

    engine.stepFixedTick({ ...IDLE, moveX: 1, dashPressed: true });
    expect(engine.hero.dashing).toBe(true);
    expect(engine.hero.slashRecoveryTimer).toBe(0);
  });

  it('matches Breaker Slash directional cone hitbox and distinguishes whiff, hit, and shield-break', () => {
    const engine = new JianchiEngine();
    engine.loadLevel('lotus-bridge', 'JC-CONE01', true);
    const events: string[] = [];
    engine.onEvent((ev) => {
      if (ev.type === 'breaker') events.push(ev.outcome);
    });

    // 1. Whiff when no enemies nearby
    engine.hero.facing = 0;
    engine.stepFixedTick({ ...IDLE, breakerPressed: true });
    expect(events[0]).toBe('whiff');

    // 2. Enemy behind hero outside close cleave MUST NOT be hit!
    engine.hero.breakerCooldown = 0;
    engine.stepFixedTick({ ...IDLE }); // tick
    engine.enemies.push({
      id: 'behind_fox',
      kind: 'fox',
      pathIndex: 0,
      waypointIndex: 1,
      x: engine.hero.x - 105,
      y: engine.hero.y,
      vx: 0,
      vy: 0,
      facing: 0,
      radius: 16,
      hp: 100,
      maxHp: 100,
      shield: 0,
      maxShield: 0,
      speed: 0,
      reward: 10,
      lifeDamage: 1,
      frostStacks: 0,
      frozenTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      stunTimer: 0,
      exposedTimer: 0,
      hitFlash: 0,
      spring: { sx: 1, sy: 1, vx: 0, vy: 0 },
      isBoss: false,
      bossPhase: 1,
      bossSkillCooldown: 99,
      bossChanneling: false,
      bossChannelTimer: 0,
      bossChannelMax: 2,
      progress: 0,
      alive: true,
    });
    engine.hero.facing = 0; // facing RIGHT, enemy is LEFT
    engine.stepFixedTick({ ...IDLE, breakerPressed: true });
    expect(events[1]).toBe('whiff');
    expect(engine.enemies[0].hp).toBe(100);

    // 3. Channeling Boss in front -> 'break' outcome + exposed vulnerability + focus token!
    engine.hero.breakerCooldown = 0;
    const tokensBefore = engine.focusTokens;
    engine.enemies.push({
      ...engine.enemies[0],
      id: 'front_boss',
      kind: 'boss_ink',
      x: engine.hero.x + 85,
      y: engine.hero.y,
      radius: 30,
      hp: 900,
      maxHp: 900,
      shield: 200,
      maxShield: 200,
      isBoss: true,
      bossChanneling: true,
      bossChannelTimer: 2.0,
    });
    engine.hero.facing = 0;
    engine.stepFixedTick({ ...IDLE, breakerPressed: true });
    expect(events[2]).toBe('break');
    expect(engine.shieldBreaks).toBe(1);
    expect(engine.focusTokens).toBe(tokensBefore + 1);
    const boss = engine.enemies.find((e) => e.id === 'front_boss')!;
    expect(boss.bossChanneling).toBe(false);
    expect(boss.exposedTimer).toBeGreaterThan(3.5);
  });
});

describe('Boss Rules, Targeted Forge, Drag Cancel & Zero-Exploit Guards', () => {
  it('immediately triggers Defeat (no Jade!) if a Boss breaches the Sword Pond Core', () => {
    const engine = new JianchiEngine();
    engine.loadLevel('lotus-bridge', 'JC-BOSS01', true);
    const path = engine.layout.paths[0];
    const lastWp = path[path.length - 1];
    const jadeBefore = engine.meta.jade;

    engine.waveIndex = 5;
    engine.waveActive = true;
    engine.enemies.push({
      id: 'leaking_boss',
      kind: 'boss_ink',
      pathIndex: 0,
      waypointIndex: path.length - 1,
      x: lastWp.x - 2,
      y: lastWp.y,
      vx: 0,
      vy: 0,
      facing: 0,
      radius: 30,
      hp: 800,
      maxHp: 1120,
      shield: 0,
      maxShield: 260,
      speed: 60,
      reward: 95,
      lifeDamage: 99,
      frostStacks: 0,
      frozenTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      stunTimer: 0,
      exposedTimer: 0,
      hitFlash: 0,
      spring: { sx: 1, sy: 1, vx: 0, vy: 0 },
      isBoss: true,
      bossPhase: 1,
      bossSkillCooldown: 99,
      bossChanneling: false,
      bossChannelTimer: 0,
      bossChannelMax: 2.5,
      progress: 999,
      alive: true,
    });

    for (let i = 0; i < 15; i++) engine.stepFixedTick(IDLE);
    expect(engine.phase).toBe('defeat');
    expect(engine.defeatReason).toBe('boss_escaped');
    expect(engine.lives).toBe(0);
    expect(engine.meta.jade).toBe(jadeBefore);
  });

  it('prevents selling free starter towers for free spirit AND blocks paid sell arbitrage', () => {
    const engine = new JianchiEngine();
    engine.loadLevel('lotus-bridge', 'JC-FREE01', true);
    const spiritStart = engine.spirit;

    // Selling both free starter towers must yield 0 refund!
    const sell1 = engine.sellTower(engine.slots[0].id);
    const sell2 = engine.sellTower(engine.slots[1].id);
    expect(sell1.refund).toBe(0);
    expect(sell2.refund).toBe(0);
    expect(engine.spirit).toBe(spiritStart);

    // Buying and selling a paid tower strictly loses 25%
    const paid = engine.summonTower('flame');
    expect(paid.ok).toBe(true);
    const sellPaid = engine.sellTower(paid.tower!.slotId);
    expect(sellPaid.refund).toBeGreaterThan(0);
    expect(engine.spirit).toBeLessThan(spiritStart);
  });

  it('rolls back active drag cleanly on cancelDrag() without committing merge or swap', () => {
    const engine = new JianchiEngine();
    engine.loadLevel('lotus-bridge', 'JC-DRAG01', true);
    const s1 = engine.slots[0];
    const s2 = engine.slots[1];

    expect(engine.beginDrag(s1.x, s1.y, s1.x, s1.y, true)).toBe(true);
    engine.updateDrag(s2.x, s2.y, s2.x, s2.y);
    expect(engine.drag.actionPreview).toBe('merge');

    // Simulate OS pointercancel / blur -> cancelDrag MUST NOT merge!
    engine.cancelDrag();
    expect(engine.drag.active).toBe(false);
    expect(engine.towers.length).toBe(2);
    expect(engine.merges).toBe(0);
  });

  it('supports deterministic Targeted Doctrine Forge with focus tokens and surcharge', () => {
    const engine = new JianchiEngine();
    engine.loadLevel('lotus-bridge', 'JC-TFRG01', true);
    expect(engine.focusTokens).toBe(1);
    const baseCost = engine.getSummonCost();

    // First targeted forge consumes 1 focus token -> no surcharge!
    engine.setForgeDoctrine('thunder');
    expect(engine.getTargetedSummonCost()).toBe(baseCost);
    const r1 = engine.summonTower();
    expect(r1.ok).toBe(true);
    expect(r1.tower!.doctrine).toBe('thunder');
    expect(engine.focusTokens).toBe(0);

    // Next targeted forge with 0 tokens costs +15 spirit surcharge
    expect(engine.getTargetedSummonCost()).toBe(engine.getSummonCost() + 15);
  });

  it('blocks shrine idle spirit farming when 0 enemies are present', () => {
    const engine = new JianchiEngine();
    engine.loadLevel('lotus-bridge', 'JC-SHRN01', true);
    const shrine = engine.shrines[0];
    engine.hero.x = shrine.x;
    engine.hero.y = shrine.y;
    engine.betweenWaveTimer = 10;

    for (let i = 0; i < 180; i++) engine.stepFixedTick(IDLE);
    expect(shrine.charge).toBe(0);
  });
});

describe('Dual-Orientation Topology, Decoupled Storage, Replay & Telemetry', () => {
  it('validates BOTH landscape and portrait topologies across all 3 chapters', () => {
    for (const lv of LEVELS) {
      for (const orient of ['landscape', 'portrait'] as const) {
        const layout = lv[orient];
        expect(layout.paths.length).toBeGreaterThanOrEqual(1);
        for (const path of layout.paths) {
          for (const wp of path) {
            expect(wp.x).toBeGreaterThanOrEqual(20);
            expect(wp.x).toBeLessThanOrEqual(layout.worldWidth - 20);
            expect(wp.y).toBeGreaterThanOrEqual(25);
            expect(wp.y).toBeLessThanOrEqual(layout.worldHeight - 25);
          }
        }
        for (let i = 0; i < layout.slots.length; i++) {
          const a = layout.slots[i];
          for (let j = i + 1; j < layout.slots.length; j++) {
            const b = layout.slots[j];
            expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(75);
          }
          for (const path of layout.paths) {
            for (let k = 0; k < path.length - 1; k++) {
              const d = pointToSegDist(a.x, a.y, path[k].x, path[k].y, path[k + 1].x, path[k + 1].y);
              expect(d).toBeGreaterThanOrEqual(38);
            }
          }
        }
      }
    }
  });

  it('re-maps slots and entities cleanly during live orientation rotation', () => {
    const engine = new JianchiEngine(undefined, 'landscape');
    engine.loadLevel('twin-bridges', 'JC-ROT001', true, 'landscape');
    engine.setOrientation('portrait');
    expect(engine.orientation).toBe('portrait');
    expect(engine.layout.worldWidth).toBe(620);
    expect(engine.layout.worldHeight).toBe(920);
    expect(engine.towers[0].x).toBe(engine.slots[0].x);
    expect(engine.towers[0].y).toBe(engine.slots[0].y);
  });

  it('decouples meta save persistence via StorageAdapter and enforces unlock guards + stances', () => {
    const mem = new MemoryStorageAdapter();
    const save = loadMetaSave(mem);
    expect(isFeatureUnlocked(save, 'forge_upgrades')).toBe(false);
    expect(buyUpgrade(save, 'swiftness')).toBe(false);
    expect(selectStance(save, 'flame_trail')).toBe(false);

    // After first clear
    save.clearedLevels.push('lotus-bridge');
    save.jade = 120;
    save.totalJadeEarned = 120;
    expect(isFeatureUnlocked(save, 'forge_upgrades')).toBe(true);
    expect(buyUpgrade(save, 'swiftness')).toBe(true);
    expect(selectStance(save, 'flame_trail')).toBe(true);
    persistMetaSave(mem, save);

    const reloaded = loadMetaSave(mem);
    expect(reloaded.upgrades.swiftness).toBe(1);
    expect(reloaded.stance).toBe('flame_trail');

    const totalCost = UPGRADE_DEFS.reduce((acc, u) => acc + u.costs.reduce((a, b) => a + b, 0), 0);
    const totalCampaignJade = LEVELS.reduce((acc, l) => acc + l.jadeReward, 0);
    expect(totalCost).toBeGreaterThan(totalCampaignJade);
  });

  it('verifies true deterministic tick-by-tick replay simulation and rejects score tampering', () => {
    const engine = new JianchiEngine(undefined, 'portrait');
    engine.loadLevel('lotus-bridge', 'JC-REPLAY', true, 'portrait');

    for (let t = 0; t < 240; t++) {
      if (t === 30) engine.summonTower('flame');
      if (t === 60) engine.tryMergeBestPair();
      engine.stepFixedTick({
        moveX: t < 50 ? 1 : t < 110 ? -0.5 : 0,
        moveY: t < 80 ? 0.5 : 0,
        dashPressed: t === 40,
        breakerPressed: t === 140,
      });
    }

    const tape = engine.getReplayTape();
    const digest = engine.getReplayDigest(true);
    expect(digest.replayVerified).toBe(true);

    // Tampered score MUST fail re-simulation verification!
    const tampered = { ...digest, score: digest.score + 500 };
    expect(verifyReplayBySimulation(tape, tampered).ok).toBe(false);
  });

  it('passes 12/12 deterministic replay verifications WITH mid-run landscape<->portrait rotations', () => {
    for (let s = 1; s <= 12; s++) {
      const seed = `JC-ROT${String(s).padStart(3, '0')}`;
      const startOrient = s % 2 === 0 ? 'portrait' : 'landscape';
      const engine = new JianchiEngine(undefined, startOrient);
      engine.loadLevel('lotus-bridge', seed, true, startOrient);

      for (let t = 0; t < 360; t++) {
        if (t === 25) engine.summonTower('flame');
        if (t === 55) engine.tryMergeBestPair();
        if (t === 145) engine.setOrientation(startOrient === 'landscape' ? 'portrait' : 'landscape');
        if (t === 265) engine.setOrientation(startOrient);
        engine.stepFixedTick({
          moveX: t < 100 ? 0.83 : t < 200 ? -0.47 : 0.25,
          moveY: t < 160 ? -0.62 : 0.35,
          dashPressed: t === 60 || t === 190,
          breakerPressed: t === 130 || t === 300,
        });
      }

      const tape = engine.getReplayTape();
      const digest = engine.getReplayDigest(false);
      const res = verifyReplayBySimulation(tape, digest);
      expect(res.ok, `Seed ${seed} failed rotation replay: ${res.reason}`).toBe(true);
    }
  });

  it('preserves exact fractional enemy segment progress across orientation rotation', () => {
    const engine = new JianchiEngine(undefined, 'landscape');
    engine.loadLevel('lotus-bridge', 'JC-SEG001', true, 'landscape');
    // Step until first enemy walks ~75% along segment 0->1
    for (let t = 0; t < 240; t++) engine.stepFixedTick(IDLE);
    const e = engine.enemies[0];
    expect(e).toBeDefined();
    const oldPath = engine.layout.paths[e.pathIndex];
    const oldA = oldPath[e.waypointIndex - 1];
    const oldB = oldPath[e.waypointIndex];
    const oldT = Math.hypot(e.x - oldA.x, e.y - oldA.y) / Math.hypot(oldB.x - oldA.x, oldB.y - oldA.y);

    engine.setOrientation('portrait');
    const newPath = engine.layout.paths[e.pathIndex];
    const newA = newPath[e.waypointIndex - 1];
    const newB = newPath[e.waypointIndex];
    const newT = Math.hypot(e.x - newA.x, e.y - newA.y) / Math.hypot(newB.x - newA.x, newB.y - newA.y);
    expect(Math.abs(newT - oldT)).toBeLessThan(0.02);
  });

  it('proves all 3 doctrines can clear Chapter 1 with active play AND all 3 chapters clear with distinct Bosses', () => {
    const runAssistedCampaign = (
      levelId: string,
      doctrine: 'frost' | 'flame' | 'thunder',
      seed: string,
    ): { phase: string; bossTypes: string[]; shieldBreaks: number; replayOk: boolean } => {
      const meta = loadMetaSave(new MemoryStorageAdapter());
      if (levelId !== 'lotus-bridge') {
        meta.upgrades = { swiftness: 2, forge: 2, breaker: 2 };
      }
      const engine = new JianchiEngine(meta, 'landscape');
      engine.loadLevel(levelId, seed, true, 'landscape');
      const seenBosses = new Set<string>();

      for (let t = 0; t < 60 * 145 && engine.phase === 'playing'; t++) {
        // Summon focused doctrine & merge proactively
        if (t % 25 === 0) {
          engine.tryMergeBestPair();
          if (engine.spirit >= engine.getTargetedSummonCost()) {
            engine.summonTower(doctrine);
          } else if (engine.spirit >= engine.getSummonCost()) {
            engine.summonTower();
          }
        }
        // Steer hero toward boss or front-most enemy & use Breaker Slash when channeling / ready
        const boss = engine.enemies.find((e) => e.isBoss && e.alive);
        if (boss) seenBosses.add(boss.kind);
        const target = boss ?? engine.enemies[0];
        let mx = 0;
        let my = 0;
        let breakerPressed = false;
        let dashPressed = false;
        if (target) {
          const dx = target.x - engine.hero.x;
          const dy = target.y - engine.hero.y;
          const d = Math.hypot(dx, dy);
          if (d > 70) {
            mx = dx / d;
            my = dy / d;
          }
          if (d <= 125 && engine.hero.breakerCooldown <= 0 && (target.bossChanneling || target.shield > 0 || t % 120 === 0)) {
            breakerPressed = true;
          }
          if (engine.hazards.length > 0 && engine.hero.dashCooldown <= 0) {
            dashPressed = true;
          }
        }
        engine.stepFixedTick({ moveX: mx, moveY: my, dashPressed, breakerPressed });
      }
      const tape = engine.getReplayTape();
      const digest = engine.getReplayDigest(false);
      return {
        phase: engine.phase,
        bossTypes: [...seenBosses],
        shieldBreaks: engine.shieldBreaks,
        replayOk: verifyReplayBySimulation(tape, digest).ok,
      };
    };

    // 1. All 3 doctrines can clear Ch1 with verified replay!
    for (const doc of ['frost', 'flame', 'thunder'] as const) {
      const res = runAssistedCampaign('lotus-bridge', doc, `JC-DOC-${doc.toUpperCase()}`);
      expect(res.phase, `Ch1 with ${doc} should clear`).toBe('victory');
      expect(res.bossTypes).toContain('boss_ink');
      expect(res.replayOk).toBe(true);
    }

    // 2. Ch2 (boss_phoenix) and Ch3 (boss_dragon) clear with distinct Bosses!
    const ch2 = runAssistedCampaign('twin-bridges', 'thunder', 'JC-CH2-WIN');
    expect(ch2.phase).toBe('victory');
    expect(ch2.bossTypes).toContain('boss_phoenix');
    expect(ch2.replayOk).toBe(true);

    const ch3 = runAssistedCampaign('four-gates', 'flame', 'JC-CH3-WIN');
    expect(ch3.phase).toBe('victory');
    expect(ch3.bossTypes).toContain('boss_dragon');
    expect(ch3.replayOk).toBe(true);
  });

  it('verifies replay when merge, summon, sell, or FeelLab tuning occurs on the final tick (tick === totalTicks)', () => {
    // 1. Exact Codex repro: step 1 tick, merge immediately, then verify replay!
    const e1 = new JianchiEngine();
    e1.loadLevel('lotus-bridge', 'JC-ENDTICK', true);
    e1.stepFixedTick(IDLE);
    expect(e1.tryMergeBestPair()).toBe(true);
    const d1 = e1.getReplayDigest(true);
    expect(d1.replayVerified).toBe(true);

    // 2. End-tick summon + sell + mid-run FeelLab parameter change!
    const e2 = new JianchiEngine();
    e2.loadLevel('lotus-bridge', 'JC-FEELLAB', true);
    for (let t = 0; t < 40; t++) {
      if (t === 15) e2.updateFeel({ maxSpeed: 380, turnaroundBoost: 3.0, hitstopMergeMs: 20 });
      e2.stepFixedTick({ ...IDLE, moveX: 1, dashPressed: t === 20 });
    }
    expect(e2.summonTower('flame').ok).toBe(true);
    const d2 = e2.getReplayDigest(true);
    expect(d2.replayVerified).toBe(true);
  });

  it('retains >= 200ms long hitches and exact full-session averages across 650+ frames in PerfGovernor', () => {
    const perf = new PerfGovernor();
    perf.recordFrame(245, 0.05);
    for (let i = 0; i < 650; i++) {
      perf.recordFrame(i < 40 ? 28 : 16, 0.05);
    }
    const tel = perf.getTelemetry();
    expect(tel.sessionSampleCount).toBe(651);
    expect(tel.hitch200msCount).toBe(1);
    expect(tel.maxFrameMs).toBeGreaterThanOrEqual(245);
    expect(tel.avgFrameMs).toBeGreaterThan(16.9); // Proves 245ms + 40x28ms were NOT lost by a 600-frame ring buffer!
    expect(tel.downscaleCount).toBeGreaterThanOrEqual(1);

    const engine = new JianchiEngine();
    engine.loadLevel('lotus-bridge', 'JC-POOL01', true);
    for (let i = 0; i < 180; i++) engine.stepFixedTick(IDLE);
    const pools = engine.getPoolTelemetry();
    expect(pools.particles.exhaustions).toBe(0);
    expect(pools.projectiles.exhaustions).toBe(0);
  });
});
