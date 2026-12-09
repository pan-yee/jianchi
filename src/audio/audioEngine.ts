import type { GameEvent } from '../core/types';
import { isWeChatMiniGame, type WeChatInnerAudio } from '../platform/wechatAdapter';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private bgmEl: HTMLAudioElement | null = null;
  private wxBgm: WeChatInnerAudio | null = null;
  private bgmBaseVolume = 0.28;
  private muted = false;
  private unlocked = false;
  private activeVoices = 0;
  private readonly maxVoices = 8;
  private lastPlayedAt: Record<string, number> = {};
  private duckTimeout: number | null = null;

  public unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;

    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -16;
        this.compressor.knee.value = 18;
        this.compressor.ratio.value = 6;
        this.compressor.attack.value = 0.004;
        this.compressor.release.value = 0.14;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.74;
        this.compressor.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);

        if (this.ctx.state === 'suspended') {
          void this.ctx.resume();
        }
      }
    } catch {
      // Headless or restricted environment
    }

    if (isWeChatMiniGame() && window.wx?.createInnerAudioContext) {
      try {
        const inner = window.wx.createInnerAudioContext();
        inner.src = 'assets/bgm-jianchi.mp3';
        inner.loop = true;
        inner.volume = this.muted ? 0 : this.bgmBaseVolume;
        if (!this.muted) inner.play();
        this.wxBgm = inner;
        return;
      } catch {
        // Fallback to HTMLAudioElement
      }
    }

    try {
      const bgm = new Audio('./assets/bgm-jianchi.mp3');
      bgm.loop = true;
      bgm.volume = this.muted ? 0 : this.bgmBaseVolume;
      this.bgmEl = bgm;
      void bgm.play().catch(() => {});
    } catch {
      // Ignore if Audio unavailable
    }
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.74, this.ctx.currentTime, 0.03);
    }
    if (this.wxBgm) {
      this.wxBgm.volume = mute ? 0 : this.bgmBaseVolume;
      if (mute) this.wxBgm.pause();
      else this.wxBgm.play();
    }
    if (this.bgmEl) {
      this.bgmEl.volume = mute ? 0 : this.bgmBaseVolume;
      if (mute) this.bgmEl.pause();
      else if (this.unlocked) void this.bgmEl.play().catch(() => {});
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public suspend(): void {
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend();
    }
    if (this.wxBgm) this.wxBgm.pause();
    if (this.bgmEl && !this.bgmEl.paused) this.bgmEl.pause();
  }

  public resume(): void {
    if (this.muted) return;
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (this.wxBgm) this.wxBgm.play();
    if (this.bgmEl && this.unlocked && this.bgmEl.paused) {
      void this.bgmEl.play().catch(() => {});
    }
  }

  public handleEvent(ev: GameEvent): void {
    if (this.muted || !this.ctx || !this.compressor) return;

    switch (ev.type) {
      case 'summon':
        this.playChime(ev.targeted ? 587.33 : 523.25, ev.targeted ? 783.99 : 659.25, 0.14, 'triangle', 0.18, 'summon', 60);
        break;
      case 'merge':
        this.duckBgm(0.42, 520);
        this.playChime(587.33 + ev.tier * 70, 880 + ev.tier * 100, 0.26, 'triangle', 0.27, 'merge', 80);
        break;
      case 'sell':
        this.playChime(440, 330, 0.12, 'sine', 0.14, 'sell', 80);
        break;
      case 'dash':
        if (ev.perfectDodge) {
          this.duckBgm(0.38, 440);
          this.playChime(784, 1174.66, 0.24, 'sine', 0.25, 'pdodge', 80);
        } else {
          this.playSweep(340, 740, 0.1, 'sine', 0.14, 'dash', 70);
        }
        break;
      case 'breaker':
        // Three unmistakable auditory signatures: Whiff / Hit / Shield Break!
        if (ev.outcome === 'break') {
          this.duckBgm(0.28, 720);
          this.playSweep(180, 72, 0.18, 'sawtooth', 0.22, 'break_sub', 80);
          this.playChord([523.25, 659.25, 1046.5, 1318.5], 0.4, 'triangle', 0.3, 'break_chord', 90);
        } else if (ev.outcome === 'hit') {
          this.playSweep(640, 260, 0.12, 'triangle', 0.18, 'slash_hit', 70);
          this.playChime(880, 1046.5, 0.1, 'sine', 0.12, 'slash_ring', 70);
        } else {
          // Whiff: airy sword wind whoosh
          this.playSweep(420, 175, 0.11, 'sine', 0.1, 'slash_whiff', 70);
        }
        break;
      case 'hit':
        if (ev.shatter) {
          this.playChime(1046.5, 1568, 0.2, 'triangle', 0.22, 'shatter', 70);
        } else {
          const baseFreq = ev.doctrine === 'frost' ? 680 : ev.doctrine === 'flame' ? 280 : 860;
          this.playSweep(baseFreq, baseFreq * 0.72, 0.055, 'triangle', ev.heavy ? 0.14 : 0.07, 'hit', 50);
        }
        break;
      case 'enemy_kill':
        if (ev.isBoss) {
          this.duckBgm(0.25, 950);
          this.playChord([392, 523.25, 659.25, 784], 0.56, 'triangle', 0.3, 'bosskill', 200);
        } else {
          this.playSweep(420, 620, 0.08, 'sine', 0.09, 'kill', 55);
        }
        break;
      case 'boss_warn':
        this.duckBgm(0.35, 750);
        this.playSweep(210, 125, 0.42, 'sawtooth', 0.22, 'warn', 300);
        break;
      case 'shrine_trigger':
        this.playChord([523.25, 783.99, 1046.5], 0.3, 'sine', 0.2, 'shrine', 150);
        break;
      case 'life_lost':
      case 'boss_escaped':
        this.playSweep(260, 110, 0.32, 'sawtooth', 0.24, 'hurt', 140);
        break;
      case 'victory':
        this.playChord([523.25, 659.25, 783.99, 1046.5], 0.65, 'triangle', 0.26, 'victory', 300);
        break;
      case 'defeat':
        this.playSweep(330, 145, 0.52, 'triangle', 0.24, 'defeat', 300);
        break;
      default:
        break;
    }
  }

  private duckBgm(factor: number, durationMs: number): void {
    if (this.muted) return;
    if (this.wxBgm) this.wxBgm.volume = this.bgmBaseVolume * factor;
    if (this.bgmEl) this.bgmEl.volume = this.bgmBaseVolume * factor;
    if (this.duckTimeout !== null) window.clearTimeout(this.duckTimeout);
    this.duckTimeout = window.setTimeout(() => {
      if (!this.muted) {
        if (this.wxBgm) this.wxBgm.volume = this.bgmBaseVolume;
        if (this.bgmEl) this.bgmEl.volume = this.bgmBaseVolume;
      }
      this.duckTimeout = null;
    }, durationMs);
  }

  private canPlay(key: string, throttleMs: number): boolean {
    if (!this.ctx || !this.compressor) return false;
    if (this.activeVoices >= this.maxVoices) return false;
    const now = performance.now();
    if (now - (this.lastPlayedAt[key] ?? 0) < throttleMs) return false;
    this.lastPlayedAt[key] = now;
    return true;
  }

  private playSweep(
    f0: number,
    f1: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    key: string,
    throttleMs: number,
  ): void {
    if (!this.canPlay(key, throttleMs) || !this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1), now + dur);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(gain);
    gain.connect(this.compressor);
    this.activeVoices += 1;
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private playChime(
    f0: number,
    f1: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    key: string,
    throttleMs: number,
  ): void {
    if (!this.canPlay(key, throttleMs)) return;
    this.playSweep(f0, f0 * 1.01, dur * 0.65, type, vol, `${key}_a`, 0);
    window.setTimeout(() => {
      this.playSweep(f1, f1 * 1.01, dur, type, vol * 0.85, `${key}_b`, 0);
    }, 45);
  }

  private playChord(
    freqs: number[],
    dur: number,
    type: OscillatorType,
    vol: number,
    key: string,
    throttleMs: number,
  ): void {
    if (!this.canPlay(key, throttleMs)) return;
    for (let i = 0; i < freqs.length; i++) {
      this.playSweep(freqs[i], freqs[i], dur, type, vol / freqs.length, `${key}_${i}`, 0);
    }
  }
}
