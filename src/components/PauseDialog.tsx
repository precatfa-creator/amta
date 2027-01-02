import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Language } from '../types';

interface PauseDialogProps {
  title: string;
  /** Tomorrow: the earliest date an item can come back on. */
  minDate: string;
  lang: Language;
  onClose: () => void;
  onPause: (resumeDate: string | null) => void;
}

/** Puts an item on hold, with an optional date for it to come back. */
export const PauseDialog: React.FC<PauseDialogProps> = ({ title, minDate, lang, onClose, onPause }) => {
  const isAr = lang === 'ar';
  const [date, setDate] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      closeRef.current();
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => {
      window.removeEventListener('keydown', onKey, { capture: true });
      previous?.focus();
    };
  }, []);

  return createPortal(
    <div
      className="animate-amta-backdrop fixed inset-0 z-[90] flex items-center justify-center bg-black/35 p-5 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="amta-pause-title"
        onSubmit={(e) => {
          e.preventDefault();
          onPause(date && date >= minDate ? date : null);
        }}
        className="animate-amta-modal w-full max-w-sm rounded-3xl border border-border-hair bg-surface-elevated p-5 shadow-[0_24px_60px_rgba(23,23,26,0.22)] sm:p-6"
      >
        <h2 id="amta-pause-title" dir="auto" className="text-lg font-semibold break-words text-ink">
          {isAr ? `تعليق "${title}"` : `Put "${title}" on hold`}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          {isAr
            ? 'لن تظهر في جدولك ولن تصلك تذكيراتها حتى تستأنفها.'
            : 'It leaves your schedule and sends no reminders until it is resumed.'}
        </p>
        <label className="mt-4 block text-xs font-medium text-ink-muted">
          {isAr ? 'تعود تلقائياً في (اختياري)' : 'Bring it back on (optional)'}
          <input
            ref={inputRef}
            type="date"
            min={minDate}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="mt-1.5 block h-11 w-full rounded-xl border border-border-hair bg-surface px-3 text-sm text-ink"
          />
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-secondary h-11 px-5 text-sm font-medium">
            {isAr ? 'إلغاء' : 'Cancel'}
          </button>
          <button type="submit" className="btn-primary h-11 px-5 text-sm font-medium">
            {isAr ? 'تعليق' : 'Put on hold'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
};
