import React from 'react';
import { Check, Trash2, X } from 'lucide-react';
import type { Language } from '../types';
import { CustomCheckbox } from './CustomCheck';

interface SelectionBarProps {
  count: number;
  total: number;
  /** How many selected items can still be marked done. */
  completable: number;
  lang: Language;
  onToggleAll: () => void;
  onComplete: () => void;
  onRemove: () => void;
  onClose: () => void;
}

/** Actions for the selected rows. Stays above the phone navigation bar while scrolling. */
export const SelectionBar: React.FC<SelectionBarProps> = ({
  count,
  total,
  completable,
  lang,
  onToggleAll,
  onComplete,
  onRemove,
  onClose,
}) => {
  const isAr = lang === 'ar';
  return (
    <div
      role="toolbar"
      aria-label={isAr ? 'إجراءات العناصر المحددة' : 'Actions for selected items'}
      className="animate-amta-in sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom)+0.5rem)] z-30 flex items-center gap-1.5 rounded-2xl border border-border-hair bg-surface-elevated p-2 ps-4 shadow-lg md:bottom-4"
    >
      <CustomCheckbox
        size="md"
        checked={count > 0 && count === total}
        onChange={onToggleAll}
        label={<span className="text-sm whitespace-nowrap">{isAr ? 'الكل' : 'All'}</span>}
        className="min-h-10"
      />
      <span className="min-w-0 flex-1 truncate px-2 text-sm font-medium text-ink tabular-nums" aria-live="polite">
        {isAr ? `المحدد: ${count}` : `${count} selected`}
      </span>
      <button
        type="button"
        disabled={completable === 0}
        onClick={onComplete}
        className="flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-sage transition-colors hover:bg-sage-soft disabled:pointer-events-none disabled:opacity-40"
      >
        <Check className="h-4 w-4" aria-hidden="true" />
        {isAr ? 'تم' : 'Done'}
      </button>
      <button
        type="button"
        disabled={count === 0}
        onClick={onRemove}
        className="flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-coral transition-colors hover:bg-coral-soft disabled:pointer-events-none disabled:opacity-40"
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
        {isAr ? 'حذف' : 'Delete'}
      </button>
      <button
        type="button"
        aria-label={isAr ? 'إنهاء التحديد' : 'Stop selecting'}
        onClick={onClose}
        className="flex h-10 w-10 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
};
