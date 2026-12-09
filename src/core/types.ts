export type Doctrine = 'frost' | 'flame' | 'thunder';
export type BoardOrientation = 'landscape' | 'portrait';
export type SwordStanceId = 'frost_edge' | 'flame_trail' | 'thunder_forge';

export interface Vec2 {
  x: number;
  y: number;
}

export interface SpringScale {
  sx: number;
  sy: number;
  vx: number;
  vy: number;
}

export interface TowerSlot {
  id: string;
  x: number;
  y: number;
  towerId: string | null;
}

export interface Tower {
  id: string;
  slotId: string;
  doctrine: Doctrine;
  tier: 1 | 2 | 3 | 4;
  x: number;
  y: number;
  range: number;
  damage: number;
  fireInterval: number;
  cooldown: number;
  aimAngle: number;
  recoil: number;
  muzzleFlash: number;
  spring: SpringScale;
  /** Actual spirit paid by the player (0 for free starter towers — prevents sell arbitrage!) */
  paidSpirit: number;
  /** Displayed base value for reference */
  baseValue: number;
}

export type EnemyKind = 'fox' | 'shield' | 'wisp' | 'boss_ink' | 'boss_phoenix' | 'boss_dragon';

export interface TelegraphHazard {
  id: string;
  x: number;
  y: number;
  radius: number;
  elapsed: number;
  duration: number;
  ownerEnemyId: string;
  resolved: boolean;
  dodgedByHero: boolean;
}

export interface FlamePatch {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  dps: number;
}

export interface Enemy {
  id: string;
  kind: EnemyKind;
  pathIndex: number;
  waypointIndex: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  radius: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  speed: number;
  reward: number;
  lifeDamage: number;
  frostStacks: number;
  frozenTimer: number;
  burnTimer: number;
  burnDps: number;
  stunTimer: number;
  exposedTimer: number; // +65% damage taken after shield break!
  hitFlash: number;
  spring: SpringScale;
  isBoss: boolean;
  bossPhase: 1 | 2;
  bossSkillCooldown: number;
  bossChanneling: boolean;
  bossChannelTimer: number;
  bossChannelMax: number;
  progress: number;
  alive: boolean;
}

export interface Projectile {
  active: boolean;
  doctrine: Doctrine;
  tier: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetId: string;
  damage: number;
  speed: number;
  radius: number;
  splashRadius: number;
  chainLeft: number;
  life: number;
}

export interface HeroAfterimage {
  active: boolean;
  x: number;
  y: number;
  facing: number;
  alpha: number;
  color: string;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'spark' | 'ring' | 'petal' | 'shard' | 'smoke';
  rotation: number;
  vRot: number;
}

export interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

export interface LightningArc {
  active: boolean;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  life: number;
  maxLife: number;
  width: number;
}

export interface Shrine {
  id: string;
  x: number;
  y: number;
  radius: number;
  charge: number; // 0..1
  cooldown: number;
  maxCooldown: number;
  pulseTimer: number;
}

export type SlashOutcome = 'none' | 'whiff' | 'hit' | 'break';

export interface HeroState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  radius: number;
  spring: SpringScale;

  // Dash & Coyote / Buffer state
  dashing: boolean;
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirY: number;
  dashBufferTimer: number;
  coyoteHazardTimer: number;
  invulnTimer: number;

  // Breaker Slash active skill (true directional cone!)
  breakerCooldown: number;
  breakerMaxCooldown: number;
  breakerBufferTimer: number;
  slashAnimTimer: number;
  slashAnimMax: number;
  slashRecoveryTimer: number;
  slashAngle: number;
  slashRange: number;
  slashHalfAngle: number; // radians (half of cone angle)
  lastSlashOutcome: SlashOutcome;
  thunderCharged: boolean;

  // Visual sword orbit
  orbitAngle: number;
  slowMoTimer: number;
}

export interface DragState {
  active: boolean;
  sourceSlotId: string;
  towerId: string;
  screenX: number;
  screenY: number;
  worldX: number;
  worldY: number;
  hoveredSlotId: string | null;
  actionPreview: 'none' | 'move' | 'merge' | 'swap' | 'invalid';
  isTouch: boolean;
}

export interface DoctrineCount {
  frost: number;
  flame: number;
  thunder: number;
}

export interface WaveSpawnGroup {
  kind: EnemyKind;
  count: number;
  interval: number;
  pathIndex: number;
  startDelay: number;
}

export interface WaveDef {
  waveNumber: number;
  title: string;
  hint?: string;
  featuredPathIndex?: number;
  groups: WaveSpawnGroup[];
  clearBonus: number;
}

export interface BoardLayoutDef {
  worldWidth: number;
  worldHeight: number;
  pondCenter: Vec2;
  paths: Vec2[][];
  slots: { id: string; x: number; y: number }[];
  shrines: { id: string; x: number; y: number }[];
  heroSpawn: Vec2;
}

export interface LevelDef {
  id: string;
  chapter: number;
  name: string;
  subtitle: string;
  topologyLabel: string;
  strategyTip: string;
  landscape: BoardLayoutDef;
  portrait: BoardLayoutDef;
  startSpirit: number;
  startLives: number;
  jadeReward: number;
  waves: WaveDef[];
}

export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';

export type GameEvent =
  | { type: 'summon'; x: number; y: number; doctrine: Doctrine; tier: number; targeted: boolean }
  | { type: 'merge'; x: number; y: number; doctrine: Doctrine; tier: number }
  | { type: 'sell'; x: number; y: number; refund: number }
  | { type: 'dash'; x: number; y: number; perfectDodge: boolean }
  | { type: 'breaker'; x: number; y: number; outcome: SlashOutcome; hitCount: number }
  | { type: 'hit'; x: number; y: number; doctrine: Doctrine; heavy: boolean; shatter: boolean }
  | { type: 'enemy_kill'; x: number; y: number; isBoss: boolean }
  | { type: 'boss_warn'; title: string }
  | { type: 'boss_escaped'; bossName: string }
  | { type: 'life_lost'; remaining: number }
  | { type: 'shrine_trigger'; x: number; y: number; bonusSpirit: number }
  | { type: 'wave_start'; wave: number; totalWaves: number; title: string }
  | { type: 'wave_clear'; wave: number; bonus: number }
  | { type: 'victory'; jadeEarned: number }
  | { type: 'defeat'; reason: 'lives_depleted' | 'boss_escaped' };

export interface MetaUpgrades {
  swiftness: number; // 0..3
  forge: number; // 0..3
  breaker: number; // 0..3
}

export interface MetaSave {
  version: number;
  jade: number;
  totalJadeEarned: number;
  unlockedChapter: number; // 1..3
  clearedLevels: string[];
  upgrades: MetaUpgrades;
  stance: SwordStanceId;
  bestScores: Record<string, number>;
  analyticsOptOut: boolean;
  playerTitle: string;
}

export interface GameSnapshot {
  phase: GamePhase;
  orientation: BoardOrientation;
  levelId: string;
  levelName: string;
  chapter: number;
  wave: number;
  totalWaves: number;
  waveTitle: string;
  featuredPathIndex: number;
  spirit: number;
  summonCost: number;
  targetedSummonCost: number;
  focusTokens: number;
  selectedForgeDoctrine: Doctrine | null;
  lives: number;
  maxLives: number;
  score: number;
  combo: number;
  seedCode: string;
  doctrines: DoctrineCount;
  towerCount: number;
  slotCount: number;
  enemyCount: number;
  bossActive: boolean;
  bossName: string;
  bossHpRatio: number;
  bossShieldRatio: number;
  bossChanneling: boolean;
  bossExposed: boolean;
  defeatReason: 'none' | 'lives_depleted' | 'boss_escaped';
  heroDashReady: number; // 0..1
  heroBreakerReady: number; // 0..1
  perfectDodges: number;
  shieldBreaks: number;
  merges: number;
  elapsedMs: number;
  bannerText: string;
  selectedSlotId: string | null;
  selectedTower: {
    id: string;
    doctrine: Doctrine;
    tier: number;
    sellRefund: number;
  } | null;
}
