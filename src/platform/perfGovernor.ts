export interface PerfTelemetry {
  qualityTier: 0 | 1 | 2;
  qualityLabel: string;
  dprCap: number;
  particleScale: number;
  avgFrameMs: number;
  p95FrameMs: number;
  maxFrameMs: number;
  hitch50msCount: number;
  hitch200msCount: number;
  sessionSampleCount: number;
  downscaleCount: number;
}

const HIST_MAX_MS = 250; // 1ms exact buckets 0..249ms + overflow bucket at index 250

export class PerfGovernor {
  private windowSamples: number[] = [];
  private readonly sessionBuckets = new Uint32Array(HIST_MAX_MS + 1);
  private sessionTotalMs = 0;
  private sessionCount = 0;
  private qualityTier: 2 | 1 | 0 = 2;
  private cooldown = 2.0;
  private downscaleCount = 0;
  private maxFrameMs = 0;
  private hitch50msCount = 0;
  private hitch200msCount = 0;

  /** Records EVERY frame across the entire session (O(1) memory histogram — zero 600-frame truncation!) */
  public recordFrame(frameMs: number, dtSec: number): boolean {
    if (frameMs > 0) {
      if (frameMs > this.maxFrameMs) this.maxFrameMs = frameMs;
      if (frameMs >= 50) this.hitch50msCount += 1;
      if (frameMs >= 200) this.hitch200msCount += 1;

      this.sessionTotalMs += frameMs;
      this.sessionCount += 1;
      const bucket = Math.min(HIST_MAX_MS, Math.max(0, Math.round(frameMs)));
      this.sessionBuckets[bucket] += 1;

      this.windowSamples.push(frameMs);
      if (this.windowSamples.length > 90) this.windowSamples.shift();
    }

    if (this.cooldown > 0) {
      this.cooldown -= dtSec;
      return false;
    }
    if (this.windowSamples.length < 30) return false;

    const { avgFrameMs, p95FrameMs } = this.computeWindowStats(this.windowSamples);
    if ((avgFrameMs > 23 || p95FrameMs > 30) && this.qualityTier > 0) {
      this.qualityTier = (this.qualityTier - 1) as 2 | 1 | 0;
      this.downscaleCount += 1;
      this.windowSamples = [];
      this.cooldown = 4.0;
      return true;
    }
    if (avgFrameMs < 14 && p95FrameMs < 19 && this.qualityTier < 2) {
      this.qualityTier = (this.qualityTier + 1) as 2 | 1 | 0;
      this.windowSamples = [];
      this.cooldown = 6.0;
      return true;
    }
    return false;
  }

  public getDprCap(): number {
    return this.qualityTier === 2 ? 2.0 : this.qualityTier === 1 ? 1.5 : 1.25;
  }

  public getParticleScale(): number {
    return this.qualityTier === 2 ? 1.0 : this.qualityTier === 1 ? 0.72 : 0.48;
  }

  public getQualityLabel(): string {
    return this.qualityTier === 2 ? '高画质' : this.qualityTier === 1 ? '均衡' : '省电稳帧';
  }

  public getTelemetry(): PerfTelemetry {
    const avgFrameMs = this.sessionCount > 0 ? Number((this.sessionTotalMs / this.sessionCount).toFixed(2)) : 16.6;
    const p95FrameMs = this.computeSessionP95();
    return {
      qualityTier: this.qualityTier,
      qualityLabel: this.getQualityLabel(),
      dprCap: this.getDprCap(),
      particleScale: this.getParticleScale(),
      avgFrameMs,
      p95FrameMs,
      maxFrameMs: Number(this.maxFrameMs.toFixed(2)),
      hitch50msCount: this.hitch50msCount,
      hitch200msCount: this.hitch200msCount,
      sessionSampleCount: this.sessionCount,
      downscaleCount: this.downscaleCount,
    };
  }

  private computeSessionP95(): number {
    if (this.sessionCount === 0) return 16.6;
    const target = Math.ceil(this.sessionCount * 0.95);
    let seen = 0;
    for (let ms = 0; ms <= HIST_MAX_MS; ms++) {
      seen += this.sessionBuckets[ms];
      if (seen >= target) {
        return ms === HIST_MAX_MS ? Number(this.maxFrameMs.toFixed(2)) : ms;
      }
    }
    return Number(this.maxFrameMs.toFixed(2));
  }

  private computeWindowStats(arr: readonly number[]): { avgFrameMs: number; p95FrameMs: number } {
    if (arr.length === 0) return { avgFrameMs: 16.6, p95FrameMs: 16.6 };
    let sum = 0;
    for (let i = 0; i < arr.length; i++) sum += arr[i];
    const sorted = [...arr].sort((a, b) => a - b);
    const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
    return {
      avgFrameMs: Number((sum / arr.length).toFixed(2)),
      p95FrameMs: Number(sorted[p95Idx].toFixed(2)),
    };
  }
}
