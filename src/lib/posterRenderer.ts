import { formatDate } from './format';
import type { ReleaseRecord } from '../types';

export type PosterThemeMode = 'coming-soon' | 'released-now';

export interface PosterRenderOptions {
  mode: PosterThemeMode;
  trackName: string;
  artistName: string;
  releaseDate?: string;
  badgeText?: string;
  coverArtUrl?: string | null;
  showReleaseDate?: boolean;
  siteUrlText?: string;
}

const POSTER_W = 1080;
const POSTER_H = 1350;
const DSP_FOOTER_TEXT = 'SPOTIFY · APPLE MUSIC · YOUTUBE MUSIC · AMAZON MUSIC';

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length === maxLines - 1) {
        let remaining = [word, ...words.slice(i + 1)].join(' ');
        while (remaining.length > 0 && ctx.measureText(remaining).width > maxWidth) {
          remaining = `${remaining.slice(0, -2).trimEnd()}…`;
        }
        lines.push(remaining);
        return lines;
      }
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

function fitTextTwoLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxFontSize: number,
  minFontSize: number,
  fontFamily: string,
  weight: string,
): { fontSize: number; lines: string[] } {
  let fontSize = maxFontSize;
  while (fontSize >= minFontSize) {
    ctx.font = `${weight} ${fontSize}px ${fontFamily}`;
    const lines = wrapLines(ctx, text, maxWidth, 2);
    const fits = lines.every((l) => ctx.measureText(l).width <= maxWidth + 2);
    if (fits && !lines[lines.length - 1]?.endsWith('…')) {
      return { fontSize, lines };
    }
    fontSize -= 2;
  }
  ctx.font = `${weight} ${minFontSize}px ${fontFamily}`;
  return { fontSize: minFontSize, lines: wrapLines(ctx, text, maxWidth, 2) };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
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

function measureTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  letterSpacing: number,
): number {
  const chars = Array.from(text);
  if (chars.length === 0) return 0;
  let total = 0;
  for (let i = 0; i < chars.length; i++) {
    total += ctx.measureText(chars[i]).width;
    if (i < chars.length - 1) total += letterSpacing;
  }
  return total;
}

function drawTrackedCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  letterSpacing: number,
) {
  const chars = Array.from(text);
  if (chars.length === 0) return;
  const totalWidth = measureTrackedText(ctx, text, letterSpacing);
  let cursorX = centerX - totalWidth / 2;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cursorX, y);
    cursorX += ctx.measureText(chars[i]).width + letterSpacing;
  }
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  color: string,
) {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4 - Math.PI / 2;
    const radius = i % 2 === 0 ? outerR : innerR;
    const px = cx + Math.cos(angle) * radius;
    const py = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawWavoraTopLeftBrand(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  const scale = 0.48;
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Geometric W A V O R A wordmark (chevron open 'A' matching brand identity & reference poster)
  ctx.strokeStyle = '#f4f1f8';
  ctx.lineWidth = 10.5;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 10;

  // W
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.lineTo(25, 56);
  ctx.lineTo(44, 21);
  ctx.lineTo(63, 56);
  ctx.lineTo(88, 6);
  ctx.stroke();

  // A (chevron)
  ctx.beginPath();
  ctx.moveTo(95, 57);
  ctx.lineTo(124, 5);
  ctx.lineTo(153, 57);
  ctx.stroke();

  // V
  ctx.beginPath();
  ctx.moveTo(160, 6);
  ctx.lineTo(189, 58);
  ctx.lineTo(218, 6);
  ctx.stroke();

  // O
  ctx.beginPath();
  ctx.arc(256, 31, 25, 0, Math.PI * 2);
  ctx.stroke();

  // R
  ctx.beginPath();
  ctx.moveTo(301, 6);
  ctx.lineTo(331, 6);
  ctx.bezierCurveTo(346, 6, 355, 13, 355, 24);
  ctx.bezierCurveTo(355, 34, 346, 40, 331, 40);
  ctx.lineTo(304, 40);
  ctx.lineTo(304, 58);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(331, 40);
  ctx.lineTo(354, 58);
  ctx.stroke();

  // A (chevron)
  ctx.beginPath();
  ctx.moveTo(365, 57);
  ctx.lineTo(394, 5);
  ctx.lineTo(423, 57);
  ctx.stroke();

  // Subtle divider line + spaced L I V E below wordmark
  ctx.strokeStyle = 'rgba(228, 223, 233, 0.45)';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(4, 92);
  ctx.lineTo(256, 92);
  ctx.stroke();

  ctx.fillStyle = '#d9d3e3';
  ctx.font = '600 28px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  drawTrackedCenteredText(ctx, 'LIVE', 350, 93, 18);

  // Purple-blue vertical audio waveform icon on right of wordmark
  const waveGrad = ctx.createLinearGradient(448, 0, 560, 80);
  waveGrad.addColorStop(0, '#5a55c8');
  waveGrad.addColorStop(0.55, '#7c6de0');
  waveGrad.addColorStop(1, '#987ee8');
  ctx.strokeStyle = waveGrad;
  ctx.lineWidth = 10.5;
  ctx.lineCap = 'round';

  const bars = [
    { bx: 454, half: 12 },
    { bx: 474, half: 25 },
    { bx: 494, half: 38 },
    { bx: 514, half: 49 },
    { bx: 534, half: 33 },
    { bx: 554, half: 22 },
    { bx: 574, half: 11 },
  ];
  for (const bar of bars) {
    ctx.beginPath();
    ctx.moveTo(bar.bx, 34 - bar.half);
    ctx.lineTo(bar.bx, 34 + bar.half);
    ctx.stroke();
  }

  ctx.restore();
}

function drawWireframeWaveRibbon(ctx: CanvasRenderingContext2D, centerY: number) {
  ctx.save();

  // Horizontal axis line spanning full canvas behind artwork
  ctx.strokeStyle = 'rgba(220, 178, 224, 0.36)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, centerY);
  ctx.lineTo(POSTER_W, centerY);
  ctx.stroke();

  const strands = 13;
  const sampleCount = 135;

  const waveY = (x: number, strandIdx: number): number => {
    const t = strandIdx / (strands - 1);
    const shiftX = (t - 0.5) * 145;
    const sx = x - shiftX;

    // Left harmonic crest (peaks around x = 155, dips near center)
    const leftEnv = Math.exp(-Math.pow((sx - 135) / 145, 2));
    const leftOsc = Math.sin((sx - 20) * 0.0175 + t * 0.72);
    const leftVal = -leftEnv * (145 * leftOsc + 42 * Math.sin(sx * 0.032 - t));

    // Right harmonic crest (sweeps up into dramatic peak on right edge)
    const rightEnv = Math.exp(-Math.pow((sx - 960) / 185, 2));
    const rightOsc = Math.sin((sx - 770) * 0.0185 - t * 0.65);
    const rightVal = rightEnv * (185 * rightOsc + 48 * Math.cos(sx * 0.028 + t));

    // Vertical perspective fan inside ribbon
    const fanOffset = (t - 0.5) * 16 * (leftEnv + rightEnv);
    return centerY + (leftVal + rightVal) * (0.86 + 0.24 * Math.sin(t * Math.PI)) + fanOffset;
  };

  // Wireframe mesh cross-ribs connecting strands
  ctx.strokeStyle = 'rgba(164, 128, 214, 0.16)';
  ctx.lineWidth = 1.05;
  for (let i = 0; i <= sampleCount; i += 3) {
    const x = (i / sampleCount) * POSTER_W;
    // Skip hidden area deep inside the cover frame for cleaner edges
    if (x > 335 && x < 745) continue;
    ctx.beginPath();
    for (let s = 0; s < strands; s++) {
      const y = waveY(x, s);
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Flowing contour strands
  for (let s = 0; s < strands; s++) {
    const alpha = s === 0 || s === strands - 1 ? 0.44 : 0.26;
    ctx.strokeStyle = `rgba(176, 138, 224, ${alpha})`;
    ctx.lineWidth = s === 0 || s === strands - 1 ? 1.65 : 1.15;
    ctx.beginPath();
    for (let i = 0; i <= sampleCount; i++) {
      const x = (i / sampleCount) * POSTER_W;
      const y = waveY(x, s);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  ctx.restore();
}

function loadCoverImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function renderWavoraPoster(
  canvas: HTMLCanvasElement,
  options: PosterRenderOptions,
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // continue with available system fonts
    }
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  canvas.width = POSTER_W;
  canvas.height = POSTER_H;

  // 1. Deep matte charcoal-plum canvas + subtle radial glow
  ctx.fillStyle = '#131118';
  ctx.fillRect(0, 0, POSTER_W, POSTER_H);

  const centerGlow = ctx.createRadialGradient(540, 745, 40, 540, 745, 580);
  centerGlow.addColorStop(0, 'rgba(128, 80, 182, 0.22)');
  centerGlow.addColorStop(0.55, 'rgba(232, 166, 198, 0.08)');
  centerGlow.addColorStop(1, 'rgba(19, 17, 24, 0)');
  ctx.fillStyle = centerGlow;
  ctx.fillRect(0, 0, POSTER_W, POSTER_H);

  // Subtle architectural grid lines matching reference poster
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 1;
  const gridStep = 108;
  for (let gx = gridStep; gx < POSTER_W; gx += gridStep) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, POSTER_H - 104);
    ctx.stroke();
  }
  for (let gy = gridStep; gy < POSTER_H - 104; gy += gridStep) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(POSTER_W, gy);
    ctx.stroke();
  }
  ctx.restore();

  // 2. Top-left WAVORA LIVE mark + Top-right pill badge
  drawWavoraTopLeftBrand(ctx, 68, 66);

  const defaultBadge = options.mode === 'coming-soon' ? 'NEW RELEASE' : 'OUT NOW';
  const badgeLabel = (options.badgeText?.trim() || defaultBadge).toUpperCase();
  ctx.save();
  ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
  const badgeLetterSpacing = 2.4;
  const labelW = measureTrackedText(ctx, badgeLabel, badgeLetterSpacing);
  const pillH = 54;
  const pillW = Math.min(400, Math.max(228, labelW + 90));
  const pillX = POSTER_W - 68 - pillW;
  const pillY = 66;

  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, pillH / 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
  ctx.fill();
  ctx.strokeStyle = '#e7a4bc';
  ctx.lineWidth = 1.9;
  ctx.stroke();

  const starX = pillX + 36;
  const starY = pillY + pillH / 2;
  drawFourPointStar(ctx, starX, starY, 11, 3.5, '#f6bccb');

  ctx.fillStyle = '#f4eff7';
  ctx.textBaseline = 'middle';
  drawTrackedCenteredText(
    ctx,
    badgeLabel,
    pillX + 26 + (pillW - 26) / 2,
    starY + 1,
    badgeLetterSpacing,
  );
  ctx.restore();

  // 3. Giant 2-Line Display Headline: COMING / SOON. OR RELEASED / NOW.
  const topWord = options.mode === 'coming-soon' ? 'COMING' : 'RELEASED';
  const bottomWord = options.mode === 'coming-soon' ? 'SOON.' : 'NOW.';

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  let topFontSize = options.mode === 'coming-soon' ? 136 : 122;
  const displayFontFamily = '"Bricolage Grotesque", "Plus Jakarta Sans", system-ui, sans-serif';
  while (topFontSize > 86) {
    ctx.font = `800 ${topFontSize}px ${displayFontFamily}`;
    if (ctx.measureText(topWord).width <= POSTER_W - 140) break;
    topFontSize -= 4;
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillText(topWord, POSTER_W / 2, 178);

  const bottomFontSize = 140;
  ctx.font = `800 ${bottomFontSize}px ${displayFontFamily}`;
  ctx.fillStyle = '#f6bccb';
  ctx.shadowColor = 'rgba(246, 188, 203, 0.48)';
  ctx.shadowBlur = 34;
  ctx.fillText(bottomWord, POSTER_W / 2, 314);
  ctx.shadowBlur = 0;
  ctx.fillText(bottomWord, POSTER_W / 2, 314);
  ctx.restore();

  // 4. 3D Wireframe Soundwave Ribbon behind artwork
  const artSize = 492;
  const artX = (POSTER_W - artSize) / 2;
  const artY = 508;
  drawWireframeWaveRibbon(ctx, artY + artSize / 2 + 4);

  // 5. Central Rounded-Square Artwork Card with glowing rose-violet border
  ctx.save();
  ctx.shadowColor = 'rgba(205, 136, 212, 0.46)';
  ctx.shadowBlur = 54;
  drawRoundedRect(ctx, artX, artY, artSize, artSize, 34);
  const artBgGrad = ctx.createLinearGradient(artX, artY, artX + artSize, artY + artSize);
  artBgGrad.addColorStop(0, '#1e1431');
  artBgGrad.addColorStop(0.55, '#24172f');
  artBgGrad.addColorStop(1, '#371b30');
  ctx.fillStyle = artBgGrad;
  ctx.fill();
  ctx.restore();

  const coverImg = options.coverArtUrl ? await loadCoverImage(options.coverArtUrl) : null;
  if (coverImg && coverImg.width > 0 && coverImg.height > 0) {
    ctx.save();
    drawRoundedRect(ctx, artX, artY, artSize, artSize, 34);
    ctx.clip();
    const imgRatio = coverImg.width / coverImg.height;
    let drawW = artSize;
    let drawH = artSize;
    let offsetX = artX;
    let offsetY = artY;
    if (imgRatio > 1) {
      drawW = artSize * imgRatio;
      offsetX = artX - (drawW - artSize) / 2;
    } else {
      drawH = artSize / imgRatio;
      offsetY = artY - (drawH - artSize) / 2;
    }
    ctx.drawImage(coverImg, offsetX, offsetY, drawW, drawH);
    ctx.restore();
  } else {
    ctx.save();
    ctx.fillStyle = '#ddd4e8';
    ctx.font = '500 28px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Drop cover art', POSTER_W / 2, artY + artSize / 2);
    ctx.restore();
  }

  ctx.save();
  drawRoundedRect(ctx, artX, artY, artSize, artSize, 34);
  ctx.strokeStyle = '#e7a9c4';
  ctx.lineWidth = 2.8;
  ctx.stroke();
  ctx.restore();

  // 6. Track Name & Spaced Artist Credit below artwork
  const trackText = (options.trackName.trim() || 'TRACK NAME').toUpperCase();
  const artistText = (options.artistName.trim() || 'ARTIST').toUpperCase();
  const maxTextWidth = POSTER_W - 150;

  const titleFit = fitTextTwoLines(
    ctx,
    trackText,
    maxTextWidth,
    60,
    34,
    '"Bricolage Grotesque", "Plus Jakarta Sans", system-ui, sans-serif',
    '800',
  );

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${titleFit.fontSize}px "Bricolage Grotesque", "Plus Jakarta Sans", system-ui, sans-serif`;

  let cursorY = titleFit.lines.length > 1 ? 1028 : 1044;
  const titleLH = titleFit.fontSize * 1.08;
  for (const line of titleFit.lines) {
    ctx.fillText(line, POSTER_W / 2, cursorY, maxTextWidth);
    cursorY += titleLH;
  }

  // Tracked uppercase artist name (tightens spacing gracefully if name is long)
  let artistFontSize = 27;
  let artistSpacing = 11;
  ctx.font = `600 ${artistFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  while (
    measureTrackedText(ctx, artistText, artistSpacing) > maxTextWidth &&
    (artistSpacing > 2 || artistFontSize > 18)
  ) {
    if (artistSpacing > 2) artistSpacing -= 1;
    else {
      artistFontSize -= 1;
      ctx.font = `600 ${artistFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    }
  }

  const artistY = cursorY + (titleFit.lines.length > 1 ? 12 : 18);
  ctx.fillStyle = '#f6bccb';
  drawTrackedCenteredText(ctx, artistText, POSTER_W / 2, artistY, artistSpacing);

  if (options.showReleaseDate && options.releaseDate) {
    const datePrefix = options.mode === 'coming-soon' ? 'DROPPING' : 'OUT NOW ·';
    const dateLine = `${datePrefix} ${formatDate(options.releaseDate).toUpperCase()}`;
    ctx.font = '600 17px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillStyle = '#c4d1ca';
    drawTrackedCenteredText(ctx, dateLine, POSTER_W / 2, artistY + 42, 4.5);
  }
  ctx.restore();

  // 7. Bottom Footer Bar (wavora.live left + DSP lineup right)
  ctx.save();
  const footerTop = POSTER_H - 104;
  ctx.fillStyle = '#0e0c14';
  ctx.fillRect(0, footerTop, POSTER_W, POSTER_H - footerTop);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, footerTop);
  ctx.lineTo(POSTER_W, footerTop);
  ctx.stroke();

  const footerMidY = footerTop + (POSTER_H - footerTop) / 2;
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#f0ebf5';
  ctx.font = '600 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(options.siteUrlText || 'wavora.live', 68, footerMidY);

  ctx.fillStyle = '#cbc3d6';
  ctx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(DSP_FOOTER_TEXT, POSTER_W - 68, footerMidY);
  ctx.restore();
}

export function getDefaultPosterMode(release: ReleaseRecord): PosterThemeMode {
  return release.status === 'Live' ? 'released-now' : 'coming-soon';
}
