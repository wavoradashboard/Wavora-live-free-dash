import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Disc3, X } from 'lucide-react';
import { statusBadgeClasses } from '../lib/format';
import type {
  AccountStatus,
  OACStatus,
  PayoutStatus,
  ReleaseStatus,
  TicketStatus,
} from '../types';

export function StatusBadge({
  status,
  resubmitted = false,
  className = '',
}: {
  status: ReleaseStatus | PayoutStatus | TicketStatus | OACStatus | AccountStatus;
  resubmitted?: boolean;
  className?: string;
}) {
  const isResubmitted = status === 'Submitted' && Boolean(resubmitted);
  const label = isResubmitted
    ? 'Re-Submitted'
    : status === 'approved'
      ? 'Approved'
      : status === 'pending'
        ? 'Pending'
        : status === 'rejected'
          ? 'Rejected'
          : status;

  const badgeStyle = isResubmitted
    ? 'bg-[#b1a2c9]/22 text-[#e4dfe9] border border-[#b1a2c9]/50'
    : statusBadgeClasses(status);

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide whitespace-nowrap shrink-0 ${badgeStyle} ${className}`}
    >
      {label}
    </span>
  );
}

export function CoverArt({
  src,
  thumbnailUrl,
  fallbackUrl,
  alt,
  className = 'w-14 h-14 rounded-2xl',
}: {
  src?: string;
  thumbnailUrl?: string;
  fallbackUrl?: string;
  alt: string;
  className?: string;
}) {
  const candidates = useMemo(() => {
    const ordered: string[] = [];
    for (const raw of [src, thumbnailUrl, fallbackUrl]) {
      const clean = (raw || '').trim();
      if (!clean || clean.startsWith('/api/art/')) continue;
      if (!ordered.includes(clean)) {
        ordered.push(clean);
      }
    }
    return ordered;
  }, [src, thumbnailUrl, fallbackUrl]);

  const [attemptIdx, setAttemptIdx] = useState(0);

  useEffect(() => {
    setAttemptIdx(0);
  }, [src, thumbnailUrl, fallbackUrl]);

  const activeSrc = candidates[attemptIdx];

  if (!activeSrc) {
    return (
      <div
        className={`flex items-center justify-center bg-[#201c2a] border border-white/10 text-[#a198ac] shrink-0 ${className}`}
        aria-label={alt}
      >
        <Disc3 className="w-1/3 h-1/3 opacity-55" />
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => {
        setAttemptIdx((prev) => prev + 1);
      }}
      className={`object-cover bg-[#201c2a] border border-white/10 shrink-0 ${className}`}
    />
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-2xl',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#0d0918]/75 backdrop-blur-md"
          />
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.99 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className={`relative z-10 w-full ${maxWidth} max-h-[92dvh] sm:max-h-[88vh] flex flex-col rounded-t-[28px] rounded-b-none sm:rounded-3xl yume-panel overflow-hidden`}
          >
            <div className="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0" aria-hidden="true">
              <span className="w-10 h-1 rounded-full bg-white/20" />
            </div>
            <div className="flex items-start justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-5 border-b border-white/10 shrink-0">
              <div className="min-w-0">
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#e4dfe9] leading-tight">
                  {title}
                </h2>
                {subtitle && (
                  <p className="mt-1 text-xs text-[#a198ac]">{subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="w-11 h-11 sm:w-9 sm:h-9 rounded-full bg-white/8 hover:bg-white/15 border border-white/10 flex items-center justify-center text-[#e4dfe9] transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 overflow-y-auto yume-scroll">
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function ToastNotice({
  notice,
  onDismiss,
}: {
  notice: { type: 'success' | 'error'; message: string } | null;
  onDismiss: () => void;
}) {
  return (
    <AnimatePresence>
      {notice && (
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.97 }}
          transition={{ duration: 0.18 }}
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-5 left-3 right-3 sm:left-auto sm:right-5 z-[60] sm:max-w-sm"
        >
          <div
            className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium shadow-2xl border backdrop-blur-xl ${
              notice.type === 'success'
                ? 'bg-[#2a1f45]/95 border-[#c4d1ca]/40 text-[#c4d1ca]'
                : 'bg-[#361b31]/95 border-[#d49a9e]/45 text-[#dfb0b3]'
            }`}
          >
            <span className="flex-1">{notice.message}</span>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss notification"
              className="w-9 h-9 -mr-1.5 flex items-center justify-center rounded-full opacity-75 hover:opacity-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="yume-card rounded-3xl px-6 py-12 text-center flex flex-col items-center justify-center">
      <div className="w-12 h-12 rounded-2xl bg-[#4b3f5e]/35 border border-white/12 flex items-center justify-center text-[#cfa7b8] mb-4">
        {icon}
      </div>
      <h3 className="font-display text-lg font-bold text-[#e4dfe9]">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm text-[#a198ac]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
