import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { Language } from '../types';

export interface ConfirmRequest {
  title: string;
  body?: string;
  confirmLabel: string;
}

interface ConfirmDialogProps extends ConfirmRequest {
  lang: Language;
  onAnswer: (confirmed: boolean) => void;
}

/** Asks before something is deleted. Opens above any other window. */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({ title, body, confirmLabel, lang, onAnswer }) => {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const answerRef = useRef(onAnswer);
  answerRef.current = onAnswer;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      // Capture phase, so keys do not reach the window behind this one.
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        answerRef.current(false);
      } else if (e.key === 'Tab') {
        e.preventDefault();
        (document.activeElement === cancelRef.current ? confirmRef : cancelRef).current?.focus();
      }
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
        if (e.target === e.currentTarget) onAnswer(false);
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="amta-confirm-title"
        aria-describedby={body ? 'amta-confirm-body' : undefined}
        className="animate-amta-modal w-full max-w-sm rounded-3xl border border-border-hair bg-surface-elevated p-5 shadow-[0_24px_60px_rgba(23,23,26,0.22)] sm:p-6"
      >
        <h2 id="amta-confirm-title" dir="auto" className="text-lg font-semibold break-words text-ink">
          {title}
        </h2>
        {body && (
          <p id="amta-confirm-body" className="mt-2 text-sm leading-relaxed text-ink-muted">
            {body}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => onAnswer(false)}
            className="btn-secondary h-11 px-5 text-sm font-medium"
          >
            {lang === 'ar' ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={() => onAnswer(true)}
            className="btn-danger h-11 px-5 text-sm font-medium"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
