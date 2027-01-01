import React from 'react';
import symbol from '../assets/brand/amta-symbol-purple.svg?raw';

/** Read from the logo file, so the loader always matches it. One outline per petal, largest last. */
const VIEW_BOX = symbol.match(/viewBox="([^"]+)"/)![1];
const PETALS = symbol.match(/ d="([^"]+)"/)![1].match(/M[^Z]*Z/g)!;
const PETAL_DELAY_MS = 130;

interface AmtaLoaderProps {
  lang: string;
  size?: number;
}

/** The Amta symbol with its petals opening one after another, small to large. */
export const AmtaLoader: React.FC<AmtaLoaderProps> = ({ lang, size = 72 }) => (
  <div role="status" aria-label={lang === 'ar' ? 'جارٍ التحميل…' : 'Loading…'} className="inline-flex">
    <svg
      viewBox={VIEW_BOX}
      width={size}
      aria-hidden="true"
      className="overflow-visible fill-brand-purple dark:fill-brand-lilac"
    >
      {PETALS.map((petal, i) => (
        <path
          key={petal}
          d={petal}
          className="animate-amta-petal"
          style={{ animationDelay: `${i * PETAL_DELAY_MS}ms` }}
        />
      ))}
    </svg>
  </div>
);
