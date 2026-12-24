import { motion } from 'motion/react';

/**
 * Hand-drawn geometric SVG recreation of the attached WAVORA LIVE logo
 * with a subtle stroke draw-in animation and harmonized Dusk/Plum glow.
 */
export function WavoraDrawnLogo({ className = '' }: { className?: string }) {
  const drawEase: [number, number, number, number] = [0.22, 1, 0.36, 1];

  return (
    <svg
      viewBox="0 0 560 220"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Wavora Live drawn logo"
    >
      <defs>
        <linearGradient id="wavoraWaveGrad" x1="452" y1="68" x2="532" y2="128" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#a798c4" />
          <stop offset="50%" stopColor="#949ec7" />
          <stop offset="100%" stopColor="#84a2c4" />
        </linearGradient>
        <linearGradient id="wavoraLiveGrad" x1="88" y1="158" x2="438" y2="158" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#9d8fb8" />
          <stop offset="50%" stopColor="#a89bc2" />
          <stop offset="100%" stopColor="#84a2c4" />
        </linearGradient>
        <radialGradient id="wavoraHalo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#7a6c96" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#16141d" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Soft atmospheric halo */}
      <ellipse cx="280" cy="108" rx="220" ry="78" fill="url(#wavoraHalo)" />

      {/* Subtle hand-drawn framing sketch corner ticks */}
      <g stroke="rgba(228,223,233,0.16)" strokeWidth="1.5" strokeLinecap="round">
        <path d="M22 44V26H40" />
        <path d="M538 44V26H520" />
        <path d="M22 176V194H40" />
        <path d="M538 176V194H520" />
      </g>

      {/* Drawn geometric wordmark: W A V O R A */}
      <g
        stroke="#e4dfe9"
        strokeWidth="9.5"
        strokeLinecap="butt"
        strokeLinejoin="miter"
        strokeMiterlimit="10"
      >
        {/* W */}
        <motion.path
          d="M28 73 L53 123 L72 88 L91 123 L116 73"
          initial={{ pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.75, ease: drawEase }}
        />
        {/* A (open chevron) */}
        <motion.path
          d="M123 124 L152 72 L181 124"
          initial={{ pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.55, delay: 0.08, ease: drawEase }}
        />
        {/* V */}
        <motion.path
          d="M188 73 L217 125 L246 73"
          initial={{ pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.55, delay: 0.14, ease: drawEase }}
        />
        {/* O */}
        <motion.circle
          cx="284"
          cy="98"
          r="25"
          initial={{ pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.65, delay: 0.2, ease: drawEase }}
        />
        {/* R (clean open modern stencil R matching attachment) */}
        <motion.path
          d="M329 73 H359 C374 73 383 80 383 91 C383 101 374 107 359 107 H332 L332 125"
          initial={{ pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.65, delay: 0.26, ease: drawEase }}
        />
        <motion.path
          d="M359 107 L382 125"
          initial={{ pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.35, delay: 0.38, ease: drawEase }}
        />
        {/* A (open chevron) */}
        <motion.path
          d="M393 124 L422 72 L451 124"
          initial={{ pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.55, delay: 0.32, ease: drawEase }}
        />
      </g>

      {/* 5-bar waveform icon */}
      <g>
        {[
          { x: 468, y1: 90, y2: 108, delay: 0.35 },
          { x: 484, y1: 77, y2: 121, delay: 0.41 },
          { x: 500, y1: 63, y2: 135, delay: 0.47 },
          { x: 516, y1: 77, y2: 121, delay: 0.53 },
          { x: 532, y1: 90, y2: 108, delay: 0.59 },
        ].map((bar) => (
          <motion.line
            key={bar.x}
            x1={bar.x}
            y1={bar.y1}
            x2={bar.x}
            y2={bar.y2}
            stroke="url(#wavoraWaveGrad)"
            strokeWidth="8.5"
            strokeLinecap="round"
            initial={{ scaleY: 0.2, opacity: 0 }}
            animate={{ scaleY: 1, opacity: 1 }}
            style={{ transformOrigin: `${bar.x}px 99px` }}
            transition={{ duration: 0.45, delay: bar.delay, ease: drawEase }}
          />
        ))}
      </g>

      {/* Thin gradient flanking lines + spaced LIVE caption */}
      <motion.line
        x1="78"
        y1="158"
        x2="174"
        y2="158"
        stroke="url(#wavoraLiveGrad)"
        strokeWidth="2.2"
        strokeLinecap="round"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 0.9 }}
        transition={{ duration: 0.5, delay: 0.45, ease: drawEase }}
      />
      <motion.text
        x="266"
        y="165"
        textAnchor="middle"
        fill="url(#wavoraLiveGrad)"
        fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
        fontSize="21"
        fontWeight="600"
        letterSpacing="14"
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, delay: 0.52, ease: drawEase }}
      >
        LIVE
      </motion.text>
      <motion.line
        x1="346"
        y1="158"
        x2="442"
        y2="158"
        stroke="url(#wavoraLiveGrad)"
        strokeWidth="2.2"
        strokeLinecap="round"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 0.9 }}
        transition={{ duration: 0.5, delay: 0.45, ease: drawEase }}
      />
    </svg>
  );
}

export function YumeWordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 select-none whitespace-nowrap shrink-0">
      <span
        className={`font-display font-extrabold tracking-[0.06em] text-[#e4dfe9] ${
          compact ? 'text-base' : 'text-lg'
        }`}
      >
        WAVORA
      </span>
      <span
        className={`text-[10px] font-bold tracking-[0.22em] text-[#cfa7b8] ${
          compact ? 'hidden' : 'inline'
        }`}
      >
        LIVE
      </span>
    </span>
  );
}
