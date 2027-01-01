import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { Language, ScheduleItem } from '../types';
import {
  getCategoryLabel,
  getCategoryStyle,
  getTypeLabel,
  translations,
} from '../lib/i18n';
import { formatDateLabel, formatTimeDisplay } from '../lib/timezone';

import { ShowMore, usePaged } from './ShowMore';
interface SearchModalProps {
  open: boolean;
  onClose: () => void;
  items: ScheduleItem[];
  lang: Language;
  onSelect: (item: ScheduleItem) => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({
  open,
  onClose,
  items,
  lang,
  onSelect,
}) => {
  const [query, setQuery] = useState('');
  const t = translations[lang];
  const isAr = lang === 'ar';

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  // Typing stays smooth while a long list is searched.
  const deferredQuery = useDeferredValue(query);
  const results = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const active = items.filter((i) => !i.deleted);
    if (!q) {
      return active.slice(0, 8);
    }
    return active.filter((i) => {
      const hay = [
        i.title,
        i.person || '',
        i.organization || '',
        i.location || '',
        i.notes || '',
        getTypeLabel(i.type, lang),
        getCategoryLabel(i.category, lang),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [deferredQuery, items, lang]);
  const paged = usePaged(results, deferredQuery, 30);

  if (!open) return null;

  return (
    <div
      className="above-keyboard fixed inset-0 z-50 flex items-start justify-center bg-black/35 p-4 pt-8 backdrop-blur-[2px] sm:pt-24"
      role="dialog"
      aria-modal="true"
      aria-label={t.actions.search}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-amta-modal flex max-h-[75dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border-hair bg-surface shadow-[0_24px_60px_rgba(23,23,26,0.22)]">
        <div className="flex shrink-0 items-center gap-3 border-b border-border-hair px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-ink-faint" aria-hidden="true" />
          <input
            type="search"
            autoFocus
            dir={query ? 'auto' : undefined}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.search.placeholder}
            aria-label={t.search.placeholder}
            className="min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-ink-faint focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={t.actions.close}
            className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:bg-surface-subtle hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="amta-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
          {results.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-ink-muted">{t.search.empty}</p>
          ) : (
            <ul className="space-y-0.5">
              {paged.visible.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(item);
                      onClose();
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-start transition-colors hover:bg-surface-subtle"
                  >
                    <div className="min-w-0 flex-1">
                      <p
                        dir="auto"
                        className={`truncate text-sm font-medium ${isAr ? 'text-right' : 'text-left'} ${
                          item.status === 'completed' ? 'text-ink-faint line-through' : 'text-ink'
                        }`}
                      >
                        {item.title}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-ink-muted">
                        {[
                          getTypeLabel(item.type, lang),
                          item.person,
                          item.date ? formatDateLabel(item.date, lang, { weekday: 'short', month: 'short' }) : t.tasks.noDate,
                          item.startTime ? formatTimeDisplay(item.startTime, lang) : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${getCategoryStyle(item.category).dot}`}
                      aria-hidden="true"
                    />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <ShowMore auto lang={lang} remaining={paged.remaining} onShowMore={paged.showMore} />
        </div>
      </div>
    </div>
  );
};
