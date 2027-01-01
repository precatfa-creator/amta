import React from 'react';

interface CompleteButtonProps {
  done: boolean;
  label: string;
  onClick: () => void;
  urgent?: boolean;
}

/** Round checkbox whose tick draws itself. The touch area is larger than the circle. */
export const CompleteButton: React.FC<CompleteButtonProps> = ({
  done,
  label,
  onClick,
  urgent = false,
}) => (
  <button
    type="button"
    aria-label={label}
    onClick={(e) => {
      e.stopPropagation();
      onClick();
    }}
    className={`group/check relative mt-0.5 flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition-[background-color,border-color,scale] duration-200 before:absolute before:-inset-2.5 before:content-[''] active:scale-90 ${
      done
        ? 'border-sage bg-sage text-white dark:text-brand-ink'
        : urgent
          ? 'border-coral/60 text-coral hover:border-coral'
          : 'border-ink-faint/50 text-sage hover:border-sage'
    }`}
  >
    <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" aria-hidden="true">
      <path
        d="M2.5 6.4 5 8.8 9.6 3.6"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        strokeDasharray={1}
        className={`transition-[stroke-dashoffset] duration-300 ease-out ${
          done ? '[stroke-dashoffset:0]' : '[stroke-dashoffset:1] group-hover/check:[stroke-dashoffset:0]'
        }`}
      />
    </svg>
  </button>
);
