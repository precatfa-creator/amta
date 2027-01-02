import React, { useEffect, useRef, useState } from 'react';
import type { Language } from '../types';

/** Draws a long list one page at a time. A new `resetKey` starts again from the first page. */
export function usePaged<T>(list: readonly T[], resetKey: string, pageSize = 50) {
  const [state, setState] = useState({ key: resetKey, count: pageSize });
  const count = state.key === resetKey ? state.count : pageSize;
  return {
    visible: list.length > count ? list.slice(0, count) : list,
    remaining: Math.max(0, list.length - count),
    showMore: () => setState({ key: resetKey, count: count + pageSize }),
  };
}

interface ShowMoreProps {
  lang: Language;
  remaining: number;
  onShowMore: () => void;
  /** Also loads the next page when scrolled near. Leave off when other content follows the list. */
  auto?: boolean;
}

export const ShowMore: React.FC<ShowMoreProps> = ({ lang, remaining, onShowMore, auto = false }) => {
  const ref = useRef<HTMLButtonElement>(null);
  const latest = useRef(onShowMore);
  latest.current = onShowMore;

  useEffect(() => {
    if (!auto || remaining === 0 || !ref.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) latest.current();
      },
      { rootMargin: '400px' }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [auto, remaining]);

  if (remaining === 0) return null;
  return (
    <div className="flex justify-center py-3">
      <button
        ref={ref}
        type="button"
        onClick={onShowMore}
        className="btn-secondary h-10 px-5 text-sm font-medium tabular-nums"
      >
        {lang === 'ar' ? `عرض المزيد (${remaining})` : `Show more (${remaining})`}
      </button>
    </div>
  );
};
