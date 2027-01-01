import heroPlatesImg from '../assets/images/ironcrew_hero_plates_1798554705232.jpg';
import posterTextureImg from '../assets/images/ironcrew_poster_texture_1798554706057.jpg';
import mockupTrainImg from '../assets/images/mockup_train_screen_1798557362786.jpg';
import mockupCrewImg from '../assets/images/mockup_crew_screen_1798557361172.jpg';
import mockupRecoveryImg from '../assets/images/storyboard_recovery_recap_1798589473138.jpg';
import mockupPlateCalcImg from '../assets/images/mockup_plate_calc_1798557363350.jpg';
import mockupTransformImg from '../assets/images/mockup_transform_screen_1798557366085.jpg';
import indianFoodImg from '../assets/images/storyboard_indian_food_1798589472230.jpg';

export const PROMO_WIDTH = 720;
export const PROMO_HEIGHT = 1280;
export const PROMO_DURATION_SEC = 34;

export interface PromoSceneSpec {
  id: string;
  num: string;
  label: string;
  startSec: number;
  endSec: number;
}

export const PROMO_SCENES: PromoSceneSpec[] = [
  { id: 'hook', num: '01', label: 'Intro', startSec: 0, endSec: 4.0 },
  { id: 'train', num: '02', label: 'Train', startSec: 4.0, endSec: 8.5 },
  { id: 'fuel', num: '03', label: 'Fuel', startSec: 8.5, endSec: 13.5 },
  { id: 'crew', num: '04', label: 'Crew', startSec: 13.5, endSec: 18.5 },
  { id: 'recovery', num: '05', label: 'Recovery', startSec: 18.5, endSec: 22.5 },
  { id: 'progress', num: '06', label: 'Progress', startSec: 22.5, endSec: 26.0 },
  { id: 'themes', num: '07', label: 'Themes', startSec: 26.0, endSec: 29.2 },
  { id: 'newyear', num: '08', label: '2027', startSec: 29.2, endSec: 34.0 },
];

export const FREE_VOICEOVER_SCRIPT = `IronCrew — 9:16 Reels / CapCut Voiceover Script (34s)

[0:00–0:04] 2027 starts with discipline. Meet IronCrew.
[0:04–0:08] Three hundred fifty plus offline lifts. Smart rest timers. Zero fluff.
[0:08–0:13] A dedicated Fuel tab with 657 Indian foods, macros, and one-tap water tracking.
[0:13–0:18] Built for a tight five-member crew—real streaks, live PRs, and clean daily posters.
[0:18–0:22] Track readiness and steps privately with Health Connect.
[0:22–0:26] Watch your strength climb—and keep transform photos strictly on your phone.
[0:26–0:29] Switch between Obsidian Dark and Porcelain Light glass anytime.
[0:29–0:34] Show up. Log every rep. Fuel the grind. Wishing you a stronger, unstoppable Happy New Year 2027!`;

export interface PromoAssetMap {
  hero?: HTMLImageElement;
  poster?: HTMLImageElement;
  train?: HTMLImageElement;
  crew?: HTMLImageElement;
  recovery?: HTMLImageElement;
  progress?: HTMLImageElement;
  transform?: HTMLImageElement;
  food?: HTMLImageElement;
}

function loadImg(src: string): Promise<HTMLImageElement | undefined> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(undefined);
    img.src = src;
  });
}

export async function loadPromoAssets(): Promise<PromoAssetMap> {
  const [hero, poster, train, crew, recovery, progress, transform, food] = await Promise.all([
    loadImg(heroPlatesImg),
    loadImg(posterTextureImg),
    loadImg(mockupTrainImg),
    loadImg(mockupCrewImg),
    loadImg(mockupRecoveryImg),
    loadImg(mockupPlateCalcImg),
    loadImg(mockupTransformImg),
    loadImg(indianFoodImg),
  ]);
  return { hero, poster, train, crew, recovery, progress, transform, food };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutQuad(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  zoom = 1,
  alpha = 1,
  panY = 0,
): void {
  if (!img || !img.naturalWidth || !img.naturalHeight) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  const imgRatio = img.naturalWidth / img.naturalHeight;
  const boxRatio = w / h;
  let drawW = w;
  let drawH = h;
  if (imgRatio > boxRatio) {
    drawH = h * zoom;
    drawW = drawH * imgRatio;
  } else {
    drawW = w * zoom;
    drawH = drawW / imgRatio;
  }
  const dx = x + (w - drawW) / 2;
  const dy = y + (h - drawH) / 2 + panY;
  ctx.drawImage(img, dx, dy, drawW, drawH);
  ctx.restore();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawGlassCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  light = false,
): void {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.fillStyle = light ? 'rgba(255,255,255,0.88)' : 'rgba(18,18,27,0.78)';
  ctx.fill();
  ctx.strokeStyle = light ? 'rgba(16,24,40,0.12)' : 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Top edge specular highlight
  const sheen = ctx.createLinearGradient(x, y, x, y + 60);
  sheen.addColorStop(0, light ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.09)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fill();
  ctx.restore();
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  bg: string,
  border: string,
  fg: string,
): void {
  ctx.save();
  ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, monospace';
  const tw = ctx.measureText(text).width;
  const pw = tw + 36;
  const ph = 42;
  drawRoundedRect(ctx, cx - pw / 2, cy - ph / 2, pw, ph, 21);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + 1);
  ctx.restore();
}

function drawBrandWatermark(ctx: CanvasRenderingContext2D, w: number, light = false): void {
  ctx.save();
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = light ? 'rgba(15,23,42,0.88)' : 'rgba(244,244,248,0.92)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('IRONCREW', 48, 66);

  ctx.font = '600 16px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = light ? 'rgba(0,143,99,0.95)' : 'rgba(0,229,160,0.95)';
  ctx.textAlign = 'right';
  ctx.fillText('2027 EDITION', w - 48, 66);
  ctx.restore();
}

function drawTitleBlock(
  ctx: CanvasRenderingContext2D,
  eyebrow: string,
  line1: string,
  line2: string,
  y: number,
  p: number,
  accentColor = '#00E5A0',
  light = false,
): void {
  const ease = easeOutCubic(p);
  const offsetY = (1 - ease) * 34;
  ctx.save();
  ctx.globalAlpha = ease;
  ctx.textAlign = 'center';

  ctx.font = '600 20px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = accentColor;
  ctx.fillText(eyebrow.toUpperCase(), PROMO_WIDTH / 2, y + offsetY);

  ctx.font = '800 58px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = light ? '#0F172A' : '#F6F7FB';
  ctx.fillText(line1, PROMO_WIDTH / 2, y + 66 + offsetY);
  ctx.fillStyle = accentColor;
  ctx.fillText(line2, PROMO_WIDTH / 2, y + 130 + offsetY);
  ctx.restore();
}

function drawParticles(
  ctx: CanvasRenderingContext2D,
  t: number,
  count: number,
  goldMix: number,
): void {
  ctx.save();
  for (let i = 0; i < count; i += 1) {
    const seed = (i * 9301 + 49297) % 233280;
    const rx = seed / 233280;
    const seed2 = ((i + 17) * 4217 + 1933) % 233280;
    const ry = seed2 / 233280;
    const speed = 0.035 + (i % 5) * 0.014;
    const x = ((rx * PROMO_WIDTH) + Math.sin(t * 0.8 + i) * 26 + PROMO_WIDTH) % PROMO_WIDTH;
    const y = ((ry - t * speed) % 1 + 1) % 1 * PROMO_HEIGHT;
    const r = 1.5 + (i % 4) * 1.1;
    const twinkle = 0.28 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.6 + i * 1.9));
    const isGold = i % 100 < goldMix * 100;
    ctx.fillStyle = isGold
      ? `rgba(243,205,122,${twinkle.toFixed(2)})`
      : `rgba(0,229,160,${(twinkle * 0.85).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export interface RenderPromoOptions {
  showInviteCode?: boolean;
  inviteCode?: string;
}

export function renderPromoFrame(
  ctx: CanvasRenderingContext2D,
  tSec: number,
  assets: PromoAssetMap,
  options: RenderPromoOptions = {},
): void {
  const W = PROMO_WIDTH;
  const H = PROMO_HEIGHT;
  const t = Math.max(0, Math.min(PROMO_DURATION_SEC, tSec));

  // Base obsidian cinema gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#07080D');
  bg.addColorStop(0.55, '#0B0D14');
  bg.addColorStop(1, '#05070B');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle emerald atmosphere glow
  const glow = ctx.createRadialGradient(W * 0.5, H * 0.36, 40, W * 0.5, H * 0.36, 520);
  glow.addColorStop(0, 'rgba(0,229,160,0.16)');
  glow.addColorStop(1, 'rgba(0,229,160,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Determine scene
  let scene = PROMO_SCENES[0];
  for (const s of PROMO_SCENES) {
    if (t >= s.startSec && t < s.endSec) {
      scene = s;
      break;
    }
  }
  if (t >= PROMO_DURATION_SEC) scene = PROMO_SCENES[PROMO_SCENES.length - 1];

  const localT = t - scene.startSec;
  const dur = scene.endSec - scene.startSec;
  const p = clamp01(localT / dur);
  const fadeOut = p > 0.88 && scene.id !== 'newyear' ? 1 - (p - 0.88) / 0.12 : 1;
  const fadeIn = p < 0.1 ? p / 0.1 : 1;
  const sceneAlpha = Math.min(fadeIn, fadeOut);

  ctx.save();
  ctx.globalAlpha = sceneAlpha;

  if (scene.id === 'hook') {
    drawCoverImage(ctx, assets.hero, 0, 0, W, H, 1.04 + p * 0.12, 0.72, -p * 24);
    const vig = ctx.createLinearGradient(0, 0, 0, H);
    vig.addColorStop(0, 'rgba(5,7,11,0.82)');
    vig.addColorStop(0.45, 'rgba(5,7,11,0.34)');
    vig.addColorStop(1, 'rgba(5,7,11,0.92)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    drawParticles(ctx, t, 28, 0.35);

    const enter = easeOutCubic(localT / 0.9);
    ctx.save();
    ctx.globalAlpha = enter;
    // Glowing crest ring
    ctx.strokeStyle = 'rgba(0,229,160,0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(W / 2, 430, 86, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * easeOutCubic(localT / 1.3));
    ctx.stroke();

    ctx.font = '800 44px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('IC', W / 2, 432);
    ctx.restore();

    drawTitleBlock(ctx, 'Introducing IronCrew', '2027 starts with', 'discipline.', 640, localT / 0.95);
    drawPill(ctx, 'TRAIN · FUEL · CREW · RECOVER', W / 2, 870, 'rgba(0,229,160,0.1)', 'rgba(0,229,160,0.38)', '#00E5A0');
    drawBrandWatermark(ctx, W);
  } else if (scene.id === 'train') {
    drawCoverImage(ctx, assets.hero, 0, 0, W, H, 1.15, 0.2);
    const enter = easeOutCubic(localT / 0.65);
    const cardY = 230 + (1 - enter) * 70;

    drawGlassCard(ctx, 84, cardY, W - 168, 560, 38);
    ctx.save();
    drawRoundedRect(ctx, 98, cardY + 14, W - 196, 532, 30);
    ctx.clip();
    drawCoverImage(ctx, assets.train, 98, cardY + 14, W - 196, 532, 1.03 + p * 0.06, 0.96);
    ctx.restore();

    // Floating PR badge
    const badgeScale = easeOutCubic((localT - 0.5) / 0.5);
    if (badgeScale > 0.02) {
      drawPill(ctx, 'NEW PR · +5 KG', W - 190, cardY + 58, 'rgba(0,229,160,0.2)', 'rgba(0,229,160,0.8)', '#00E5A0');
    }

    drawTitleBlock(ctx, 'Train Tab', '350+ offline lifts.', 'Zero fluff.', 880, localT / 0.8);
    drawPill(ctx, 'SWIPE DECK · SMART REST CHIME', W / 2, 1105, 'rgba(255,255,255,0.06)', 'rgba(255,255,255,0.16)', '#E2E8F0');
    drawBrandWatermark(ctx, W);
  } else if (scene.id === 'fuel') {
    drawCoverImage(ctx, assets.food, 0, 0, W, H, 1.06 + p * 0.08, 0.24);
    const enter = easeOutCubic(localT / 0.65);
    const cardY = 220 + (1 - enter) * 60;
    drawGlassCard(ctx, 64, cardY, W - 128, 570, 36);

    // Live animated Fuel UI Card
    ctx.save();
    ctx.textAlign = 'left';
    ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#00E5A0';
    ctx.fillText('DAILY FUEL TARGET', 108, cardY + 58);

    const ringP = easeOutCubic(localT / 1.8);
    const cal = Math.round(1840 * ringP);
    const rCx = W / 2;
    const rCy = cardY + 215;
    ctx.lineWidth = 18;
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.arc(rCx, rCy, 108, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#00E5A0';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(rCx, rCy, 108, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * 0.84 * ringP);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = '800 54px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(cal.toLocaleString('en-US'), rCx, rCy - 6);
    ctx.font = '500 20px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = 'rgba(226,232,240,0.7)';
    ctx.fillText('/ 2,200 kcal', rCx, rCy + 34);

    // Macro bars
    const macros = [
      { label: 'Protein', val: '142g / 155g', pct: 0.92 * ringP, color: '#00E5A0' },
      { label: 'Carbs', val: '198g / 240g', pct: 0.82 * ringP, color: '#60A5FA' },
      { label: 'Water', val: '3.2L / 3.5L', pct: 0.91 * ringP, color: '#38BDF8' },
    ];
    macros.forEach((m, i) => {
      const by = cardY + 382 + i * 58;
      ctx.textAlign = 'left';
      ctx.font = '600 18px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#E2E8F0';
      ctx.fillText(m.label, 108, by);
      ctx.textAlign = 'right';
      ctx.font = '600 17px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = m.color;
      ctx.fillText(m.val, W - 108, by);
      drawRoundedRect(ctx, 108, by + 14, W - 216, 12, 6);
      ctx.fillStyle = 'rgba(255,255,255,0.09)';
      ctx.fill();
      drawRoundedRect(ctx, 108, by + 14, Math.max(12, (W - 216) * m.pct), 12, 6);
      ctx.fillStyle = m.color;
      ctx.fill();
    });
    ctx.restore();

    drawTitleBlock(ctx, 'Dedicated Fuel Tab', '657 Indian foods.', 'Fuel in one tap.', 875, localT / 0.8);
    drawPill(ctx, 'FRUITS · JUICES · MACROS · WATER', W / 2, 1105, 'rgba(0,229,160,0.1)', 'rgba(0,229,160,0.35)', '#00E5A0');
    drawBrandWatermark(ctx, W);
  } else if (scene.id === 'crew') {
    drawCoverImage(ctx, assets.poster, 0, 0, W, H, 1.08, 0.25);
    const enter = easeOutCubic(localT / 0.6);
    const cardY = 190 + (1 - enter) * 60;

    // 5-member roster strip
    drawGlassCard(ctx, 56, cardY, W - 112, 150, 28);
    const members = [
      { initial: 'S', name: 'Sachin', streak: '14d', crown: true },
      { initial: 'R', name: 'Rohan', streak: '11d', crown: false },
      { initial: 'A', name: 'Amit', streak: '9d', crown: false },
      { initial: 'K', name: 'Karan', streak: '7d', crown: false },
      { initial: 'V', name: 'Vikram', streak: '12d', crown: false },
    ];
    members.forEach((m, i) => {
      const mx = 114 + i * 123;
      const my = cardY + 62;
      ctx.save();
      ctx.beginPath();
      ctx.arc(mx, my, 30, 0, Math.PI * 2);
      ctx.fillStyle = m.crown ? 'rgba(0,229,160,0.22)' : 'rgba(255,255,255,0.08)';
      ctx.fill();
      ctx.strokeStyle = m.crown ? '#00E5A0' : 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.font = '700 22px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(m.initial, mx, my + 1);

      ctx.font = '600 15px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#E2E8F0';
      ctx.fillText(m.name, mx, my + 48);
      ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#00E5A0';
      ctx.fillText(m.streak, mx, my + 68);
      ctx.restore();
    });

    // Crew mockup below
    drawGlassCard(ctx, 84, cardY + 178, W - 168, 415, 34);
    ctx.save();
    drawRoundedRect(ctx, 98, cardY + 192, W - 196, 387, 26);
    ctx.clip();
    drawCoverImage(ctx, assets.crew, 98, cardY + 192, W - 196, 387, 1.04 + p * 0.06, 0.96);
    ctx.restore();

    drawTitleBlock(ctx, 'Live 5-Member Crew', 'Five lifters.', 'Unbreakable streaks.', 875, localT / 0.8);
    drawPill(ctx, 'POSTERS · WORKING VOLUME · PR ALERTS', W / 2, 1105, 'rgba(243,205,122,0.12)', 'rgba(243,205,122,0.45)', '#F3CD7A');
    drawBrandWatermark(ctx, W);
  } else if (scene.id === 'recovery') {
    drawCoverImage(ctx, assets.recovery, 0, 0, W, H, 1.06 + p * 0.08, 0.3);
    const enter = easeOutCubic(localT / 0.65);
    const rY = 470 + (1 - enter) * 50;
    const score = Math.round(92 * easeOutCubic(localT / 1.5));

    ctx.save();
    drawGlassCard(ctx, 110, 210, W - 220, 560, 42);
    ctx.lineWidth = 22;
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.arc(W / 2, rY, 152, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#00E5A0';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(W / 2, rY, 152, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * 0.92 * easeOutCubic(localT / 1.5));
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = '800 84px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(`${score}%`, W / 2, rY + 8);
    ctx.font = '700 22px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#00E5A0';
    ctx.fillText('PEAK READINESS', W / 2, rY + 58);

    ctx.font = '500 18px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = 'rgba(226,232,240,0.8)';
    ctx.fillText('HRV 78 ms  ·  Sleep 8h 12m  ·  9,420 Steps', W / 2, rY + 225);
    ctx.restore();

    drawTitleBlock(ctx, 'Recovery & Vitals', 'Train hard.', 'Recover smarter.', 875, localT / 0.8);
    drawPill(ctx, 'HEALTH CONNECT · 100% ON-DEVICE', W / 2, 1105, 'rgba(0,229,160,0.1)', 'rgba(0,229,160,0.35)', '#00E5A0');
    drawBrandWatermark(ctx, W);
  } else if (scene.id === 'progress') {
    drawCoverImage(ctx, assets.poster, 0, 0, W, H, 1.12, 0.22);
    const enter = easeOutCubic(localT / 0.65);

    // Side-by-side Strength + Transform cards
    drawGlassCard(ctx, 48, 250 + (1 - enter) * 60, 298, 520, 32);
    ctx.save();
    drawRoundedRect(ctx, 60, 262 + (1 - enter) * 60, 274, 496, 24);
    ctx.clip();
    drawCoverImage(ctx, assets.progress, 60, 262 + (1 - enter) * 60, 274, 496, 1.08 + p * 0.06, 0.95);
    ctx.restore();

    drawGlassCard(ctx, 374, 290 + (1 - enter) * 80, 298, 520, 32);
    ctx.save();
    drawRoundedRect(ctx, 386, 302 + (1 - enter) * 80, 274, 496, 24);
    ctx.clip();
    drawCoverImage(ctx, assets.transform, 386, 302 + (1 - enter) * 80, 274, 496, 1.08 + p * 0.06, 0.95);
    ctx.restore();

    drawPill(ctx, 'STRENGTH', 197, 224, 'rgba(0,229,160,0.16)', 'rgba(0,229,160,0.55)', '#00E5A0');
    drawPill(ctx, 'TRANSFORM', 523, 262, 'rgba(255,255,255,0.08)', 'rgba(255,255,255,0.28)', '#FFFFFF');

    drawTitleBlock(ctx, 'Progress & Vault', 'Proof stays on', 'your phone.', 885, localT / 0.8);
    drawPill(ctx, '1RM CURVES · PRIVATE PHOTO VAULT', W / 2, 1110, 'rgba(0,229,160,0.1)', 'rgba(0,229,160,0.35)', '#00E5A0');
    drawBrandWatermark(ctx, W);
  } else if (scene.id === 'themes') {
    // Diagonal wipe between Obsidian Dark & Porcelain Light
    const wipe = easeInOutQuad(clamp01((localT - 0.15) / 1.9));
    const splitX = W * (0.12 + wipe * 0.76);

    // Left: Obsidian Dark
    ctx.fillStyle = '#090A0F';
    ctx.fillRect(0, 0, W, H);
    drawGlassCard(ctx, 68, 250, W - 136, 510, 36, false);
    drawCoverImage(ctx, assets.crew, 96, 280, W - 192, 450, 1.04, 0.82);

    // Right clipped: Porcelain Light
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(splitX + 85, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, H);
    ctx.lineTo(splitX - 85, H);
    ctx.closePath();
    ctx.clip();

    ctx.fillStyle = '#F3F4F8';
    ctx.fillRect(0, 0, W, H);
    drawGlassCard(ctx, 68, 250, W - 136, 510, 36, true);
    drawCoverImage(ctx, assets.train, 96, 280, W - 192, 450, 1.04, 0.92);
    ctx.restore();

    // Glowing diagonal seam
    ctx.save();
    ctx.strokeStyle = '#00E5A0';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(splitX + 85, 0);
    ctx.lineTo(splitX - 85, H);
    ctx.stroke();
    ctx.restore();

    // Contrast pill behind headline
    drawRoundedRect(ctx, 64, 835, W - 128, 240, 32);
    ctx.fillStyle = 'rgba(7,8,13,0.86)';
    ctx.fill();
    drawTitleBlock(ctx, 'Dual Glass Themes', 'Obsidian Dark.', 'Porcelain Light.', 890, localT / 0.7);
    drawPill(ctx, '1-TAP SWITCH · ZERO FLASH', W / 2, 1130, 'rgba(7,8,13,0.88)', 'rgba(0,229,160,0.48)', '#00E5A0');
    drawBrandWatermark(ctx, W, wipe > 0.7);
  } else {
    // FINALE: Happy New Year 2027
    const fGlow = ctx.createRadialGradient(W / 2, H * 0.42, 20, W / 2, H * 0.42, 540);
    fGlow.addColorStop(0, 'rgba(243,205,122,0.22)');
    fGlow.addColorStop(0.45, 'rgba(0,229,160,0.12)');
    fGlow.addColorStop(1, 'rgba(5,7,11,0)');
    ctx.fillStyle = fGlow;
    ctx.fillRect(0, 0, W, H);

    drawParticles(ctx, t, 46, 0.65);

    const e1 = easeOutCubic(localT / 0.75);
    const e2 = easeOutCubic((localT - 0.35) / 0.85);
    const e3 = easeOutCubic((localT - 0.8) / 0.8);

    // Crest emblem
    ctx.save();
    ctx.globalAlpha = e1;
    ctx.strokeStyle = 'rgba(243,205,122,0.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(W / 2, 310, 74, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = '800 42px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('IC', W / 2, 312);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = e2;
    ctx.textAlign = 'center';
    ctx.font = '600 24px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = 'rgba(226,232,240,0.92)';
    ctx.fillText('Show up. Log every rep. Fuel the grind.', W / 2, 470);

    const goldGrad = ctx.createLinearGradient(120, 560, W - 120, 680);
    goldGrad.addColorStop(0, '#FDE68A');
    goldGrad.addColorStop(0.5, '#F3CD7A');
    goldGrad.addColorStop(1, '#00E5A0');

    ctx.font = '800 54px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('HAPPY NEW YEAR', W / 2, 575);

    ctx.font = '900 132px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = goldGrad;
    ctx.fillText('2027', W / 2, 710);

    ctx.font = '500 24px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = 'rgba(226,232,240,0.85)';
    ctx.fillText('Wishing you strength, consistency', W / 2, 818);
    ctx.fillText('& an unstoppable year ahead.', W / 2, 854);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = e3;
    if (options.showInviteCode && options.inviteCode) {
      drawPill(
        ctx,
        `JOIN CREW · ${options.inviteCode.toUpperCase()}`,
        W / 2,
        960,
        'rgba(0,229,160,0.14)',
        'rgba(0,229,160,0.65)',
        '#00E5A0',
      );
    } else {
      drawPill(
        ctx,
        'IRONCREW · TRAIN WITH YOUR CREW',
        W / 2,
        960,
        'rgba(243,205,122,0.12)',
        'rgba(243,205,122,0.55)',
        '#F3CD7A',
      );
    }

    ctx.font = '500 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = 'rgba(148,163,184,0.85)';
    ctx.textAlign = 'center';
    ctx.fillText('Crafted by Sachin Nawale', W / 2, 1185);
    ctx.restore();
  }

  ctx.restore();

  // Subtle bottom progress hairline
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(48, H - 36, W - 96, 4);
  ctx.fillStyle = t >= 29.2 ? '#F3CD7A' : '#00E5A0';
  ctx.fillRect(48, H - 36, (W - 96) * (t / PROMO_DURATION_SEC), 4);
}

/**
 * Lightweight 100% free Web Audio API soundtrack generator (124 BPM dark-fitness groove
 * + warm champagne-gold chime chord swell for the New Year 2027 finale).
 */
export class PromoBeatEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;
  private schedulerId: number | null = null;
  private startedAt = 0;
  private offsetSec = 0;
  private lastStep = -1;
  private finalePlayed = false;
  private muted = false;

  ensureContext(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }
    try {
      const AudioCtor =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      this.ctx = new AudioCtor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);
      this.streamDest = this.ctx.createMediaStreamDestination();
      this.masterGain.connect(this.streamDest);
      return this.ctx;
    } catch {
      return null;
    }
  }

  getMediaStream(): MediaStream | null {
    this.ensureContext();
    return this.streamDest?.stream ?? null;
  }

  setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
  }

  start(fromSec = 0): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    this.stopScheduler();
    this.offsetSec = fromSec;
    this.startedAt = ctx.currentTime;
    this.lastStep = Math.floor(fromSec * 8.266) - 1;
    this.finalePlayed = fromSec >= 29.2;

    this.schedulerId = window.setInterval(() => {
      if (!this.ctx || !this.masterGain) return;
      const elapsed = this.offsetSec + (this.ctx.currentTime - this.startedAt);
      if (elapsed >= PROMO_DURATION_SEC) {
        this.stopScheduler();
        return;
      }

      // 124 BPM sixteenth-note grid (~8.266 steps/sec)
      const step = Math.floor(elapsed * 8.266);
      if (step > this.lastStep) {
        this.lastStep = step;
        const now = this.ctx.currentTime;
        const inFinale = elapsed >= 29.2;

        if (!inFinale) {
          // Punchy sub kick on every quarter beat
          if (step % 4 === 0) this.playKick(now, 0.72);
          // Crisp offbeat hi-hat
          if (step % 2 === 1) this.playHat(now, step % 4 === 2 ? 0.14 : 0.07);
          // Deep fitness bass pulse
          if (step % 4 === 0 || step % 16 === 10) {
            const notes = [55, 55, 65.41, 49]; // A1, A1, C2, G1
            const barIdx = Math.floor(step / 16) % notes.length;
            this.playBass(now, notes[barIdx], 0.24);
          }
          // Subtle emerald pluck accent on scene changes
          if (step % 32 === 0) this.playPluck(now, 440, 0.14);
        } else if (!this.finalePlayed) {
          this.finalePlayed = true;
          this.playNewYearChord(now);
        }
      }
    }, 28);
  }

  private playKick(at: number, vol: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, at);
    osc.frequency.exponentialRampToValueAtTime(42, at + 0.12);
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.22);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(at);
    osc.stop(at + 0.24);
  }

  private playHat(at: number, vol: number): void {
    if (!this.ctx || !this.masterGain) return;
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.045);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 7200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.04);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(at);
  }

  private playBass(at: number, freq: number, vol: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, at);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, at);
    filter.frequency.exponentialRampToValueAtTime(110, at + 0.22);
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.24);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start(at);
    osc.stop(at + 0.26);
  }

  private playPluck(at: number, freq: number, vol: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, at);
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.35);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(at);
    osc.stop(at + 0.38);
  }

  private playNewYearChord(at: number): void {
    if (!this.ctx || !this.masterGain) return;
    // Uplifting A major 9 shimmer chord for the 2027 finale
    const chord = [220, 277.18, 329.63, 415.3, 493.88, 659.25];
    chord.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx < 3 ? 'triangle' : 'sine';
      const delay = idx * 0.05;
      osc.frequency.setValueAtTime(freq, at + delay);
      g.gain.setValueAtTime(0.001, at + delay);
      g.gain.linearRampToValueAtTime(0.11, at + delay + 0.28);
      g.gain.exponentialRampToValueAtTime(0.001, at + delay + 4.4);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(at + delay);
      osc.stop(at + delay + 4.5);
    });
  }

  stopScheduler(): void {
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  dispose(): void {
    this.stopScheduler();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.streamDest = null;
    }
  }
}
