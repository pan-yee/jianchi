import type { ReplayDigest } from '../core/prng';
import type { DoctrineCount, MetaSave } from '../core/types';

export function generateBattlePosterDataUrl(params: {
  levelName: string;
  chapter: number;
  victory: boolean;
  digest: ReplayDigest;
  doctrines: DoctrineCount;
  meta: MetaSave;
}): string {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 920;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const bg = ctx.createLinearGradient(0, 0, 0, 920);
  bg.addColorStop(0, '#c8e4df');
  bg.addColorStop(0.55, '#a0d0c7');
  bg.addColorStop(1, '#79b4ac');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 720, 920);

  ctx.strokeStyle = 'rgba(15, 118, 110, 0.4)';
  ctx.lineWidth = 4;
  ctx.strokeRect(28, 28, 664, 864);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 2;
  ctx.strokeRect(38, 38, 644, 844);

  ctx.fillStyle = '#133b42';
  ctx.font = '800 44px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('剑池灵阵 · 镇守战报', 360, 120);

  ctx.fillStyle = '#0f5156';
  ctx.font = '700 22px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(
    `第 ${params.chapter} 章 · ${params.levelName}  |  ${params.victory ? '大获全胜' : '再接再厉'}`,
    360,
    166,
  );

  const dom = pickDominantDoctrine(params.doctrines);
  ctx.save();
  ctx.translate(580, 130);
  ctx.rotate(-0.14);
  ctx.strokeStyle = dom.color;
  ctx.lineWidth = 4;
  ctx.strokeRect(-62, -26, 124, 52);
  ctx.fillStyle = dom.color;
  ctx.font = '800 22px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(dom.seal, 0, 8);
  ctx.restore();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.84)';
  roundRect(ctx, 64, 215, 592, 160, 22);
  ctx.fill();

  ctx.fillStyle = '#3b646a';
  ctx.font = '600 20px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(`剑主称号：${params.meta.playerTitle}`, 360, 260);

  ctx.fillStyle = '#0f766e';
  ctx.font = '800 62px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(`${params.digest.score}`, 360, 336);

  const tiles = [
    { label: '合成升阶', value: `${params.digest.merges} 次` },
    { label: '极限闪避', value: `${params.digest.perfectDodges} 次` },
    { label: '破招碎盾', value: `${params.digest.shieldBreaks} 次` },
    { label: '守御波次', value: `${params.digest.wavesCleared} 波` },
  ];

  tiles.forEach((tile, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 64 + col * 308;
    const y = 408 + row * 124;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    roundRect(ctx, x, y, 284, 104, 18);
    ctx.fill();

    ctx.fillStyle = '#133b42';
    ctx.font = '800 32px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(tile.value, x + 142, y + 54);
    ctx.fillStyle = '#4b747a';
    ctx.font = '600 18px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(tile.label, x + 142, y + 86);
  });

  ctx.fillStyle = 'rgba(19, 59, 66, 0.9)';
  roundRect(ctx, 64, 678, 592, 156, 20);
  ctx.fill();

  ctx.fillStyle = '#99f6e4';
  ctx.font = '700 22px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(`同种子试炼码：${params.digest.seedCode} (${params.digest.ruleVersion})`, 360, 728);

  // Honest verification label driven by actual deterministic re-simulation!
  const verifyLabel = params.digest.replayVerified
    ? `REPLAY VERIFIED #${params.digest.digestHash}`
    : `战报校验码 #${params.digest.digestHash}`;
  ctx.fillStyle = params.digest.replayVerified ? '#fde047' : '#e2e8f0';
  ctx.font = '700 18px monospace';
  ctx.fillText(`${verifyLabel} · ${(params.digest.durationMs / 1000).toFixed(1)}s`, 360, 770);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '500 16px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('剑池灵阵 · 点开即玩 jianchi-3ar.pages.dev · 双拓扑合成动作塔防', 360, 810);

  return canvas.toDataURL('image/png');
}

function pickDominantDoctrine(d: DoctrineCount): { seal: string; color: string } {
  if (d.frost >= d.flame && d.frost >= d.thunder) return { seal: '青霜剑宗', color: '#0e7490' };
  if (d.flame >= d.thunder) return { seal: '赤霄炎宗', color: '#c2410c' };
  return { seal: '紫电雷宗', color: '#7e22ce' };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
