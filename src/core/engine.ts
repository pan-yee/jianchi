import { DEFAULT_FEEL_CONFIG, type FeelConfig } from './feelConfig';
import { getLevelById, getLevelLayout } from './levels';
import { computePlayerTitle, createDefaultSave } from './meta';
import { ObjectPool, type PoolTelemetry } from './objectPool';
import {
  computeReplayHash,
  FIXED_STEP_DT,
  generateSeedCode,
  RULE_VERSION,
  SeededRNG,
  seedStringToInt,
  verifyReplayStructure,
  type ReplayDigest,
  type ReplayEventEntry,
  type ReplayTape,
} from './prng';
import type {
  BoardLayoutDef,
  BoardOrientation,
  Doctrine,
  DoctrineCount,
  DragState,
  Enemy,
  EnemyKind,
  FlamePatch,
  FloatingText,
  GameEvent,
  GamePhase,
  GameSnapshot,
  HeroAfterimage,
  HeroState,
  LevelDef,
  LightningArc,
  MetaSave,
  Particle,
  Projectile,
  Shrine,
  SlashOutcome,
  SpringScale,
  TelegraphHazard,
  Tower,
  TowerSlot,
  Vec2,
} from './types';

export interface InputCommand {
  moveX: number;
  moveY: number;
  dashPressed: boolean;
  breakerPressed: boolean;
}

const DOCTRINES: readonly Doctrine[] = ['frost', 'flame', 'thunder'];

const TOWER_BASE_STATS: Record<Doctrine, { range: number; damage: number; fireInterval: number }> = {
  frost: { range: 180, damage: 24, fireInterval: 0.7 },
  flame: { range: 168, damage: 30, fireInterval: 0.84 },
  thunder: { range: 192, damage: 22, fireInterval: 0.64 },
};

const ENEMY_STATS: Record<
  EnemyKind,
  { hp: number; shield: number; speed: number; radius: number; reward: number; lifeDamage: number; isBoss: boolean }
> = {
  fox: { hp: 78, shield: 0, speed: 78, radius: 16, reward: 12, lifeDamage: 1, isBoss: false },
  wisp: { hp: 58, shield: 0, speed: 118, radius: 14, reward: 13, lifeDamage: 1, isBoss: false },
  shield: { hp: 165, shield: 95, speed: 52, radius: 20, reward: 22, lifeDamage: 2, isBoss: false },
  boss_ink: { hp: 1100, shield: 260, speed: 38, radius: 30, reward: 95, lifeDamage: 99, isBoss: true },
  boss_phoenix: { hp: 1420, shield: 340, speed: 41, radius: 32, reward: 125, lifeDamage: 99, isBoss: true },
  boss_dragon: { hp: 1840, shield: 440, speed: 36, radius: 34, reward: 160, lifeDamage: 99, isBoss: true },
};

interface PendingSpawn {
  timeRemaining: number;
  kind: EnemyKind;
  pathIndex: number;
}

function makeSpring(): SpringScale {
  return { sx: 1, sy: 1, vx: 0, vy: 0 };
}

function impulseSpring(s: SpringScale, ix: number, iy: number): void {
  s.vx += ix;
  s.vy += iy;
}

function stepSpring(s: SpringScale, dt: number, stiffness: number, damping: number): void {
  const ax = (1 - s.sx) * stiffness - s.vx * damping;
  const ay = (1 - s.sy) * stiffness - s.vy * damping;
  s.vx += ax * dt;
  s.vy += ay * dt;
  s.sx += s.vx * dt;
  s.sy += s.vy * dt;
  if (Math.abs(1 - s.sx) < 0.001 && Math.abs(s.vx) < 0.001) {
    s.sx = 1;
    s.vx = 0;
  }
  if (Math.abs(1 - s.sy) < 0.001 && Math.abs(s.vy) < 0.001) {
    s.sy = 1;
    s.vy = 0;
  }
}

function normalizeAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

export class JianchiEngine {
  public feel: FeelConfig = { ...DEFAULT_FEEL_CONFIG };
  public meta: MetaSave;
  public level: LevelDef;
  public orientation: BoardOrientation = 'landscape';
  public layout: BoardLayoutDef;
  public phase: GamePhase = 'title';
  public defeatReason: 'none' | 'lives_depleted' | 'boss_escaped' = 'none';
  public seedCode: string = generateSeedCode();
  /** Developer FeelLab slow-motion inspection multiplier (1.0 normal, 0.35 slow-mo compare) */
  public debugTimeScale = 1.0;

  public slots: TowerSlot[] = [];
  public towers: Tower[] = [];
  public enemies: Enemy[] = [];
  public hazards: TelegraphHazard[] = [];
  public flamePatches: FlamePatch[] = [];
  public shrines: Shrine[] = [];
  public hero: HeroState;

  public readonly projectiles: ObjectPool<Projectile>;
  public readonly particles: ObjectPool<Particle>;
  public readonly floatingTexts: ObjectPool<FloatingText>;
  public readonly lightningArcs: ObjectPool<LightningArc>;
  public readonly afterimages: ObjectPool<HeroAfterimage>;

  public spirit = 120;
  public summonCount = 0;
  public focusTokens = 1;
  public selectedForgeDoctrine: Doctrine | null = null;
  public lives = 12;
  public maxLives = 12;
  public score = 0;
  public combo = 0;
  public comboTimer = 0;
  public waveIndex = 0;
  public waveActive = false;
  public betweenWaveTimer = 0;
  public elapsedMs = 0;
  public simTick = 0;
  public perfectDodges = 0;
  public shieldBreaks = 0;
  public merges = 0;
  public bannerText = '';
  public bannerTimer = 0;
  public selectedSlotId: string | null = null;
  public hoveredSlotId: string | null = null;

  public drag: DragState = {
    active: false,
    sourceSlotId: '',
    towerId: '',
    screenX: 0,
    screenY: 0,
    worldX: 0,
    worldY: 0,
    hoveredSlotId: null,
    actionPreview: 'none',
    isTouch: false,
  };

  // Camera & Juice state
  public hitstopTimer = 0;
  public shakeTrauma = 0;
  public shakeX = 0;
  public shakeY = 0;
  public lookAheadX = 0;
  public lookAheadY = 0;
  public thunderNetTimer = 0;
  public worldTime = 0;

  // Deterministic PRNG & Replay Tape
  private rng: SeededRNG;
  private idCounter = 1;
  private pendingSpawns: PendingSpawn[] = [];
  private replayEvents: ReplayEventEntry[] = [];
  private initialOrientation: BoardOrientation = 'landscape';
  private lastRecordedMx = 0;
  private lastRecordedMy = 0;
  private runUpgradesSnapshot = { swiftness: 0, forge: 0, breaker: 0 };
  private runStanceSnapshot = 'frost_edge' as MetaSave['stance'];
  private runFeelSnapshot: FeelConfig = { ...DEFAULT_FEEL_CONFIG };
  private accumulator = 0;
  private listeners: Set<(ev: GameEvent) => void> = new Set();
  private afterimageAccum = 0;
  private flameTrailAccum = 0;
  private particleDensityScale = 1.0;

  constructor(meta?: MetaSave, orientation: BoardOrientation = 'landscape') {
    this.meta = meta ?? createDefaultSave();
    this.orientation = orientation;
    this.initialOrientation = orientation;
    this.level = getLevelById('lotus-bridge');
    this.layout = getLevelLayout(this.level, this.orientation);
    this.rng = new SeededRNG(seedStringToInt(this.seedCode));

    this.projectiles = new ObjectPool<Projectile>(
      () => ({
        active: false,
        doctrine: 'frost',
        tier: 1,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        targetId: '',
        damage: 10,
        speed: 440,
        radius: 6,
        splashRadius: 0,
        chainLeft: 0,
        life: 0,
      }),
      64,
      180,
    );

    this.particles = new ObjectPool<Particle>(
      () => ({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 4,
        life: 0,
        maxLife: 0.4,
        color: '#ffffff',
        kind: 'spark',
        rotation: 0,
        vRot: 0,
      }),
      200,
      400,
    );

    this.floatingTexts = new ObjectPool<FloatingText>(
      () => ({
        active: false,
        x: 0,
        y: 0,
        vy: -42,
        text: '',
        color: '#ffffff',
        scale: 1,
        life: 0,
        maxLife: 0.7,
      }),
      48,
      96,
    );

    this.lightningArcs = new ObjectPool<LightningArc>(
      () => ({
        active: false,
        x1: 0,
        y1: 0,
        x2: 0,
        y2: 0,
        color: '#b78cff',
        life: 0,
        maxLife: 0.16,
        width: 2.5,
      }),
      24,
      64,
    );

    this.afterimages = new ObjectPool<HeroAfterimage>(
      () => ({
        active: false,
        x: 0,
        y: 0,
        facing: 0,
        alpha: 0,
        color: '#4de2cc',
      }),
      16,
      36,
    );

    this.hero = this.createHero(this.layout.heroSpawn);
    this.loadLevel(this.level.id, this.seedCode, false, this.orientation);
  }

  public onEvent(listener: (ev: GameEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(ev: GameEvent): void {
    this.listeners.forEach((fn) => fn(ev));
  }

  public setParticleDensity(scale: number): void {
    this.particleDensityScale = Math.max(0.35, Math.min(1, scale));
  }

  /** Applies live FeelLab parameter updates AND records them on the replay tape so mid-run tuning verifies 100%! */
  public updateFeel(patch: Partial<FeelConfig>, record = true): void {
    this.feel = { ...this.feel, ...patch };
    if (record && this.phase === 'playing') {
      this.recordEvent({ tick: this.simTick, type: 'feel', patch: { ...patch } });
    }
  }

  /** Deterministically re-maps board orientation while preserving exact fractional enemy progress! */
  public setOrientation(orientation: BoardOrientation, record = true): void {
    if (this.orientation === orientation) return;
    this.cancelDrag();
    const oldLayout = this.layout;
    this.orientation = orientation;
    this.layout = getLevelLayout(this.level, orientation);

    if (record && this.phase === 'playing') {
      this.recordEvent({ tick: this.simTick, type: 'orient', orientation });
    }

    const slotMap = new Map(this.layout.slots.map((s) => [s.id, s]));
    for (const slot of this.slots) {
      const target = slotMap.get(slot.id);
      if (target) {
        slot.x = target.x;
        slot.y = target.y;
      }
    }
    for (const tw of this.towers) {
      const target = slotMap.get(tw.slotId);
      if (target) {
        tw.x = target.x;
        tw.y = target.y;
      }
    }
    const shrineMap = new Map(this.layout.shrines.map((s) => [s.id, s]));
    for (const sh of this.shrines) {
      const target = shrineMap.get(sh.id);
      if (target) {
        sh.x = target.x;
        sh.y = target.y;
      }
    }

    const rx = this.hero.x / Math.max(1, oldLayout.worldWidth);
    const ry = this.hero.y / Math.max(1, oldLayout.worldHeight);
    this.hero.x = Math.max(44, Math.min(this.layout.worldWidth - 44, rx * this.layout.worldWidth));
    this.hero.y = Math.max(54, Math.min(this.layout.worldHeight - 54, ry * this.layout.worldHeight));

    // Preserve exact fractional segment progress `t` for every active enemy (ZERO teleport to midpoint!)
    for (const e of this.enemies) {
      const oldPath = oldLayout.paths[e.pathIndex] ?? oldLayout.paths[0];
      const newPath = this.layout.paths[e.pathIndex] ?? this.layout.paths[0];
      const prevIdx = Math.max(0, Math.min(oldPath.length - 2, e.waypointIndex - 1));
      const nextIdx = Math.min(oldPath.length - 1, prevIdx + 1);
      const oldA = oldPath[prevIdx];
      const oldB = oldPath[nextIdx];
      const oldSegLen = Math.hypot(oldB.x - oldA.x, oldB.y - oldA.y);
      const segT =
        oldSegLen > 0.001
          ? Math.max(0, Math.min(1, Math.hypot(e.x - oldA.x, e.y - oldA.y) / oldSegLen))
          : 0;

      const newPrevIdx = Math.max(0, Math.min(newPath.length - 2, prevIdx));
      const newNextIdx = Math.min(newPath.length - 1, newPrevIdx + 1);
      const newA = newPath[newPrevIdx];
      const newB = newPath[newNextIdx];
      e.x = newA.x + (newB.x - newA.x) * segT;
      e.y = newA.y + (newB.y - newA.y) * segT;
      e.facing = Math.atan2(newB.y - newA.y, newB.x - newA.x);
    }

    // Proportionally remap active hazards and flame patches
    for (const hz of this.hazards) {
      hz.x = (hz.x / Math.max(1, oldLayout.worldWidth)) * this.layout.worldWidth;
      hz.y = (hz.y / Math.max(1, oldLayout.worldHeight)) * this.layout.worldHeight;
    }
    for (const fp of this.flamePatches) {
      fp.x = (fp.x / Math.max(1, oldLayout.worldWidth)) * this.layout.worldWidth;
      fp.y = (fp.y / Math.max(1, oldLayout.worldHeight)) * this.layout.worldHeight;
    }
  }

  private createHero(spawn: Vec2): HeroState {
    const breakerLv = this.meta.upgrades.breaker;
    return {
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      facing: 0,
      radius: 19,
      spring: makeSpring(),
      dashing: false,
      dashTimer: 0,
      dashCooldown: 0,
      dashDirX: 1,
      dashDirY: 0,
      dashBufferTimer: 0,
      coyoteHazardTimer: 0,
      invulnTimer: 0,
      breakerCooldown: 0,
      breakerMaxCooldown: 4.2,
      breakerBufferTimer: 0,
      slashAnimTimer: 0,
      slashAnimMax: 0.28,
      slashRecoveryTimer: 0,
      slashAngle: 0,
      slashRange: 148 + breakerLv * 12,
      slashHalfAngle: ((72 + breakerLv * 6) * Math.PI) / 180,
      lastSlashOutcome: 'none',
      thunderCharged: false,
      orbitAngle: 0,
      slowMoTimer: 0,
    };
  }

  public loadLevel(
    levelId: string,
    seedCode?: string,
    startImmediately = true,
    orientation?: BoardOrientation,
  ): void {
    if (orientation) this.orientation = orientation;
    this.initialOrientation = this.orientation;
    this.level = getLevelById(levelId);
    this.layout = getLevelLayout(this.level, this.orientation);
    this.seedCode = seedCode && seedCode.trim().length > 0 ? seedCode.trim().toUpperCase() : generateSeedCode();
    this.rng = new SeededRNG(seedStringToInt(this.seedCode));
    this.idCounter = 1;

    this.slots = this.layout.slots.map((s) => ({ id: s.id, x: s.x, y: s.y, towerId: null }));
    this.towers = [];
    this.enemies = [];
    this.hazards = [];
    this.flamePatches = [];
    this.pendingSpawns = [];
    this.replayEvents = [];
    this.lastRecordedMx = 0;
    this.lastRecordedMy = 0;
    this.runUpgradesSnapshot = { ...this.meta.upgrades };
    this.runStanceSnapshot = this.meta.stance;
    this.runFeelSnapshot = { ...this.feel };
    this.accumulator = 0;
    this.simTick = 0;
    this.defeatReason = 'none';

    this.shrines = this.layout.shrines.map((sh) => ({
      id: sh.id,
      x: sh.x,
      y: sh.y,
      radius: 44,
      charge: 0,
      cooldown: 0,
      maxCooldown: 13,
      pulseTimer: 0,
    }));

    this.projectiles.clear();
    this.particles.clear();
    this.floatingTexts.clear();
    this.lightningArcs.clear();
    this.afterimages.clear();

    const forgeBonus = [0, 20, 40, 65][this.meta.upgrades.forge] ?? 0;
    const tokenBonus = this.meta.upgrades.forge >= 3 ? 2 : this.meta.upgrades.forge >= 2 ? 1 : 0;
    this.spirit = this.level.startSpirit + forgeBonus;
    this.summonCount = 0;
    this.focusTokens = 1 + tokenBonus;
    this.selectedForgeDoctrine = null;
    this.lives = this.level.startLives;
    this.maxLives = this.level.startLives;
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.waveIndex = 0;
    this.waveActive = false;
    this.betweenWaveTimer = 1.4;
    this.elapsedMs = 0;
    this.perfectDodges = 0;
    this.shieldBreaks = 0;
    this.merges = 0;
    this.selectedSlotId = null;
    this.hoveredSlotId = null;
    this.hitstopTimer = 0;
    this.shakeTrauma = 0;
    this.lookAheadX = 0;
    this.lookAheadY = 0;
    this.drag.active = false;

    this.hero = this.createHero(this.layout.heroSpawn);
    this.phase = startImmediately ? 'playing' : 'title';

    if (startImmediately) {
      this.placeFreeStarterTowers();
      this.setBanner(`第${this.level.chapter}章 ${this.level.name} · 拖拽合塔 / 瞬步破招`, 3.4);
    }
  }

  private placeFreeStarterTowers(): void {
    if (this.slots.length < 2) return;
    const doc: Doctrine = 'frost';
    for (let i = 0; i < 2; i++) {
      const slot = this.slots[i];
      const tower = this.makeTower(slot, doc, 1, 0, 30);
      slot.towerId = tower.id;
      this.towers.push(tower);
    }
  }

  public getSummonCost(): number {
    const discount = this.runUpgradesSnapshot.forge;
    const base = Math.max(24, 30 - discount);
    const step = this.runUpgradesSnapshot.forge >= 3 ? 6 : 8;
    return Math.min(108, base + this.summonCount * step);
  }

  public getTargetedSummonCost(): number {
    return this.focusTokens > 0 ? this.getSummonCost() : this.getSummonCost() + 15;
  }

  public setForgeDoctrine(doctrine: Doctrine | null): void {
    this.selectedForgeDoctrine = this.selectedForgeDoctrine === doctrine ? null : doctrine;
  }

  public getDoctrineCounts(): DoctrineCount {
    const counts: DoctrineCount = { frost: 0, flame: 0, thunder: 0 };
    for (const t of this.towers) {
      counts[t.doctrine] += 1;
    }
    return counts;
  }

  private makeTower(
    slot: TowerSlot,
    doctrine: Doctrine,
    tier: 1 | 2 | 3 | 4,
    paidSpirit: number,
    baseValue: number,
  ): Tower {
    const base = TOWER_BASE_STATS[doctrine];
    const dmgScale = [1, 1, 2.3, 5.1, 11.2][tier];
    const rangeBonus = (tier - 1) * 18;
    const rateScale = Math.pow(0.88, tier - 1);
    const spring = makeSpring();
    spring.sx = 1.32;
    spring.sy = 0.72;
    return {
      id: `tw_${this.idCounter++}`,
      slotId: slot.id,
      doctrine,
      tier,
      x: slot.x,
      y: slot.y,
      range: base.range + rangeBonus,
      damage: Math.round(base.damage * dmgScale),
      fireInterval: base.fireInterval * rateScale,
      cooldown: 0.15,
      aimAngle: -Math.PI / 2,
      recoil: 0,
      muzzleFlash: 0,
      spring,
      paidSpirit,
      baseValue,
    };
  }

  public summonTower(preferredDoctrine?: Doctrine, record = true): { ok: boolean; reason?: string; tower?: Tower } {
    if (this.phase !== 'playing') return { ok: false, reason: 'not_playing' };
    const requestedDoc = preferredDoctrine ?? this.selectedForgeDoctrine ?? undefined;
    const targeted = Boolean(requestedDoc);
    const usedToken = targeted && this.focusTokens > 0;
    const cost = targeted ? this.getTargetedSummonCost() : this.getSummonCost();

    if (this.spirit < cost) {
      this.spawnFloatingText(this.hero.x, this.hero.y - 26, '灵石不足', '#f59e0b', 0.95);
      return { ok: false, reason: 'no_spirit' };
    }
    const emptySlots = this.slots.filter((s) => !s.towerId);
    if (emptySlots.length === 0) {
      this.spawnFloatingText(this.hero.x, this.hero.y - 26, '剑台已满，拖拽合成腾位！', '#f97316', 1.0);
      return { ok: false, reason: 'slots_full' };
    }

    emptySlots.sort(
      (a, b) =>
        Math.hypot(a.x - this.hero.x, a.y - this.hero.y) - Math.hypot(b.x - this.hero.x, b.y - this.hero.y),
    );
    const slot = emptySlots[0];
    const doctrine = requestedDoc ?? this.rng.pick(DOCTRINES);
    this.spirit -= cost;
    if (usedToken) this.focusTokens -= 1;
    this.summonCount += 1;

    const tower = this.makeTower(slot, doctrine, 1, cost, cost);
    slot.towerId = tower.id;
    this.towers.push(tower);
    this.selectedSlotId = slot.id;

    this.addShake(0.18);
    this.spawnBurst(slot.x, slot.y, this.doctrineColor(doctrine), 12, 'petal');
    this.spawnFloatingText(
      slot.x,
      slot.y - 24,
      `${targeted ? '定系铸成' : '铸成'} · ${this.doctrineLabel(doctrine)}`,
      this.doctrineColor(doctrine),
      1.0,
    );
    if (record) {
      this.recordEvent({ tick: this.simTick, type: 'summon', doctrine: requestedDoc, targeted });
    }
    this.emit({ type: 'summon', x: slot.x, y: slot.y, doctrine, tier: 1, targeted });
    return { ok: true, tower };
  }

  public sellTower(slotId: string, record = true): { ok: boolean; refund: number } {
    if (this.phase !== 'playing') return { ok: false, refund: 0 };
    const slot = this.slots.find((s) => s.id === slotId);
    if (!slot || !slot.towerId) return { ok: false, refund: 0 };
    const idx = this.towers.findIndex((t) => t.id === slot.towerId);
    if (idx < 0) return { ok: false, refund: 0 };

    const tower = this.towers[idx];
    const refund = Math.floor(tower.paidSpirit * 0.75);
    this.towers.splice(idx, 1);
    slot.towerId = null;
    this.spirit += refund;
    if (this.selectedSlotId === slotId) this.selectedSlotId = null;

    this.spawnBurst(slot.x, slot.y, '#f5c26b', 10, 'spark');
    this.spawnFloatingText(
      slot.x,
      slot.y - 18,
      refund > 0 ? `+${refund} 灵石` : '已拆解 (初始赠塔无返利)',
      '#e8a838',
      0.95,
    );
    if (record) {
      this.recordEvent({ tick: this.simTick, type: 'sell', slotId });
    }
    this.emit({ type: 'sell', x: slot.x, y: slot.y, refund });
    return { ok: true, refund };
  }

  public getSlotRadiusWithPadding(): number {
    return 31 * (1 + this.feel.hitboxPaddingRatio);
  }

  public findSlotAt(worldX: number, worldY: number, extraPadding = 0): TowerSlot | null {
    const r = this.getSlotRadiusWithPadding() + extraPadding;
    let best: TowerSlot | null = null;
    let bestD = r;
    for (const s of this.slots) {
      const d = Math.hypot(worldX - s.x, worldY - s.y);
      if (d <= bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  public getTowerBySlot(slotId: string | null): Tower | null {
    if (!slotId) return null;
    const slot = this.slots.find((s) => s.id === slotId);
    if (!slot || !slot.towerId) return null;
    return this.towers.find((t) => t.id === slot.towerId) ?? null;
  }

  public beginDrag(worldX: number, worldY: number, screenX: number, screenY: number, isTouch: boolean): boolean {
    if (this.phase !== 'playing') return false;
    const slot = this.findSlotAt(worldX, worldY, isTouch ? 12 : 0);
    if (!slot || !slot.towerId) {
      this.selectedSlotId = slot ? slot.id : null;
      return false;
    }
    this.selectedSlotId = slot.id;
    this.drag = {
      active: true,
      sourceSlotId: slot.id,
      towerId: slot.towerId,
      screenX,
      screenY,
      worldX,
      worldY,
      hoveredSlotId: slot.id,
      actionPreview: 'none',
      isTouch,
    };
    const tower = this.towers.find((t) => t.id === slot.towerId);
    if (tower) impulseSpring(tower.spring, 5.5, -5.5);
    return true;
  }

  public updateDrag(worldX: number, worldY: number, screenX: number, screenY: number): void {
    if (!this.drag.active) {
      const hover = this.findSlotAt(worldX, worldY);
      this.hoveredSlotId = hover ? hover.id : null;
      return;
    }
    this.drag.worldX = worldX;
    this.drag.worldY = worldY;
    this.drag.screenX = screenX;
    this.drag.screenY = screenY;

    const sourceTower = this.towers.find((t) => t.id === this.drag.towerId);
    const targetSlot = this.findSlotAt(worldX, worldY, this.drag.isTouch ? 16 : 6);
    this.drag.hoveredSlotId = targetSlot ? targetSlot.id : null;

    if (!sourceTower || !targetSlot) {
      this.drag.actionPreview = 'invalid';
      return;
    }
    if (targetSlot.id === this.drag.sourceSlotId) {
      this.drag.actionPreview = 'none';
      return;
    }
    if (!targetSlot.towerId) {
      this.drag.actionPreview = 'move';
      return;
    }
    const targetTower = this.towers.find((t) => t.id === targetSlot.towerId);
    if (
      targetTower &&
      targetTower.doctrine === sourceTower.doctrine &&
      targetTower.tier === sourceTower.tier &&
      targetTower.tier < 4
    ) {
      this.drag.actionPreview = 'merge';
    } else {
      this.drag.actionPreview = 'swap';
    }
  }

  public cancelDrag(): void {
    if (!this.drag.active) return;
    this.drag.active = false;
    this.drag.sourceSlotId = '';
    this.drag.towerId = '';
    this.drag.hoveredSlotId = null;
    this.drag.actionPreview = 'none';
  }

  public endDrag(): { action: 'none' | 'move' | 'merge' | 'swap' | 'invalid' } {
    if (!this.drag.active) return { action: 'none' };
    const { sourceSlotId, hoveredSlotId } = this.drag;
    this.cancelDrag();
    if (!hoveredSlotId || hoveredSlotId === sourceSlotId) {
      return { action: 'none' };
    }
    return this.applySlotOperation(sourceSlotId, hoveredSlotId, true);
  }

  public applySlotOperation(
    sourceSlotId: string,
    targetSlotId: string,
    record = true,
  ): { action: 'none' | 'move' | 'merge' | 'swap' | 'invalid' } {
    if (sourceSlotId === targetSlotId) return { action: 'none' };
    const srcSlot = this.slots.find((s) => s.id === sourceSlotId);
    const dstSlot = this.slots.find((s) => s.id === targetSlotId);
    if (!srcSlot || !dstSlot || !srcSlot.towerId) return { action: 'invalid' };
    const srcTower = this.towers.find((t) => t.id === srcSlot.towerId);
    if (!srcTower) return { action: 'invalid' };

    if (!dstSlot.towerId) {
      srcSlot.towerId = null;
      dstSlot.towerId = srcTower.id;
      srcTower.slotId = dstSlot.id;
      srcTower.x = dstSlot.x;
      srcTower.y = dstSlot.y;
      impulseSpring(srcTower.spring, 6, -6);
      this.selectedSlotId = dstSlot.id;
      if (record) this.recordEvent({ tick: this.simTick, type: 'slot_op', srcId: sourceSlotId, dstId: targetSlotId });
      return { action: 'move' };
    }

    const dstTower = this.towers.find((t) => t.id === dstSlot.towerId);
    if (!dstTower) return { action: 'invalid' };

    if (dstTower.doctrine === srcTower.doctrine && dstTower.tier === srcTower.tier && dstTower.tier < 4) {
      if (record) this.recordEvent({ tick: this.simTick, type: 'slot_op', srcId: sourceSlotId, dstId: targetSlotId });
      return this.executeMerge(srcSlot, dstSlot, srcTower, dstTower);
    }

    srcSlot.towerId = dstTower.id;
    dstTower.slotId = srcSlot.id;
    dstTower.x = srcSlot.x;
    dstTower.y = srcSlot.y;
    impulseSpring(dstTower.spring, 5, -5);

    dstSlot.towerId = srcTower.id;
    srcTower.slotId = dstSlot.id;
    srcTower.x = dstSlot.x;
    srcTower.y = dstSlot.y;
    impulseSpring(srcTower.spring, 5, -5);

    this.selectedSlotId = dstSlot.id;
    if (record) this.recordEvent({ tick: this.simTick, type: 'slot_op', srcId: sourceSlotId, dstId: targetSlotId });
    return { action: 'swap' };
  }

  private executeMerge(
    srcSlot: TowerSlot,
    dstSlot: TowerSlot,
    srcTower: Tower,
    dstTower: Tower,
  ): { action: 'merge' } {
    const nextTier = (dstTower.tier + 1) as 2 | 3 | 4;
    const totalPaid = srcTower.paidSpirit + dstTower.paidSpirit;
    const totalVal = srcTower.baseValue + dstTower.baseValue;
    const doctrine = dstTower.doctrine;

    this.towers = this.towers.filter((t) => t.id !== srcTower.id && t.id !== dstTower.id);
    srcSlot.towerId = null;

    const merged = this.makeTower(dstSlot, doctrine, nextTier, totalPaid, totalVal);
    merged.spring.sx = 1.5;
    merged.spring.sy = 0.6;
    dstSlot.towerId = merged.id;
    this.towers.push(merged);
    this.selectedSlotId = dstSlot.id;

    this.merges += 1;
    this.score += nextTier * 130;
    this.triggerHitstop(this.feel.hitstopMergeMs);
    this.addShake(0.36 + nextTier * 0.09);
    this.spawnBurst(dstSlot.x, dstSlot.y, this.doctrineColor(doctrine), 24, 'spark');
    this.spawnRing(dstSlot.x, dstSlot.y, this.doctrineColor(doctrine), 62 + nextTier * 15);
    this.spawnFloatingText(
      dstSlot.x,
      dstSlot.y - 32,
      `${nextTier}阶 · ${this.doctrineLabel(doctrine)}神兵！`,
      '#fef08a',
      1.24,
    );

    if (this.getDoctrineCounts().flame >= 4) {
      this.triggerFlamePhoenixChorus();
    }

    if (this.runStanceSnapshot === 'thunder_forge') {
      const lead = this.getLeadEnemy();
      if (lead) {
        lead.stunTimer = Math.max(lead.stunTimer, 1.0);
        this.spawnLightning(lead.x, lead.y - 170, lead.x, lead.y, '#d8b4fe', 4.5);
        this.damageEnemy(lead, 55 * nextTier, 'thunder', true);
      }
    }

    this.emit({ type: 'merge', x: dstSlot.x, y: dstSlot.y, doctrine, tier: nextTier });
    return { action: 'merge' };
  }

  private getLeadEnemy(): Enemy | null {
    let best: Enemy | null = null;
    let bestProg = -1;
    for (const e of this.enemies) {
      if (e.alive && e.progress > bestProg) {
        bestProg = e.progress;
        best = e;
      }
    }
    return best;
  }

  private triggerFlamePhoenixChorus(): void {
    for (const t of this.towers) {
      if (t.doctrine !== 'flame') continue;
      this.spawnRing(t.x, t.y, '#ff7847', 140);
      impulseSpring(t.spring, 8, -8);
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (Math.hypot(e.x - t.x, e.y - t.y) <= 150) {
          this.damageEnemy(e, t.damage * 1.35, 'flame', false);
          e.burnTimer = Math.max(e.burnTimer, 3.2);
          e.burnDps = Math.max(e.burnDps, 14 + t.tier * 6);
        }
      }
    }
    this.spawnFloatingText(this.layout.worldWidth * 0.5, 110, '赤霄4件羁绊 · 火凤齐鸣！', '#ff8c42', 1.3);
  }

  public tryMergeBestPair(): boolean {
    for (let i = 0; i < this.towers.length; i++) {
      for (let j = i + 1; j < this.towers.length; j++) {
        const a = this.towers[i];
        const b = this.towers[j];
        if (a.doctrine === b.doctrine && a.tier === b.tier && a.tier < 4) {
          const res = this.applySlotOperation(a.slotId, b.slotId, true);
          return res.action === 'merge';
        }
      }
    }
    return false;
  }

  public step(rawDt: number, input: InputCommand): void {
    const dt = Math.min(0.05, Math.max(0, rawDt)) * this.debugTimeScale;
    if (this.phase !== 'playing') {
      this.worldTime += dt;
      this.hero.orbitAngle += dt * 1.9;
      return;
    }

    this.accumulator += dt;
    let pendingDash = input.dashPressed;
    let pendingBreaker = input.breakerPressed;

    if (this.accumulator < FIXED_STEP_DT && (pendingDash || pendingBreaker)) {
      this.stepFixedTick({ moveX: input.moveX, moveY: input.moveY, dashPressed: pendingDash, breakerPressed: pendingBreaker }, true);
      this.accumulator = 0;
      return;
    }

    let steps = 0;
    while (this.accumulator >= FIXED_STEP_DT && steps < 4) {
      this.accumulator -= FIXED_STEP_DT;
      this.stepFixedTick(
        {
          moveX: input.moveX,
          moveY: input.moveY,
          dashPressed: pendingDash,
          breakerPressed: pendingBreaker,
        },
        true,
      );
      pendingDash = false;
      pendingBreaker = false;
      steps += 1;
      if (this.phase !== 'playing') break;
    }
  }

  /** Deterministic single 60Hz tick — BOTH live play and replay consume identical quantized inputs! */
  public stepFixedTick(input: InputCommand, record = true): void {
    const dt = FIXED_STEP_DT;
    this.worldTime += dt;
    if (this.phase !== 'playing') return;

    // Quantize movement vector BEFORE simulation so live & replay are bit-for-bit identical!
    const qmx = Math.round(input.moveX * 20) / 20;
    const qmy = Math.round(input.moveY * 20) / 20;
    const qInput: InputCommand = {
      moveX: qmx,
      moveY: qmy,
      dashPressed: input.dashPressed,
      breakerPressed: input.breakerPressed,
    };

    if (record) {
      if (qmx !== this.lastRecordedMx || qmy !== this.lastRecordedMy) {
        this.lastRecordedMx = qmx;
        this.lastRecordedMy = qmy;
        this.recordEvent({ tick: this.simTick, type: 'move', mx: qmx, my: qmy });
      }
      if (qInput.dashPressed) this.recordEvent({ tick: this.simTick, type: 'dash' });
      if (qInput.breakerPressed) this.recordEvent({ tick: this.simTick, type: 'breaker' });
    }

    this.simTick += 1;

    if (qInput.dashPressed && this.feel.inputBufferMs > 0) {
      this.hero.dashBufferTimer = this.feel.inputBufferMs / 1000;
    }
    if (qInput.breakerPressed && this.feel.inputBufferMs > 0) {
      this.hero.breakerBufferTimer = this.feel.inputBufferMs / 1000;
    }

    this.updateCamera(dt);

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateVisualPools(dt * 0.25);
      return;
    }

    const simScale = this.hero.slowMoTimer > 0 ? 0.42 : 1.0;
    if (this.hero.slowMoTimer > 0) {
      this.hero.slowMoTimer = Math.max(0, this.hero.slowMoTimer - dt);
    }
    const simDt = dt * simScale;
    this.elapsedMs += dt * 1000;

    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
      if (this.bannerTimer === 0) this.bannerText = '';
    }
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) this.combo = 0;
    }

    this.updateWaves(simDt);
    this.updateHero(simDt, qInput);
    this.updateFlamePatches(simDt);
    this.updateShrines(simDt);
    this.updateTowers(simDt);
    this.updateProjectiles(simDt);
    this.updateEnemies(simDt);
    this.updateHazards(simDt);
    this.updateVisualPools(dt);
  }

  private updateCamera(dt: number): void {
    const speedRatio = Math.min(1, Math.hypot(this.hero.vx, this.hero.vy) / Math.max(1, this.feel.maxSpeed));
    const targetX = Math.cos(this.hero.facing) * this.feel.lookAheadDistance * (0.3 + 0.7 * speedRatio);
    const targetY = Math.sin(this.hero.facing) * this.feel.lookAheadDistance * (0.3 + 0.7 * speedRatio);
    const alpha = 1 - Math.exp(-this.feel.lookAheadSmooth * dt);
    this.lookAheadX += (targetX - this.lookAheadX) * alpha;
    this.lookAheadY += (targetY - this.lookAheadY) * alpha;

    if (this.shakeTrauma > 0) {
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.8);
      const amp = this.shakeTrauma * this.shakeTrauma * 14 * this.feel.shakeIntensity;
      this.shakeX = (Math.sin(this.worldTime * 71.3) * 0.7 + Math.cos(this.worldTime * 113.7) * 0.3) * amp;
      this.shakeY = (Math.cos(this.worldTime * 83.1) * 0.7 - Math.sin(this.worldTime * 97.9) * 0.3) * amp;
    } else {
      this.shakeX = 0;
      this.shakeY = 0;
    }
  }

  private updateWaves(dt: number): void {
    if (!this.waveActive) {
      if (this.waveIndex >= this.level.waves.length) {
        this.finishVictory();
        return;
      }
      this.betweenWaveTimer -= dt;
      if (this.betweenWaveTimer <= 0) {
        this.startNextWave();
      }
      return;
    }

    for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
      const sp = this.pendingSpawns[i];
      sp.timeRemaining -= dt;
      if (sp.timeRemaining <= 0) {
        this.spawnEnemy(sp.kind, sp.pathIndex);
        this.pendingSpawns.splice(i, 1);
      }
    }

    if (this.pendingSpawns.length === 0 && this.enemies.length === 0) {
      const clearedDef = this.level.waves[this.waveIndex - 1];
      const bonus = clearedDef?.clearBonus ?? 40;
      this.spirit += bonus;
      this.score += bonus * 6;
      this.waveActive = false;
      this.betweenWaveTimer = this.waveIndex >= this.level.waves.length ? 0.45 : 3.0;
      this.spawnFloatingText(this.hero.x, this.hero.y - 34, `波次清剿 +${bonus} 灵石`, '#4de2cc', 1.15);
      this.emit({ type: 'wave_clear', wave: this.waveIndex, bonus });
    }
  }

  private startNextWave(): void {
    const def = this.level.waves[this.waveIndex];
    if (!def) return;
    this.waveIndex += 1;
    this.waveActive = true;

    for (const grp of def.groups) {
      for (let i = 0; i < grp.count; i++) {
        this.pendingSpawns.push({
          timeRemaining: grp.startDelay + i * grp.interval,
          kind: grp.kind,
          pathIndex: Math.min(grp.pathIndex, this.layout.paths.length - 1),
        });
      }
    }

    // Concise banner text that NEVER truncates on 390px portrait screens!
    const shortMsg = `第${def.waveNumber}波 · ${def.title}`;
    this.setBanner(shortMsg, 3.8);
    this.emit({ type: 'wave_start', wave: def.waveNumber, totalWaves: this.level.waves.length, title: def.title });

    if (def.groups.some((g) => g.kind === 'boss_ink' || g.kind === 'boss_phoenix' || g.kind === 'boss_dragon')) {
      this.emit({ type: 'boss_warn', title: def.title });
      this.addShake(0.45);
    }
  }

  private spawnEnemy(kind: EnemyKind, pathIndex: number): void {
    const path = this.layout.paths[pathIndex] ?? this.layout.paths[0];
    const start = path[0];
    const nextWp = path[1] ?? start;
    const stats = ENEMY_STATS[kind];
    const waveScale = 1 + (this.waveIndex - 1) * 0.14 + (this.level.chapter - 1) * 0.18;
    const maxHp = Math.round(stats.hp * waveScale);
    const maxShield = Math.round(stats.shield * (1 + (this.level.chapter - 1) * 0.16));

    const enemy: Enemy = {
      id: `en_${this.idCounter++}`,
      kind,
      pathIndex,
      waypointIndex: 1,
      x: start.x,
      y: start.y,
      vx: 0,
      vy: 0,
      facing: Math.atan2(nextWp.y - start.y, nextWp.x - start.x),
      radius: stats.radius,
      hp: maxHp,
      maxHp,
      shield: maxShield,
      maxShield,
      speed: stats.speed,
      reward: stats.reward,
      lifeDamage: stats.lifeDamage,
      frostStacks: 0,
      frozenTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      stunTimer: 0,
      exposedTimer: 0,
      hitFlash: 0,
      spring: makeSpring(),
      isBoss: stats.isBoss,
      bossPhase: 1,
      bossSkillCooldown: stats.isBoss ? 3.4 : 999,
      bossChanneling: false,
      bossChannelTimer: 0,
      bossChannelMax: kind === 'boss_phoenix' ? 2.4 : 2.7,
      progress: 0,
      alive: true,
    };
    this.enemies.push(enemy);
  }

  private updateHero(dt: number, input: InputCommand): void {
    const h = this.hero;
    h.orbitAngle += dt * 3.1;
    stepSpring(h.spring, dt, this.feel.squashSpringStiffness, this.feel.squashSpringDamping);

    if (h.dashCooldown > 0) h.dashCooldown = Math.max(0, h.dashCooldown - dt);
    if (h.breakerCooldown > 0) h.breakerCooldown = Math.max(0, h.breakerCooldown - dt);
    if (h.dashBufferTimer > 0) h.dashBufferTimer = Math.max(0, h.dashBufferTimer - dt);
    if (h.breakerBufferTimer > 0) h.breakerBufferTimer = Math.max(0, h.breakerBufferTimer - dt);
    if (h.coyoteHazardTimer > 0) h.coyoteHazardTimer = Math.max(0, h.coyoteHazardTimer - dt);
    if (h.invulnTimer > 0) h.invulnTimer = Math.max(0, h.invulnTimer - dt);
    if (h.slashAnimTimer > 0) h.slashAnimTimer = Math.max(0, h.slashAnimTimer - dt);
    if (h.slashRecoveryTimer > 0) h.slashRecoveryTimer = Math.max(0, h.slashRecoveryTimer - dt);

    const swiftMul = 1 + this.runUpgradesSnapshot.swiftness * 0.08;
    const dashCdMul = 1 - this.runUpgradesSnapshot.swiftness * 0.08;

    let ix = input.moveX;
    let iy = input.moveY;
    const mag = Math.hypot(ix, iy);
    if (mag < this.feel.joystickDeadzone) {
      ix = 0;
      iy = 0;
    } else if (mag > 1) {
      ix /= mag;
      iy /= mag;
    }

    if (ix !== 0 || iy !== 0) {
      h.facing = Math.atan2(iy, ix);
    }

    const wantsDash = input.dashPressed || h.dashBufferTimer > 0;
    if (wantsDash && h.dashCooldown <= 0 && !h.dashing) {
      h.dashBufferTimer = 0;
      h.slashRecoveryTimer = 0;
      h.dashing = true;
      h.dashTimer = this.feel.dashDurationMs / 1000;
      h.dashCooldown = (this.feel.dashCooldownMs / 1000) * dashCdMul;
      h.invulnTimer = h.dashTimer + 0.08;

      if (ix !== 0 || iy !== 0) {
        h.dashDirX = ix;
        h.dashDirY = iy;
      } else {
        h.dashDirX = Math.cos(h.facing);
        h.dashDirY = Math.sin(h.facing);
      }
      h.facing = Math.atan2(h.dashDirY, h.dashDirX);
      h.vx = h.dashDirX * this.feel.dashSpeed;
      h.vy = h.dashDirY * this.feel.dashSpeed;
      h.spring.sx = 1.44;
      h.spring.sy = 0.66;

      if (this.getDoctrineCounts().thunder >= 2) {
        h.thunderCharged = true;
      }

      const perfectDodge = this.checkHeroPerfectDodge();
      this.emit({ type: 'dash', x: h.x, y: h.y, perfectDodge });
      this.spawnBurst(h.x, h.y, perfectDodge ? '#fef08a' : '#52e5d4', perfectDodge ? 22 : 10, 'spark');
    }

    const wantsBreaker = input.breakerPressed || h.breakerBufferTimer > 0;
    if (wantsBreaker && h.breakerCooldown <= 0) {
      h.breakerBufferTimer = 0;
      this.executeBreakerSlash();
    }

    if (h.dashing) {
      h.dashTimer -= dt;
      h.vx = h.dashDirX * this.feel.dashSpeed;
      h.vy = h.dashDirY * this.feel.dashSpeed;

      this.afterimageAccum += dt;
      if (this.afterimageAccum >= 0.022) {
        this.afterimageAccum = 0;
        const img = this.afterimages.acquire();
        if (img) {
          img.x = h.x;
          img.y = h.y;
          img.facing = h.facing;
          img.alpha = 0.65;
          img.color = h.thunderCharged ? '#c084fc' : '#4de2cc';
        }
      }

      if (this.runStanceSnapshot === 'flame_trail') {
        this.flameTrailAccum += dt;
        if (this.flameTrailAccum >= 0.045) {
          this.flameTrailAccum = 0;
          this.flamePatches.push({ x: h.x, y: h.y, radius: 34, life: 3.0, maxLife: 3.0, dps: 28 });
        }
      }

      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (e.frozenTimer > 0 && Math.hypot(e.x - h.x, e.y - h.y) <= h.radius + e.radius + 14) {
          this.triggerFrostShatter(e);
        }
      }

      if (h.dashTimer <= 0) {
        h.dashing = false;
        h.vx *= 0.45;
        h.vy *= 0.45;
        h.spring.sx = 0.85;
        h.spring.sy = 1.18;
      }
    } else {
      const maxSpd = this.feel.maxSpeed * swiftMul * (h.slashRecoveryTimer > 0 ? 0.55 : 1.0);
      if (ix !== 0 || iy !== 0) {
        const targetVx = ix * maxSpd;
        const targetVy = iy * maxSpd;
        const dot = h.vx * ix + h.vy * iy;
        const boost = dot < -20 ? this.feel.turnaroundBoost : 1.0;
        const accelStep = this.feel.accel * boost * dt;

        const dvx = targetVx - h.vx;
        const dvy = targetVy - h.vy;
        const dvLen = Math.hypot(dvx, dvy);
        if (dvLen <= accelStep) {
          h.vx = targetVx;
          h.vy = targetVy;
        } else {
          h.vx += (dvx / dvLen) * accelStep;
          h.vy += (dvy / dvLen) * accelStep;
        }
      } else {
        const curSpd = Math.hypot(h.vx, h.vy);
        const brakeStep = this.feel.decel * dt;
        if (curSpd <= brakeStep) {
          h.vx = 0;
          h.vy = 0;
        } else {
          h.vx -= (h.vx / curSpd) * brakeStep;
          h.vy -= (h.vy / curSpd) * brakeStep;
        }
      }
    }

    h.x += h.vx * dt;
    h.y += h.vy * dt;

    h.x = Math.max(44, Math.min(this.layout.worldWidth - 44, h.x));
    h.y = Math.max(54, Math.min(this.layout.worldHeight - 54, h.y));
  }

  private checkHeroPerfectDodge(): boolean {
    const h = this.hero;
    let dodged = false;
    for (const hz of this.hazards) {
      if (hz.resolved || hz.dodgedByHero) continue;
      const dist = Math.hypot(h.x - hz.x, h.y - hz.y);
      const timeLeft = hz.duration - hz.elapsed;
      const inDanger = dist <= hz.radius + h.radius + 14;
      if (inDanger && timeLeft <= 0.45 + this.feel.dashCoyoteMs / 1000) {
        hz.dodgedByHero = true;
        dodged = true;
      }
    }
    if (!dodged && h.coyoteHazardTimer > 0) {
      h.coyoteHazardTimer = 0;
      dodged = true;
    }

    if (dodged) {
      this.perfectDodges += 1;
      this.spirit += 18;
      this.focusTokens = Math.min(5, this.focusTokens + 1);
      this.score += 200;
      h.slowMoTimer = 0.22;
      h.breakerCooldown = Math.max(0, h.breakerCooldown - h.breakerMaxCooldown * 0.45);
      this.addShake(0.32);
      this.spawnRing(h.x, h.y, '#fef08a', 76);
      this.spawnFloatingText(h.x, h.y - 34, '极限闪避！+18灵石 +1定系令', '#fef08a', 1.25);
    }
    return dodged;
  }

  private executeBreakerSlash(): void {
    const h = this.hero;
    const breakerLv = this.runUpgradesSnapshot.breaker;
    h.breakerCooldown = h.breakerMaxCooldown;
    h.slashRange = 148 + breakerLv * 12;
    h.slashHalfAngle = ((72 + breakerLv * 6) * Math.PI) / 180;
    h.spring.sx = 1.4;
    h.spring.sy = 0.7;

    let aimEnemy: Enemy | null = null;
    let bestScore = Infinity;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = e.x - h.x;
      const dy = e.y - h.y;
      const d = Math.hypot(dx, dy);
      if (d <= h.slashRange + 40) {
        const angDiff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - h.facing));
        if (angDiff <= Math.PI * 0.52) {
          const priority = e.bossChanneling ? d * 0.18 : e.shield > 0 ? d * 0.55 : d;
          if (priority < bestScore) {
            bestScore = priority;
            aimEnemy = e;
          }
        }
      }
    }
    if (aimEnemy) {
      h.slashAngle = Math.atan2(aimEnemy.y - h.y, aimEnemy.x - h.x);
      h.facing = h.slashAngle;
    } else {
      h.slashAngle = h.facing;
    }

    const breakerMul = [1, 1.25, 1.55, 1.9][breakerLv] ?? 1;
    const baseDmg = Math.round(85 * breakerMul);

    let hitCount = 0;
    let brokeShield = false;
    const thunderActive = h.thunderCharged;
    h.thunderCharged = false;

    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = e.x - h.x;
      const dy = e.y - h.y;
      const d = Math.hypot(dx, dy);
      if (d > h.slashRange + e.radius) continue;

      const angDiff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - h.slashAngle));
      const inCone = d <= 38 + e.radius || angDiff <= h.slashHalfAngle;
      if (!inCone) continue;

      hitCount += 1;

      if (e.bossChanneling || e.shield > 0) {
        const hadShield = e.shield > 0 || e.bossChanneling;
        e.shield = Math.max(0, e.shield - baseDmg * 2.8);
        if (e.bossChanneling) {
          e.bossChanneling = false;
          e.bossChannelTimer = 0;
          e.stunTimer = Math.max(e.stunTimer, 2.6);
          e.exposedTimer = Math.max(e.exposedTimer, 4.5);
          e.shield = 0;
          for (const hz of this.hazards) {
            if (hz.ownerEnemyId === e.id && !hz.resolved) hz.resolved = true;
          }
        }
        if (hadShield && e.shield <= 0) {
          brokeShield = true;
          e.exposedTimer = Math.max(e.exposedTimer, 4.5);
          this.shieldBreaks += 1;
          this.spirit += 30;
          this.focusTokens = Math.min(5, this.focusTokens + 1);
          this.score += 320;
          this.spawnRing(e.x, e.y, '#fef08a', 108);
          this.spawnBurst(e.x, e.y, '#fde047', 26, 'shard');
          this.spawnFloatingText(e.x, e.y - 38, '破招碎盾！易伤 +30灵石 +1定系令', '#fef08a', 1.38);
        }
      }

      if (this.runStanceSnapshot === 'frost_edge') {
        e.frostStacks = Math.min(3, e.frostStacks + 2);
      }

      if (e.frozenTimer > 0) {
        this.triggerFrostShatter(e);
      }

      this.damageEnemy(e, baseDmg, thunderActive ? 'thunder' : 'frost', true);

      if (thunderActive) {
        e.stunTimer = Math.max(e.stunTimer, 1.25);
        this.spawnLightning(e.x, e.y - 170, e.x, e.y, '#d8b4fe', 4.5);
        this.damageEnemy(e, Math.round(baseDmg * 0.72), 'thunder', false);
      }
    }

    const outcome: SlashOutcome = brokeShield ? 'break' : hitCount > 0 ? 'hit' : 'whiff';
    h.lastSlashOutcome = outcome;

    if (outcome === 'break') {
      h.slashAnimMax = 0.34;
      h.slashAnimTimer = 0.34;
      h.slashRecoveryTimer = (this.feel.slashCancelWindowMs / 1000) * 1.1;
      this.triggerHitstop(Math.max(this.feel.hitstopHeavyMs, 72));
      this.addShake(0.78);
    } else if (outcome === 'hit') {
      h.slashAnimMax = 0.26;
      h.slashAnimTimer = 0.26;
      h.slashRecoveryTimer = this.feel.slashCancelWindowMs / 1000;
      this.triggerHitstop(this.feel.hitstopLightMs);
      this.addShake(0.3);
    } else {
      h.slashAnimMax = 0.2;
      h.slashAnimTimer = 0.2;
      h.slashRecoveryTimer = (this.feel.slashCancelWindowMs / 1000) * 0.75;
      this.addShake(0.08);
    }

    this.emit({ type: 'breaker', x: h.x, y: h.y, outcome, hitCount });
  }

  private updateFlamePatches(dt: number): void {
    for (let i = this.flamePatches.length - 1; i >= 0; i--) {
      const fp = this.flamePatches[i];
      fp.life -= dt;
      if (fp.life <= 0) {
        this.flamePatches.splice(i, 1);
        continue;
      }
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (Math.hypot(e.x - fp.x, e.y - fp.y) <= fp.radius + e.radius) {
          e.burnTimer = Math.max(e.burnTimer, 2.2);
          e.burnDps = Math.max(e.burnDps, fp.dps);
        }
      }
    }
  }

  private updateShrines(dt: number): void {
    const combatLive = this.enemies.length > 0 || this.pendingSpawns.length > 0;
    for (const sh of this.shrines) {
      if (sh.pulseTimer > 0) sh.pulseTimer = Math.max(0, sh.pulseTimer - dt);
      if (sh.cooldown > 0) {
        sh.cooldown = Math.max(0, sh.cooldown - dt);
        sh.charge = 0;
        continue;
      }
      const dist = Math.hypot(this.hero.x - sh.x, this.hero.y - sh.y);
      if (combatLive && dist <= sh.radius + this.hero.radius) {
        sh.charge = Math.min(1, sh.charge + dt / 2.0);
        if (sh.charge >= 1) {
          sh.charge = 0;
          sh.cooldown = sh.maxCooldown;
          sh.pulseTimer = 0.85;
          const bonus = 24;
          this.spirit += bonus;
          this.focusTokens = Math.min(5, this.focusTokens + 1);
          this.score += 130;
          this.hero.breakerCooldown = Math.max(0, this.hero.breakerCooldown - 2.0);
          this.spawnRing(sh.x, sh.y, '#52e5d4', 110);
          this.spawnBurst(sh.x, sh.y, '#fef08a', 16, 'petal');
          this.spawnFloatingText(sh.x, sh.y - 30, `灵泉共鸣 +${bonus}灵石 +1定系令`, '#4de2cc', 1.15);
          this.emit({ type: 'shrine_trigger', x: sh.x, y: sh.y, bonusSpirit: bonus });
        }
      } else {
        sh.charge = Math.max(0, sh.charge - dt * 0.65);
      }
    }
  }

  private updateTowers(dt: number): void {
    const counts = this.getDoctrineCounts();

    if (counts.thunder >= 4) {
      this.thunderNetTimer -= dt;
      if (this.thunderNetTimer <= 0) {
        this.thunderNetTimer = 0.55;
        const thunders = this.towers.filter((t) => t.doctrine === 'thunder');
        for (let i = 0; i < thunders.length; i++) {
          const a = thunders[i];
          const b = thunders[(i + 1) % thunders.length];
          if (Math.hypot(a.x - b.x, a.y - b.y) <= 380) {
            this.spawnLightning(a.x, a.y - 8, b.x, b.y - 8, '#a855f7', 2.6);
            for (const e of this.enemies) {
              if (!e.alive) continue;
              if (this.pointToSegmentDist(e.x, e.y, a.x, a.y, b.x, b.y) <= e.radius + 16) {
                this.damageEnemy(e, 14 + (a.tier + b.tier) * 5, 'thunder', false);
              }
            }
          }
        }
      }
    }

    for (const t of this.towers) {
      stepSpring(t.spring, dt, this.feel.squashSpringStiffness, this.feel.squashSpringDamping);
      if (t.recoil > 0) t.recoil = Math.max(0, t.recoil - dt * 5);
      if (t.muzzleFlash > 0) t.muzzleFlash = Math.max(0, t.muzzleFlash - dt * 9);
      t.cooldown -= dt;
      if (t.cooldown > 0) continue;

      let best: Enemy | null = null;
      let bestProg = -1;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const d = Math.hypot(e.x - t.x, e.y - t.y);
        if (d <= t.range && e.progress > bestProg) {
          bestProg = e.progress;
          best = e;
        }
      }

      if (!best) continue;
      t.cooldown = t.fireInterval;
      t.aimAngle = Math.atan2(best.y - t.y, best.x - t.x);
      t.recoil = 1;
      t.muzzleFlash = 1;
      impulseSpring(t.spring, -3.5, 4.2);

      const p = this.projectiles.acquire();
      if (p) {
        p.doctrine = t.doctrine;
        p.tier = t.tier;
        p.x = t.x + Math.cos(t.aimAngle) * 14;
        p.y = t.y - 10 + Math.sin(t.aimAngle) * 14;
        p.targetId = best.id;
        p.damage = t.damage;
        p.speed = t.doctrine === 'thunder' ? 560 : t.doctrine === 'frost' ? 460 : 410;
        p.radius = 5 + t.tier;
        p.splashRadius = t.doctrine === 'flame' ? 54 + t.tier * 12 : 0;
        p.chainLeft = t.doctrine === 'thunder' ? 1 + t.tier : 0;
        p.life = 1.6;
        p.vx = Math.cos(t.aimAngle) * p.speed;
        p.vy = Math.sin(t.aimAngle) * p.speed;
      }
    }
  }

  private updateProjectiles(dt: number): void {
    const counts = this.getDoctrineCounts();

    this.projectiles.forEachActive((p) => {
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        return;
      }

      const target = this.enemies.find((e) => e.id === p.targetId && e.alive);
      if (target) {
        const dx = target.x - p.x;
        const dy = target.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d <= target.radius + p.radius + 6) {
          this.onProjectileHit(p, target, counts);
          p.active = false;
          return;
        }
        p.vx = (dx / d) * p.speed;
        p.vy = (dy / d) * p.speed;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (Math.hypot(e.x - p.x, e.y - p.y) <= e.radius + p.radius) {
          this.onProjectileHit(p, e, counts);
          p.active = false;
          return;
        }
      }
    });
  }

  private onProjectileHit(p: Projectile, target: Enemy, counts: DoctrineCount): void {
    this.damageEnemy(target, p.damage, p.doctrine, false);

    if (p.doctrine === 'frost') {
      target.frostStacks = Math.min(3, target.frostStacks + 1);
      if (counts.frost >= 2 && target.frostStacks >= 3 && target.frozenTimer <= 0) {
        target.frostStacks = 0;
        target.frozenTimer = target.isBoss ? 0.9 : 1.7;
        this.spawnRing(target.x, target.y, '#4ce0f5', 52);
        for (const other of this.enemies) {
          if (other.alive && other.id !== target.id && Math.hypot(other.x - target.x, other.y - target.y) <= 74) {
            other.frostStacks = Math.min(3, other.frostStacks + 1);
          }
        }
      }
      if (counts.frost >= 4 && target.frozenTimer > 0 && p.tier >= 2) {
        this.triggerFrostShatter(target);
      }
    } else if (p.doctrine === 'flame') {
      target.burnTimer = Math.max(target.burnTimer, 2.8);
      target.burnDps = Math.max(target.burnDps, 8 + p.tier * 6);
      if (p.splashRadius > 0) {
        this.spawnRing(target.x, target.y, '#ff8547', p.splashRadius * 0.72);
        for (const other of this.enemies) {
          if (other.alive && other.id !== target.id && Math.hypot(other.x - target.x, other.y - target.y) <= p.splashRadius) {
            this.damageEnemy(other, Math.round(p.damage * 0.45), 'flame', false);
            other.burnTimer = Math.max(other.burnTimer, 2.0);
            other.burnDps = Math.max(other.burnDps, 6 + p.tier * 4);
          }
        }
      }
    } else if (p.doctrine === 'thunder' && p.chainLeft > 0) {
      let cur = target;
      const visited = new Set<string>([target.id]);
      let rem = p.chainLeft;
      let chainDmg = Math.round(p.damage * 0.65);
      while (rem > 0) {
        let next: Enemy | null = null;
        let bestD = 150;
        for (const e of this.enemies) {
          if (!e.alive || visited.has(e.id)) continue;
          const d = Math.hypot(e.x - cur.x, e.y - cur.y);
          if (d < bestD) {
            bestD = d;
            next = e;
          }
        }
        if (!next) break;
        visited.add(next.id);
        this.spawnLightning(cur.x, cur.y, next.x, next.y, '#c084fc', 2.8);
        this.damageEnemy(next, chainDmg, 'thunder', false);
        cur = next;
        chainDmg = Math.round(chainDmg * 0.8);
        rem -= 1;
      }
    }
  }

  private triggerFrostShatter(target: Enemy): void {
    target.frozenTimer = 0;
    const shatterDmg = Math.round(72 + target.maxHp * 0.14);
    this.spawnRing(target.x, target.y, '#8ef6ff', 92);
    this.spawnBurst(target.x, target.y, '#b8fbff', 18, 'shard');
    this.spawnFloatingText(target.x, target.y - 26, `碎冰爆裂 ${shatterDmg}`, '#7ef4ff', 1.18);
    this.triggerHitstop(this.feel.hitstopLightMs + 10);
    this.addShake(0.36);

    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (Math.hypot(e.x - target.x, e.y - target.y) <= 95) {
        this.damageEnemy(e, e.id === target.id ? shatterDmg : Math.round(shatterDmg * 0.55), 'frost', true);
      }
    }
    this.emit({ type: 'hit', x: target.x, y: target.y, doctrine: 'frost', heavy: true, shatter: true });
  }

  private damageEnemy(enemy: Enemy, rawAmount: number, doctrine: Doctrine, heavy: boolean): void {
    if (!enemy.alive || rawAmount <= 0) return;
    const exposedMul = enemy.exposedTimer > 0 ? (this.runUpgradesSnapshot.breaker >= 3 ? 1.85 : 1.65) : 1.0;
    let remaining = Math.round(rawAmount * exposedMul);

    if (enemy.shield > 0) {
      const absorbed = Math.min(enemy.shield, remaining);
      enemy.shield -= absorbed;
      remaining -= absorbed;
    }
    if (remaining > 0) enemy.hp -= remaining;

    enemy.hitFlash = 0.12;
    impulseSpring(enemy.spring, heavy ? 7.5 : 3.2, heavy ? -6.5 : -2.8);

    this.spawnBurst(enemy.x, enemy.y, this.doctrineColor(doctrine), heavy ? 8 : 4, 'spark');
    if (heavy || rawAmount >= 45 || enemy.exposedTimer > 0) {
      this.spawnFloatingText(
        enemy.x + (this.rng.next() - 0.5) * 14,
        enemy.y - enemy.radius - 6,
        `${Math.round(rawAmount * exposedMul)}${enemy.exposedTimer > 0 ? '!' : ''}`,
        enemy.exposedTimer > 0 ? '#fef08a' : heavy ? '#ffe58f' : this.doctrineColor(doctrine),
        enemy.exposedTimer > 0 ? 1.14 : heavy ? 1.08 : 0.88,
      );
    }

    this.emit({ type: 'hit', x: enemy.x, y: enemy.y, doctrine, heavy, shatter: false });

    if (enemy.hp <= 0 && enemy.alive) {
      this.killEnemy(enemy);
    }
  }

  private killEnemy(enemy: Enemy): void {
    enemy.alive = false;
    this.spirit += enemy.reward;
    this.combo += 1;
    this.comboTimer = 3.2;
    this.score += enemy.reward * 10 + Math.min(200, this.combo * 8);

    this.spawnBurst(enemy.x, enemy.y, enemy.isBoss ? '#fef08a' : '#a7f3d0', enemy.isBoss ? 38 : 12, 'petal');
    if (enemy.isBoss) {
      this.triggerHitstop(this.feel.hitstopHeavyMs);
      this.addShake(0.8);
      this.spawnRing(enemy.x, enemy.y, '#fef08a', 150);
      this.spawnFloatingText(enemy.x, enemy.y - 36, '妖王伏诛！', '#fef08a', 1.5);
    }

    if (enemy.burnTimer > 0 && this.getDoctrineCounts().flame >= 2) {
      this.spawnRing(enemy.x, enemy.y, '#ff6b35', 78);
      this.spawnBurst(enemy.x, enemy.y, '#ff9f43', 14, 'spark');
      for (const other of this.enemies) {
        if (other.alive && other.id !== enemy.id && Math.hypot(other.x - enemy.x, other.y - enemy.y) <= 84) {
          other.burnTimer = Math.max(other.burnTimer, 2.5);
          other.burnDps = Math.max(other.burnDps, 12);
          this.damageEnemy(other, 34, 'flame', false);
        }
      }
    }

    this.emit({ type: 'enemy_kill', x: enemy.x, y: enemy.y, isBoss: enemy.isBoss });
  }

  private updateEnemies(dt: number): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e.alive) {
        this.enemies.splice(i, 1);
        continue;
      }

      stepSpring(e.spring, dt, this.feel.squashSpringStiffness, this.feel.squashSpringDamping);
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.frozenTimer > 0) e.frozenTimer = Math.max(0, e.frozenTimer - dt);
      if (e.stunTimer > 0) e.stunTimer = Math.max(0, e.stunTimer - dt);
      if (e.exposedTimer > 0) e.exposedTimer = Math.max(0, e.exposedTimer - dt);

      if (e.burnTimer > 0) {
        e.burnTimer = Math.max(0, e.burnTimer - dt);
        e.hp -= e.burnDps * dt;
        if (e.hp <= 0) {
          this.killEnemy(e);
          this.enemies.splice(i, 1);
          continue;
        }
      }

      if (e.isBoss) {
        if (e.bossPhase === 1 && e.hp <= e.maxHp * 0.58) {
          e.bossPhase = 2;
          e.shield = Math.max(e.shield, Math.round(e.maxShield * 0.9));
          e.bossChanneling = true;
          e.bossChannelTimer = e.bossChannelMax;
          this.setBanner(`${this.bossDisplayName(e.kind)}举盾蓄力 · 速按破招斩！`, 3.4);
          this.addShake(0.45);
          this.spawnBossHazard(e, true);
        }

        if (e.bossChanneling) {
          e.bossChannelTimer -= dt;
          if (e.bossChannelTimer <= 0) {
            e.bossChanneling = false;
            e.hp = Math.min(e.maxHp, e.hp + Math.round(e.maxHp * 0.1));
            for (const tw of this.towers) {
              if (Math.hypot(tw.x - e.x, tw.y - e.y) <= 230) {
                tw.cooldown = Math.max(tw.cooldown, 1.45);
              }
            }
            this.spawnRing(e.x, e.y, '#fb7185', 220);
            this.addShake(0.55);
            this.spawnFloatingText(e.x, e.y - 38, '蓄力震荡！灵塔受扰 1.4s', '#fb7185', 1.2);
          }
        } else if (e.stunTimer <= 0) {
          e.bossSkillCooldown -= dt;
          if (e.bossSkillCooldown <= 0) {
            e.bossSkillCooldown = e.bossPhase === 2 ? 4.2 : 5.6;
            this.spawnBossHazard(e, e.bossPhase === 2 || e.kind === 'boss_phoenix');
          }
        }
      }

      if (e.frozenTimer <= 0 && e.stunTimer <= 0) {
        const path = this.layout.paths[e.pathIndex] ?? this.layout.paths[0];
        const wp = path[e.waypointIndex];
        if (wp) {
          const slowMul = e.frostStacks > 0 ? 0.78 - e.frostStacks * 0.07 : 1.0;
          const channelMul = e.bossChanneling ? 0.24 : 1.0;
          const moveSpd = e.speed * slowMul * channelMul;
          const dx = wp.x - e.x;
          const dy = wp.y - e.y;
          const dist = Math.hypot(dx, dy);
          const stepDist = moveSpd * dt;
          if (dist > 0.001) e.facing = Math.atan2(dy, dx);
          if (dist <= stepDist) {
            e.x = wp.x;
            e.y = wp.y;
            e.waypointIndex += 1;
            e.progress += dist;
          } else {
            e.vx = (dx / dist) * moveSpd;
            e.vy = (dy / dist) * moveSpd;
            e.x += e.vx * dt;
            e.y += e.vy * dt;
            e.progress += stepDist;
          }
        }

        if (e.waypointIndex >= path.length) {
          e.alive = false;
          this.enemies.splice(i, 1);

          if (e.isBoss) {
            this.lives = 0;
            this.defeatReason = 'boss_escaped';
            this.phase = 'defeat';
            this.addShake(0.85);
            this.spawnFloatingText(e.x, e.y - 28, `${this.bossDisplayName(e.kind)}破池！守御失败`, '#fb7185', 1.35);
            this.emit({ type: 'boss_escaped', bossName: this.bossDisplayName(e.kind) });
            this.emit({ type: 'defeat', reason: 'boss_escaped' });
            return;
          }

          this.lives = Math.max(0, this.lives - e.lifeDamage);
          this.addShake(0.5);
          this.spawnFloatingText(e.x, e.y - 24, `灵池受损 -${e.lifeDamage}`, '#f43f5e', 1.2);
          this.emit({ type: 'life_lost', remaining: this.lives });

          if (this.lives <= 0) {
            this.defeatReason = 'lives_depleted';
            this.phase = 'defeat';
            this.emit({ type: 'defeat', reason: 'lives_depleted' });
            return;
          }
        }
      }
    }
  }

  private spawnBossHazard(boss: Enemy, multi: boolean): void {
    const count = multi && (boss.kind === 'boss_dragon' || boss.kind === 'boss_phoenix') ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const targetX =
        i === 0
          ? this.hero.x
          : Math.min(this.layout.worldWidth - 90, Math.max(90, this.hero.x + (this.rng.next() - 0.5) * 180));
      const targetY =
        i === 0
          ? this.hero.y
          : Math.min(this.layout.worldHeight - 90, Math.max(90, this.hero.y + (this.rng.next() - 0.5) * 150));
      this.hazards.push({
        id: `hz_${this.idCounter++}`,
        x: targetX,
        y: targetY,
        radius: 68,
        elapsed: 0,
        duration: 1.35,
        ownerEnemyId: boss.id,
        resolved: false,
        dodgedByHero: false,
      });
    }
  }

  private updateHazards(dt: number): void {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const hz = this.hazards[i];
      if (hz.resolved) {
        this.hazards.splice(i, 1);
        continue;
      }
      hz.elapsed += dt;
      if (hz.elapsed >= hz.duration) {
        hz.resolved = true;
        this.spawnRing(hz.x, hz.y, '#fb7185', hz.radius);
        this.spawnBurst(hz.x, hz.y, '#fb7185', 16, 'spark');
        this.addShake(0.38);

        const dist = Math.hypot(this.hero.x - hz.x, this.hero.y - hz.y);
        if (dist <= hz.radius + this.hero.radius * 0.65 && this.hero.invulnTimer <= 0) {
          this.hero.coyoteHazardTimer = this.feel.dashCoyoteMs / 1000;
          const pushAngle = Math.atan2(this.hero.y - hz.y, this.hero.x - hz.x);
          this.hero.vx += Math.cos(pushAngle) * 240;
          this.hero.vy += Math.sin(pushAngle) * 240;
          this.hero.spring.sx = 0.72;
          this.hero.spring.sy = 1.3;
          this.spawnFloatingText(this.hero.x, this.hero.y - 26, '受震退避！', '#fb7185', 1.05);
        }
        this.hazards.splice(i, 1);
      }
    }
  }

  private updateVisualPools(dt: number): void {
    this.particles.forEachActive((p) => {
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        return;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.08, dt);
      p.vy *= Math.pow(0.08, dt);
      p.rotation += p.vRot * dt;
    });

    this.floatingTexts.forEachActive((ft) => {
      ft.life -= dt;
      if (ft.life <= 0) {
        ft.active = false;
        return;
      }
      ft.y += ft.vy * dt;
      ft.vy *= Math.pow(0.25, dt);
    });

    this.lightningArcs.forEachActive((arc) => {
      arc.life -= dt;
      if (arc.life <= 0) arc.active = false;
    });

    this.afterimages.forEachActive((img) => {
      img.alpha -= dt * 3.8;
      if (img.alpha <= 0) img.active = false;
    });
  }

  private finishVictory(): void {
    this.phase = 'victory';
    const firstClear = !this.meta.clearedLevels.includes(this.level.id);
    const jadeEarned = firstClear ? this.level.jadeReward : Math.round(this.level.jadeReward * 0.45);
    this.meta.jade += jadeEarned;
    this.meta.totalJadeEarned += jadeEarned;
    if (firstClear) this.meta.clearedLevels.push(this.level.id);
    if (this.level.chapter >= this.meta.unlockedChapter && this.level.chapter < 3) {
      this.meta.unlockedChapter = this.level.chapter + 1;
    }
    const prevBest = this.meta.bestScores[this.level.id] ?? 0;
    if (this.score > prevBest) this.meta.bestScores[this.level.id] = this.score;
    this.meta.playerTitle = computePlayerTitle(this.meta);
    this.emit({ type: 'victory', jadeEarned });
  }

  private triggerHitstop(ms: number): void {
    if (ms <= 0) return;
    this.hitstopTimer = Math.max(this.hitstopTimer, ms / 1000);
  }

  private addShake(amount: number): void {
    this.shakeTrauma = Math.min(1, this.shakeTrauma + amount);
  }

  public setBanner(text: string, duration = 3.0): void {
    this.bannerText = text;
    this.bannerTimer = duration;
  }

  private spawnBurst(x: number, y: number, color: string, count: number, kind: Particle['kind']): void {
    const n = Math.max(2, Math.round(count * this.particleDensityScale));
    for (let i = 0; i < n; i++) {
      const p = this.particles.acquire();
      if (!p) break;
      const angle = (Math.PI * 2 * i) / n + (this.rng.next() - 0.5) * 0.5;
      const speed = 60 + this.rng.next() * 145;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.size = kind === 'shard' ? 5 + this.rng.next() * 4 : 3 + this.rng.next() * 4;
      p.maxLife = 0.28 + this.rng.next() * 0.28;
      p.life = p.maxLife;
      p.color = color;
      p.kind = kind;
      p.rotation = angle;
      p.vRot = (this.rng.next() - 0.5) * 9;
    }
  }

  private spawnRing(x: number, y: number, color: string, radius: number): void {
    const p = this.particles.acquire();
    if (!p) return;
    p.x = x;
    p.y = y;
    p.vx = 0;
    p.vy = 0;
    p.size = radius;
    p.maxLife = 0.34;
    p.life = p.maxLife;
    p.color = color;
    p.kind = 'ring';
    p.rotation = 0;
    p.vRot = 0;
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string, scale = 1): void {
    const ft = this.floatingTexts.acquire();
    if (!ft) return;
    ft.x = x;
    ft.y = y;
    ft.vy = -52;
    ft.text = text;
    ft.color = color;
    ft.scale = scale;
    ft.maxLife = 0.85;
    ft.life = ft.maxLife;
  }

  private spawnLightning(x1: number, y1: number, x2: number, y2: number, color: string, width = 2.6): void {
    const arc = this.lightningArcs.acquire();
    if (!arc) return;
    arc.x1 = x1;
    arc.y1 = y1;
    arc.x2 = x2;
    arc.y2 = y2;
    arc.color = color;
    arc.maxLife = 0.17;
    arc.life = arc.maxLife;
    arc.width = width;
  }

  private recordEvent(entry: ReplayEventEntry): void {
    if (this.replayEvents.length >= 4000) return;
    this.replayEvents.push(entry);
  }

  public getReplayTape(): ReplayTape {
    return {
      ruleVersion: RULE_VERSION,
      seedCode: this.seedCode,
      levelId: this.level.id,
      initialOrientation: this.initialOrientation,
      finalOrientation: this.orientation,
      upgrades: { ...this.runUpgradesSnapshot },
      stance: this.runStanceSnapshot,
      feel: { ...this.runFeelSnapshot },
      totalTicks: this.simTick,
      events: this.replayEvents.map((e) => ({ ...e })),
    };
  }

  public getReplayDigest(runVerification = false): ReplayDigest {
    const tape = this.getReplayTape();
    const wavesCleared = this.waveActive ? Math.max(0, this.waveIndex - 1) : this.waveIndex;
    const digestHash = computeReplayHash({
      ruleVersion: tape.ruleVersion,
      seedCode: tape.seedCode,
      levelId: tape.levelId,
      initialOrientation: tape.initialOrientation,
      finalOrientation: tape.finalOrientation,
      phase: this.phase,
      lives: this.lives,
      totalTicks: tape.totalTicks,
      score: this.score,
      wavesCleared,
      merges: this.merges,
      perfectDodges: this.perfectDodges,
      shieldBreaks: this.shieldBreaks,
      events: tape.events,
    });
    const digest: ReplayDigest = {
      ruleVersion: tape.ruleVersion,
      seedCode: tape.seedCode,
      levelId: tape.levelId,
      orientation: tape.finalOrientation,
      phase: this.phase,
      lives: this.lives,
      durationMs: Math.round(this.elapsedMs),
      totalTicks: tape.totalTicks,
      score: this.score,
      wavesCleared,
      perfectDodges: this.perfectDodges,
      shieldBreaks: this.shieldBreaks,
      merges: this.merges,
      eventCount: tape.events.length,
      digestHash,
      replayVerified: false,
    };
    if (runVerification) {
      digest.replayVerified = verifyReplayBySimulation(tape, digest).ok;
    }
    return digest;
  }

  public getPoolTelemetry(): Record<string, PoolTelemetry> {
    return {
      projectiles: this.projectiles.getTelemetry(),
      particles: this.particles.getTelemetry(),
      floatingTexts: this.floatingTexts.getTelemetry(),
      lightningArcs: this.lightningArcs.getTelemetry(),
      afterimages: this.afterimages.getTelemetry(),
    };
  }

  public bossDisplayName(kind: EnemyKind): string {
    if (kind === 'boss_dragon') return '镇池玄蛟';
    if (kind === 'boss_phoenix') return '赤羽妖尊';
    return '墨煞剑将';
  }

  public getSnapshot(): GameSnapshot {
    const boss = this.enemies.find((e) => e.isBoss && e.alive) ?? null;
    const selTower = this.getTowerBySlot(this.selectedSlotId);
    const waveNum = Math.max(1, this.waveIndex || 1);
    const waveDef = this.level.waves[Math.min(waveNum - 1, this.level.waves.length - 1)];

    return {
      phase: this.phase,
      orientation: this.orientation,
      levelId: this.level.id,
      levelName: this.level.name,
      chapter: this.level.chapter,
      wave: waveNum,
      totalWaves: this.level.waves.length,
      waveTitle: waveDef?.title ?? '',
      featuredPathIndex: waveDef?.featuredPathIndex ?? 0,
      spirit: this.spirit,
      summonCost: this.getSummonCost(),
      targetedSummonCost: this.getTargetedSummonCost(),
      focusTokens: this.focusTokens,
      selectedForgeDoctrine: this.selectedForgeDoctrine,
      lives: this.lives,
      maxLives: this.maxLives,
      score: this.score,
      combo: this.combo,
      seedCode: this.seedCode,
      doctrines: this.getDoctrineCounts(),
      towerCount: this.towers.length,
      slotCount: this.slots.length,
      enemyCount: this.enemies.length,
      bossActive: Boolean(boss),
      bossName: boss ? this.bossDisplayName(boss.kind) : '',
      bossHpRatio: boss ? Math.max(0, boss.hp / boss.maxHp) : 0,
      bossShieldRatio: boss && boss.maxShield > 0 ? Math.max(0, boss.shield / boss.maxShield) : 0,
      bossChanneling: Boolean(boss?.bossChanneling),
      bossExposed: Boolean(boss && boss.exposedTimer > 0),
      defeatReason: this.defeatReason,
      heroDashReady:
        this.hero.dashCooldown <= 0
          ? 1
          : Math.max(0, 1 - this.hero.dashCooldown / Math.max(0.1, this.feel.dashCooldownMs / 1000)),
      heroBreakerReady:
        this.hero.breakerCooldown <= 0
          ? 1
          : Math.max(0, 1 - this.hero.breakerCooldown / this.hero.breakerMaxCooldown),
      perfectDodges: this.perfectDodges,
      shieldBreaks: this.shieldBreaks,
      merges: this.merges,
      elapsedMs: Math.round(this.elapsedMs),
      bannerText: this.bannerText,
      selectedSlotId: this.selectedSlotId,
      selectedTower: selTower
        ? {
            id: selTower.id,
            doctrine: selTower.doctrine,
            tier: selTower.tier,
            sellRefund: Math.floor(selTower.paidSpirit * 0.75),
          }
        : null,
    };
  }

  public doctrineColor(d: Doctrine): string {
    switch (d) {
      case 'frost':
        return '#22d3ee';
      case 'flame':
        return '#f97316';
      case 'thunder':
        return '#a855f7';
    }
  }

  public doctrineLabel(d: Doctrine): string {
    switch (d) {
      case 'frost':
        return '青霜';
      case 'flame':
        return '赤霄';
      case 'thunder':
        return '紫电';
    }
  }

  private pointToSegmentDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }
}

/** Genuine deterministic replay verifier: re-simulates EVERY tick (including mid-run rotations!) and validates ALL poster metrics! */
export function verifyReplayBySimulation(
  tape: ReplayTape,
  claimedDigest: ReplayDigest,
): { ok: boolean; reason?: string; simulatedScore?: number } {
  const struct = verifyReplayStructure(claimedDigest, tape);
  if (!struct.ok) return struct;

  const meta = createDefaultSave();
  meta.upgrades = { ...tape.upgrades };
  meta.stance = tape.stance;

  const sim = new JianchiEngine(meta, tape.initialOrientation);
  sim.feel = { ...tape.feel };
  sim.loadLevel(tape.levelId, tape.seedCode, true, tape.initialOrientation);

  let evIdx = 0;
  let curMx = 0;
  let curMy = 0;

  const applyInstantEvent = (ev: ReplayEventEntry): void => {
    if (ev.type === 'summon') {
      sim.summonTower(ev.doctrine, false);
    } else if (ev.type === 'slot_op') {
      sim.applySlotOperation(ev.srcId, ev.dstId, false);
    } else if (ev.type === 'sell') {
      sim.sellTower(ev.slotId, false);
    } else if (ev.type === 'orient') {
      sim.setOrientation(ev.orientation, false);
    } else if (ev.type === 'feel') {
      sim.updateFeel(ev.patch, false);
    }
  };

  for (let tick = 0; tick < tape.totalTicks; tick++) {
    let dashPressed = false;
    let breakerPressed = false;
    while (evIdx < tape.events.length && tape.events[evIdx].tick === tick) {
      const ev = tape.events[evIdx++];
      if (ev.type === 'move') {
        curMx = ev.mx;
        curMy = ev.my;
      } else if (ev.type === 'dash') {
        dashPressed = true;
      } else if (ev.type === 'breaker') {
        breakerPressed = true;
      } else {
        applyInstantEvent(ev);
      }
    }
    sim.stepFixedTick({ moveX: curMx, moveY: curMy, dashPressed, breakerPressed }, false);
    if (sim.phase !== 'playing') break;
  }

  // Drain ALL instant events recorded at tick === totalTicks (merge, summon, sell, orient, feel)!
  while (evIdx < tape.events.length && tape.events[evIdx].tick === tape.totalTicks) {
    applyInstantEvent(tape.events[evIdx++]);
  }

  const simWaves = sim.waveActive ? Math.max(0, sim.waveIndex - 1) : sim.waveIndex;
  const normPhase = (p: GamePhase): GamePhase => (p === 'paused' ? 'playing' : p);
  const exactMatch =
    normPhase(sim.phase) === normPhase(claimedDigest.phase) &&
    sim.lives === claimedDigest.lives &&
    sim.score === claimedDigest.score &&
    simWaves === claimedDigest.wavesCleared &&
    sim.merges === claimedDigest.merges &&
    sim.perfectDodges === claimedDigest.perfectDodges &&
    sim.shieldBreaks === claimedDigest.shieldBreaks;

  if (!exactMatch) {
    return { ok: false, reason: 'simulation_mismatch', simulatedScore: sim.score };
  }
  return { ok: true, simulatedScore: sim.score };
}
