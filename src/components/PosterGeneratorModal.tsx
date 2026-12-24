import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';
import { formatDate } from '../lib/format';
import type { ReleaseRecord } from '../types';
import { Modal } from './ui';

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
        // Fit remaining text on last line with ellipsis if needed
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

export function PosterGeneratorModal({
  open,
  onClose,
  release,
}: {
  open: boolean;
  onClose: () => void;
  release: ReleaseRecord | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [customArtUrl, setCustomArtUrl] = useState<string | null>(null);
  const [customTagline, setCustomTagline] = useState('RELEASING SOON');
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCustomArtUrl(null);
    setCustomTagline('RELEASING SOON');
  }, [open, release?.id]);

  const drawPoster = useCallback(async () => {
    if (!canvasRef.current || !release) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 1080;
    const H = 1350;
    canvas.width = W;
    canvas.height = H;

    // Dusk -> Plum radial backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, '#16141d');
    bgGrad.addColorStop(0.55, '#31214d');
    bgGrad.addColorStop(1, '#14121b');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    const orb1 = ctx.createRadialGradient(840, 220, 40, 840, 220, 520);
    orb1.addColorStop(0, 'rgba(243, 180, 207, 0.34)');
    orb1.addColorStop(0.55, 'rgba(106, 76, 147, 0.22)');
    orb1.addColorStop(1, 'rgba(28, 21, 48, 0)');
    ctx.fillStyle = orb1;
    ctx.fillRect(0, 0, W, H);

    const orb2 = ctx.createRadialGradient(180, 1140, 40, 180, 1140, 480);
    orb2.addColorStop(0, 'rgba(255, 217, 199, 0.28)');
    orb2.addColorStop(1, 'rgba(28, 21, 48, 0)');
    ctx.fillStyle = orb2;
    ctx.fillRect(0, 0, W, H);

    // Subtle outer frame
    ctx.save();
    drawRoundedRect(ctx, 42, 42, W - 84, H - 84, 44);
    ctx.strokeStyle = 'rgba(251, 244, 250, 0.16)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Header pill badge ("RELEASING SOON")
    ctx.save();
    const pillText = (customTagline.trim() || 'RELEASING SOON').toUpperCase();
    ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
    const pillW = Math.min(480, Math.max(240, ctx.measureText(pillText).width + 64));
    const pillX = 92;
    const pillY = 92;
    const pillGrad = ctx.createLinearGradient(pillX, pillY, pillX + pillW, pillY + 56);
    pillGrad.addColorStop(0, '#c4d1ca');
    pillGrad.addColorStop(0.52, '#cfa7b8');
    pillGrad.addColorStop(1, '#b1a2c9');
    drawRoundedRect(ctx, pillX, pillY, pillW, 56, 28);
    ctx.fillStyle = pillGrad;
    ctx.fill();
    ctx.fillStyle = '#16141d';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(pillText, pillX + pillW / 2, pillY + 29);
    ctx.restore();

    // Brand mark right
    ctx.save();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.font = '800 36px "Bricolage Grotesque", system-ui, sans-serif';
    ctx.fillStyle = '#e4dfe9';
    ctx.fillText('WAVORA LIVE', W - 92, 120);
    ctx.restore();

    // Artwork container
    const artSize = 660;
    const artX = (W - artSize) / 2;
    const artY = 196;

    // Soft glow behind artwork
    ctx.save();
    ctx.shadowColor = 'rgba(243, 180, 207, 0.35)';
    ctx.shadowBlur = 70;
    drawRoundedRect(ctx, artX, artY, artSize, artSize, 42);
    ctx.fillStyle = '#201c2a';
    ctx.fill();
    ctx.restore();

    // Load cover image
    const artSource = customArtUrl || release.coverArtUrl;
    if (artSource) {
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          ctx.save();
          drawRoundedRect(ctx, artX, artY, artSize, artSize, 42);
          ctx.clip();
          const imgRatio = img.width / img.height;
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
          ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
          ctx.restore();
          resolve();
        };
        img.onerror = () => resolve();
        img.src = artSource;
      });
    }

    // Crisp specular border on artwork
    ctx.save();
    drawRoundedRect(ctx, artX, artY, artSize, artSize, 42);
    ctx.strokeStyle = 'rgba(251, 244, 250, 0.25)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    // Auto-scaled wrapped Track / Release Title (max 2 lines)
    const maxTextWidth = W - 184;
    const titleFit = fitTextTwoLines(
      ctx,
      release.releaseName,
      maxTextWidth,
      78,
      36,
      '"Bricolage Grotesque", system-ui, sans-serif',
      '800',
    );
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#e4dfe9';
    ctx.font = `800 ${titleFit.fontSize}px "Bricolage Grotesque", system-ui, sans-serif`;
    let cursorY = artY + artSize + 54;
    const titleLineHeight = titleFit.fontSize * 1.08;
    for (const line of titleFit.lines) {
      ctx.fillText(line, W / 2, cursorY, maxTextWidth);
      cursorY += titleLineHeight;
    }

    // Auto-scaled wrapped Artist Name (max 2 lines)
    const artistFull = release.featuredArtists
      ? `${release.mainArtist} feat. ${release.featuredArtists}`
      : release.mainArtist;
    const artistFit = fitTextTwoLines(
      ctx,
      artistFull,
      maxTextWidth,
      40,
      24,
      '"Plus Jakarta Sans", system-ui, sans-serif',
      '600',
    );
    cursorY += 16;
    ctx.fillStyle = '#cfa7b8';
    ctx.font = `600 ${artistFit.fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    const artistLineHeight = artistFit.fontSize * 1.22;
    for (const line of artistFit.lines) {
      ctx.fillText(line, W / 2, cursorY, maxTextWidth);
      cursorY += artistLineHeight;
    }
    ctx.restore();

    // Bottom release date strip (clean, NO "100% royalties" or "150+ DSPs" claims!)
    ctx.save();
    const stripY = H - 150;
    ctx.strokeStyle = 'rgba(251, 244, 250, 0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(92, stripY);
    ctx.lineTo(W - 92, stripY);
    ctx.stroke();

    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#c4d1ca';
    ctx.font = '700 28px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(formatDate(release.releaseDate), 92, stripY + 46);

    ctx.fillStyle = '#a198ac';
    ctx.font = '500 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(
      `${release.releaseType} · ${release.labelName}`.slice(0, 40),
      W - 92,
      stripY + 46,
    );
    ctx.restore();
  }, [release, customArtUrl, customTagline]);

  useEffect(() => {
    if (open && release) {
      void drawPoster();
    }
  }, [open, release, drawPoster]);

  function handleCustomArt(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomArtUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  function handleDownload() {
    if (!canvasRef.current || !release) return;
    setDownloading(true);
    try {
      const link = document.createElement('a');
      const slug = release.releaseName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
      link.download = `${slug || 'release'}-releasing-soon.png`;
      link.href = canvasRef.current.toDataURL('image/png');
      link.click();
    } finally {
      setDownloading(false);
    }
  }

  if (!release) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Releasing Soon Poster Generator"
      subtitle="Upload custom artwork or download your formatted vertical announcement poster (1080 × 1350 PNG)."
      maxWidth="max-w-4xl"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 flex justify-center">
          <canvas
            ref={canvasRef}
            className="w-full max-w-[380px] aspect-[4/5] rounded-2xl border border-white/15 shadow-2xl bg-[#16141d]"
          />
        </div>
        <div className="lg:col-span-5 space-y-5">
          <div>
            <p className="text-xs font-medium text-[#a198ac]">Release Preview</p>
            <p className="mt-1 font-display text-xl font-bold text-[#e4dfe9]">{release.releaseName}</p>
            <p className="text-sm text-[#cfa7b8]">
              {release.mainArtist}
              {release.featuredArtists ? ` feat. ${release.featuredArtists}` : ''}
            </p>
          </div>

          <label className="block">
            <span className="text-xs font-medium text-[#a198ac]">Top Banner Text</span>
            <input
              type="text"
              maxLength={24}
              value={customTagline}
              onChange={(e) => setCustomTagline(e.target.value)}
              placeholder="RELEASING SOON"
              className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm uppercase"
            />
          </label>

          <div className="space-y-2.5">
            <p className="text-xs font-medium text-[#a198ac]">Custom Poster Artwork</p>
            <label className="flex items-center justify-center gap-2 w-full rounded-2xl border border-dashed border-[#cfa7b8]/40 bg-[#cfa7b8]/8 hover:bg-[#cfa7b8]/14 px-4 py-4 text-xs font-semibold text-[#e4dfe9] cursor-pointer transition-colors">
              <Upload className="w-4 h-4 text-[#cfa7b8]" />
              <span>{customArtUrl ? 'Replace Custom Artwork' : 'Upload Custom Cover Art'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleCustomArt}
                className="sr-only"
              />
            </label>
            {customArtUrl && (
              <button
                type="button"
                onClick={() => setCustomArtUrl(null)}
                className="inline-flex items-center gap-1.5 text-xs text-[#a198ac] hover:text-[#e4dfe9] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore release default artwork</span>
              </button>
            )}
          </div>

          <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5 text-xs text-[#a198ac] leading-relaxed">
            Long artist names and track titles automatically scale and wrap up to 2 lines so nothing is clipped on your exported PNG.
          </div>

          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading}
            className="w-full yume-cta rounded-full py-3.5 px-6 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{downloading ? 'Preparing PNG...' : 'Download PNG Poster'}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
