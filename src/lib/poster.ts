import type { DailyLogRecord } from '../types';
import { getTtlDaysRemaining } from './analytics';

export async function renderSummaryPosterBlob(
  log: DailyLogRecord,
  crewName: string,
  unit: 'kg' | 'lb',
  backdropSrc?: string,
): Promise<Blob> {
  const width = 900;
  const height = 1200;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // Obsidian base
  ctx.fillStyle = '#0A0A0F';
  ctx.fillRect(0, 0, width, height);

  // Optional generated dark gym backdrop
  if (backdropSrc) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = backdropSrc;
      });
      const ratio = Math.max(width / img.width, height / img.height);
      const dw = img.width * ratio;
      const dh = img.height * ratio;
      ctx.globalAlpha = 0.34;
      ctx.drawImage(img, (width - dw) / 2, (height - dh) / 2, dw, dh);
      ctx.globalAlpha = 1;
    } catch {
      // Fallback pure obsidian gradient if backdrop fails
    }
  }

  // Soft vertical vignette scrim for razor contrast
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, 'rgba(10, 10, 15, 0.88)');
  grad.addColorStop(0.5, 'rgba(10, 10, 15, 0.62)');
  grad.addColorStop(1, 'rgba(10, 10, 15, 0.94)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Outer hairline frame
  ctx.strokeStyle = '#232332';
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, width - 96, height - 96);

  // Brand + TTL header
  ctx.fillStyle = '#00E5A0';
  ctx.font = '700 28px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('IRONCREW', 96, 128);

  const ttlDays = getTtlDaysRemaining(log.expiresAtMs);
  ctx.fillStyle = '#8E8EA0';
  ctx.font = '500 22px "JetBrains Mono", monospace';
  const ttlText = `${log.dateKey} · TTL ${ttlDays}d`;
  const ttlW = ctx.measureText(ttlText).width;
  ctx.fillText(ttlText, width - 96 - ttlW, 126);

  // Hero headline
  ctx.fillStyle = '#F4F4F6';
  ctx.font = '700 72px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Daily Closed.', 96, 268);

  ctx.fillStyle = '#8E8EA0';
  ctx.font = '500 28px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`${log.authorName} · ${crewName}`, 96, 322);

  // Horizontal hairline
  ctx.strokeStyle = '#232332';
  ctx.beginPath();
  ctx.moveTo(96, 372);
  ctx.lineTo(width - 96, 372);
  ctx.stroke();

  // Giant streak figure
  ctx.fillStyle = '#8E8EA0';
  ctx.font = '500 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('6-day cycle streak (Sundays skipped)', 96, 446);

  ctx.fillStyle = '#00E5A0';
  ctx.font = '700 132px "JetBrains Mono", monospace';
  ctx.fillText(`${log.streakDay}d`, 96, 590);

  // Stat cards row
  const stats = [
    { label: 'Working Volume', value: `${Math.round(log.totalVolume).toLocaleString()} ${unit}` },
    { label: 'Recovery', value: `${log.recoveryScore}%` },
    { label: 'Resting HR', value: `${log.restingHr} bpm` },
    { label: 'Sleep Quality', value: `${log.sleepQuality}%` },
  ];

  stats.forEach((item, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 96 + col * 370;
    const y = 668 + row * 150;
    ctx.fillStyle = 'rgba(20, 20, 28, 0.88)';
    ctx.fillRect(x, y, 338, 124);
    ctx.strokeStyle = '#232332';
    ctx.strokeRect(x, y, 338, 124);

    ctx.fillStyle = '#8E8EA0';
    ctx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(item.label, x + 28, y + 48);

    ctx.fillStyle = '#F4F4F6';
    ctx.font = '700 38px "JetBrains Mono", monospace';
    ctx.fillText(item.value, x + 28, y + 96);
  });

  // Completed checklist footer
  const checks = [
    log.waterDone ? 'Water ✓' : 'Water —',
    log.foodDone ? 'Food ✓' : 'Food —',
    log.workoutDone ? 'Workout ✓' : 'Workout —',
  ].join('   ·   ');

  ctx.fillStyle = '#00E5A0';
  ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(checks, 96, 1026);

  ctx.fillStyle = '#8E8EA0';
  ctx.font = '400 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Auto-purges from cloud metadata after 8 days · Zero photo bloat', 96, 1094);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Poster export failed'));
    }, 'image/png');
  });
}

export async function downloadOrSharePoster(blob: Blob, dateKey: string): Promise<'shared' | 'downloaded'> {
  const file = new File([blob], `ironcrew-${dateKey}.png`, { type: 'image/png' });
  if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({
        title: `IronCrew · ${dateKey}`,
        text: 'Daily cycle closed.',
        files: [file],
      });
      return 'shared';
    } catch {
      // User dismissed or share unavailable; fall through to download
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ironcrew-${dateKey}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return 'downloaded';
}
