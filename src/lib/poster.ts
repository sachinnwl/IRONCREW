import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { DailyLogRecord } from '../types';
import { getTtlDaysRemaining } from './analytics';
import { isNativeAndroid } from './nativeBridge';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not encode PNG'));
    reader.readAsDataURL(blob);
  });
}

export async function renderSummaryPosterBlob(
  log: DailyLogRecord,
  crewName: string,
  unit: 'kg' | 'lb',
  backdropSrc?: string,
  tierLabel?: string,
  sessionMeta?: { title?: string | null; musclesLabel?: string | null; workingSetsCount?: number; prCount?: number },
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
  ctx.fillText(
    tierLabel ? `${log.authorName} · ${crewName} · ${tierLabel}` : `${log.authorName} · ${crewName}`,
    96,
    322,
  );

  // Workout / routine + targeted muscles line
  const sessionParts: string[] = [];
  if (sessionMeta?.title) sessionParts.push(sessionMeta.title);
  if (sessionMeta?.musclesLabel) sessionParts.push(sessionMeta.musclesLabel);
  if (sessionMeta?.prCount && sessionMeta.prCount > 0) {
    sessionParts.push(`${sessionMeta.prCount} PR${sessionMeta.prCount > 1 ? 's' : ''}`);
  }
  const hasSessionLine = sessionParts.length > 0;
  if (hasSessionLine) {
    ctx.fillStyle = '#00E5A0';
    ctx.font = '600 24px "Plus Jakarta Sans", system-ui, sans-serif';
    const sessionLine = sessionParts.join(' · ').slice(0, 56);
    ctx.fillText(sessionLine, 96, 362);
  }

  // Horizontal hairline
  const dividerY = hasSessionLine ? 396 : 372;
  ctx.strokeStyle = '#232332';
  ctx.beginPath();
  ctx.moveTo(96, dividerY);
  ctx.lineTo(width - 96, dividerY);
  ctx.stroke();

  // Giant streak figure
  ctx.fillStyle = '#8E8EA0';
  ctx.font = '500 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('6-day cycle streak (Sundays skipped)', 96, 446);

  ctx.fillStyle = '#00E5A0';
  ctx.font = '700 132px "JetBrains Mono", monospace';
  ctx.fillText(`${log.streakDay}d`, 96, 590);

  // Stat cards row — exact comma volume, dash when wearable metric absent
  const stats = [
    {
      label: 'Working Volume',
      value: `${Math.round(log.totalVolume).toLocaleString('en-US')} ${unit}`,
    },
    {
      label: 'Recovery',
      value: log.recoveryScore > 0 ? `${Math.round(log.recoveryScore)}%` : '—',
    },
    {
      label: 'Resting HR',
      value: log.restingHr > 0 ? `${Math.round(log.restingHr)} bpm` : '—',
    },
    {
      label: 'Sleep Quality',
      value: log.sleepQuality > 0 ? `${Math.round(log.sleepQuality)}%` : '—',
    },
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

  ctx.fillStyle = '#6E6E82';
  ctx.font = '500 18px "JetBrains Mono", monospace';
  ctx.fillText('Daily proof · Auto-expires in 8d', 96, 1094);
  const creditText = 'by Sachin Nawale';
  const creditW = ctx.measureText(creditText).width;
  ctx.fillStyle = '#8E8EA0';
  ctx.fillText(creditText, width - 96 - creditW, 1094);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Poster export failed'));
    }, 'image/png');
  });
}

function triggerWebDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Saves the poster PNG to user-accessible storage on Android (`Documents/IronCrew/...`)
 * using Capacitor Filesystem so it never silently fails inside Android WebView.
 */
export async function savePosterToDevice(
  blob: Blob,
  dateKey: string,
): Promise<{ mode: 'saved' | 'downloaded'; location: string }> {
  const fileName = `ironcrew-${dateKey}.png`;
  if (isNativeAndroid()) {
    const base64 = await blobToBase64(blob);
    const path = `IronCrew/${fileName}`;
    await Filesystem.writeFile({
      path,
      data: base64,
      directory: Directory.Documents,
      recursive: true,
    });
    return { mode: 'saved', location: `Documents/${path}` };
  }
  triggerWebDownload(blob, fileName);
  return { mode: 'downloaded', location: fileName };
}

/**
 * Shares the rendered poster PNG via native Android Share sheet (Cache URI + @capacitor/share),
 * falling back to Web Share API or direct download on browsers.
 */
export async function downloadOrSharePoster(
  blob: Blob,
  dateKey: string,
): Promise<'shared' | 'downloaded'> {
  const fileName = `ironcrew-${dateKey}.png`;

  if (isNativeAndroid()) {
    try {
      const base64 = await blobToBase64(blob);
      const cachePath = `posters/${fileName}`;
      await Filesystem.writeFile({
        path: cachePath,
        data: base64,
        directory: Directory.Cache,
        recursive: true,
      });
      const { uri } = await Filesystem.getUri({
        path: cachePath,
        directory: Directory.Cache,
      });
      await Share.share({
        title: `IronCrew · ${dateKey}`,
        text: 'Daily cycle closed.',
        files: [uri],
        dialogTitle: 'Share IronCrew poster',
      });
      return 'shared';
    } catch {
      const saved = await savePosterToDevice(blob, dateKey);
      return saved.mode === 'saved' ? 'downloaded' : 'downloaded';
    }
  }

  const file = new File([blob], fileName, { type: 'image/png' });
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
  triggerWebDownload(blob, fileName);
  return 'downloaded';
}
