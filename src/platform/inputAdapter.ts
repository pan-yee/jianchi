import type { InputCommand, JianchiEngine } from '../core/engine';
import type { ViewportAdapter } from './viewportAdapter';

export interface VirtualJoystickState {
  active: boolean;
  pointerId: number;
  originX: number;
  originY: number;
  knobX: number;
  knobY: number;
  radius: number;
  vecX: number;
  vecY: number;
}

export interface InputCallbacks {
  onFirstGesture: () => void;
  onSummonHotkey: () => void;
  onQuickMergeHotkey: () => void;
  onPauseToggle: () => void;
  onFeelLabToggle: () => void;
}

export class InputAdapter {
  private readonly canvas: HTMLCanvasElement;
  private readonly engine: JianchiEngine;
  private readonly viewport: ViewportAdapter;
  private readonly callbacks: InputCallbacks;

  private readonly keys = new Set<string>();
  private queuedDash = false;
  private queuedBreaker = false;
  private dragPointerId: number | null = null;
  private hasGestured = false;
  private lastGroundTapAt = 0;

  public joystick: VirtualJoystickState = {
    active: false,
    pointerId: -1,
    originX: 0,
    originY: 0,
    knobX: 0,
    knobY: 0,
    radius: 52,
    vecX: 0,
    vecY: 0,
  };

  private readonly boundKeyDown: (e: KeyboardEvent) => void;
  private readonly boundKeyUp: (e: KeyboardEvent) => void;
  private readonly boundPointerDown: (e: PointerEvent) => void;
  private readonly boundPointerMove: (e: PointerEvent) => void;
  private readonly boundPointerUp: (e: PointerEvent) => void;
  private readonly boundPointerCancel: (e: PointerEvent) => void;
  private readonly boundContextMenu: (e: MouseEvent) => void;

  constructor(
    canvas: HTMLCanvasElement,
    engine: JianchiEngine,
    viewport: ViewportAdapter,
    callbacks: InputCallbacks,
  ) {
    this.canvas = canvas;
    this.engine = engine;
    this.viewport = viewport;
    this.callbacks = callbacks;

    this.boundKeyDown = this.onKeyDown.bind(this);
    this.boundKeyUp = this.onKeyUp.bind(this);
    this.boundPointerDown = this.onPointerDown.bind(this);
    this.boundPointerMove = this.onPointerMove.bind(this);
    this.boundPointerUp = this.onPointerUp.bind(this);
    this.boundPointerCancel = this.onPointerCancel.bind(this);
    this.boundContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      if (this.engine.phase === 'playing') {
        this.queuedBreaker = true;
      }
    };

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    this.canvas.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    window.addEventListener('pointercancel', this.boundPointerCancel);
    this.canvas.addEventListener('contextmenu', this.boundContextMenu);
  }

  public triggerDash(): void {
    this.markGesture();
    this.queuedDash = true;
  }

  public triggerBreaker(): void {
    this.markGesture();
    this.queuedBreaker = true;
  }

  public pollCommand(): InputCommand {
    let moveX = 0;
    let moveY = 0;

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveY -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveY += 1;

    if (moveX === 0 && moveY === 0 && this.joystick.active) {
      moveX = this.joystick.vecX;
      moveY = this.joystick.vecY;
    }

    const len = Math.hypot(moveX, moveY);
    if (len > 1) {
      moveX /= len;
      moveY /= len;
    }

    const cmd: InputCommand = {
      moveX,
      moveY,
      dashPressed: this.queuedDash,
      breakerPressed: this.queuedBreaker,
    };
    this.queuedDash = false;
    this.queuedBreaker = false;
    return cmd;
  }

  /** Safely clears input AND cancels any in-progress engine drag without committing! */
  public clearState(): void {
    this.keys.clear();
    this.queuedDash = false;
    this.queuedBreaker = false;
    this.joystick.active = false;
    this.joystick.pointerId = -1;
    this.joystick.vecX = 0;
    this.joystick.vecY = 0;
    this.dragPointerId = null;
    this.engine.cancelDrag();
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    this.canvas.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    window.removeEventListener('pointercancel', this.boundPointerCancel);
    this.canvas.removeEventListener('contextmenu', this.boundContextMenu);
  }

  private markGesture(): void {
    if (!this.hasGestured) {
      this.hasGestured = true;
      this.callbacks.onFirstGesture();
    }
  }

  private onKeyDown(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    this.markGesture();
    this.keys.add(e.code);

    if (e.code === 'F2') {
      e.preventDefault();
      this.callbacks.onFeelLabToggle();
      return;
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.engine.phase === 'playing' || this.engine.phase === 'paused') {
        e.preventDefault();
        this.callbacks.onPauseToggle();
      }
      return;
    }

    if (this.engine.phase !== 'playing') return;

    if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      e.preventDefault();
      this.queuedDash = true;
    } else if (e.code === 'KeyJ' || e.code === 'KeyK' || e.code === 'Enter') {
      e.preventDefault();
      this.queuedBreaker = true;
    } else if (e.code === 'KeyQ' || e.code === 'Digit1') {
      e.preventDefault();
      this.callbacks.onSummonHotkey();
    } else if (e.code === 'KeyE' || e.code === 'Digit2') {
      e.preventDefault();
      this.callbacks.onQuickMergeHotkey();
    }
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private onPointerDown(e: PointerEvent): void {
    this.markGesture();
    if (this.engine.phase !== 'playing') return;
    if (e.button === 2) return;

    const isTouch = e.pointerType === 'touch';
    const camX = this.engine.lookAheadX + this.engine.shakeX;
    const camY = this.engine.lookAheadY + this.engine.shakeY;

    const directWorld = this.viewport.screenToWorld(e.clientX, e.clientY, camX, camY, 0);
    const startedDrag = this.engine.beginDrag(directWorld.x, directWorld.y, e.clientX, e.clientY, isTouch);
    if (startedDrag) {
      this.dragPointerId = e.pointerId;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      return;
    }

    // One-handed mobile ergonomics: quick double-tap on open ground triggers instant Dash!
    if (isTouch) {
      const now = performance.now();
      if (now - this.lastGroundTapAt < 260) {
        this.queuedDash = true;
        this.lastGroundTapAt = 0;
      } else {
        this.lastGroundTapAt = now;
      }
    }

    if (!this.joystick.active) {
      this.joystick.active = true;
      this.joystick.pointerId = e.pointerId;
      this.joystick.originX = e.clientX;
      this.joystick.originY = e.clientY;
      this.joystick.knobX = e.clientX;
      this.joystick.knobY = e.clientY;
      this.joystick.vecX = 0;
      this.joystick.vecY = 0;
    }
  }

  private onPointerMove(e: PointerEvent): void {
    const camX = this.engine.lookAheadX + this.engine.shakeX;
    const camY = this.engine.lookAheadY + this.engine.shakeY;

    if (this.dragPointerId === e.pointerId && this.engine.drag.active) {
      const offsetY = this.engine.drag.isTouch ? this.engine.feel.mobileDragOffsetY : 0;
      const world = this.viewport.screenToWorld(e.clientX, e.clientY, camX, camY, offsetY);
      this.engine.updateDrag(world.x, world.y, e.clientX, e.clientY - offsetY);
      return;
    }

    if (this.joystick.active && this.joystick.pointerId === e.pointerId) {
      const dx = e.clientX - this.joystick.originX;
      const dy = e.clientY - this.joystick.originY;
      const dist = Math.hypot(dx, dy);
      const maxR = this.joystick.radius;
      const clamped = Math.min(dist, maxR);
      const angle = Math.atan2(dy, dx);
      this.joystick.knobX = this.joystick.originX + Math.cos(angle) * clamped;
      this.joystick.knobY = this.joystick.originY + Math.sin(angle) * clamped;
      const norm = clamped / maxR;
      if (norm < this.engine.feel.joystickDeadzone) {
        this.joystick.vecX = 0;
        this.joystick.vecY = 0;
      } else {
        const rescaled = (norm - this.engine.feel.joystickDeadzone) / (1 - this.engine.feel.joystickDeadzone);
        this.joystick.vecX = Math.cos(angle) * rescaled;
        this.joystick.vecY = Math.sin(angle) * rescaled;
      }
      return;
    }

    if (e.pointerType === 'mouse' && this.engine.phase === 'playing') {
      const world = this.viewport.screenToWorld(e.clientX, e.clientY, camX, camY, 0);
      this.engine.updateDrag(world.x, world.y, e.clientX, e.clientY);
    }
  }

  private onPointerUp(e: PointerEvent): void {
    if (this.dragPointerId === e.pointerId) {
      this.dragPointerId = null;
      this.engine.endDrag();
      return;
    }
    if (this.joystick.active && this.joystick.pointerId === e.pointerId) {
      this.joystick.active = false;
      this.joystick.pointerId = -1;
      this.joystick.vecX = 0;
      this.joystick.vecY = 0;
    }
  }

  /** System touch interruption (notification, palm, call) MUST cancel drag, NEVER commit merge/swap! */
  private onPointerCancel(e: PointerEvent): void {
    if (this.dragPointerId === e.pointerId) {
      this.dragPointerId = null;
      this.engine.cancelDrag();
      return;
    }
    if (this.joystick.active && this.joystick.pointerId === e.pointerId) {
      this.joystick.active = false;
      this.joystick.pointerId = -1;
      this.joystick.vecX = 0;
      this.joystick.vecY = 0;
    }
  }
}
