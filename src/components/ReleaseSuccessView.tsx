import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {
  Barcode,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Disc3,
  Download,
  FileText,
  Music2,
  Pause,
  Play,
  Printer,
  RotateCcw,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sparkles,
  TrendingUp,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatDate } from '../lib/format';
import type { ReleaseRecord, TrackItem, UserProfile } from '../types';
import { CoverArt, StatusBadge } from './ui';

const BRAND_NAME = 'WAVORA LIVE';
const DSP_LIST_TEXT = 'SPOTIFY • APPLE MUSIC • YOUTUBE MUSIC • AMAZON';
const VISUALIZER_BAR_WEIGHTS = [
  0.38, 0.72, 0.54, 0.92, 0.66, 0.85, 0.44, 0.96, 0.62, 0.78, 0.48, 0.88, 0.56, 0.74, 0.42, 0.68,
];
const POSTER_EQ_WEIGHTS = [
  0.35, 0.62, 0.88, 0.52, 0.95, 0.72, 0.45, 0.84, 0.64, 0.91, 0.5, 0.76, 0.42, 0.68, 0.36,
];

function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function getReleaseCountdown(dateStr: string): string {
  if (!dateStr) return 'Scheduled';
  const target = new Date(`${dateStr.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(target.getTime())) return 'Scheduled';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86400_000);
  if (diffDays === 0) return 'Drops today';
  if (diffDays > 0) return `In ${diffDays} day${diffDays === 1 ? '' : 's'}`;
  const ago = Math.abs(diffDays);
  return `${ago} day${ago === 1 ? '' : 's'} ago`;
}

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
        while (remaining.length > 1 && ctx.measureText(`${remaining}…`).width > maxWidth) {
          remaining = remaining.slice(0, -1).trimEnd();
        }
        if (ctx.measureText(remaining).width > maxWidth) {
          remaining = `${remaining.slice(0, Math.max(1, remaining.length - 1))}…`;
        } else if (i < words.length - 1 || ctx.measureText(word).width > maxWidth) {
          remaining = `${remaining}…`;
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
  const clean = text.trim() || 'Untitled';
  let fontSize = maxFontSize;
  while (fontSize >= minFontSize) {
    ctx.font = `${weight} ${fontSize}px ${fontFamily}`;
    const lines = wrapLines(ctx, clean, maxWidth, 2);
    const fits = lines.every((l) => ctx.measureText(l).width <= maxWidth + 2);
    if (fits && !lines.some((l) => l.endsWith('…'))) {
      return { fontSize, lines };
    }
    fontSize -= 2;
  }
  ctx.font = `${weight} ${minFontSize}px ${fontFamily}`;
  return { fontSize: minFontSize, lines: wrapLines(ctx, clean, maxWidth, 2) };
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

function formatTrackArtists(track: TrackItem | undefined, release: ReleaseRecord): string {
  const main = track?.mainArtist?.trim() || release.mainArtist;
  const feat = track?.featuredArtists?.trim() || '';
  return feat ? `${main} feat. ${feat}` : main;
}

function buildTextManifest(release: ReleaseRecord, user: UserProfile): string {
  const lines: string[] = [
    '====================================================',
    `${BRAND_NAME} — DISTRIBUTION DELIVERY MANIFEST`,
    '====================================================',
    `Reference ID   : ${release.id}`,
    `Status         : ${release.status}`,
    `Account        : ${user.stageName} (${user.email})`,
    `Plan           : Free Plan (₹0 / Forever · 70% royalties to artist)`,
    `Submitted At   : ${formatDate(release.submittedAt)}`,
    '',
    'RELEASE METADATA',
    '----------------------------------------------------',
    `Release Title  : ${release.releaseName}`,
    `Format         : ${release.releaseType}`,
    `Main Artist    : ${release.mainArtist}`,
    `Featured       : ${release.featuredArtists || '—'}`,
    `Other Artists  : ${release.otherArtists || '—'}`,
    `Primary Genre  : ${release.primaryGenre}${release.subGenre ? ` / ${release.subGenre}` : ''}`,
    `Language       : ${release.language}`,
    `Content Type   : ${release.contentType}`,
    `Release Date   : ${formatDate(release.releaseDate)} (${getReleaseCountdown(release.releaseDate)})`,
    `Label / Imprint: ${release.labelName}`,
    `C-Line         : ${release.cLine}`,
    `P-Line         : ${release.pLine}`,
    `UPC            : ${release.upc || 'Pending Admin Assignment'}`,
    `YouTube CID    : ${release.contentId ? 'Enabled' : 'Disabled'}`,
    '',
    `TRACKLIST (${release.tracks.length} TRACK${release.tracks.length === 1 ? '' : 'S'})`,
    '----------------------------------------------------',
  ];

  release.tracks.forEach((t, idx) => {
    lines.push(
      `${idx + 1}. ${t.trackName} — ${formatTrackArtists(t, release)}`,
      `   ISRC: ${t.isrc || 'Pending Admin ISRC'} | Explicit: ${t.explicit ? 'Yes' : 'No'} | Content ID: ${t.contentId ? 'Yes' : 'No'}`,
      `   Credits: ${[t.producer && `Prod: ${t.producer}`, t.lyricist && `Lyrics: ${t.lyricist}`, t.composer && `Comp: ${t.composer}`].filter(Boolean).join(', ') || '—'}`,
    );
  });

  lines.push(
    '',
    '----------------------------------------------------',
    `Delivered via ${BRAND_NAME} · 10-day release time`,
    'DSPs: Spotify, Apple Music, YouTube & Amazon Music',
  );
  return lines.join('\n');
}

export function ReleaseSuccessView({
  release,
  user,
  onSubmitAnother,
  onViewCatalogue,
  onNotify,
}: {
  release: ReleaseRecord;
  user: UserProfile;
  onSubmitAnother: () => void;
  onViewCatalogue: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const tracks = useMemo<TrackItem[]>(() => {
    if (release.tracks.length > 0) return release.tracks;
    return [
      {
        id: `${release.id}_fallback`,
        trackName: release.releaseName,
        mainArtist: release.mainArtist,
        featuredArtists: release.featuredArtists,
        otherArtists: release.otherArtists,
        genre: release.primaryGenre,
        subGenre: release.subGenre,
        language: release.language,
        producer: '',
        lyricist: '',
        composer: '',
        isrc: '',
        explicit: false,
        contentId: release.contentId,
        lyrics: '',
        audioUrl: '',
        audioFileName: '',
        driveLink: '',
      },
    ];
  }, [release]);

  // Audio player state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [activeTrackIdx, setActiveTrackIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);

  // Action feedback
  const [copiedManifest, setCopiedManifest] = useState(false);

  // Poster Studio state
  const [posterTrackIdx, setPosterTrackIdx] = useState(0);
  const [customPosterArt, setCustomPosterArt] = useState<string | null>(null);
  const [downloadingPoster, setDownloadingPoster] = useState(false);
  const posterInputRef = useRef<HTMLInputElement | null>(null);

  const activeTrack = tracks[activeTrackIdx] ?? tracks[0];
  const posterTrack = tracks[posterTrackIdx] ?? tracks[0];
  const posterArtSource = customPosterArt || release.coverArtUrl;

  const posterTitleText =
    tracks.length > 1 ? posterTrack.trackName || release.releaseName : release.releaseName;
  const posterArtistText = formatTrackArtists(posterTrack, release);
  const posterBadgeText = release.status === 'Live' ? '🔥 OUT NOW' : '⚡ RELEASING SOON';

  // Reset player & poster when release changes
  useEffect(() => {
    setActiveTrackIdx(0);
    setPosterTrackIdx(0);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setCustomPosterArt(null);
  }, [release.id]);

  // Sync audio element source & playback
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);
  }, [activeTrack?.id, activeTrack?.audioUrl]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = muted ? 0 : volume;
    audio.muted = muted;
  }, [volume, muted]);

  function togglePlayback() {
    const audio = audioRef.current;
    if (!audio || !activeTrack?.audioUrl) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      void audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  }

  function selectTrack(index: number) {
    const bounded = Math.max(0, Math.min(tracks.length - 1, index));
    setActiveTrackIdx(bounded);
  }

  function handleSeek(nextTime: number) {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  }

  // Shared Canvas text measurement for live preview + 1080x1080 PNG export
  const posterTypography = useMemo(() => {
    if (typeof document === 'undefined') {
      return {
        titleFontSize: 64,
        titleLines: [posterTitleText],
        artistFontSize: 34,
        artistLines: [posterArtistText],
      };
    }
    const measureCanvas = document.createElement('canvas');
    const ctx = measureCanvas.getContext('2d');
    if (!ctx) {
      return {
        titleFontSize: 64,
        titleLines: [posterTitleText],
        artistFontSize: 34,
        artistLines: [posterArtistText],
      };
    }
    const maxTextWidth = 910;
    const titleFit = fitTextTwoLines(
      ctx,
      posterTitleText,
      maxTextWidth,
      62,
      30,
      '"Bricolage Grotesque", system-ui, sans-serif',
      '800',
    );
    const artistFit = fitTextTwoLines(
      ctx,
      posterArtistText,
      maxTextWidth,
      32,
      20,
      '"Plus Jakarta Sans", system-ui, sans-serif',
      '600',
    );
    return {
      titleFontSize: titleFit.fontSize,
      titleLines: titleFit.lines,
      artistFontSize: artistFit.fontSize,
      artistLines: artistFit.lines,
    };
  }, [posterTitleText, posterArtistText]);

  const handleCustomPosterUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomPosterArt(reader.result);
        onNotify('success', 'Custom poster artwork applied.');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleDownloadPosterPng = useCallback(async () => {
    setDownloadingPoster(true);
    try {
      const canvas = document.createElement('canvas');
      const W = 1080;
      const H = 1080;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Backdrop matching existing WAVORA LIVE dusk-plum palette
      const bgGrad = ctx.createLinearGradient(0, 0, W, H);
      bgGrad.addColorStop(0, '#16141d');
      bgGrad.addColorStop(0.55, '#261f35');
      bgGrad.addColorStop(1, '#121018');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      const orbTop = ctx.createRadialGradient(840, 180, 30, 840, 180, 440);
      orbTop.addColorStop(0, 'rgba(207, 167, 184, 0.28)');
      orbTop.addColorStop(1, 'rgba(22, 20, 29, 0)');
      ctx.fillStyle = orbTop;
      ctx.fillRect(0, 0, W, H);

      const orbBottom = ctx.createRadialGradient(220, 890, 30, 220, 890, 420);
      orbBottom.addColorStop(0, 'rgba(196, 209, 202, 0.20)');
      orbBottom.addColorStop(1, 'rgba(22, 20, 29, 0)');
      ctx.fillStyle = orbBottom;
      ctx.fillRect(0, 0, W, H);

      // Subtle rounded frame
      ctx.save();
      drawRoundedRect(ctx, 36, 36, W - 72, H - 72, 38);
      ctx.strokeStyle = 'rgba(228, 223, 233, 0.14)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      // Top-left brand
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = '800 30px "Bricolage Grotesque", system-ui, sans-serif';
      ctx.fillStyle = '#e4dfe9';
      ctx.fillText(BRAND_NAME, 78, 96);
      ctx.restore();

      // Top-right status pill
      ctx.save();
      ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
      const pillW = Math.min(340, Math.max(210, ctx.measureText(posterBadgeText).width + 52));
      const pillX = W - 78 - pillW;
      const pillY = 72;
      drawRoundedRect(ctx, pillX, pillY, pillW, 48, 24);
      ctx.fillStyle = release.status === 'Live' ? '#c4d1ca' : '#cfa7b8';
      ctx.fill();
      ctx.fillStyle = '#16141d';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(posterBadgeText, pillX + pillW / 2, pillY + 25);
      ctx.restore();

      // Center artwork + peeking vinyl record
      const artSize = 440;
      const artX = (W - artSize) / 2 - 42;
      const artY = 162;

      // Peeking vinyl behind right edge of cover
      const vinylCx = artX + artSize - 10;
      const vinylCy = artY + artSize / 2;
      const vinylR = artSize * 0.45;
      ctx.save();
      ctx.beginPath();
      ctx.arc(vinylCx, vinylCy, vinylR, 0, Math.PI * 2);
      ctx.fillStyle = '#100e16';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(228, 223, 233, 0.18)';
      ctx.stroke();

      [0.84, 0.7, 0.56].forEach((ratio) => {
        ctx.beginPath();
        ctx.arc(vinylCx, vinylCy, vinylR * ratio, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(228, 223, 233, 0.08)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });

      ctx.beginPath();
      ctx.arc(vinylCx, vinylCy, vinylR * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = '#cfa7b8';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(vinylCx, vinylCy, 10, 0, Math.PI * 2);
      ctx.fillStyle = '#16141d';
      ctx.fill();
      ctx.restore();

      // Cover shadow + card
      ctx.save();
      ctx.shadowColor = 'rgba(8, 6, 14, 0.75)';
      ctx.shadowBlur = 46;
      drawRoundedRect(ctx, artX, artY, artSize, artSize, 28);
      ctx.fillStyle = '#201c2a';
      ctx.fill();
      ctx.restore();

      if (posterArtSource) {
        await new Promise<void>((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            ctx.save();
            drawRoundedRect(ctx, artX, artY, artSize, artSize, 28);
            ctx.clip();
            const ratio = img.width / img.height;
            let dw = artSize;
            let dh = artSize;
            let ox = artX;
            let oy = artY;
            if (ratio > 1) {
              dw = artSize * ratio;
              ox = artX - (dw - artSize) / 2;
            } else {
              dh = artSize / ratio;
              oy = artY - (dh - artSize) / 2;
            }
            ctx.drawImage(img, ox, oy, dw, dh);
            ctx.restore();
            resolve();
          };
          img.onerror = () => resolve();
          img.src = posterArtSource;
        });
      } else {
        ctx.save();
        ctx.fillStyle = '#a198ac';
        ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(BRAND_NAME, artX + artSize / 2, artY + artSize / 2);
        ctx.restore();
      }

      ctx.save();
      drawRoundedRect(ctx, artX, artY, artSize, artSize, 28);
      ctx.strokeStyle = 'rgba(228, 223, 233, 0.22)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();

      // Equalizer bars underneath cover
      const eqCount = POSTER_EQ_WEIGHTS.length;
      const eqGap = 10;
      const eqBarW = 10;
      const eqTotalW = eqCount * eqBarW + (eqCount - 1) * eqGap;
      const eqStartX = (W - eqTotalW) / 2;
      const eqBaseY = artY + artSize + 56;
      POSTER_EQ_WEIGHTS.forEach((weight, idx) => {
        const barH = Math.round(weight * 34);
        drawRoundedRect(ctx, eqStartX + idx * (eqBarW + eqGap), eqBaseY - barH, eqBarW, barH, 5);
        ctx.fillStyle = idx % 2 === 0 ? '#cfa7b8' : '#c4d1ca';
        ctx.fill();
      });

      // Dynamic auto-scaled 2-line wrapped title & artist
      const maxTextWidth = W - 170;
      let cursorY = eqBaseY + 32;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#e4dfe9';
      ctx.font = `800 ${posterTypography.titleFontSize}px "Bricolage Grotesque", system-ui, sans-serif`;
      const titleLH = posterTypography.titleFontSize * 1.1;
      for (const line of posterTypography.titleLines) {
        ctx.fillText(line, W / 2, cursorY, maxTextWidth);
        cursorY += titleLH;
      }

      cursorY += 12;
      ctx.fillStyle = '#cfa7b8';
      ctx.font = `600 ${posterTypography.artistFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      const artistLH = posterTypography.artistFontSize * 1.2;
      for (const line of posterTypography.artistLines) {
        ctx.fillText(line, W / 2, cursorY, maxTextWidth);
        cursorY += artistLH;
      }
      ctx.restore();

      // Footer DSP bar & Distributed By label (strictly NO release date, NO 100% royalties, NO 150+ DSPs)
      ctx.save();
      const footerTop = H - 126;
      ctx.strokeStyle = 'rgba(228, 223, 233, 0.14)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(78, footerTop);
      ctx.lineTo(W - 78, footerTop);
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#c4d1ca';
      ctx.font = '700 18px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(DSP_LIST_TEXT, W / 2, footerTop + 34);

      ctx.fillStyle = '#a198ac';
      ctx.font = '700 16px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(`DISTRIBUTED BY ${BRAND_NAME}`, W / 2, footerTop + 68);
      ctx.restore();

      const link = document.createElement('a');
      const slug = posterTitleText.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 42);
      link.download = `${slug || 'release'}-poster-1080x1080.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      onNotify('success', 'Downloaded 1080×1080 HD poster PNG.');
    } catch {
      onNotify('error', 'Unable to export poster PNG.');
    } finally {
      setDownloadingPoster(false);
    }
  }, [posterArtSource, posterBadgeText, posterTitleText, posterTypography, release.status, onNotify]);

  async function handleCopyManifest() {
    const manifest = buildTextManifest(release, user);
    try {
      await navigator.clipboard.writeText(manifest);
      setCopiedManifest(true);
      onNotify('success', 'Release metadata manifest copied.');
      window.setTimeout(() => setCopiedManifest(false), 2000);
    } catch {
      onNotify('error', 'Unable to copy metadata text.');
    }
  }

  function handleDownloadTxtReceipt() {
    const manifest = buildTextManifest(release, user);
    const blob = new Blob([manifest], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const slug = release.releaseName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
    link.href = url;
    link.download = `${slug || 'release'}-delivery-receipt.txt`;
    link.click();
    URL.revokeObjectURL(url);
    onNotify('success', 'Downloaded text delivery receipt.');
  }

  function handlePrintReceipt() {
    window.print();
  }

  const hasAssignedCodes = Boolean(release.upc || tracks.some((t) => Boolean(t.isrc)));
  const isLive = release.status === 'Live';
  const isApprovedOrLive = release.status === 'Approved' || release.status === 'Live';

  const milestones = [
    {
      step: '01',
      title: 'Audio Quality Check',
      detail: tracks.some((t) => t.audioUrl) ? 'Audio master vaulted & checked' : 'External link queued for review',
      state: 'Completed',
      done: true,
    },
    {
      step: '02',
      title: 'Metadata & Copyright Verified',
      detail: `${release.cLine} · ${release.labelName}`,
      state: 'Verified',
      done: true,
    },
    {
      step: '03',
      title: 'Barcode / ISRC Assignment',
      detail: hasAssignedCodes ? 'Codes assigned in studio' : 'Admin assigns ISRC & UPC manually',
      state: hasAssignedCodes ? 'Assigned' : 'Admin Queue',
      done: hasAssignedCodes,
    },
    {
      step: '04',
      title: 'DSP Store Delivery Queue',
      detail: isLive ? 'Live across partner stores' : '10-day release window active',
      state: isLive ? 'Live' : isApprovedOrLive ? 'Approved' : 'Queued',
      done: isLive,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Hidden Audio Element */}
      <audio
        ref={audioRef}
        src={activeTrack?.audioUrl || undefined}
        onTimeUpdate={() => {
          if (audioRef.current) setCurrentTime(audioRef.current.currentTime);
        }}
        onLoadedMetadata={() => {
          if (audioRef.current) setDuration(audioRef.current.duration || 0);
        }}
        onEnded={() => {
          if (activeTrackIdx < tracks.length - 1) {
            setActiveTrackIdx((i) => i + 1);
          } else {
            setIsPlaying(false);
          }
        }}
      />

      {/* 1. Confirmation Header & Live Visualizer */}
      <section className="yume-panel rounded-[30px] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-3 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#c4d1ca]/18 border border-[#c4d1ca]/35 px-3 py-1 text-[11px] font-bold text-[#c4d1ca]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Submission Received • Vaulted</span>
            </span>
            <StatusBadge status={release.status} />
            <span className="rounded-full bg-white/8 border border-white/10 px-3 py-1 text-[11px] font-mono text-[#a198ac]">
              Ref: {release.id}
            </span>
          </div>

          <div className="space-y-1">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#e4dfe9] leading-tight">
              Track Package Dispatched — {release.releaseName}
            </h1>
            <p className="text-xs sm:text-sm text-[#a198ac] max-w-2xl">
              Your {release.releaseType.toLowerCase()} by <strong className="text-[#cfa7b8]">{release.mainArtist}</strong> is queued under <strong className="text-[#e4dfe9]">{release.labelName}</strong> for our 10-day release time to Spotify, Apple Music, YouTube & Amazon Music.
            </p>
          </div>
        </div>

        {/* Compact Live Audio Bar Visualizer */}
        <div className="yume-card rounded-2xl px-4 py-3.5 flex items-center gap-4 shrink-0">
          <div className="flex items-end gap-1 h-10" aria-hidden="true">
            {VISUALIZER_BAR_WEIGHTS.map((weight, idx) => (
              <span
                key={idx}
                className={`w-1.5 rounded-full transition-all duration-300 ${
                  idx % 2 === 0 ? 'bg-[#cfa7b8]' : 'bg-[#c4d1ca]'
                } ${isPlaying ? 'animate-pulse' : 'opacity-45'}`}
                style={{
                  height: `${Math.round((isPlaying ? weight : weight * 0.45) * 38)}px`,
                  animationDelay: `${idx * 75}ms`,
                  animationDuration: `${650 + (idx % 4) * 140}ms`,
                }}
              />
            ))}
          </div>
          <div className="text-right">
            <p className="text-[11px] font-bold text-[#e4dfe9]">
              {isPlaying ? 'Playing Master' : 'Master Ready'}
            </p>
            <p className="text-[10px] text-[#a198ac] font-mono">
              {activeTrack?.audioUrl ? formatAudioTime(currentTime) : 'External Audio'}
            </p>
          </div>
        </div>
      </section>

      {/* 2. Interactive Master Audio Player */}
      <section className="yume-card rounded-[28px] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <CoverArt
              src={release.coverArtUrl}
              alt={activeTrack?.trackName || release.releaseName}
              className="w-14 h-14 rounded-2xl shrink-0"
            />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[#c4d1ca] font-tabular">
                Track {activeTrackIdx + 1} of {tracks.length}
              </p>
              <h2 className="font-display text-base sm:text-lg font-bold text-[#e4dfe9] truncate">
                {activeTrack?.trackName || release.releaseName}
              </h2>
              <p className="text-xs text-[#cfa7b8] truncate">
                {formatTrackArtists(activeTrack, release)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {tracks.length > 1 && (
              <select
                value={activeTrackIdx}
                onChange={(e) => selectTrack(Number(e.target.value))}
                aria-label="Select track to preview"
                className="yume-input rounded-xl px-3 py-2 text-xs font-semibold max-w-[220px]"
              >
                {tracks.map((t, idx) => (
                  <option key={t.id} value={idx}>
                    {idx + 1}. {t.trackName || `Track ${idx + 1}`}
                  </option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={activeTrackIdx === 0}
                onClick={() => selectTrack(activeTrackIdx - 1)}
                aria-label="Previous track"
                className="w-9 h-9 rounded-full bg-white/8 hover:bg-white/15 disabled:opacity-35 flex items-center justify-center text-[#e4dfe9] cursor-pointer"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={!activeTrack?.audioUrl}
                onClick={togglePlayback}
                aria-label={isPlaying ? 'Pause master' : 'Play master'}
                className="yume-cta w-11 h-11 rounded-full flex items-center justify-center disabled:opacity-45 cursor-pointer"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>
              <button
                type="button"
                disabled={activeTrackIdx >= tracks.length - 1}
                onClick={() => selectTrack(activeTrackIdx + 1)}
                aria-label="Next track"
                className="w-9 h-9 rounded-full bg-white/8 hover:bg-white/15 disabled:opacity-35 flex items-center justify-center text-[#e4dfe9] cursor-pointer"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Scrubber & Volume Row */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 pt-1">
          <div className="flex-1 flex items-center gap-3">
            <span className="text-[11px] font-mono text-[#a198ac] font-tabular w-10 text-right">
              {formatAudioTime(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration > 0 ? duration : 100}
              step={0.1}
              value={duration > 0 ? currentTime : 0}
              disabled={!activeTrack?.audioUrl || duration <= 0}
              onChange={(e) => handleSeek(Number(e.target.value))}
              aria-label="Track playback position"
              className="flex-1 accent-[#cfa7b8] cursor-pointer"
            />
            <span className="text-[11px] font-mono text-[#a198ac] font-tabular w-10">
              {formatAudioTime(duration)}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="w-8 h-8 rounded-full bg-white/8 hover:bg-white/14 flex items-center justify-center text-[#a198ac] hover:text-[#e4dfe9] cursor-pointer"
            >
              {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => {
                const v = Number(e.target.value);
                setVolume(v);
                if (v > 0 && muted) setMuted(false);
              }}
              aria-label="Volume"
              className="w-24 accent-[#c4d1ca] cursor-pointer"
            />
          </div>
        </div>

        {!activeTrack?.audioUrl && (
          <p className="text-[11px] text-[#a198ac]">
            This track uses a Cloud Drive audio link{activeTrack?.driveLink ? ` (${activeTrack.driveLink})` : ''} — upload an audio file directly on submission to play inline.
          </p>
        )}
      </section>

      {/* 3. Release Showcase, Spinning Vinyl & Receipt Downloads */}
      <section className="yume-panel rounded-[30px] p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left: Cover Art + Peeking Spinning Vinyl */}
        <div className="lg:col-span-5 flex flex-col items-center justify-center gap-4">
          <div className="relative flex items-center justify-center pr-12 sm:pr-16 py-2">
            {/* Peeking Vinyl */}
            <div
              className={`absolute right-0 w-40 h-40 sm:w-48 sm:h-48 rounded-full bg-[#110f17] border border-white/15 shadow-2xl flex items-center justify-center transition-transform ${
                isPlaying ? 'animate-[spin_6s_linear_infinite]' : ''
              }`}
              aria-hidden="true"
            >
              <div className="w-[78%] h-[78%] rounded-full border border-white/10 flex items-center justify-center">
                <div className="w-[72%] h-[72%] rounded-full border border-white/8 flex items-center justify-center">
                  <div className="w-14 h-14 rounded-full bg-[#cfa7b8] flex items-center justify-center">
                    <div className="w-3 h-3 rounded-full bg-[#16141d]" />
                  </div>
                </div>
              </div>
            </div>

            {/* Cover Art */}
            <CoverArt
              src={release.coverArtUrl}
              alt={release.releaseName}
              className="relative z-10 w-44 h-44 sm:w-52 sm:h-52 rounded-[24px] shadow-2xl border border-white/20"
            />
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 text-[11px]">
            <span className="rounded-full bg-[#cfa7b8]/18 border border-[#cfa7b8]/35 px-3 py-1 font-bold text-[#cfa7b8]">
              {release.releaseType}
            </span>
            <span className="rounded-full bg-white/8 border border-white/10 px-3 py-1 font-mono text-[#a198ac]">
              {release.id}
            </span>
          </div>
        </div>

        {/* Right: Release Metadata Summary & 3 Receipt Action Buttons */}
        <div className="lg:col-span-7 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-2xl bg-[#14121b]/60 border border-white/10 p-3.5">
              <p className="text-[#a198ac]">Genre / Sub-genre</p>
              <p className="mt-1 font-semibold text-[#e4dfe9] truncate">
                {release.primaryGenre}{release.subGenre ? ` / ${release.subGenre}` : ''}
              </p>
            </div>
            <div className="rounded-2xl bg-[#14121b]/60 border border-white/10 p-3.5">
              <p className="text-[#a198ac]">Language</p>
              <p className="mt-1 font-semibold text-[#e4dfe9]">{release.language}</p>
            </div>
            <div className="rounded-2xl bg-[#14121b]/60 border border-white/10 p-3.5">
              <p className="text-[#a198ac]">Release Date</p>
              <p className="mt-1 font-semibold text-[#c4d1ca] font-tabular">
                {formatDate(release.releaseDate)}
              </p>
              <p className="text-[10px] text-[#a198ac] mt-0.5">{getReleaseCountdown(release.releaseDate)}</p>
            </div>
            <div className="rounded-2xl bg-[#14121b]/60 border border-white/10 p-3.5">
              <p className="text-[#a198ac]">Tracks</p>
              <p className="mt-1 font-semibold text-[#e4dfe9] font-tabular">
                {tracks.length} Track{tracks.length === 1 ? '' : 's'}
              </p>
            </div>
            <div className="rounded-2xl bg-[#14121b]/60 border border-white/10 p-3.5">
              <p className="text-[#a198ac]">Label / Imprint</p>
              <p className="mt-1 font-semibold text-[#e4dfe9] truncate">{release.labelName}</p>
            </div>
            <div className="rounded-2xl bg-[#14121b]/60 border border-white/10 p-3.5">
              <p className="text-[#a198ac]">UPC</p>
              <p className="mt-1 font-mono text-[#c4d1ca] font-tabular truncate">
                {release.upc || 'Pending Admin'}
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-[#14121b]/60 border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span>
              <strong className="text-[#cfa7b8]">C-Line:</strong>{' '}
              <span className="text-[#e4dfe9]">{release.cLine}</span>
            </span>
            <span>
              <strong className="text-[#c4d1ca]">P-Line:</strong>{' '}
              <span className="text-[#e4dfe9]">{release.pLine}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handlePrintReceipt}
              className="yume-cta rounded-full px-4 py-2.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Download PDF Receipt</span>
            </button>
            <button
              type="button"
              onClick={handleCopyManifest}
              className="rounded-full px-4 py-2.5 text-xs font-semibold bg-white/8 hover:bg-white/15 border border-white/12 text-[#e4dfe9] inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedManifest ? <Check className="w-3.5 h-3.5 text-[#c4d1ca]" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
              <span>{copiedManifest ? 'Copied!' : 'Copy Metadata Text'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadTxtReceipt}
              className="rounded-full px-4 py-2.5 text-xs font-semibold bg-white/8 hover:bg-white/15 border border-white/12 text-[#e4dfe9] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Download Text Receipt</span>
            </button>
          </div>
        </div>
      </section>

      {/* 4. Ingestion Milestone Tracker (4 Steps) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {milestones.map((m) => (
          <div key={m.step} className="yume-card rounded-[24px] p-4 sm:p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-bold text-[#a198ac]">STEP {m.step}</span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  m.done
                    ? 'bg-[#c4d1ca]/20 text-[#c4d1ca] border border-[#c4d1ca]/35'
                    : 'bg-[#cfa7b8]/16 text-[#cfa7b8] border border-[#cfa7b8]/30'
                }`}
              >
                {m.state}
              </span>
            </div>
            <p className="font-display text-sm font-bold text-[#e4dfe9]">{m.title}</p>
            <p className="text-xs text-[#a198ac] leading-relaxed">{m.detail}</p>
          </div>
        ))}
      </section>

      {/* 5. Custom "Releasing Soon" / "OUT NOW" HD Poster Studio (1080x1080 PNG) */}
      <section className="yume-panel rounded-[30px] p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#e4dfe9]">
              HD Poster Studio (1080 × 1080 PNG)
            </h2>
            <p className="text-xs text-[#a198ac] mt-1">
              Customize square announcement artwork and export your crisp social poster.
            </p>
          </div>
          <span className="rounded-full bg-[#cfa7b8]/16 border border-[#cfa7b8]/30 px-3 py-1 text-[11px] font-bold text-[#cfa7b8]">
            {posterBadgeText}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left Controls */}
          <div className="lg:col-span-5 space-y-5">
            {tracks.length > 1 && (
              <label className="block">
                <span className="text-xs font-medium text-[#a198ac]">Track Featured on Poster</span>
                <select
                  value={posterTrackIdx}
                  onChange={(e) => setPosterTrackIdx(Number(e.target.value))}
                  className="mt-1.5 w-full yume-input rounded-xl px-3.5 py-2.5 text-sm"
                >
                  {tracks.map((t, idx) => (
                    <option key={t.id} value={idx}>
                      {idx + 1}. {t.trackName || `Track ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="space-y-2.5">
              <p className="text-xs font-medium text-[#a198ac]">Custom Cover Art Upload</p>
              <input
                ref={posterInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleCustomPosterUpload}
                className="sr-only"
              />
              <button
                type="button"
                onClick={() => posterInputRef.current?.click()}
                className="w-full rounded-2xl border border-dashed border-[#cfa7b8]/40 bg-[#cfa7b8]/8 hover:bg-[#cfa7b8]/14 px-4 py-4 text-xs font-semibold text-[#e4dfe9] flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Upload className="w-4 h-4 text-[#cfa7b8]" />
                <span>{customPosterArt ? 'Replace Custom Poster Artwork' : 'Upload Custom Poster Art (PNG/JPG/WEBP)'}</span>
              </button>

              {customPosterArt && (
                <button
                  type="button"
                  onClick={() => setCustomPosterArt(null)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#a198ac] hover:text-[#e4dfe9] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset to Original</span>
                </button>
              )}
            </div>

            <div className="rounded-2xl bg-[#14121b]/60 border border-white/10 p-4 text-xs text-[#a198ac] leading-relaxed">
              Click the square cover inside the live preview or use the upload button above. Long titles and artist credits auto-scale across up to 2 lines cleanly in both preview and PNG export.
            </div>

            <button
              type="button"
              onClick={() => void handleDownloadPosterPng()}
              disabled={downloadingPoster}
              className="w-full yume-cta rounded-full py-3.5 px-6 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55"
            >
              <Download className="w-4 h-4" />
              <span>{downloadingPoster ? 'Rendering 1080×1080 PNG...' : 'Download HD Poster (PNG)'}</span>
            </button>
          </div>

          {/* Right Live Square Poster Preview (matching Canvas export) */}
          <div className="lg:col-span-7 flex justify-center">
            <div
              className="relative w-full max-w-[440px] aspect-square rounded-[26px] border border-white/15 shadow-2xl overflow-hidden p-5 sm:p-6 flex flex-col justify-between select-none"
              style={{
                background: 'linear-gradient(135deg, #16141d 0%, #261f35 55%, #121018 100%)',
              }}
            >
              {/* Top Row: Brand Left + Status Pill Right */}
              <div className="flex items-center justify-between gap-2">
                <span className="font-display font-extrabold text-xs sm:text-sm tracking-tight text-[#e4dfe9]">
                  {BRAND_NAME}
                </span>
                <span
                  className={`rounded-full px-3 py-1 text-[10px] font-extrabold tracking-wide text-[#16141d] ${
                    release.status === 'Live' ? 'bg-[#c4d1ca]' : 'bg-[#cfa7b8]'
                  }`}
                >
                  {posterBadgeText}
                </span>
              </div>

              {/* Center Clickable Artwork + Peeking Vinyl + Equalizer */}
              <div className="flex flex-col items-center justify-center my-auto gap-3">
                <button
                  type="button"
                  onClick={() => posterInputRef.current?.click()}
                  title="Click to customize poster artwork"
                  className="relative flex items-center justify-center pr-8 sm:pr-10 group cursor-pointer focus:outline-none"
                >
                  <div
                    className={`absolute right-0 w-32 h-32 sm:w-40 sm:h-40 rounded-full bg-[#100e16] border border-white/18 flex items-center justify-center ${
                      isPlaying ? 'animate-[spin_6s_linear_infinite]' : ''
                    }`}
                    aria-hidden="true"
                  >
                    <div className="w-[74%] h-[74%] rounded-full border border-white/10 flex items-center justify-center">
                      <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-[#cfa7b8] flex items-center justify-center">
                        <div className="w-2.5 h-2.5 rounded-full bg-[#16141d]" />
                      </div>
                    </div>
                  </div>
                  <div className="relative z-10 w-36 h-36 sm:w-44 sm:h-44 rounded-2xl overflow-hidden border border-white/25 bg-[#201c2a] shadow-2xl">
                    {posterArtSource ? (
                      <img
                        src={posterArtSource}
                        alt={posterTitleText}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-[#a198ac]">
                        <Disc3 className="w-7 h-7 text-[#cfa7b8]" />
                        <span className="text-[10px] font-semibold">Click to add art</span>
                      </div>
                    )}
                  </div>
                </button>

                {/* Stylized Equalizer Bars */}
                <div className="flex items-end justify-center gap-1 h-4" aria-hidden="true">
                  {POSTER_EQ_WEIGHTS.map((w, idx) => (
                    <span
                      key={idx}
                      className={`w-1 rounded-full ${idx % 2 === 0 ? 'bg-[#cfa7b8]' : 'bg-[#c4d1ca]'}`}
                      style={{ height: `${Math.round(w * 15)}px` }}
                    />
                  ))}
                </div>

                {/* Scaled & 2-Line Wrapped Title + Artist */}
                <div className="w-full text-center px-2 space-y-1">
                  <div
                    className="font-display font-extrabold text-[#e4dfe9] leading-[1.1]"
                    style={{
                      fontSize: `${Math.max(14, Math.round(posterTypography.titleFontSize * 0.39))}px`,
                    }}
                  >
                    {posterTypography.titleLines.map((line, i) => (
                      <div key={i} className="truncate">
                        {line}
                      </div>
                    ))}
                  </div>
                  <div
                    className="font-semibold text-[#cfa7b8] leading-[1.2]"
                    style={{
                      fontSize: `${Math.max(11, Math.round(posterTypography.artistFontSize * 0.42))}px`,
                    }}
                  >
                    {posterTypography.artistLines.map((line, i) => (
                      <div key={i} className="truncate">
                        {line}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Footer DSP Bar */}
              <div className="pt-2.5 border-t border-white/15 text-center space-y-1">
                <p className="font-mono text-[8.5px] sm:text-[9.5px] font-bold tracking-wider text-[#c4d1ca]">
                  {DSP_LIST_TEXT}
                </p>
                <p className="text-[8.5px] sm:text-[9px] font-bold tracking-[0.14em] text-[#a198ac]">
                  DISTRIBUTED BY {BRAND_NAME}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Strategy Tips & Bottom Actions */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="yume-card rounded-[24px] p-5 space-y-2">
          <div className="flex items-center gap-2 text-[#cfa7b8] text-xs font-bold">
            <Sparkles className="w-4 h-4" />
            <span>Editorial Pitching</span>
          </div>
          <p className="text-xs text-[#a198ac] leading-relaxed">
            Submit at least 10 days before your release date so Spotify & Apple editorial pitch context can be reviewed smoothly.
          </p>
        </div>

        <div className="yume-card rounded-[24px] p-5 space-y-2">
          <div className="flex items-center gap-2 text-[#c4d1ca] text-xs font-bold">
            <ShieldCheck className="w-4 h-4" />
            <span>OAC Claim</span>
          </div>
          <p className="text-xs text-[#a198ac] leading-relaxed">
            Once your release is approved, submit a YouTube Official Artist Channel claim directly inside Help & Support.
          </p>
        </div>

        <div className="yume-card rounded-[24px] p-5 space-y-2">
          <div className="flex items-center gap-2 text-[#cfa7b8] text-xs font-bold">
            <TrendingUp className="w-4 h-4" />
            <span>Royalty Tracking</span>
          </div>
          <p className="text-xs text-[#a198ac] leading-relaxed">
            Track monthly INR & USD royalty statements and request UPI or Bank payouts (70% royalties to artist on Free Plan).
          </p>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-center sm:justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={onSubmitAnother}
          className="rounded-full px-6 py-3 text-sm font-semibold bg-white/8 hover:bg-white/15 border border-white/12 text-[#e4dfe9] inline-flex items-center gap-2 cursor-pointer"
        >
          <Music2 className="w-4 h-4 text-[#cfa7b8]" />
          <span>Submit Another Release</span>
        </button>
        <button
          type="button"
          onClick={onViewCatalogue}
          className="yume-cta rounded-full px-6 py-3 text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
        >
          <Barcode className="w-4 h-4" />
          <span>View in Catalogue</span>
        </button>
      </div>

      {/* Print-Only Clean Distribution Receipt */}
      <div id="wavora-print-receipt" className="hidden print:block text-black bg-white p-8 space-y-6">
        <div className="flex items-start justify-between border-b border-gray-300 pb-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">{BRAND_NAME}</h1>
            <p className="text-xs text-gray-600 mt-0.5">
              Official Distribution Receipt · Free Plan (₹0 / Forever · 70% royalties to artist)
            </p>
          </div>
          <div className="text-right text-xs">
            <p className="font-bold">Ref ID: {release.id}</p>
            <p className="text-gray-600">Status: {release.status}</p>
            <p className="text-gray-600">Submitted: {formatDate(release.submittedAt)}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 text-xs border-b border-gray-200 pb-4">
          <div className="space-y-1">
            <p className="font-bold uppercase text-gray-500">Account & Artist</p>
            <p><strong>Stage Name:</strong> {user.stageName}</p>
            <p><strong>Account Email:</strong> {user.email}</p>
            <p><strong>Release Main Artist:</strong> {release.mainArtist}</p>
            <p><strong>Featured Artists:</strong> {release.featuredArtists || '—'}</p>
          </div>
          <div className="space-y-1">
            <p className="font-bold uppercase text-gray-500">Release Specifications</p>
            <p><strong>Release Title:</strong> {release.releaseName} ({release.releaseType})</p>
            <p><strong>Genre:</strong> {release.primaryGenre}{release.subGenre ? ` / ${release.subGenre}` : ''}</p>
            <p><strong>Language:</strong> {release.language}</p>
            <p><strong>Release Date:</strong> {formatDate(release.releaseDate)}</p>
            <p><strong>Label / UPC:</strong> {release.labelName} / {release.upc || 'Pending Admin Assignment'}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 text-xs border-b border-gray-200 pb-4">
          <p><strong>C-Line (©):</strong> {release.cLine}</p>
          <p><strong>P-Line (℗):</strong> {release.pLine}</p>
        </div>

        <div>
          <p className="text-xs font-bold uppercase text-gray-500 mb-2">
            Tracklist ({tracks.length} Track{tracks.length === 1 ? '' : 's'})
          </p>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-gray-300">
                <th className="py-1.5 pr-2">#</th>
                <th className="py-1.5 pr-2">Title</th>
                <th className="py-1.5 pr-2">Artist(s)</th>
                <th className="py-1.5 pr-2">ISRC</th>
                <th className="py-1.5 pr-2">Credits</th>
                <th className="py-1.5 text-right">Explicit</th>
              </tr>
            </thead>
            <tbody>
              {tracks.map((t, idx) => (
                <tr key={t.id} className="border-b border-gray-200">
                  <td className="py-1.5 pr-2">{idx + 1}</td>
                  <td className="py-1.5 pr-2 font-semibold">{t.trackName}</td>
                  <td className="py-1.5 pr-2">{formatTrackArtists(t, release)}</td>
                  <td className="py-1.5 pr-2 font-mono">{t.isrc || 'Pending Admin ISRC'}</td>
                  <td className="py-1.5 pr-2">
                    {[t.producer && `Prod. ${t.producer}`, t.lyricist && `Lyrics ${t.lyricist}`, t.composer && `Comp. ${t.composer}`]
                      .filter(Boolean)
                      .join(', ') || '—'}
                  </td>
                  <td className="py-1.5 text-right">{t.explicit ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="text-[11px] text-gray-500 pt-2">
          Delivered to Spotify, Apple Music, YouTube & Amazon Music via {BRAND_NAME} (10-day release time).
        </p>
      </div>
    </div>
  );
}
