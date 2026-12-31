import React, { useId } from 'react';

interface AmtaLogoProps {
  size?: number;
  className?: string;
}

export const AmtaLogo: React.FC<AmtaLogoProps> = ({ size = 28, className = '' }) => {
  const uid = useId().replace(/:/g, '');
  const lightGradId = `amtaWaterLight-${uid}`;
  const darkGradId = `amtaWaterDark-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={lightGradId} x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2692B8" />
          <stop offset="100%" stopColor="#165C82" />
        </linearGradient>
        <linearGradient id={darkGradId} x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7FD0EA" />
          <stop offset="100%" stopColor="#439EC5" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill={`url(#${lightGradId})`} className="dark:hidden" />
      <rect width="40" height="40" rx="11" fill={`url(#${darkGradId})`} className="hidden dark:block" />
      <path
        d="M10 22.2C10 16.6772 14.4772 12.2 20 12.2C25.5228 12.2 30 16.6772 30 22.2"
        className="stroke-[#F3F8FA] dark:stroke-[#0D151B]"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
      <path
        d="M10.5 27C13.2 25.3 15.8 25.3 18.5 27C21.2 28.7 23.8 28.7 26.5 27C27.7 26.25 28.7 26.05 29.5 26.25"
        className="stroke-[#CBEBF5]/85 dark:stroke-[#0D151B]/55"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M20 22.2L24.4 17.2"
        className="stroke-[#F3F8FA] dark:stroke-[#0D151B]"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="20" cy="22.2" r="2.1" className="fill-[#F3F8FA] dark:fill-[#0D151B]" />
      <path
        d="M20 6.8C20 6.8 21.8 9 21.8 10.1C21.8 11.0941 20.9941 11.9 20 11.9C19.0059 11.9 18.2 11.0941 18.2 10.1C18.2 9 20 6.8 20 6.8Z"
        className="fill-[#D4F1FA] dark:fill-[#163445]"
      />
    </svg>
  );
};
