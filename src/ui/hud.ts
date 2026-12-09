import type { JianchiEngine } from '../core/engine';
import {
  DEFAULT_FEEL_CONFIG,
  FEEL_PARAM_SCHEMA,
  FEEL_PRESETS,
  type FeelConfig,
  type FeelPresetId,
} from '../core/feelConfig';
import { LEVELS } from '../core/levels';
import {
  buyUpgrade,
  canBuyUpgrade,
  isFeatureUnlocked,
  persistMetaSave,
  selectStance,
  STANCE_DEFS,
  UPGRADE_DEFS,
} from '../core/meta';
import type { ReplayDigest } from '../core/prng';
import type { Doctrine, GameSnapshot, MetaUpgrades, SwordStanceId } from '../core/types';
import type { StorageAdapter } from '../platform/storageAdapter';
import { shareWeChatBattleReport } from '../platform/wechatAdapter';
import { ICONS } from './icons';
import { generateBattlePosterDataUrl } from './poster';

export interface HudActions {
  onStartLevel: (levelId: string, seedCode?: string) => void;
  onSummon: () => void;
  onDash: () => void;
  onBreaker: () => void;
  onSellSelected: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onReturnTitle: () => void;
  isMuted: () => boolean;
}

export class HudController {
  private readonly root: HTMLElement;
  private readonly engine: JianchiEngine;
  private readonly storage: StorageAdapter;
  private readonly actions: HudActions;

  private selectedTitleLevelId = LEVELS[0].id;
  private customSeedInput = '';
  private showFeelLab = false;
  private activePreset: FeelPresetId | 'custom' = 'balanced';
  private showForgeModal = false;
  private posterDataUrl: string | null = null;
  private cachedResultDigest: ReplayDigest | null = null;
  private lastPhase = '';
  private lastRenderKey = '';
  private copyToast = '';

  constructor(root: HTMLElement, engine: JianchiEngine, storage: StorageAdapter, actions: HudActions) {
    this.root = root;
    this.engine = engine;
    this.storage = storage;
    this.actions = actions;
    this.root.addEventListener('click', this.onClick.bind(this));
    this.root.addEventListener('input', this.onInput.bind(this));
  }

  public toggleFeelLab(): void {
    this.showFeelLab = !this.showFeelLab;
    this.forceRender();
  }

  public forceRender(): void {
    this.lastRenderKey = '';
    this.sync(this.engine.getSnapshot());
  }

  public sync(snap: GameSnapshot): void {
    if (snap.phase !== this.lastPhase) {
      this.lastPhase = snap.phase;
      this.posterDataUrl = null;
      this.cachedResultDigest =
        snap.phase === 'victory' || snap.phase === 'defeat' ? this.engine.getReplayDigest(true) : null;
      if (snap.phase === 'title') {
        this.showFeelLab = false;
      }
      this.lastRenderKey = '';
    }

    const renderKey = [
      snap.phase,
      snap.orientation,
      this.selectedTitleLevelId,
      this.showFeelLab ? 1 : 0,
      this.showForgeModal ? 1 : 0,
      this.posterDataUrl ? 1 : 0,
      this.actions.isMuted() ? 1 : 0,
      this.activePreset,
      this.engine.debugTimeScale,
      this.copyToast,
      snap.bossActive ? 1 : 0,
      snap.bossChanneling ? 1 : 0,
      snap.bossExposed ? 1 : 0,
      snap.selectedForgeDoctrine ?? 'rand',
      snap.focusTokens,
      snap.selectedTower ? `${snap.selectedTower.id}:${snap.selectedTower.tier}:${snap.selectedTower.sellRefund}` : '',
      snap.bannerText,
      this.engine.meta.jade,
      this.engine.meta.stance,
      this.engine.meta.unlockedChapter,
    ].join('|');

    if (renderKey !== this.lastRenderKey) {
      this.lastRenderKey = renderKey;
      this.renderFull(snap);
    }

    if (snap.phase === 'playing') {
      this.patchLiveNumbers(snap);
    }
  }

  private renderFull(snap: GameSnapshot): void {
    if (snap.phase === 'title') {
      this.root.innerHTML = this.renderTitleScreen();
      return;
    }

    const parts: string[] = [];
    parts.push(this.renderTopHud(snap));

    if (snap.bossActive) {
      parts.push(`
        <div class="boss-bar" data-testid="boss-bar">
          <div class="boss-bar-head">
            <span>${snap.bossName}</span>
            <span class="${snap.bossChanneling || snap.bossExposed ? 'warn' : ''}">
              ${
                snap.bossChanneling
                  ? '举盾蓄力中 · 面向妖王按破招斩！'
                  : snap.bossExposed
                    ? '破防易伤 +65% · 全力输出！'
                    : '妖王压境 · 破池必败'
              }
            </span>
          </div>
          <div class="boss-track">
            <div class="boss-fill-hp" id="hud-boss-hp" style="width:${Math.round(snap.bossHpRatio * 100)}%"></div>
            <div class="boss-fill-shield" id="hud-boss-sh" style="width:${Math.round(snap.bossShieldRatio * 100)}%"></div>
          </div>
        </div>
      `);
    } else if (snap.bannerText) {
      parts.push(`<div class="wave-banner" data-testid="wave-banner">${snap.bannerText}</div>`);
    }

    if (snap.phase === 'playing' && snap.selectedTower) {
      const docName = this.engine.doctrineLabel(snap.selectedTower.doctrine);
      parts.push(`
        <div class="tower-contextual" data-testid="tower-inspector">
          <span>${docName} · ${snap.selectedTower.tier}阶灵塔</span>
          <button class="sell-btn" data-action="sell-selected" type="button">
            ${ICONS.trash} ${snap.selectedTower.sellRefund > 0 ? `拆解 +${snap.selectedTower.sellRefund}` : '拆解'}
          </button>
        </div>
      `);
    }

    if (snap.phase === 'playing') {
      parts.push(this.renderBottomControls(snap));
    }

    if (this.showFeelLab && (snap.phase === 'playing' || snap.phase === 'paused')) {
      parts.push(this.renderFeelLab());
    }

    if (snap.phase === 'paused') {
      parts.push(this.renderPauseModal(snap));
    } else if (snap.phase === 'victory' || snap.phase === 'defeat') {
      parts.push(this.renderResultModal(snap));
    }

    if (this.showForgeModal) {
      parts.push(this.renderForgeModal());
    }

    this.root.innerHTML = parts.join('');
  }

  private patchLiveNumbers(snap: GameSnapshot): void {
    const setText = (id: string, text: string): void => {
      const el = document.getElementById(id);
      if (el && el.textContent !== text) el.textContent = text;
    };

    const activeCost = snap.selectedForgeDoctrine ? snap.targetedSummonCost : snap.summonCost;
    setText('hud-wave', `${snap.wave}/${snap.totalWaves}`);
    setText('hud-lives', `${snap.lives}`);
    setText('hud-spirit', `${snap.spirit}`);
    setText('hud-summon-cost', `${activeCost}`);
    setText('hud-doc-frost', `${snap.doctrines.frost}`);
    setText('hud-doc-flame', `${snap.doctrines.flame}`);
    setText('hud-doc-thunder', `${snap.doctrines.thunder}`);

    const summonBtn = document.getElementById('btn-summon') as HTMLButtonElement | null;
    if (summonBtn) {
      summonBtn.disabled = snap.spirit < activeCost || snap.towerCount >= snap.slotCount;
    }

    const dashCd = document.getElementById('cd-dash');
    if (dashCd) dashCd.style.transform = `scaleY(${Math.max(0, 1 - snap.heroDashReady).toFixed(3)})`;
    const breakerCd = document.getElementById('cd-breaker');
    if (breakerCd) breakerCd.style.transform = `scaleY(${Math.max(0, 1 - snap.heroBreakerReady).toFixed(3)})`;

    const bossHp = document.getElementById('hud-boss-hp');
    if (bossHp) bossHp.style.width = `${Math.round(snap.bossHpRatio * 100)}%`;
    const bossSh = document.getElementById('hud-boss-sh');
    if (bossSh) bossSh.style.width = `${Math.round(snap.bossShieldRatio * 100)}%`;
  }

  private renderTitleScreen(): string {
    const save = this.engine.meta;
    const forgeUnlocked = isFeatureUnlocked(save, 'forge_upgrades');
    const seedUnlocked = isFeatureUnlocked(save, 'seed_challenge');
    const selectedLevel = LEVELS.find((l) => l.id === this.selectedTitleLevelId) ?? LEVELS[0];
    const activeStance = STANCE_DEFS.find((s) => s.id === save.stance) ?? STANCE_DEFS[0];

    const chaptersHtml = LEVELS.map((lv) => {
      const unlocked =
        lv.chapter === 1 ||
        (lv.chapter === 2 && isFeatureUnlocked(save, 'chapter_2')) ||
        (lv.chapter === 3 && isFeatureUnlocked(save, 'chapter_3'));
      const selected = lv.id === this.selectedTitleLevelId;
      return `
        <button
          type="button"
          class="chapter-btn ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked'}"
          data-action="select-level"
          data-level-id="${lv.id}"
          ${unlocked ? '' : 'disabled'}
        >
          <div>${unlocked ? `第${lv.chapter}章` : `${ICONS.lock} 锁定`}</div>
          <div>${lv.name}</div>
          <span>${lv.topologyLabel}</span>
        </button>
      `;
    }).join('');

    return `
      <div class="title-screen" data-testid="title-screen">
        <div class="title-card">
          <div class="title-kicker">江南青玉 · 休闲合成动作塔防</div>
          <h1>剑池灵阵</h1>
          <p class="title-sub">${save.playerTitle} · 玄玉 ${save.jade} · ${activeStance.name}</p>

          <div class="chapter-row">${chaptersHtml}</div>

          <button type="button" class="primary-cta" data-action="start-game" data-testid="btn-start">
            开始镇守 · ${selectedLevel.name}
          </button>

          <div class="secondary-row">
            ${
              forgeUnlocked
                ? `<button type="button" class="ghost-btn" data-action="open-forge">${ICONS.forge} 剑池淬炼与心法 (${save.jade})</button>`
                : ''
            }
            ${
              seedUnlocked
                ? `<input class="seed-input" data-field="custom-seed" placeholder="试炼种子(选填)" value="${this.customSeedInput}" maxlength="12" />`
                : ''
            }
          </div>

          <div class="tip-strip">
            <strong>破阵要诀：</strong>${selectedLevel.strategyTip}<br/>
            PC：WASD走位 · 空格瞬步 · J/右键扇面破招 · 拖拽合塔 · F2手感实验室<br/>
            手机：竖屏专属纵深战场 · 空地摇杆/双击瞬步 · 拖拽自动防遮挡偏移
          </div>
        </div>
        ${this.showForgeModal ? this.renderForgeModal() : ''}
      </div>
    `;
  }

  private renderTopHud(snap: GameSnapshot): string {
    const fActive = snap.doctrines.frost >= 2 ? 'active-frost' : '';
    const mActive = snap.doctrines.flame >= 2 ? 'active-flame' : '';
    const tActive = snap.doctrines.thunder >= 2 ? 'active-thunder' : '';

    return `
      <div class="hud-top" data-testid="hud-top">
        <div class="hud-pill">
          <span class="hud-stat wave">${snap.levelName} <strong id="hud-wave">${snap.wave}/${snap.totalWaves}</strong></span>
          <span class="hud-stat lives">${ICONS.heart}<strong id="hud-lives">${snap.lives}</strong></span>
          <span class="hud-stat spirit">${ICONS.spirit}<strong id="hud-spirit">${snap.spirit}</strong></span>
          <span class="doctrine-badges" title="同流派2/4座激活质变羁绊">
            <span class="doc-badge ${fActive}">${ICONS.frost}<span id="hud-doc-frost">${snap.doctrines.frost}</span></span>
            <span class="doc-badge ${mActive}">${ICONS.flame}<span id="hud-doc-flame">${snap.doctrines.flame}</span></span>
            <span class="doc-badge ${tActive}">${ICONS.thunder}<span id="hud-doc-thunder">${snap.doctrines.thunder}</span></span>
          </span>
        </div>

        <div style="display:flex;gap:6px;">
          <button type="button" class="icon-btn ${this.showFeelLab ? 'active' : ''}" data-action="toggle-feellab" title="手感调试面板 (F2)" aria-label="手感调试面板">
            ${ICONS.sliders}
          </button>
          <button type="button" class="icon-btn" data-action="toggle-mute" title="音效开关" aria-label="音效开关">
            ${this.actions.isMuted() ? ICONS.soundOff : ICONS.soundOn}
          </button>
          <button type="button" class="icon-btn" data-action="toggle-pause" title="暂停" aria-label="暂停">
            ${snap.phase === 'paused' ? ICONS.play : ICONS.pause}
          </button>
        </div>
      </div>
    `;
  }

  private renderBottomControls(snap: GameSnapshot): string {
    const activeCost = snap.selectedForgeDoctrine ? snap.targetedSummonCost : snap.summonCost;
    const summonLabel = snap.selectedForgeDoctrine
      ? `定铸${this.engine.doctrineLabel(snap.selectedForgeDoctrine)}`
      : '铸剑';

    const docChip = (doc: Doctrine, label: string, icon: string): string => {
      const sel = snap.selectedForgeDoctrine === doc ? `selected-${doc}` : '';
      return `
        <button type="button" class="forge-chip ${sel}" data-action="toggle-forge-doc" data-doc="${doc}" title="切换定系铸剑 (${snap.focusTokens > 0 ? '消耗1定系令免加价' : '+15灵石'})">
          ${icon}<span>${label}</span>
        </button>
      `;
    };

    return `
      <div class="hud-bottom-wrap" data-testid="hud-bottom">
        <div class="forge-doctrine-strip" data-testid="forge-strip">
          <span class="token-badge">定系令 ${snap.focusTokens}</span>
          ${docChip('frost', '霜', ICONS.frost)}
          ${docChip('flame', '炎', ICONS.flame)}
          ${docChip('thunder', '雷', ICONS.thunder)}
        </div>

        <div class="hud-bottom">
          <button
            type="button"
            id="btn-summon"
            class="action-btn summon"
            data-action="summon"
            data-testid="btn-summon"
            ${snap.spirit < activeCost || snap.towerCount >= snap.slotCount ? 'disabled' : ''}
          >
            ${ICONS.sword}
            <span>${summonLabel} <span class="sub" id="hud-summon-cost">${activeCost}</span></span>
          </button>

          <button type="button" class="action-btn dash" data-action="dash" data-testid="btn-dash">
            <div class="cd-overlay" id="cd-dash" style="transform:scaleY(${Math.max(0, 1 - snap.heroDashReady).toFixed(3)})"></div>
            ${ICONS.dash}
            <span>瞬步</span>
          </button>

          <button
            type="button"
            class="action-btn breaker ${snap.bossChanneling ? 'urgent' : ''}"
            data-action="breaker"
            data-testid="btn-breaker"
          >
            <div class="cd-overlay" id="cd-breaker" style="transform:scaleY(${Math.max(0, 1 - snap.heroBreakerReady).toFixed(3)})"></div>
            ${ICONS.breaker}
            <span>${snap.bossChanneling ? '破招!' : '破招斩'}</span>
          </button>
        </div>
      </div>
    `;
  }

  private renderFeelLab(): string {
    const presetsHtml = (Object.keys(FEEL_PRESETS) as FeelPresetId[])
      .map(
        (id) => `
        <button type="button" class="preset-btn ${this.activePreset === id ? 'active' : ''}" data-action="feel-preset" data-preset="${id}">
          ${FEEL_PRESETS[id].label}
        </button>
      `,
      )
      .join('');

    const slidersHtml = FEEL_PARAM_SCHEMA.map((meta) => {
      const val = this.engine.feel[meta.key];
      const displayVal = meta.unit === '%' ? `${Math.round(val * 100)}%` : `${Number(val.toFixed(2))}${meta.unit}`;
      return `
        <div class="feel-row">
          <div class="feel-row-top">
            <span>${meta.label}</span>
            <span id="feel-val-${meta.key}">${displayVal}</span>
          </div>
          <input
            type="range"
            data-feel-key="${meta.key}"
            min="${meta.min}"
            max="${meta.max}"
            step="${meta.step}"
            value="${val}"
          />
        </div>
      `;
    }).join('');

    return `
      <div class="feellab-drawer" data-testid="feellab-drawer">
        <div class="feellab-head">
          <h3>FeelLab · 手感实时调参面板</h3>
          <button type="button" class="ghost-btn" style="min-height:28px;padding:0 10px;font-size:11px;" data-action="toggle-feellab">收起</button>
        </div>
        <div class="preset-row">${presetsHtml}</div>
        <div class="preset-row">
          <button type="button" class="preset-btn ${this.engine.debugTimeScale < 1 ? 'active' : ''}" data-action="toggle-slowmo">
            ${this.engine.debugTimeScale < 1 ? '慢放对比中 (0.35x)' : '开启 0.35x 慢放对比'}
          </button>
        </div>
        ${slidersHtml}
        <div style="display:flex;gap:6px;margin-top:8px;">
          <button type="button" class="ghost-btn" style="flex:1;justify-content:center;min-height:34px;font-size:12px;" data-action="feel-reset">恢复默认</button>
          <button type="button" class="ghost-btn" style="flex:1;justify-content:center;min-height:34px;font-size:12px;" data-action="feel-copy">${this.copyToast || '复制 JSON'}</button>
        </div>
      </div>
    `;
  }

  private renderPauseModal(snap: GameSnapshot): string {
    return `
      <div class="overlay-backdrop" data-testid="pause-modal">
        <div class="modal-card">
          <h2>战局已暂停</h2>
          <p class="modal-sub">第 ${snap.chapter} 章 · ${snap.levelName} · 种子 ${snap.seedCode}</p>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <button type="button" class="primary-cta" data-action="toggle-pause">继续镇守</button>
            <button type="button" class="ghost-btn" style="justify-content:center;" data-action="restart-level">重开本关</button>
            <button type="button" class="ghost-btn" style="justify-content:center;" data-action="return-title">返回剑池首页</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderResultModal(snap: GameSnapshot): string {
    const victory = snap.phase === 'victory';
    const digest = this.cachedResultDigest ?? this.engine.getReplayDigest(false);
    const hasNextChapter = victory && snap.chapter < LEVELS.length;
    const forgeUnlocked = isFeatureUnlocked(this.engine.meta, 'forge_upgrades');
    const defeatTitle =
      snap.defeatReason === 'boss_escaped' ? '妖王破池 · 镇守失败' : '灵池失守 · 蓄势再战';
    const verifyBadge = digest.replayVerified
      ? `重演已核验 #${digest.digestHash}`
      : `战报校验码 #${digest.digestHash}`;

    const hasPoster = Boolean(this.posterDataUrl);
    return `
      <div class="overlay-backdrop" data-testid="result-modal">
        <div class="modal-card ${hasPoster ? 'modal-wide' : ''}">
          <div class="result-body ${hasPoster ? 'has-poster' : ''}">
            <div class="result-main">
              <h2>${victory ? '镇守大捷 · 剑池澄明' : defeatTitle}</h2>
              <p class="modal-sub">
                第 ${snap.chapter} 章 · ${snap.levelName} · 种子 ${digest.seedCode} · ${verifyBadge}
              </p>

              <div class="stat-grid">
                <div class="stat-box"><div class="val">${digest.score}</div><div class="lbl">镇守评分</div></div>
                <div class="stat-box"><div class="val">${digest.merges}</div><div class="lbl">合成升阶</div></div>
                <div class="stat-box"><div class="val">${digest.perfectDodges}</div><div class="lbl">极限闪避</div></div>
                <div class="stat-box"><div class="val">${digest.shieldBreaks}</div><div class="lbl">破招碎盾</div></div>
              </div>

              <div style="display:flex;flex-direction:column;gap:8px;">
                ${
                  hasNextChapter
                    ? `<button type="button" class="primary-cta" data-action="next-chapter">前往第 ${snap.chapter + 1} 章</button>`
                    : `<button type="button" class="primary-cta" data-action="restart-level">同种再战</button>`
                }
                <div class="secondary-row" style="margin-top:2px;">
                  <button type="button" class="ghost-btn" data-action="make-poster">${ICONS.share} ${hasPoster ? '保存/分享战报' : '生成战报海报'}</button>
                  ${
                    forgeUnlocked
                      ? `<button type="button" class="ghost-btn" data-action="open-forge">${ICONS.forge} 淬炼与心法 (${this.engine.meta.jade})</button>`
                      : ''
                  }
                  <button type="button" class="ghost-btn" data-action="return-title">返回首页</button>
                </div>
              </div>
            </div>

            ${
              hasPoster
                ? `<div class="result-poster-col"><img class="poster-preview" src="${this.posterDataUrl}" alt="剑池战报海报" /></div>`
                : ''
            }
          </div>
        </div>
      </div>
    `;
  }

  private renderForgeModal(): string {
    const save = this.engine.meta;
    const rows = UPGRADE_DEFS.map((u) => {
      const lv = save.upgrades[u.key];
      const check = canBuyUpgrade(save, u.key);
      const maxed = lv >= u.maxLevel;
      return `
        <div class="upgrade-item">
          <div class="upgrade-info">
            <h4>${u.name} (Lv.${lv}/${u.maxLevel})</h4>
            <p>${maxed ? u.effectLabels[u.maxLevel - 1] : u.effectLabels[lv]}</p>
          </div>
          <button
            type="button"
            class="buy-btn"
            data-action="buy-upgrade"
            data-upgrade-key="${u.key}"
            ${check.ok ? '' : 'disabled'}
          >
            ${maxed ? '已满阶' : `${check.cost} 玄玉`}
          </button>
        </div>
      `;
    }).join('');

    const stanceRows = STANCE_DEFS.map((st) => {
      const active = save.stance === st.id;
      return `
        <button
          type="button"
          class="stance-btn ${active ? 'active' : ''}"
          data-action="select-stance"
          data-stance-id="${st.id}"
        >
          <div class="stance-top"><strong>${st.name}</strong><span>${st.tag}</span></div>
          <div class="stance-desc">${st.desc}</div>
        </button>
      `;
    }).join('');

    return `
      <div class="overlay-backdrop" data-testid="forge-modal">
        <div class="modal-card">
          <h2>剑池淬炼 · 心法构筑</h2>
          <p class="modal-sub">当前玄玉：<strong>${save.jade}</strong> · 称号：${save.playerTitle}</p>
          <div class="stance-list">${stanceRows}</div>
          ${rows}
          <button type="button" class="primary-cta" style="margin-top:8px;" data-action="close-forge">完成整备</button>
        </div>
      </div>
    `;
  }

  private onInput(e: Event): void {
    const target = e.target as HTMLInputElement | null;
    if (!target) return;

    const feelKey = target.dataset.feelKey as keyof FeelConfig | undefined;
    if (feelKey) {
      const val = parseFloat(target.value);
      this.engine.updateFeel({ [feelKey]: val });
      this.activePreset = 'custom';
      const meta = FEEL_PARAM_SCHEMA.find((m) => m.key === feelKey);
      const labelEl = document.getElementById(`feel-val-${feelKey}`);
      if (labelEl && meta) {
        labelEl.textContent = meta.unit === '%' ? `${Math.round(val * 100)}%` : `${Number(val.toFixed(2))}${meta.unit}`;
      }
      return;
    }

    if (target.dataset.field === 'custom-seed') {
      this.customSeedInput = target.value.toUpperCase();
    }
  }

  private onClick(e: Event): void {
    const btn = (e.target as HTMLElement | null)?.closest('[data-action]') as HTMLElement | null;
    if (!btn) return;
    const action = btn.dataset.action;

    switch (action) {
      case 'select-level': {
        const id = btn.dataset.levelId;
        if (id) {
          this.selectedTitleLevelId = id;
          this.forceRender();
        }
        break;
      }
      case 'start-game':
        this.actions.onStartLevel(this.selectedTitleLevelId, this.customSeedInput || undefined);
        break;
      case 'restart-level':
        this.actions.onStartLevel(this.engine.level.id, this.engine.seedCode);
        break;
      case 'next-chapter': {
        const next = LEVELS.find((l) => l.chapter === this.engine.level.chapter + 1);
        if (next) {
          this.selectedTitleLevelId = next.id;
          this.actions.onStartLevel(next.id);
        }
        break;
      }
      case 'toggle-forge-doc': {
        const doc = btn.dataset.doc as Doctrine | undefined;
        if (doc) {
          this.engine.setForgeDoctrine(doc);
          this.forceRender();
        }
        break;
      }
      case 'summon':
        this.actions.onSummon();
        break;
      case 'dash':
        this.actions.onDash();
        break;
      case 'breaker':
        this.actions.onBreaker();
        break;
      case 'sell-selected':
        this.actions.onSellSelected();
        break;
      case 'toggle-pause':
        this.actions.onTogglePause();
        break;
      case 'toggle-mute':
        this.actions.onToggleMute();
        this.forceRender();
        break;
      case 'toggle-feellab':
        this.toggleFeelLab();
        break;
      case 'feel-preset': {
        const presetId = btn.dataset.preset as FeelPresetId | undefined;
        if (presetId && FEEL_PRESETS[presetId]) {
          this.engine.updateFeel({ ...FEEL_PRESETS[presetId].config });
          this.activePreset = presetId;
          this.forceRender();
        }
        break;
      }
      case 'toggle-slowmo':
        this.engine.debugTimeScale = this.engine.debugTimeScale < 1 ? 1.0 : 0.35;
        this.forceRender();
        break;
      case 'feel-reset':
        this.engine.updateFeel({ ...DEFAULT_FEEL_CONFIG });
        this.engine.debugTimeScale = 1.0;
        this.activePreset = 'balanced';
        this.forceRender();
        break;
      case 'feel-copy':
        try {
          void navigator.clipboard?.writeText(JSON.stringify(this.engine.feel, null, 2));
          this.copyToast = '已复制配置';
          this.forceRender();
          window.setTimeout(() => {
            this.copyToast = '';
            this.forceRender();
          }, 1600);
        } catch {
          // ignore
        }
        break;
      case 'open-forge':
        if (isFeatureUnlocked(this.engine.meta, 'forge_upgrades')) {
          this.showForgeModal = true;
          this.forceRender();
        }
        break;
      case 'close-forge':
        this.showForgeModal = false;
        this.forceRender();
        break;
      case 'buy-upgrade': {
        const key = btn.dataset.upgradeKey as keyof MetaUpgrades | undefined;
        if (key && buyUpgrade(this.engine.meta, key)) {
          persistMetaSave(this.storage, this.engine.meta);
          this.forceRender();
        }
        break;
      }
      case 'select-stance': {
        const stanceId = btn.dataset.stanceId as SwordStanceId | undefined;
        if (stanceId && selectStance(this.engine.meta, stanceId)) {
          persistMetaSave(this.storage, this.engine.meta);
          this.forceRender();
        }
        break;
      }
      case 'make-poster': {
        const digest = this.cachedResultDigest ?? this.engine.getReplayDigest(true);
        if (this.posterDataUrl) {
          const sharedWx = shareWeChatBattleReport({
            title: `我在《剑池灵阵》斩获 ${digest.score} 分，来破我的试炼种子 ${digest.seedCode}！`,
            seedCode: digest.seedCode,
            imageUrl: this.posterDataUrl,
          });
          if (!sharedWx) {
            const a = document.createElement('a');
            a.href = this.posterDataUrl;
            a.download = `jianchi-${digest.seedCode}.png`;
            a.click();
          }
        } else {
          this.posterDataUrl = generateBattlePosterDataUrl({
            levelName: this.engine.level.name,
            chapter: this.engine.level.chapter,
            victory: this.engine.phase === 'victory',
            digest,
            doctrines: this.engine.getDoctrineCounts(),
            meta: this.engine.meta,
          });
          this.forceRender();
        }
        break;
      }
      case 'return-title':
        this.showForgeModal = false;
        this.actions.onReturnTitle();
        break;
      default:
        break;
    }
  }
}
