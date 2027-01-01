import React from 'react';
import type { Language } from '../types';
import { PETALS, PETALS_VIEW_BOX } from '../lib/petals';

interface EntryPageProps {
  lang: Language;
  subtitle: string;
  /** How many petals of the large symbol are open, from 0 to 5. */
  openPetals: number;
  busy: boolean;
  onToggleLanguage?: () => void;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  children: React.ReactNode;
}

export const ENTRY_FIELD =
  'petal w-full border-2 border-transparent bg-surface px-4 py-3.5 text-base text-ink outline-none transition-colors focus:border-sage dark:bg-surface-subtle';

/** The page in front of the app. Its large symbol opens petal by petal as the form is filled in. */
export const EntryPage: React.FC<EntryPageProps> = ({
  lang,
  subtitle,
  openPetals,
  busy,
  onToggleLanguage,
  onSubmit,
  children,
}) => {
  const isAr = lang === 'ar';
  return (
    <div className="flex min-h-[100dvh] flex-col overflow-hidden bg-brand-lilac text-ink dark:bg-canvas">
      <header className="flex h-16 shrink-0 items-center justify-between px-5 md:px-10">
        {/* In English the headline is already the name. */}
        {isAr && <span className="text-base font-semibold tracking-tight">Amta</span>}
        {onToggleLanguage && (
          <button
            type="button"
            onClick={onToggleLanguage}
            lang={isAr ? 'en' : 'ar'}
            className="ms-auto rounded-full px-3 py-2 text-sm font-medium transition-colors hover:bg-surface/50"
          >
            {isAr ? 'English' : 'العربية'}
          </button>
        )}
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center gap-6 px-5 py-2 md:flex-row-reverse md:gap-16 md:px-10">
        <svg
          viewBox={PETALS_VIEW_BOX}
          role="img"
          aria-label={isAr ? 'أمتى' : 'Amta'}
          className="w-[min(10rem,17dvh)] shrink-0 overflow-visible fill-sage md:w-[min(44vw,35rem)]"
        >
          {PETALS.map((petal, i) => (
            // The group opens once on arrival; the petal inside follows the form.
            <g key={petal} className="animate-amta-unfold" style={{ animationDelay: `${i * 90}ms` }}>
              <path
                d={petal}
                className={busy ? 'animate-amta-petal' : 'transition-opacity duration-500'}
                style={busy ? { animationDelay: `${i * 130}ms` } : { opacity: i < openPetals ? 1 : 0.3 }}
              />
            </g>
          ))}
        </svg>

        <form onSubmit={onSubmit} className="w-full max-w-sm">
          <h1 className="text-6xl leading-none font-bold tracking-tight md:text-8xl">{isAr ? 'أمتى؟' : 'Amta'}</h1>
          <p className="mt-3 mb-5 text-base md:mb-7 md:mt-5 md:text-lg">{subtitle}</p>
          {children}
        </form>
      </main>

      <footer className="shrink-0 px-5 py-4 text-center text-xs font-medium md:px-10">
        {isAr ? (
          <>
            تطوير <bdi>Catfa</bdi>
          </>
        ) : (
          'Developed by Catfa'
        )}
      </footer>
    </div>
  );
};

export const EntryError: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p role="alert" className="petal mt-4 bg-surface px-4 py-2.5 text-sm font-medium text-coral">
    {children}
  </p>
);
