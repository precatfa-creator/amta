import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { Language } from '../types';
import { translations } from '../lib/i18n';

interface PWAInstallButtonProps {
  lang: Language;
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ lang, compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const t = translations[lang].actions;

  if (isInstalled) return null;

  if (!isInstallable && !isIOS) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`flex items-center justify-center gap-2 rounded-xl border border-border-hair bg-surface text-ink transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sage whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-1.5 text-xs font-medium' : 'w-full px-3.5 py-2 text-sm font-medium'
        }`}
      >
        <Download className="h-3.5 w-3.5 shrink-0 text-sage" aria-hidden="true" />
        <span>{t.installApp}</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-4 backdrop-blur-[2px] sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'ar' ? 'تثبيت على iPhone / iPad' : 'Install on iPhone / iPad'}
        >
          <div className="animate-amta-modal w-full max-w-sm rounded-2xl border border-border-hair bg-surface p-6 shadow-[0_20px_50px_rgba(0,0,0,0.18)]">
            <div className="flex items-start justify-between gap-4">
              <h3 className="text-base font-semibold text-ink">
                {lang === 'ar' ? 'تثبيت أمتى على جهازك' : 'Install Amta on your device'}
              </h3>
              <button
                type="button"
                aria-label={t.close}
                onClick={() => setShowIOSGuide(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-subtle hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">
              {lang === 'ar'
                ? '1. اضغط على زر المشاركة في شريط Safari.\n2. مرر للأسفل واختر «إضافة إلى الشاشة الرئيسية».'
                : '1. Tap the Share button in Safari.\n2. Scroll down and tap Add to Home Screen.'}
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full rounded-xl bg-sage px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90 dark:text-[#0D151B]"
            >
              {t.close}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
