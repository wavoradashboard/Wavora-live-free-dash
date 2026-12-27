import { useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Disc3,
  Download,
  IndianRupee,
  MoreVertical,
  Share,
  Share2,
  Smartphone,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { YumeWordmark } from './BrandMark';
import { OfflineIndicator } from './PWAControls';

export function AppDownloadView({
  onOpenStudio,
}: {
  onOpenStudio: () => void;
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [installing, setInstalling] = useState(false);
  const [copied, setCopied] = useState(false);
  const [installNotice, setInstallNotice] = useState('');
  const guideRef = useRef<HTMLDivElement | null>(null);

  const shareUrl =
    typeof window !== 'undefined' && window.location.hostname.includes('wavora.live')
      ? `${window.location.origin}/app`
      : 'https://free.wavora.live/app';

  const currentOriginAppUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/app` : shareUrl;

  async function handlePrimaryInstall() {
    setInstallNotice('');
    if (isInstallable) {
      setInstalling(true);
      try {
        const accepted = await install();
        if (accepted) {
          setInstallNotice('WAVORA LIVE installed! Look for it on your home screen or apps list.');
        }
      } finally {
        setInstalling(false);
      }
      return;
    }

    guideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setInstallNotice(
      isIOS
        ? 'Follow the 3 Safari steps below to add WAVORA LIVE to your iPhone/iPad Home Screen.'
        : 'Open this page in Chrome / Edge and tap the browser menu (⋮) → Install app.',
    );
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(currentOriginAppUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setInstallNotice(`Copy link manually: ${currentOriginAppUrl}`);
    }
  }

  return (
    <div className="min-h-[100dvh] w-full flex flex-col justify-between p-3 sm:p-6 lg:p-8 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
      {/* Top Pill Bar */}
      <header className="w-full max-w-[1120px] mx-auto yume-topbar rounded-[22px] sm:rounded-full px-4 sm:px-7 py-2.5 sm:py-3 flex items-center justify-between gap-3">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onOpenStudio();
          }}
          className="cursor-pointer"
        >
          <YumeWordmark />
        </a>
        <button
          type="button"
          onClick={onOpenStudio}
          className="yume-cta rounded-full px-4 sm:px-5 min-h-[42px] sm:min-h-0 sm:py-2 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>Open Studio</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </header>

      {/* Hero App Installer Card */}
      <main className="w-full max-w-[1120px] mx-auto my-6 sm:my-10 space-y-6">
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="yume-panel rounded-[32px] p-5 sm:p-8 lg:p-10 border border-white/14"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-7">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
              <img
                src="/pwa-512x512.png"
                alt="WAVORA LIVE App Icon"
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-[24px] shadow-2xl border border-white/15 shrink-0"
              />
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#c4d1ca]/18 border border-[#c4d1ca]/35 px-3 py-1 text-[11px] font-bold text-[#c4d1ca]">
                    Official App · Free Tier
                  </span>
                  <span className="rounded-full bg-white/8 border border-white/12 px-3 py-1 text-[11px] font-semibold text-[#a198ac]">
                    Android · iPhone · Desktop
                  </span>
                </div>
                <h1 className="font-display font-extrabold text-2xl sm:text-4xl tracking-tight text-[#e4dfe9]">
                  Install WAVORA LIVE App
                </h1>
                <p className="text-sm sm:text-base text-[#a198ac] max-w-xl leading-relaxed">
                  Full-screen music distribution studio on your home screen — upload tracks, track
                  70% royalties, request UPI payouts, and generate smartlinks without browser tabs.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-stretch gap-2.5 shrink-0 lg:min-w-[240px]">
              {isInstalled ? (
                <button
                  type="button"
                  onClick={onOpenStudio}
                  className="yume-cta rounded-full min-h-[48px] px-6 py-3 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Installed — Open App</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={installing}
                  onClick={() => void handlePrimaryInstall()}
                  className="yume-cta rounded-full min-h-[48px] px-6 py-3 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-65"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {installing
                      ? 'Installing...'
                      : isInstallable
                        ? 'Install App Now'
                        : isIOS
                          ? 'Install on iPhone / iPad'
                          : 'Install / Get App'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="min-h-[44px] rounded-full px-5 py-2.5 bg-white/8 hover:bg-white/15 border border-white/14 text-xs font-semibold text-[#e4dfe9] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#c4d1ca]" /> : <Copy className="w-3.5 h-3.5 text-[#cfa7b8]" />}
                <span>{copied ? 'Link Copied!' : 'Copy App Link'}</span>
              </button>
            </div>
          </div>

          {installNotice && (
            <div className="mt-5 rounded-2xl bg-[#c4d1ca]/14 border border-[#c4d1ca]/35 px-4 py-3 text-xs font-medium text-[#d8e3dd]">
              {installNotice}
            </div>
          )}

          {/* Share URL strip */}
          <div className="mt-6 rounded-2xl bg-[#14121b]/60 border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#a198ac]">Direct download link:</span>
            <code className="font-mono text-[#cfa7b8] break-all">{shareUrl}</code>
          </div>
        </motion.section>

        {/* Platform Installation Steps */}
        <section ref={guideRef} className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
          <div className="yume-card rounded-[28px] p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#c4d1ca]/18 border border-[#c4d1ca]/30 flex items-center justify-center text-[#c4d1ca]">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-[#e4dfe9]">Android & Desktop</h2>
                <p className="text-xs text-[#a198ac]">Google Chrome · Edge · Samsung Internet</p>
              </div>
            </div>
            <ol className="space-y-2.5 text-xs sm:text-sm text-[#e4dfe9]/90 leading-relaxed">
              <li className="rounded-2xl bg-[#14121b]/55 border border-white/8 p-3">
                1. Open <span className="font-mono text-[#c4d1ca]">free.wavora.live/app</span> in{' '}
                <strong>Chrome</strong> (if opened inside WhatsApp/Instagram, tap{' '}
                <MoreVertical className="w-3.5 h-3.5 inline" /> → <strong>Open in Chrome</strong>).
              </li>
              <li className="rounded-2xl bg-[#14121b]/55 border border-white/8 p-3">
                2. Tap <strong>Install App Now</strong> above, or tap Chrome&apos;s{' '}
                <MoreVertical className="w-3.5 h-3.5 inline" /> menu → <strong>Install app</strong> /{' '}
                <strong>Add to Home screen</strong>.
              </li>
              <li className="rounded-2xl bg-[#14121b]/55 border border-white/8 p-3">
                3. Confirm <strong>Install</strong> — WAVORA LIVE appears in your phone&apos;s app drawer.
              </li>
            </ol>
          </div>

          <div className="yume-card rounded-[28px] p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#cfa7b8]/18 border border-[#cfa7b8]/30 flex items-center justify-center text-[#cfa7b8]">
                <Share className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-[#e4dfe9]">iPhone & iPad</h2>
                <p className="text-xs text-[#a198ac]">Apple Safari (iOS / iPadOS)</p>
              </div>
            </div>
            <ol className="space-y-2.5 text-xs sm:text-sm text-[#e4dfe9]/90 leading-relaxed">
              <li className="rounded-2xl bg-[#14121b]/55 border border-white/8 p-3">
                1. Open <span className="font-mono text-[#cfa7b8]">free.wavora.live/app</span> in{' '}
                <strong>Safari</strong>.
              </li>
              <li className="rounded-2xl bg-[#14121b]/55 border border-white/8 p-3">
                2. Tap the <Share className="w-3.5 h-3.5 inline text-[#cfa7b8]" />{' '}
                <strong>Share</strong> button in Safari&apos;s toolbar.
              </li>
              <li className="rounded-2xl bg-[#14121b]/55 border border-white/8 p-3">
                3. Scroll down and tap <strong>Add to Home Screen</strong> → <strong>Add</strong>.
              </li>
            </ol>
          </div>
        </section>

        {/* Feature Highlights */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="yume-card rounded-2xl p-4 sm:p-5 space-y-1.5">
            <Disc3 className="w-5 h-5 text-[#cfa7b8]" />
            <h3 className="text-sm font-bold text-[#e4dfe9]">Fast Track Uploads</h3>
            <p className="text-xs text-[#a198ac] leading-relaxed">
              Upload WAV/MP3/FLAC masters & cover art straight from mobile with 10-day release delivery.
            </p>
          </div>
          <div className="yume-card rounded-2xl p-4 sm:p-5 space-y-1.5">
            <IndianRupee className="w-5 h-5 text-[#c4d1ca]" />
            <h3 className="text-sm font-bold text-[#e4dfe9]">70% Royalties · ₹0 Plan</h3>
            <p className="text-xs text-[#a198ac] leading-relaxed">
              Check monthly royalty statements and request UPI or Bank payouts directly from the app.
            </p>
          </div>
          <div className="yume-card rounded-2xl p-4 sm:p-5 space-y-1.5">
            <Share2 className="w-5 h-5 text-[#84a2c4]" />
            <h3 className="text-sm font-bold text-[#e4dfe9]">Smartlinks & Posters</h3>
            <p className="text-xs text-[#a198ac] leading-relaxed">
              Generate 1080×1350 promo posters, submit Spotify mappings, and launch smartlinks in 1 tap.
            </p>
          </div>
        </section>
      </main>

      <footer className="w-full max-w-[1120px] mx-auto text-center sm:text-left flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#a198ac]/75 py-2">
        <span>WAVORA LIVE · Free Plan (₹0 / Forever) · 70% Royalties</span>
        <span>free.wavora.live/app</span>
      </footer>
      <OfflineIndicator />
    </div>
  );
}
