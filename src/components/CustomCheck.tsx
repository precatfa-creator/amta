import React from 'react';
import { Check } from 'lucide-react';

interface CustomCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: React.ReactNode;
  size?: 'sm' | 'md';
  variant?: 'squircle' | 'circle';
  pill?: boolean;
  className?: string;
}

/**
 * Custom styled checkbox with soft squircle or circle shape, smooth check animation,
 * dark-mode aware theme tokens, and native keyboard/screen-reader accessibility.
 */
export const CustomCheckbox: React.FC<CustomCheckboxProps> = ({
  checked,
  onChange,
  label,
  size = 'sm',
  variant = 'squircle',
  pill = false,
  className = '',
}) => {
  const boxSize = size === 'sm' ? 'h-4 w-4' : 'h-[18px] w-[18px]';
  const iconSize = size === 'sm' ? 'h-2.5 w-2.5' : 'h-3 w-3';
  const shapeClass = variant === 'circle' ? 'rounded-full' : 'rounded-[6px]';

  const pillClasses = pill
    ? `rounded-lg border px-2.5 py-1 transition-colors ${
        checked
          ? 'border-sage/35 bg-sage-soft text-sage font-medium'
          : 'border-border-hair bg-surface text-ink-muted hover:border-sage/35 hover:text-ink'
      }`
    : '';

  return (
    <label
      className={`group inline-flex cursor-pointer select-none items-center gap-2 ${pillClasses} ${className}`}
    >
      <span className="relative inline-flex shrink-0 items-center justify-center">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className={`flex items-center justify-center border-[1.5px] transition-all duration-150 ease-out peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sage ${boxSize} ${shapeClass} ${
            checked
              ? 'border-sage bg-sage text-white shadow-[0_1px_4px_rgba(29,111,150,0.28)] dark:text-[#0D151B] dark:shadow-[0_1px_6px_rgba(95,184,220,0.25)]'
              : 'border-border-hair bg-surface group-hover:border-sage/60 group-hover:bg-sage-soft/50'
          }`}
        >
          <Check
            className={`${iconSize} transition-transform duration-150 ease-out ${
              checked ? 'scale-100 opacity-100' : 'scale-50 opacity-0'
            }`}
            strokeWidth={3}
          />
        </span>
      </span>
      {label !== undefined && (
        <span
          className={`text-xs transition-colors ${
            pill ? '' : checked ? 'text-ink' : 'text-ink-muted group-hover:text-ink'
          }`}
        >
          {label}
        </span>
      )}
    </label>
  );
};

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Calm pill toggle switch with RTL-aware GPU-accelerated thumb motion,
 * dark-mode aware tokens, and native checkbox/switch accessibility.
 */
export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  onChange,
  ariaLabel,
  size = 'md',
  className = '',
}) => {
  const trackSize = size === 'sm' ? 'h-[18px] w-8' : 'h-6 w-10';
  const thumbSize = size === 'sm' ? 'h-3.5 w-3.5' : 'h-5 w-5';
  const translate =
    size === 'sm'
      ? checked
        ? 'translate-x-[14px] rtl:-translate-x-[14px]'
        : 'translate-x-0'
      : checked
        ? 'translate-x-4 rtl:-translate-x-4'
        : 'translate-x-0';

  return (
    <span className={`relative inline-flex shrink-0 items-center ${className}`}>
      <input
        type="checkbox"
        role="switch"
        aria-label={ariaLabel}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={`relative inline-flex cursor-pointer items-center rounded-full border transition-colors duration-200 ease-out peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sage ${trackSize} ${
          checked
            ? 'border-sage bg-sage shadow-[inset_0_1px_2px_rgba(0,0,0,0.08)]'
            : 'border-border-hair bg-surface-subtle'
        }`}
      >
        <span
          className={`pointer-events-none absolute start-0.5 rounded-full shadow-sm transition-transform duration-200 ease-out ${thumbSize} ${translate} ${
            checked
              ? 'bg-white dark:bg-[#0D151B]'
              : 'bg-white dark:bg-[#96B2C2]'
          }`}
        />
      </span>
    </span>
  );
};
