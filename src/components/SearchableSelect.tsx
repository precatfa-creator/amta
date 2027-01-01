import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react';
import type { Language } from '../types';
import { visibleBottom } from '../lib/keyboard';

export interface SearchableOption {
  value: string;
  label: string;
  dotColor?: string;
  isCustom?: boolean;
}

interface SearchableSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: SearchableOption[];
  lang: Language;
  ariaLabel?: string;
  searchPlaceholder?: string;
  addPrefix?: string;
  onCreate?: (newValue: string) => void;
  onRemoveCustom?: (customValue: string) => void;
  className?: string;
  size?: 'sm' | 'md';
}

/** Longer lists are narrowed down by typing. */
const MAX_SHOWN = 100;
const MAX_MENU_HEIGHT = 280;
const MENU_GAP = 6;
const VIEWPORT_MARGIN = 10;

interface PanelPos {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  listMaxHeight: number;
  placeAbove: boolean;
}

export function SearchableSelect({
  id,
  value,
  onChange,
  options,
  lang,
  ariaLabel,
  searchPlaceholder,
  addPrefix,
  onCreate,
  onRemoveCustom,
  className = '',
  size = 'sm',
}: SearchableSelectProps) {
  const isAr = lang === 'ar';
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [pos, setPos] = useState<PanelPos>({
    top: 0,
    left: 0,
    width: 220,
    listMaxHeight: 200,
    placeAbove: false,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = useMemo(
    () =>
      options.find((o) => o.value === value) || {
        value,
        label: value,
        isCustom: true,
      },
    [options, value]
  );

  const trimmedQuery = query.trim();

  const filtered = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) => opt.label.toLowerCase().includes(q) || opt.value.toLowerCase().includes(q)
    );
  }, [options, trimmedQuery]);

  const canCreate = useMemo(() => {
    if (!onCreate || !trimmedQuery) return false;
    const q = trimmedQuery.toLowerCase();
    return !options.some(
      (opt) => opt.label.trim().toLowerCase() === q || opt.value.trim().toLowerCase() === q
    );
  }, [onCreate, options, trimmedQuery]);

  const totalChoices = Math.min(filtered.length, MAX_SHOWN) + (canCreate ? 1 : 0);

  useEffect(() => {
    setHighlightIdx(0);
  }, [trimmedQuery, open]);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const vw = window.innerWidth;
    const vh = visibleBottom();
    // Typing in the menu opens the phone keyboard, which can push the button behind it.
    if (trigger.getBoundingClientRect().bottom > vh && panelRef.current?.contains(document.activeElement)) {
      trigger.scrollIntoView({ block: 'start' });
    }
    const rect = trigger.getBoundingClientRect();

    if (rect.bottom < 0 || rect.top > vh) {
      setOpen(false);
      return;
    }

    const estimatedHeight = Math.min(MAX_MENU_HEIGHT, totalChoices * 36 + 64);
    const spaceBelow = vh - rect.bottom - VIEWPORT_MARGIN - MENU_GAP;
    const spaceAbove = rect.top - VIEWPORT_MARGIN - MENU_GAP;
    const placeAbove = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;

    const totalPanelHeight = Math.max(
      148,
      Math.min(MAX_MENU_HEIGHT, placeAbove ? spaceAbove : spaceBelow)
    );
    const listMaxHeight = Math.max(84, totalPanelHeight - 58);

    const width = Math.min(Math.max(rect.width, 210), vw - VIEWPORT_MARGIN * 2);
    const rawLeft = isAr ? rect.right - width : rect.left;
    const left = Math.max(VIEWPORT_MARGIN, Math.min(vw - width - VIEWPORT_MARGIN, rawLeft));

    setPos(
      placeAbove
        ? {
            bottom: window.innerHeight - rect.top + MENU_GAP,
            left,
            width,
            listMaxHeight,
            placeAbove: true,
          }
        : {
            top: rect.bottom + MENU_GAP,
            left,
            width,
            listMaxHeight,
            placeAbove: false,
          }
    );
  }, [isAr, totalChoices]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 10);

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        panelRef.current &&
        !panelRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleReposition = (e: Event) => {
      if (panelRef.current && e.target instanceof Node && panelRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };

    window.addEventListener('keydown', handleKey, { capture: true });
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, { capture: true, passive: true });
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKey, { capture: true });
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, { capture: true });
    };
  }, [open, updatePosition]);

  const selectValue = (next: string) => {
    onChange(next);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleCreate = () => {
    const clean = trimmedQuery.slice(0, 48);
    if (!clean || !onCreate) return;
    onCreate(clean);
    onChange(clean);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (totalChoices > 0) setHighlightIdx((i) => (i + 1) % totalChoices);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (totalChoices > 0) setHighlightIdx((i) => (i - 1 + totalChoices) % totalChoices);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (canCreate && highlightIdx === 0) {
        handleCreate();
        return;
      }
      const listIdx = canCreate ? highlightIdx - 1 : highlightIdx;
      const picked = filtered[listIdx];
      if (picked) {
        selectValue(picked.value);
      } else if (canCreate) {
        handleCreate();
      }
    }
  };

  const padClass = size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm';

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border bg-surface text-ink transition-all hover:border-sage/45 hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sage ${padClass} ${
          open ? 'border-sage ring-2 ring-sage/15' : 'border-border-hair'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2 truncate">
          {selected.dotColor && (
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${selected.dotColor}`}
              aria-hidden="true"
            />
          )}
          <span className="truncate font-medium">{selected.label}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-ink-faint transition-transform duration-150 ${
            open ? 'rotate-180 text-sage' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={panelRef}
            style={{
              top: pos.top,
              bottom: pos.bottom,
              left: pos.left,
              width: pos.width,
              transformOrigin: pos.placeAbove ? 'bottom center' : 'top center',
            }}
            className="animate-amta-popover fixed z-[75] overflow-hidden rounded-xl border border-border-hair bg-surface-elevated shadow-[0_16px_40px_rgba(23,23,26,0.18)] dark:shadow-[0_18px_42px_rgba(0,0,0,0.52)]"
          >
            {/* Search / create input */}
            <div className="flex items-center gap-2 border-b border-border-hair px-2.5 py-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-ink-faint" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                maxLength={48}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleInputKeyDown}
                placeholder={
                  searchPlaceholder || (isAr ? 'ابحث أو أضف جديد...' : 'Search or add new...')
                }
                aria-label={
                  searchPlaceholder || (isAr ? 'ابحث أو أضف جديد' : 'Search or add new')
                }
                className="min-w-0 flex-1 bg-transparent text-xs text-ink placeholder:text-ink-faint focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    inputRef.current?.focus();
                  }}
                  aria-label={isAr ? 'مسح البحث' : 'Clear search'}
                  className="rounded-full p-0.5 text-ink-faint hover:bg-surface-subtle hover:text-ink"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>

            <ul
              ref={listRef}
              role="listbox"
              style={{ maxHeight: pos.listMaxHeight }}
              className="amta-scroll overflow-y-auto overscroll-contain p-1"
            >
              {/* Inline create option when search term is new */}
              {canCreate && (
                <li>
                  <button
                    type="button"
                    onMouseEnter={() => setHighlightIdx(0)}
                    onClick={handleCreate}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-xs font-medium text-sage transition-colors ${
                      highlightIdx === 0 ? 'bg-sage-soft' : 'hover:bg-sage-soft/75'
                    }`}
                  >
                    <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md bg-sage text-white dark:text-brand-ink">
                      <Plus className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
                    </span>
                    <span className="truncate">
                      {addPrefix || (isAr ? 'إضافة' : 'Add')}{' '}
                      <strong className="font-semibold">"{trimmedQuery}"</strong>
                    </span>
                  </button>
                </li>
              )}

              {filtered.slice(0, MAX_SHOWN).map((opt, idx) => {
                const choiceIdx = canCreate ? idx + 1 : idx;
                const active = opt.value === value;
                const highlighted = highlightIdx === choiceIdx;
                return (
                  <li key={opt.value} role="option" aria-selected={active} className="group flex items-center gap-0.5">
                    <button
                      type="button"
                      onMouseEnter={() => setHighlightIdx(choiceIdx)}
                      onClick={() => selectValue(opt.value)}
                      className={`flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-xs transition-colors ${
                        active
                          ? 'bg-sage-soft text-sage font-medium'
                          : highlighted
                            ? 'bg-surface-subtle text-ink'
                            : 'text-ink hover:bg-surface-subtle'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2 truncate">
                        {opt.dotColor && (
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${opt.dotColor}`}
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate">{opt.label}</span>
                        {opt.isCustom && (
                          <span className="shrink-0 rounded bg-surface-subtle px-1.5 py-0.5 text-[9px] font-medium text-ink-faint">
                            {isAr ? 'مخصص' : 'Custom'}
                          </span>
                        )}
                      </span>
                      {active && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                    </button>
                    {opt.isCustom && onRemoveCustom && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveCustom(opt.value);
                        }}
                        aria-label={isAr ? `حذف ${opt.label}` : `Remove ${opt.label}`}
                        className="me-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-faint opacity-70 transition-colors hover:bg-coral-soft hover:text-coral hover:opacity-100"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                  </li>
                );
              })}

              {filtered.length === 0 && !canCreate && (
                <li className="px-3 py-4 text-center text-xs text-ink-faint">
                  {isAr ? 'لا توجد خيارات مطابقة' : 'No matching options'}
                </li>
              )}
            </ul>
          </div>,
          document.body
        )}
    </div>
  );
}
