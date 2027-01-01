import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check } from 'lucide-react';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  dotColor?: string;
}

interface CustomSelectProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: Array<SelectOption<T>>;
  ariaLabel?: string;
  id?: string;
  className?: string;
  size?: 'sm' | 'md';
}

const MAX_MENU_HEIGHT = 240;
const MENU_GAP = 6;
const VIEWPORT_MARGIN = 10;

interface MenuPosition {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
  placeAbove: boolean;
}

export function CustomSelect<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  id,
  className = '',
  size = 'md',
}: CustomSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<MenuPosition>({
    top: 0,
    left: 0,
    width: 180,
    maxHeight: MAX_MENU_HEIGHT,
    placeAbove: false,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const activeOptionRef = useRef<HTMLButtonElement>(null);
  const selected = options.find((o) => o.value === value) || options[0];

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Hide cleanly if trigger scrolled entirely out of viewport
    if (rect.bottom < 0 || rect.top > vh) {
      setOpen(false);
      return;
    }

    const estimatedHeight = Math.min(MAX_MENU_HEIGHT, options.length * 38 + 10);
    const spaceBelow = vh - rect.bottom - VIEWPORT_MARGIN - MENU_GAP;
    const spaceAbove = rect.top - VIEWPORT_MARGIN - MENU_GAP;
    const placeAbove = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;

    const maxHeight = Math.max(
      112,
      Math.min(MAX_MENU_HEIGHT, placeAbove ? spaceAbove : spaceBelow)
    );

    const width = Math.min(Math.max(rect.width, 160), vw - VIEWPORT_MARGIN * 2);
    const isRtl =
      typeof document !== 'undefined' && document.documentElement.getAttribute('dir') === 'rtl';
    const rawLeft = isRtl ? rect.right - width : rect.left;
    const left = Math.max(VIEWPORT_MARGIN, Math.min(vw - width - VIEWPORT_MARGIN, rawLeft));

    setPos(
      placeAbove
        ? {
            bottom: vh - rect.top + MENU_GAP,
            left,
            width,
            maxHeight,
            placeAbove: true,
          }
        : {
            top: rect.bottom + MENU_GAP,
            left,
            width,
            maxHeight,
            placeAbove: false,
          }
    );
  }, [options.length]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    // Scroll active option into view once mounted
    activeOptionRef.current?.scrollIntoView({ block: 'nearest' });

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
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
      // Ignore scrolling inside the dropdown menu itself
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };

    window.addEventListener('keydown', handleKey, { capture: true });
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, { capture: true, passive: true });
    return () => {
      window.removeEventListener('keydown', handleKey, { capture: true });
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, { capture: true });
    };
  }, [open, updatePosition]);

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
          {selected?.dotColor && (
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${selected.dotColor}`}
              aria-hidden="true"
            />
          )}
          <span className="truncate">{selected?.label}</span>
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
          <ul
            ref={menuRef}
            role="listbox"
            style={{
              top: pos.top,
              bottom: pos.bottom,
              left: pos.left,
              width: pos.width,
              maxHeight: pos.maxHeight,
              transformOrigin: pos.placeAbove ? 'bottom center' : 'top center',
            }}
            className="animate-amta-popover fixed z-[75] overflow-y-auto overscroll-contain rounded-xl border border-border-hair bg-surface-elevated p-1 shadow-[0_14px_36px_rgba(23,23,26,0.16)] dark:shadow-[0_16px_38px_rgba(0,0,0,0.5)] amta-scroll"
          >
            {options.map((opt) => {
              const active = opt.value === value;
              return (
                <li key={opt.value} role="option" aria-selected={active}>
                  <button
                    ref={active ? activeOptionRef : undefined}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                      triggerRef.current?.focus();
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-sm transition-colors ${
                      active
                        ? 'bg-sage-soft text-sage font-medium'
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
                    </span>
                    {active && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
          </ul>,
          document.body
        )}
    </div>
  );
}
