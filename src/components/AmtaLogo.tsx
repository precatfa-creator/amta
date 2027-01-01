import React from 'react';
import symbolPurple from '../assets/brand/amta-symbol-purple.svg';
import symbolLilac from '../assets/brand/amta-symbol-lilac.svg';
import symbolSmallPurple from '../assets/brand/amta-symbol-small-purple.svg';
import symbolSmallLilac from '../assets/brand/amta-symbol-small-lilac.svg';
import { translations } from '../lib/i18n';

/** Below this width the brand guide calls for the "small" artwork, which has wider gaps. */
const SMALL_ARTWORK_BELOW = 48;

interface AmtaLogoProps {
  lang: string;
  /** Width in pixels. Height follows the symbol's own proportions. */
  size?: number;
  className?: string;
}

/** The Amta symbol: purple on light, lilac on dark. Never mirrored in right-to-left layouts. */
export const AmtaLogo: React.FC<AmtaLogoProps> = ({ lang, size = 28, className = '' }) => {
  const small = size < SMALL_ARTWORK_BELOW;
  const label = translations[lang === 'ar' ? 'ar' : 'en'].brand;
  const style = { width: size, height: 'auto' };

  return (
    <span className={`inline-flex shrink-0 ${className}`}>
      <img
        src={small ? symbolSmallPurple : symbolPurple}
        alt={label}
        style={style}
        draggable={false}
        className="max-w-none dark:hidden"
      />
      <img
        src={small ? symbolSmallLilac : symbolLilac}
        alt={label}
        style={style}
        draggable={false}
        className="hidden max-w-none dark:block"
      />
    </span>
  );
};
