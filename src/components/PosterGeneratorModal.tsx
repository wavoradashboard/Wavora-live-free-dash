import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Calendar, Download, ExternalLink, RotateCcw, Share2, Upload } from 'lucide-react';
import { OFFICIAL_SMARTLINK_URL } from '../lib/format';
import {
  getDefaultPosterMode,
  renderWavoraPoster,
  type PosterThemeMode,
} from '../lib/posterRenderer';
import type { ReleaseRecord } from '../types';
import { Modal } from './ui';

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
  const artInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<PosterThemeMode>('coming-soon');
  const [badgeText, setBadgeText] = useState('NEW RELEASE');
  const [badgeCustomized, setBadgeCustomized] = useState(false);
  const [selectedTrackIdx, setSelectedTrackIdx] = useState<number>(-1);
  const [showReleaseDate, setShowReleaseDate] = useState(false);
  const [customArtUrl, setCustomArtUrl] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !release) return;
    const initialMode = getDefaultPosterMode(release);
    setMode(initialMode);
    setBadgeText(initialMode === 'coming-soon' ? 'NEW RELEASE' : 'OUT NOW');
    setBadgeCustomized(false);
    setSelectedTrackIdx(-1);
    setShowReleaseDate(false);
    setCustomArtUrl(null);
    setExportError(null);
  }, [open, release]);

  function handleModeChange(nextMode: PosterThemeMode) {
    setMode(nextMode);
    if (!badgeCustomized) {
      setBadgeText(nextMode === 'coming-soon' ? 'NEW RELEASE' : 'OUT NOW');
    }
  }

  const activeTrack =
    release && selectedTrackIdx >= 0 ? release.tracks[selectedTrackIdx] : undefined;

  const trackTitle = activeTrack?.trackName?.trim() || release?.releaseName || 'Track Name';
  const artistTitle = activeTrack
    ? activeTrack.featuredArtists?.trim()
      ? `${activeTrack.mainArtist || release?.mainArtist || 'Artist'} feat. ${activeTrack.featuredArtists}`
      : activeTrack.mainArtist || release?.mainArtist || 'Artist'
    : release
      ? release.featuredArtists?.trim()
        ? `${release.mainArtist} feat. ${release.featuredArtists}`
        : release.mainArtist
      : 'Artist';

  const drawPoster = useCallback(async () => {
    if (!canvasRef.current || !release) return;
    await renderWavoraPoster(canvasRef.current, {
      mode,
      trackName: trackTitle,
      artistName: artistTitle,
      releaseDate: release.releaseDate,
      badgeText,
      coverArtUrl:
        customArtUrl || release.coverArtUrl || release.thumbnailUrl || release.thumbnailFallbackUrl,
      showReleaseDate,
      siteUrlText: 'wavora.live',
    });
  }, [release, mode, trackTitle, artistTitle, badgeText, customArtUrl, showReleaseDate]);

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
        setExportError(null);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function handleDownload() {
    if (!canvasRef.current || !release) return;
    setDownloading(true);
    setExportError(null);
    try {
      const link = document.createElement('a');
      const slug = trackTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
      const suffix = mode === 'coming-soon' ? 'coming-soon' : 'released-now';
      link.download = `${slug || 'release'}-${suffix}.png`;
      link.href = canvasRef.current.toDataURL('image/png');
      link.click();
    } catch {
      setExportError(
        'Remote cover image blocked browser PNG export. Upload your cover art below to export cleanly.',
      );
    } finally {
      setDownloading(false);
    }
  }

  if (!release) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Wavora Poster Studio"
      subtitle="Switch between Coming Soon and Released Now themes and export a 1080 × 1350 PNG poster."
      maxWidth="max-w-4xl"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        <div className="lg:col-span-7 flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => artInputRef.current?.click()}
            title="Click poster to replace cover art"
            className="w-full max-w-[270px] sm:max-w-[390px] rounded-2xl overflow-hidden border border-white/15 shadow-2xl bg-[#131118] cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#cfa7b8]"
          >
            <canvas
              ref={canvasRef}
              className="w-full aspect-[4/5] block"
            />
          </button>
          <p className="text-[11px] text-[#a198ac] text-center">
            Tap poster artwork anytime to swap cover art · 1080 × 1350 HD PNG
          </p>
        </div>

        <div className="lg:col-span-5 space-y-5">
          <div>
            <p className="text-xs font-medium text-[#a198ac]">Selected Release</p>
            <p className="mt-1 font-display text-xl font-bold text-[#e4dfe9] truncate">
              {trackTitle}
            </p>
            <p className="text-sm text-[#cfa7b8] truncate">{artistTitle}</p>
          </div>

          {/* Coming Soon / Released Now Theme Switcher */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[#a198ac]">Poster Theme</span>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#14121b]/80 border border-white/10">
              <button
                type="button"
                onClick={() => handleModeChange('coming-soon')}
                className={`min-h-[44px] sm:min-h-[42px] py-2 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'coming-soon'
                    ? 'bg-[#cfa7b8] text-[#16141d]'
                    : 'text-[#a198ac] hover:text-[#e4dfe9]'
                }`}
              >
                Coming Soon
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('released-now')}
                className={`min-h-[44px] sm:min-h-[42px] py-2 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'released-now'
                    ? 'bg-[#cfa7b8] text-[#16141d]'
                    : 'text-[#a198ac] hover:text-[#e4dfe9]'
                }`}
              >
                Released Now
              </button>
            </div>
          </div>

          {release.tracks.length > 1 && (
            <label className="block">
              <span className="text-xs font-medium text-[#a198ac]">Featured Track</span>
              <select
                value={selectedTrackIdx}
                onChange={(e) => setSelectedTrackIdx(Number(e.target.value))}
                className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
              >
                <option value={-1}>Release Title ({release.releaseName})</option>
                {release.tracks.map((t, idx) => (
                  <option key={t.id} value={idx}>
                    {idx + 1}. {t.trackName || `Track ${idx + 1}`}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="block">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#a198ac]">Top Corner Pill Text</span>
              {badgeCustomized && (
                <button
                  type="button"
                  onClick={() => {
                    setBadgeCustomized(false);
                    setBadgeText(mode === 'coming-soon' ? 'NEW RELEASE' : 'OUT NOW');
                  }}
                  className="text-[11px] font-semibold text-[#cfa7b8] hover:underline cursor-pointer"
                >
                  Reset default
                </button>
              )}
            </div>
            <input
              type="text"
              maxLength={22}
              value={badgeText}
              onChange={(e) => {
                setBadgeCustomized(true);
                setBadgeText(e.target.value);
              }}
              placeholder={mode === 'coming-soon' ? 'NEW RELEASE' : 'OUT NOW'}
              className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm uppercase"
            />
          </label>

          <label className="min-h-[46px] flex items-center justify-between gap-3 rounded-xl bg-white/5 border border-white/10 px-3.5 py-2.5 cursor-pointer">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#e4dfe9]">
              <Calendar className="w-3.5 h-3.5 text-[#cfa7b8]" />
              <span>Show release date on poster</span>
            </span>
            <input
              type="checkbox"
              checked={showReleaseDate}
              onChange={(e) => setShowReleaseDate(e.target.checked)}
              className="accent-[#cfa7b8] w-4 h-4 cursor-pointer"
            />
          </label>

          <div className="space-y-2.5">
            <p className="text-xs font-medium text-[#a198ac]">Poster Artwork</p>
            <input
              ref={artInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleCustomArt}
              className="sr-only"
            />
            <button
              type="button"
              onClick={() => artInputRef.current?.click()}
              className="min-h-[48px] flex items-center justify-center gap-2 w-full rounded-2xl border border-dashed border-[#cfa7b8]/40 bg-[#cfa7b8]/8 hover:bg-[#cfa7b8]/14 px-4 py-3.5 text-xs font-semibold text-[#e4dfe9] cursor-pointer transition-colors"
            >
              <Upload className="w-4 h-4 text-[#cfa7b8]" />
              <span>{customArtUrl ? 'Replace Custom Artwork' : 'Upload Custom Cover Art'}</span>
            </button>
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

          {exportError && (
            <div className="rounded-xl bg-[#dfb0b3]/12 border border-[#dfb0b3]/30 px-3.5 py-2.5 text-xs text-[#dfb0b3]">
              {exportError}
            </div>
          )}

          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading}
            className="w-full yume-cta rounded-full min-h-[48px] py-3.5 px-6 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>
              {downloading
                ? 'Preparing PNG...'
                : `Download ${mode === 'coming-soon' ? 'Coming Soon' : 'Released Now'} PNG`}
            </span>
          </button>
          <a
            href={OFFICIAL_SMARTLINK_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full rounded-full min-h-[46px] py-3 px-5 text-xs font-bold flex items-center justify-center gap-2 bg-[#c4d1ca]/12 hover:bg-[#c4d1ca]/20 border border-[#c4d1ca]/30 text-[#c4d1ca] transition-colors"
          >
            <Share2 className="w-4 h-4" />
            <span>Open Official Smartlink Maker</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-80" />
          </a>
        </div>
      </div>
    </Modal>
  );
}
