import type { FeelConfig } from './feelConfig';
import type { BoardOrientation, Doctrine, GamePhase, MetaUpgrades, SwordStanceId } from './types';

export const RULE_VERSION = 'jianchi-v2.1';
export const FIXED_STEP_DT = 1 / 60;

export class SeededRNG {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0 || 0x9e3779b9;
  }

  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  int(min: number, maxInclusive: number): number {
    return Math.floor(this.range(min, maxInclusive + 1));
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)];
  }
}

export function seedStringToInt(seedCode: string): number {
  const clean = seedCode.trim().toUpperCase();
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) || 1337;
}

export function generateSeedCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'JC-';
  for (let i = 0; i < 6; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

export type ReplayEventEntry =
  | { tick: number; type: 'move'; mx: number; my: number }
  | { tick: number; type: 'dash' }
  | { tick: number; type: 'breaker' }
  | { tick: number; type: 'summon'; doctrine?: Doctrine; targeted?: boolean }
  | { tick: number; type: 'slot_op'; srcId: string; dstId: string }
  | { tick: number; type: 'sell'; slotId: string }
  | { tick: number; type: 'orient'; orientation: BoardOrientation }
  | { tick: number; type: 'feel'; patch: Partial<FeelConfig> };

export interface ReplayTape {
  ruleVersion: string;
  seedCode: string;
  levelId: string;
  initialOrientation: BoardOrientation;
  finalOrientation: BoardOrientation;
  upgrades: MetaUpgrades;
  stance: SwordStanceId;
  feel: FeelConfig;
  totalTicks: number;
  events: ReplayEventEntry[];
}

export interface ReplayDigest {
  ruleVersion: string;
  seedCode: string;
  levelId: string;
  orientation: BoardOrientation;
  phase: GamePhase;
  lives: number;
  durationMs: number;
  totalTicks: number;
  score: number;
  wavesCleared: number;
  perfectDodges: number;
  shieldBreaks: number;
  merges: number;
  eventCount: number;
  digestHash: string;
  /** True ONLY after an actual tick-by-tick deterministic re-simulation matches ALL stats */
  replayVerified: boolean;
}

export function computeReplayHash(payload: {
  ruleVersion: string;
  seedCode: string;
  levelId: string;
  initialOrientation: BoardOrientation;
  finalOrientation: BoardOrientation;
  phase: GamePhase;
  lives: number;
  totalTicks: number;
  score: number;
  wavesCleared: number;
  merges: number;
  perfectDodges: number;
  shieldBreaks: number;
  events: readonly ReplayEventEntry[];
}): string {
  let h = 2166136261;
  const feed = (s: string): void => {
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
  };
  feed(
    `${payload.ruleVersion}|${payload.seedCode}|${payload.levelId}|${payload.initialOrientation}->${payload.finalOrientation}|${payload.phase}|L${payload.lives}|T${payload.totalTicks}|S${payload.score}|W${payload.wavesCleared}|M${payload.merges}|D${payload.perfectDodges}|B${payload.shieldBreaks}`,
  );
  for (const ev of payload.events) {
    feed(`|${ev.tick}:${ev.type}:${JSON.stringify(ev)}`);
  }
  return (h >>> 0).toString(16).padStart(8, '0').toUpperCase();
}

export function verifyReplayStructure(
  digest: ReplayDigest,
  tape: ReplayTape,
): { ok: boolean; reason?: string } {
  if (digest.ruleVersion !== tape.ruleVersion || digest.seedCode !== tape.seedCode || digest.levelId !== tape.levelId) {
    return { ok: false, reason: 'metadata_mismatch' };
  }
  if (digest.totalTicks < 60 && digest.wavesCleared > 0) {
    return { ok: false, reason: 'duration_too_short' };
  }
  let lastTick = -1;
  for (const ev of tape.events) {
    if (ev.tick < lastTick || ev.tick > tape.totalTicks) {
      return { ok: false, reason: 'non_monotonic_tick' };
    }
    lastTick = ev.tick;
  }
  const recomputed = computeReplayHash({
    ruleVersion: tape.ruleVersion,
    seedCode: tape.seedCode,
    levelId: tape.levelId,
    initialOrientation: tape.initialOrientation,
    finalOrientation: tape.finalOrientation,
    phase: digest.phase,
    lives: digest.lives,
    totalTicks: tape.totalTicks,
    score: digest.score,
    wavesCleared: digest.wavesCleared,
    merges: digest.merges,
    perfectDodges: digest.perfectDodges,
    shieldBreaks: digest.shieldBreaks,
    events: tape.events,
  });
  if (recomputed !== digest.digestHash) {
    return { ok: false, reason: 'hash_mismatch' };
  }
  return { ok: true };
}
