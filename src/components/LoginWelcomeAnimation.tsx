import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, CheckCircle2, Disc3, Sparkles } from 'lucide-react';
import { getPlanConfig } from '../lib/format';
import type { UserProfile } from '../types';
import { WavoraDrawnLogo } from './BrandMark';

export function LoginWelcomeAnimation({
  user,
  onComplete,
}: {
  user: UserProfile;
  onComplete: () => void;
}) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    // Smooth progress fill over 2.4 seconds
    const start = Date.now();
    const duration = 2400;
    const interval = window.setInterval(() => {
      const elapsed = Date.now() - start;
      const pct = Math.min(100, Math.round((elapsed / duration) * 100));
      setProgress(pct);
      if (pct >= 100) {
        window.clearInterval(interval);
      }
    }, 40);

    // Auto-dismiss after 2.8 seconds total
    const timer = window.setTimeout(() => {
      onComplete();
    }, 2850);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        onComplete();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onComplete]);

  const displayName = user.stageName?.trim() || user.name?.trim() || 'Artist';
  const roleLabel =
    user.role === 'admin'
      ? 'Administrator Suite'
      : `Artist Distribution Studio · ${getPlanConfig(user.plan).label}`;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.03, transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] } }}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-between p-6 sm:p-10 bg-[#0d0a14] text-[#e4dfe9] overflow-hidden select-none cursor-pointer"
      onClick={onComplete}
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to WAVORA LIVE"
    >
      {/* Ambient background glows */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {/* Top-right lavender aurora */}
        <motion.div
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 0.35, scale: [0.8, 1.15, 1] }}
          transition={{ duration: 3, ease: 'easeOut' }}
          className="absolute -top-32 -right-32 w-96 sm:w-[540px] h-96 sm:h-[540px] rounded-full bg-gradient-to-br from-[#cfa7b8] via-[#a798c4] to-transparent blur-[90px] sm:blur-[130px]"
        />
        {/* Bottom-left mint / sage glow */}
        <motion.div
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 0.28, scale: [0.8, 1.2, 1] }}
          transition={{ duration: 3, delay: 0.2, ease: 'easeOut' }}
          className="absolute -bottom-36 -left-36 w-96 sm:w-[560px] h-96 sm:h-[560px] rounded-full bg-gradient-to-tr from-[#84a2c4] via-[#c4d1ca] to-transparent blur-[90px] sm:blur-[130px]"
        />
        {/* Center subtle radial spotlight */}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(207,167,184,0.12),transparent_65%)]" />

        {/* Ambient floating vinyl rings */}
        <motion.div
          initial={{ opacity: 0, rotate: 0 }}
          animate={{ opacity: 0.15, rotate: 360 }}
          transition={{ duration: 25, repeat: Infinity, ease: 'linear' }}
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] sm:w-[820px] h-[600px] sm:h-[820px] rounded-full border border-dashed border-[#cfa7b8]/30 pointer-events-none"
        />
        <motion.div
          initial={{ opacity: 0, rotate: 360 }}
          animate={{ opacity: 0.1, rotate: 0 }}
          transition={{ duration: 35, repeat: Infinity, ease: 'linear' }}
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[420px] sm:w-[580px] h-[420px] sm:h-[580px] rounded-full border border-white/20 pointer-events-none"
        />
      </div>

      {/* Top Header bar with Skip button */}
      <header className="w-full max-w-4xl flex items-center justify-between relative z-10">
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.15 }}
          className="inline-flex items-center gap-2 rounded-full bg-white/6 border border-white/10 px-3.5 py-1.5 text-xs text-[#a198ac]"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#cfa7b8]" />
          <span>WAVORA Audio Distribution</span>
        </motion.div>

        <motion.button
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.2 }}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onComplete();
          }}
          className="rounded-full px-4 py-1.5 text-xs font-semibold bg-white/8 hover:bg-white/16 border border-white/12 text-[#e4dfe9] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <span>Enter Studio</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </motion.button>
      </header>

      {/* Main Center Animation Showcase */}
      <main className="relative z-10 flex flex-col items-center justify-center text-center max-w-2xl px-4 py-6 space-y-6 sm:space-y-8 my-auto">
        {/* Animated Brand Logo with soft aura */}
        <motion.div
          initial={{ opacity: 0, scale: 0.82, y: 18 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="relative flex items-center justify-center"
        >
          {/* Subtle glow behind logo */}
          <div className="absolute inset-0 -m-8 rounded-full bg-[#cfa7b8]/20 blur-2xl" />
          <div className="relative w-72 sm:w-[380px] max-w-[85vw]">
            <WavoraDrawnLogo className="w-full h-auto drop-shadow-[0_12px_28px_rgba(207,167,184,0.22)]" />
          </div>
        </motion.div>

        {/* Dynamic Soundwave Equalizer Bars */}
        <motion.div
          initial={{ opacity: 0, scaleY: 0.4 }}
          animate={{ opacity: 1, scaleY: 1 }}
          transition={{ duration: 0.5, delay: 0.35 }}
          className="flex items-center justify-center gap-1.5 sm:gap-2 h-10 sm:h-12"
          aria-hidden="true"
        >
          {[0.4, 0.75, 0.5, 0.95, 0.65, 0.85, 0.45, 1, 0.6, 0.9, 0.55, 0.78, 0.42].map(
            (weight, idx) => (
              <motion.span
                key={idx}
                animate={{
                  scaleY: [weight * 0.4, weight, weight * 0.5, weight * 0.9, weight * 0.4],
                }}
                transition={{
                  duration: 1.1 + (idx % 3) * 0.2,
                  repeat: Infinity,
                  ease: 'easeInOut',
                  delay: idx * 0.06,
                }}
                className={`w-1 sm:w-1.5 rounded-full ${
                  idx % 3 === 0
                    ? 'bg-[#cfa7b8]'
                    : idx % 3 === 1
                      ? 'bg-[#c4d1ca]'
                      : 'bg-[#84a2c4]'
                }`}
                style={{
                  height: '100%',
                  transformOrigin: 'center',
                }}
              />
            ),
          )}
        </motion.div>

        {/* Welcome Typography */}
        <div className="space-y-3">
          <motion.p
            initial={{ opacity: 0, y: 10, letterSpacing: '0.4em' }}
            animate={{ opacity: 1, y: 0, letterSpacing: '0.3em' }}
            transition={{ duration: 0.6, delay: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="text-xs sm:text-sm font-bold uppercase text-[#cfa7b8] tracking-[0.3em]"
          >
            Welcome to
          </motion.p>

          <motion.h1
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.7, delay: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="font-display font-extrabold text-3xl sm:text-5xl lg:text-6xl tracking-tight text-[#e4dfe9] [text-wrap:balance]"
          >
            WAVORA LIVE
          </motion.h1>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.7, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-1.5 pt-1"
          >
            <p className="text-base sm:text-xl font-semibold text-[#e4dfe9]">
              Hello, <span className="text-[#c4d1ca]">{displayName}</span>
            </p>
            <p className="text-xs sm:text-sm text-[#a198ac] font-medium">
              {roleLabel} · Preparing your dashboard...
            </p>
          </motion.div>
        </div>
      </main>

      {/* Bottom Loading Progress Pill */}
      <footer className="w-full max-w-md relative z-10 flex flex-col items-center gap-3">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.8 }}
          className="w-full space-y-2"
        >
          <div className="flex items-center justify-between text-xs text-[#a198ac] px-1 font-mono">
            <span className="flex items-center gap-1.5">
              <Disc3 className="w-3.5 h-3.5 animate-spin text-[#cfa7b8]" />
              <span>Initializing Studio</span>
            </span>
            <span className="text-[#c4d1ca] font-tabular">{progress}%</span>
          </div>
          {/* Progress bar */}
          <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden p-0.5">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-[#84a2c4] via-[#c4d1ca] to-[#cfa7b8]"
              style={{ width: `${progress}%` }}
              transition={{ ease: 'linear' }}
            />
          </div>
        </motion.div>

        <p className="text-[11px] text-[#a198ac]/60">
          Tap anywhere or press Enter to skip
        </p>
      </footer>
    </motion.div>
  );
}
