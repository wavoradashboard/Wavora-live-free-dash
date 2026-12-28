import React, { useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'topbar' | 'sidebar' | 'auth';
  collapsed?: boolean;
  onAfterAction?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'topbar',
  collapsed = false,
  onAfterAction,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      onAfterAction?.();
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  if (!isInstallable && !isIOS) {
    return null;
  }

  const label = isInstallable ? 'Install App' : 'Get App';

  return (
    <>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          title={collapsed ? label : 'Install WAVORA LIVE as an app'}
          className={`w-full flex items-center ${collapsed ? 'justify-center px-0' : 'px-4'} min-h-[44px] py-2.5 rounded-2xl text-xs font-semibold text-[#c4d1ca] bg-[#c4d1ca]/10 hover:bg-[#c4d1ca]/18 border border-[#c4d1ca]/25 transition-colors cursor-pointer`}
        >
          <Smartphone className={`w-4 h-4 shrink-0 ${collapsed ? '' : 'mr-3'}`} />
          {!collapsed && <span>{label}</span>}
        </button>
      ) : variant === 'auth' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          title="Install WAVORA LIVE App"
          className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/18 border border-white/15 px-3.5 min-h-[42px] sm:min-h-0 sm:py-2 text-xs font-semibold text-[#c4d1ca] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden xs:inline sm:inline">{label}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          title="Install WAVORA LIVE App"
          aria-label="Install WAVORA LIVE App"
          className="inline-flex items-center justify-center sm:gap-1.5 w-11 h-11 sm:w-auto sm:h-auto rounded-full bg-[#c4d1ca]/14 hover:bg-[#c4d1ca]/22 border border-[#c4d1ca]/30 sm:px-3 sm:py-1.5 text-xs font-semibold text-[#c4d1ca] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
          <span className="hidden sm:inline">{label}</span>
        </button>
      )}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0d0918]/80 backdrop-blur-sm p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm yume-panel rounded-[28px] p-6 border border-white/15 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#e4dfe9]">
                  Install WAVORA LIVE
                </h3>
                <p className="text-xs text-[#a198ac] mt-0.5">
                  Add to your iPhone or iPad Home Screen
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close guide"
                className="w-11 h-11 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/18 flex items-center justify-center text-[#e4dfe9] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-3 text-xs text-[#e4dfe9]/90 leading-relaxed">
              <li className="rounded-2xl bg-[#14121b]/65 border border-white/10 p-3 flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#cfa7b8] text-[#16141d] font-bold flex items-center justify-center shrink-0 text-[11px]">
                  1
                </span>
                <span>
                  Tap the <strong className="inline-flex items-center gap-1 text-[#c4d1ca]"><Share className="w-3.5 h-3.5 inline" /> Share</strong> button in Safari&apos;s toolbar.
                </span>
              </li>
              <li className="rounded-2xl bg-[#14121b]/65 border border-white/10 p-3 flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#c4d1ca] text-[#16141d] font-bold flex items-center justify-center shrink-0 text-[11px]">
                  2
                </span>
                <span>
                  Scroll down and tap <strong className="text-[#e4dfe9]">Add to Home Screen</strong>, then tap <strong className="text-[#e4dfe9]">Add</strong>.
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => {
                setShowIOSGuide(false);
                onAfterAction?.();
              }}
              className="w-full yume-cta rounded-full min-h-[44px] text-xs font-bold cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-full bg-[#2a1f2d]/95 border border-[#e3b98b]/40 px-3.5 py-2 text-xs font-semibold text-[#f3d1a8] shadow-xl backdrop-blur-md"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Showing cached view</span>
    </div>
  );
};
