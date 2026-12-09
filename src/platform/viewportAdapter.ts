import { LANDSCAPE_H, LANDSCAPE_W, PORTRAIT_H, PORTRAIT_W } from '../core/levels';
import type { BoardOrientation } from '../core/types';
import { getWeChatSafeArea } from './wechatAdapter';

export interface ViewportMetrics {
  cssWidth: number;
  cssHeight: number;
  dpr: number;
  orientation: BoardOrientation;
  worldWidth: number;
  worldHeight: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  boardRect: { x: number; y: number; width: number; height: number };
  isPortrait: boolean;
  isCompact: boolean;
  topSafePx: number;
  bottomSafePx: number;
}

export class ViewportAdapter {
  public metrics: ViewportMetrics = {
    cssWidth: 1280,
    cssHeight: 720,
    dpr: 1,
    orientation: 'landscape',
    worldWidth: LANDSCAPE_W,
    worldHeight: LANDSCAPE_H,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    boardRect: { x: 0, y: 0, width: LANDSCAPE_W, height: LANDSCAPE_H },
    isPortrait: false,
    isCompact: false,
    topSafePx: 50,
    bottomSafePx: 88,
  };

  public update(canvas: HTMLCanvasElement, dprCap: number): ViewportMetrics {
    const cssWidth = Math.max(320, window.innerWidth);
    const cssHeight = Math.max(240, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    const isPortrait = cssHeight > cssWidth * 1.05;
    const isCompact = cssWidth < 700 || cssHeight < 500;
    const orientation: BoardOrientation = isPortrait ? 'portrait' : 'landscape';

    const worldWidth = isPortrait ? PORTRAIT_W : LANDSCAPE_W;
    const worldHeight = isPortrait ? PORTRAIT_H : LANDSCAPE_H;

    const wxSafe = getWeChatSafeArea();
    // Reserve clean non-overlapping bands for top HUD/banner and bottom thumb controls
    const topSafePx = (isPortrait ? 72 : isCompact ? 42 : 66) + wxSafe.top;
    const bottomSafePx = (isPortrait ? 142 : isCompact ? 62 : 94) + wxSafe.bottom;
    const sidePad = isPortrait ? 6 : isCompact ? 10 : 18;

    const availW = Math.max(220, cssWidth - sidePad * 2);
    const availH = Math.max(180, cssHeight - topSafePx - bottomSafePx);

    const scale = Math.min(availW / worldWidth, availH / worldHeight);
    const boardW = worldWidth * scale;
    const boardH = worldHeight * scale;
    const offsetX = (cssWidth - boardW) * 0.5;
    const offsetY = topSafePx + (availH - boardH) * 0.5;

    const targetW = Math.round(cssWidth * dpr);
    const targetH = Math.round(cssHeight * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${cssHeight}px`;
    }

    this.metrics = {
      cssWidth,
      cssHeight,
      dpr,
      orientation,
      worldWidth,
      worldHeight,
      scale,
      offsetX,
      offsetY,
      boardRect: { x: offsetX, y: offsetY, width: boardW, height: boardH },
      isPortrait,
      isCompact,
      topSafePx,
      bottomSafePx,
    };
    return this.metrics;
  }

  public screenToWorld(
    clientX: number,
    clientY: number,
    cameraX: number,
    cameraY: number,
    touchOffsetY = 0,
  ): { x: number; y: number } {
    const { offsetX, offsetY, scale } = this.metrics;
    const adjY = clientY - touchOffsetY;
    return {
      x: (clientX - offsetX) / scale + cameraX,
      y: (adjY - offsetY) / scale + cameraY,
    };
  }

  public worldToScreen(wx: number, wy: number, cameraX: number, cameraY: number): { x: number; y: number } {
    const { offsetX, offsetY, scale } = this.metrics;
    return {
      x: (wx - cameraX) * scale + offsetX,
      y: (wy - cameraY) * scale + offsetY,
    };
  }
}
