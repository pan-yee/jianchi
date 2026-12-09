export interface Poolable {
  active: boolean;
}

export interface PoolTelemetry {
  capacity: number;
  maxSize: number;
  active: number;
  peakActive: number;
  exhaustions: number;
}

export class ObjectPool<T extends Poolable> {
  private readonly items: T[] = [];
  private readonly factory: () => T;
  private readonly maxSize: number;
  private peakActive = 0;
  private exhaustions = 0;

  constructor(factory: () => T, initialSize: number, maxSize: number) {
    this.factory = factory;
    this.maxSize = maxSize;
    for (let i = 0; i < initialSize; i++) {
      const item = this.factory();
      item.active = false;
      this.items.push(item);
    }
  }

  acquire(): T | null {
    for (let i = 0; i < this.items.length; i++) {
      if (!this.items[i].active) {
        this.items[i].active = true;
        this.updatePeak();
        return this.items[i];
      }
    }
    if (this.items.length < this.maxSize) {
      const item = this.factory();
      item.active = true;
      this.items.push(item);
      this.updatePeak();
      return item;
    }
    this.exhaustions += 1;
    return null;
  }

  forEachActive(fn: (item: T) => void): void {
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      if (item.active) {
        fn(item);
      }
    }
  }

  activeCount(): number {
    let count = 0;
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].active) count++;
    }
    return count;
  }

  getTelemetry(): PoolTelemetry {
    return {
      capacity: this.items.length,
      maxSize: this.maxSize,
      active: this.activeCount(),
      peakActive: this.peakActive,
      exhaustions: this.exhaustions,
    };
  }

  clear(): void {
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].active = false;
    }
  }

  private updatePeak(): void {
    const cur = this.activeCount();
    if (cur > this.peakActive) this.peakActive = cur;
  }
}
