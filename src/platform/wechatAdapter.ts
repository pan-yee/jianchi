import { type StorageAdapter, WebStorageAdapter } from './storageAdapter';

export interface PlatformInfo {
  runtime: 'web-desktop' | 'web-mobile' | 'wechat-minigame';
  hasTouch: boolean;
  safeTop: number;
  safeBottom: number;
}

export interface WeChatInnerAudio {
  src: string;
  loop: boolean;
  volume: number;
  play(): void;
  pause(): void;
  stop(): void;
  destroy(): void;
}

declare global {
  interface Window {
    wx?: {
      getSystemInfoSync?: () => {
        safeArea?: { top: number; bottom: number };
        windowHeight?: number;
        pixelRatio?: number;
      };
      getStorageSync?: (key: string) => string;
      setStorageSync?: (key: string, value: string) => void;
      onShow?: (cb: () => void) => void;
      onHide?: (cb: () => void) => void;
      vibrateShort?: (opts: { type: 'light' | 'medium' | 'heavy' }) => void;
      createInnerAudioContext?: () => WeChatInnerAudio;
      shareAppMessage?: (opts: { title: string; imageUrl?: string; query?: string }) => void;
      showShareMenu?: (opts: { withShareTicket?: boolean }) => void;
    };
  }
}

export function isWeChatMiniGame(): boolean {
  return typeof window !== 'undefined' && typeof window.wx?.getSystemInfoSync === 'function';
}

export function getWeChatSafeArea(): { top: number; bottom: number } {
  if (!isWeChatMiniGame() || !window.wx?.getSystemInfoSync) {
    return { top: 0, bottom: 0 };
  }
  try {
    const info = window.wx.getSystemInfoSync();
    const top = Math.max(0, info.safeArea?.top ?? 24);
    const bottom = Math.max(0, (info.windowHeight ?? 800) - (info.safeArea?.bottom ?? 800));
    return { top, bottom };
  } catch {
    return { top: 0, bottom: 0 };
  }
}

export class WeChatStorageAdapter implements StorageAdapter {
  getItem(key: string): string | null {
    try {
      const val = window.wx?.getStorageSync?.(key);
      return typeof val === 'string' && val.length > 0 ? val : null;
    } catch {
      return null;
    }
  }

  setItem(key: string, value: string): void {
    try {
      window.wx?.setStorageSync?.(key, value);
    } catch {
      // Ignore storage failure
    }
  }
}

export function createPlatformStorage(): StorageAdapter {
  return isWeChatMiniGame() ? new WeChatStorageAdapter() : new WebStorageAdapter();
}

export function detectPlatform(): PlatformInfo {
  const hasTouch =
    typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
  if (isWeChatMiniGame()) {
    const safe = getWeChatSafeArea();
    return { runtime: 'wechat-minigame', hasTouch: true, safeTop: safe.top, safeBottom: safe.bottom };
  }
  const isMobile = hasTouch && typeof window !== 'undefined' && window.innerWidth <= 920;
  return {
    runtime: isMobile ? 'web-mobile' : 'web-desktop',
    hasTouch,
    safeTop: 0,
    safeBottom: 0,
  };
}

export function bindWeChatLifecycle(handlers: { onShow: () => void; onHide: () => void }): void {
  if (!isWeChatMiniGame()) return;
  try {
    window.wx?.showShareMenu?.({ withShareTicket: true });
    window.wx?.onShow?.(handlers.onShow);
    window.wx?.onHide?.(handlers.onHide);
  } catch {
    // Ignore outside wx runtime
  }
}

export function shareWeChatBattleReport(params: { title: string; seedCode: string; imageUrl?: string }): boolean {
  if (!isWeChatMiniGame() || !window.wx?.shareAppMessage) return false;
  try {
    window.wx.shareAppMessage({
      title: params.title,
      query: `seed=${encodeURIComponent(params.seedCode)}`,
      imageUrl: params.imageUrl,
    });
    return true;
  } catch {
    return false;
  }
}

export function triggerLightHaptic(strength: 'light' | 'medium' | 'heavy' = 'light'): void {
  try {
    if (window.wx?.vibrateShort) {
      window.wx.vibrateShort({ type: strength });
      return;
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      const ms = strength === 'heavy' ? 26 : strength === 'medium' ? 14 : 8;
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore unsupported devices
  }
}
