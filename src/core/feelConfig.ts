export interface FeelConfig {
  // Movement curve (separate accel, decel & turnaround boost — never plain lerp)
  maxSpeed: number;
  accel: number;
  decel: number;
  turnaroundBoost: number;

  // Dash & input forgiveness
  dashSpeed: number;
  dashDurationMs: number;
  dashCooldownMs: number;
  inputBufferMs: number;
  dashCoyoteMs: number;
  slashCancelWindowMs: number;

  // Combat & merge juice
  hitstopLightMs: number;
  hitstopHeavyMs: number;
  hitstopMergeMs: number;
  shakeIntensity: number;

  // Camera & spring squash/stretch
  lookAheadDistance: number;
  lookAheadSmooth: number;
  squashSpringStiffness: number;
  squashSpringDamping: number;

  // Cross-platform interaction forgiveness
  hitboxPaddingRatio: number;
  mobileDragOffsetY: number;
  joystickDeadzone: number;
}

export type FeelPresetId = 'balanced' | 'heavy' | 'snappy';

export const DEFAULT_FEEL_CONFIG: FeelConfig = {
  maxSpeed: 295,
  accel: 2400,
  decel: 2100,
  turnaroundBoost: 2.35,

  dashSpeed: 760,
  dashDurationMs: 145,
  dashCooldownMs: 1150,
  inputBufferMs: 130,
  dashCoyoteMs: 110,
  slashCancelWindowMs: 180,

  hitstopLightMs: 24,
  hitstopHeavyMs: 62,
  hitstopMergeMs: 44,
  shakeIntensity: 1.0,

  lookAheadDistance: 36,
  lookAheadSmooth: 7.5,
  squashSpringStiffness: 260,
  squashSpringDamping: 18,

  hitboxPaddingRatio: 0.2,
  mobileDragOffsetY: 56,
  joystickDeadzone: 0.14,
};

export const FEEL_PRESETS: Record<FeelPresetId, { label: string; config: FeelConfig }> = {
  balanced: {
    label: '灵动默认',
    config: { ...DEFAULT_FEEL_CONFIG },
  },
  heavy: {
    label: '重击打击',
    config: {
      ...DEFAULT_FEEL_CONFIG,
      accel: 2100,
      decel: 2400,
      turnaroundBoost: 2.6,
      hitstopLightMs: 36,
      hitstopHeavyMs: 82,
      hitstopMergeMs: 60,
      shakeIntensity: 1.45,
      squashSpringStiffness: 320,
      squashSpringDamping: 15,
    },
  },
  snappy: {
    label: '疾风竞速',
    config: {
      ...DEFAULT_FEEL_CONFIG,
      maxSpeed: 345,
      accel: 3300,
      decel: 3100,
      turnaroundBoost: 2.9,
      dashSpeed: 880,
      dashDurationMs: 125,
      dashCooldownMs: 900,
      inputBufferMs: 150,
      hitstopLightMs: 16,
      hitstopHeavyMs: 42,
      hitstopMergeMs: 30,
      shakeIntensity: 0.78,
      lookAheadDistance: 48,
    },
  },
};

export interface FeelParamMeta {
  key: keyof FeelConfig;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  group: '移动曲线' | '输入容错' | '打击反馈' | '跨端触控';
}

export const FEEL_PARAM_SCHEMA: FeelParamMeta[] = [
  { key: 'maxSpeed', label: '最大移速', unit: 'px/s', min: 180, max: 440, step: 5, group: '移动曲线' },
  { key: 'accel', label: '起步加速度', unit: 'px/s²', min: 800, max: 4500, step: 100, group: '移动曲线' },
  { key: 'decel', label: '松手刹车力', unit: 'px/s²', min: 800, max: 4500, step: 100, group: '移动曲线' },
  { key: 'turnaroundBoost', label: '反向急停倍率', unit: 'x', min: 1.0, max: 3.5, step: 0.05, group: '移动曲线' },
  { key: 'inputBufferMs', label: '输入缓冲', unit: 'ms', min: 0, max: 220, step: 10, group: '输入容错' },
  { key: 'dashCoyoteMs', label: '闪避土狼窗', unit: 'ms', min: 0, max: 200, step: 10, group: '输入容错' },
  { key: 'dashSpeed', label: '瞬步冲刺速', unit: 'px/s', min: 450, max: 1100, step: 20, group: '输入容错' },
  { key: 'hitstopHeavyMs', label: '破招顿帧', unit: 'ms', min: 0, max: 110, step: 4, group: '打击反馈' },
  { key: 'hitstopMergeMs', label: '合成顿帧', unit: 'ms', min: 0, max: 90, step: 4, group: '打击反馈' },
  { key: 'shakeIntensity', label: '微震屏倍率', unit: 'x', min: 0, max: 2.0, step: 0.05, group: '打击反馈' },
  { key: 'lookAheadDistance', label: '镜头前瞻', unit: 'px', min: 0, max: 80, step: 2, group: '打击反馈' },
  { key: 'squashSpringStiffness', label: '形变弹簧刚度', unit: '', min: 120, max: 450, step: 10, group: '打击反馈' },
  { key: 'hitboxPaddingRatio', label: '点选热区扩容', unit: '%', min: 0, max: 0.4, step: 0.02, group: '跨端触控' },
  { key: 'mobileDragOffsetY', label: '触屏防遮挡偏移', unit: 'px', min: 0, max: 96, step: 4, group: '跨端触控' },
  { key: 'joystickDeadzone', label: '摇杆死区', unit: '', min: 0.04, max: 0.3, step: 0.01, group: '跨端触控' },
];
