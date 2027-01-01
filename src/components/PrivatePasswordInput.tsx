import React, { useEffect, useRef, useState } from 'react';
import type { Language } from '../types';
import { PETALS, PETALS_VIEW_BOX } from '../lib/petals';

interface PrivatePasswordInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> {
  lang: Language;
  value: string;
  onChange: (value: string) => void;
}

const TYPING_MS = 900;

/**
 * A password field that gives nothing away: no characters, no dots and no moving cursor, so not even
 * the length can be seen. A random petal blinks with every key to show that typing works.
 */
export const PrivatePasswordInput: React.FC<PrivatePasswordInputProps> = ({
  lang,
  value,
  onChange,
  className = '',
  ...inputProps
}) => {
  const isAr = lang === 'ar';
  const [blink, setBlink] = useState({ count: 0, petal: -1 });
  const [typing, setTyping] = useState(false);
  // Browsers show a saved password before they tell the page about it.
  const [autofilled, setAutofilled] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const hasText = value !== '' || autofilled;
  const wasErased = !hasText && blink.count > 0;

  const handleChange = (next: string) => {
    setAutofilled(false);
    onChange(next);
    setBlink((prev) => {
      // Never the same petal twice in a row, or two quick keys would look like one.
      const step = 1 + Math.floor(Math.random() * (PETALS.length - 1));
      return { count: prev.count + 1, petal: (prev.petal + step + PETALS.length) % PETALS.length };
    });
    setTyping(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setTyping(false), TYPING_MS);
  };

  const status = hasText
    ? typing
      ? isAr
        ? 'تكتب الآن…'
        : 'Typing…'
      : isAr
        ? 'مكتوبة ومخفية'
        : 'Entered, hidden'
    : wasErased
      ? isAr
        ? 'فارغة'
        : 'Empty'
      : '';

  return (
    <span className="relative block">
      <input
        {...inputProps}
        type="password"
        enterKeyHint="go"
        dir="ltr"
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        onAnimationStart={(e) => e.animationName === 'amta-autofilled' && setAutofilled(true)}
        className={`private-input ${className}`}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-between gap-3 px-4"
      >
        <span data-password-status className={`text-sm ${hasText ? 'text-ink-muted' : 'text-ink-faint'}`}>
          {status}
        </span>
        {hasText && (
          <svg viewBox={PETALS_VIEW_BOX} width={26} className="overflow-visible fill-sage">
            {PETALS.map((petal, i) => (
              <path
                key={i === blink.petal ? `blink-${blink.count}` : i}
                d={petal}
                className={i === blink.petal ? 'animate-amta-blink' : ''}
              />
            ))}
          </svg>
        )}
      </span>
    </span>
  );
};
