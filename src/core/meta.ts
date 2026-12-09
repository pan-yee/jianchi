import type { StorageAdapter } from '../platform/storageAdapter';
import type { MetaSave, MetaUpgrades, SwordStanceId } from './types';

const STORAGE_KEY = 'jianchi_meta_save_v2';

export type FeatureKey = 'forge_upgrades' | 'chapter_2' | 'chapter_3' | 'seed_challenge' | 'stances';

export interface UpgradeDef {
  key: keyof MetaUpgrades;
  name: string;
  desc: string;
  maxLevel: number;
  costs: [number, number, number];
  effectLabels: [string, string, string];
}

export interface StanceDef {
  id: SwordStanceId;
  name: string;
  tag: string;
  desc: string;
}

export const STANCE_DEFS: StanceDef[] = [
  {
    id: 'frost_edge',
    name: '寒锋剑心',
    tag: '霜冻破防流',
    desc: '破招斩命中附加 2 层霜印，直接引爆冻结敌人的碎冰连爆',
  },
  {
    id: 'flame_trail',
    name: '烈阳剑心',
    tag: '踏火游击流',
    desc: '瞬步冲刺沿途留下一道 3 秒赤霄火径，持续灼烧并触发传薪连爆',
  },
  {
    id: 'thunder_forge',
    name: '疾雷剑心',
    tag: '合塔落雷流',
    desc: '每次合成升阶自动引动九霄落雷劈击最靠前敌人并使其眩晕 1 秒',
  },
];

// Total upgrade cost = 570 Jade vs campaign 1st-clear total 500 Jade => tight economy with zero overflow
export const UPGRADE_DEFS: UpgradeDef[] = [
  {
    key: 'swiftness',
    name: '流云身法',
    desc: '提升剑灵移速并缩短瞬步冲刺冷却',
    maxLevel: 3,
    costs: [40, 60, 90],
    effectLabels: ['移速+8% / 冲刺CD-8%', '移速+16% / 冲刺CD-16%', '移速+24% / 冲刺CD-24%'],
  },
  {
    key: 'forge',
    name: '青玉剑炉',
    desc: '增加开局灵石并赠送定系铸剑令',
    maxLevel: 3,
    costs: [40, 60, 90],
    effectLabels: ['开局灵石+20', '开局灵石+40 / 定系令+1', '开局灵石+65 / 定系令+2'],
  },
  {
    key: 'breaker',
    name: '破招锋芒',
    desc: '强化破招斩伤害、范围与破盾易伤',
    maxLevel: 3,
    costs: [40, 60, 90],
    effectLabels: ['破招伤害+25%', '破招伤害+55% / 扇面扩大', '破招伤害+90% / 易伤+20%'],
  },
];

export function createDefaultSave(): MetaSave {
  return {
    version: 2,
    jade: 0,
    totalJadeEarned: 0,
    unlockedChapter: 1,
    clearedLevels: [],
    upgrades: {
      swiftness: 0,
      forge: 0,
      breaker: 0,
    },
    stance: 'frost_edge',
    bestScores: {},
    analyticsOptOut: false,
    playerTitle: '剑池见习',
  };
}

export function isFeatureUnlocked(save: MetaSave, feature: FeatureKey): boolean {
  switch (feature) {
    case 'forge_upgrades':
    case 'stances':
    case 'seed_challenge':
      return save.clearedLevels.length >= 1 || save.totalJadeEarned >= 40;
    case 'chapter_2':
      return save.unlockedChapter >= 2;
    case 'chapter_3':
      return save.unlockedChapter >= 3;
  }
}

export function canBuyUpgrade(save: MetaSave, key: keyof MetaUpgrades): { ok: boolean; cost: number } {
  if (!isFeatureUnlocked(save, 'forge_upgrades')) {
    return { ok: false, cost: 0 };
  }
  const def = UPGRADE_DEFS.find((d) => d.key === key);
  if (!def) return { ok: false, cost: 0 };
  const lv = save.upgrades[key];
  if (lv >= def.maxLevel) return { ok: false, cost: 0 };
  const cost = def.costs[lv];
  return { ok: save.jade >= cost, cost };
}

export function buyUpgrade(save: MetaSave, key: keyof MetaUpgrades): boolean {
  const check = canBuyUpgrade(save, key);
  if (!check.ok) return false;
  save.jade -= check.cost;
  save.upgrades[key] += 1;
  return true;
}

export function selectStance(save: MetaSave, stance: SwordStanceId): boolean {
  if (!isFeatureUnlocked(save, 'stances')) return false;
  if (!STANCE_DEFS.some((s) => s.id === stance)) return false;
  save.stance = stance;
  return true;
}

export function computePlayerTitle(save: MetaSave): string {
  const totalLv = save.upgrades.swiftness + save.upgrades.forge + save.upgrades.breaker;
  if (save.clearedLevels.includes('four-gates') && totalLv >= 6) return '剑池宗师';
  if (save.clearedLevels.includes('four-gates')) return '镇池剑尊';
  if (save.clearedLevels.includes('twin-bridges')) return '双桥剑使';
  if (save.clearedLevels.includes('lotus-bridge')) return '青莲剑客';
  return '剑池见习';
}

export function loadMetaSave(storage: StorageAdapter): MetaSave {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<MetaSave>;
    const base = createDefaultSave();
    const stance = STANCE_DEFS.some((s) => s.id === parsed.stance) ? (parsed.stance as SwordStanceId) : 'frost_edge';
    const merged: MetaSave = {
      ...base,
      ...parsed,
      stance,
      upgrades: {
        swiftness: clampInt(parsed.upgrades?.swiftness ?? 0, 0, 3),
        forge: clampInt(parsed.upgrades?.forge ?? 0, 0, 3),
        breaker: clampInt(parsed.upgrades?.breaker ?? 0, 0, 3),
      },
      unlockedChapter: clampInt(parsed.unlockedChapter ?? 1, 1, 3),
      clearedLevels: Array.isArray(parsed.clearedLevels) ? parsed.clearedLevels.filter((x) => typeof x === 'string') : [],
      bestScores: parsed.bestScores && typeof parsed.bestScores === 'object' ? parsed.bestScores : {},
      jade: Math.max(0, Math.floor(Number(parsed.jade) || 0)),
      totalJadeEarned: Math.max(0, Math.floor(Number(parsed.totalJadeEarned) || 0)),
    };
    merged.playerTitle = computePlayerTitle(merged);
    return merged;
  } catch {
    return createDefaultSave();
  }
}

export function persistMetaSave(storage: StorageAdapter, save: MetaSave): void {
  try {
    save.playerTitle = computePlayerTitle(save);
    storage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors
  }
}

function clampInt(n: number, min: number, max: number): number {
  const v = Math.floor(Number(n) || 0);
  return Math.max(min, Math.min(max, v));
}
