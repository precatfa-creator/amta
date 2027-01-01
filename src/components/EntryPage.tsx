import React, { useEffect, useRef } from 'react';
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
  'petal w-full border-2 border-transparent bg-canvas px-4 py-3.5 text-base text-ink outline-none transition-colors focus:border-sage md:bg-surface dark:bg-surface-subtle short:py-3 keyboard:scroll-mb-28 keyboard:py-2.5';

/**
 * The page in front of the app. Its large symbol opens petal by petal as the form is filled in.
 * Computers show the form beside the symbol. Phones show a sheet under it, within reach of the thumb,
 * and the symbol makes room when the keyboard opens.
 */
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
  const pageRef = useRef<HTMLDivElement>(null);

  // Colors the phone's status bar like the page.
  useEffect(() => {
    const metas = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name=theme-color]'));
    const before = metas.map((meta) => meta.content);
    const color = getComputedStyle(pageRef.current!).backgroundColor;
    metas.forEach((meta) => (meta.content = color));
    return () => metas.forEach((meta, i) => (meta.content = before[i]));
  }, []);

  return (
    <div
      ref={pageRef}
      className="flex min-h-[100dvh] flex-col overflow-x-clip bg-brand-lilac text-ink max-md:bg-sage max-md:text-white dark:bg-canvas"
    >
      <header className="flex h-[calc(4rem+env(safe-area-inset-top))] short:h-[calc(3.25rem+env(safe-area-inset-top))] shrink-0 items-center justify-between px-5 pt-[env(safe-area-inset-top)] md:px-10 keyboard:hidden">
        {/* In English the headline is already the name. */}
        {isAr && <span className="text-base font-semibold tracking-tight">Amta</span>}
        {onToggleLanguage && (
          <button
            type="button"
            onClick={onToggleLanguage}
            lang={isAr ? 'en' : 'ar'}
            className="ms-auto rounded-full px-3 py-2 text-sm font-medium transition-colors hover:bg-surface/50 max-md:hover:bg-white/15"
          >
            {isAr ? 'English' : 'العربية'}
          </button>
        )}
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center md:flex-row-reverse md:justify-center md:gap-16 md:px-10 md:py-2">
        <svg
          viewBox={PETALS_VIEW_BOX}
          role="img"
          aria-label={isAr ? 'أمتى' : 'Amta'}
          className="h-0 min-h-24 w-full shrink-0 grow overflow-visible px-8 fill-brand-lilac md:h-auto md:w-[min(44vw,35rem)] md:grow-0 md:px-0 md:fill-sage short:min-h-14 keyboard:my-2 keyboard:h-8 keyboard:min-h-0 keyboard:grow-0"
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

        <form onSubmit={onSubmit} className="w-full md:max-w-md keyboard:flex keyboard:grow keyboard:flex-col">
          <div className="px-6 pt-6 pb-5 md:px-0 md:pt-0 md:pb-7 short:pt-3 short:pb-4 keyboard:hidden">
            <h1 className="text-6xl leading-none font-bold tracking-tight md:text-8xl short:text-5xl">
              {isAr ? (
                <>
                  أمتى<span className="md:hidden">؟</span>
                </>
              ) : (
                'Amta'
              )}
            </h1>
            <p className="mt-3 text-base md:mt-5 md:text-lg">{subtitle}</p>
          </div>
          <div className="entry-sheet max-md:rounded-ss-[2.5rem] max-md:rounded-se-xl max-md:bg-surface max-md:px-6 max-md:pt-7 max-md:text-ink short:pt-5 keyboard:grow keyboard:pt-4 keyboard:pb-4">
            {children}
          </div>
        </form>
      </main>

      <footer className="shrink-0 px-5 pt-5 pb-[max(1rem,env(safe-area-inset-bottom))] text-center text-xs font-medium max-md:bg-surface max-md:text-ink-muted md:px-10 short:pt-3 short:pb-[max(0.75rem,env(safe-area-inset-bottom))] keyboard:hidden">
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

interface EntryFieldsProps {
  lang: Language;
  /** What the button does. Computers show a question mark instead, the one missing from the headline. */
  submitLabel: string;
  error: string;
  busy: boolean;
  /** Whether the fields have labels above them, which the button beside them then starts below. */
  labelled?: boolean;
  children: React.ReactNode;
}

/** The fields with their button: below them on phones, and standing beside them on computers. */
export const EntryFields: React.FC<EntryFieldsProps> = ({
  lang,
  submitLabel,
  error,
  busy,
  labelled = false,
  children,
}) => (
  <div className="md:grid md:grid-cols-[1fr_6.5rem] md:gap-x-3">
    <div className="min-w-0">{children}</div>
    {error && (
      <p
        role="alert"
        className="petal mt-4 bg-coral-soft px-4 py-2.5 text-sm font-medium text-coral md:col-span-2 md:row-start-2"
      >
        {error}
      </p>
    )}
    <button
      type="submit"
      disabled={busy}
      aria-label={submitLabel}
      title={submitLabel}
      className={`btn-primary mt-6 w-full px-4 py-3.5 text-base font-semibold md:col-start-2 md:row-start-1 md:p-0 short:mt-5 keyboard:mt-4 keyboard:max-md:py-3 ${
        labelled ? 'md:mt-7 keyboard:md:mt-6' : 'md:mt-0 keyboard:md:mt-0'
      }`}
    >
      <span className="md:hidden">{submitLabel}</span>
      <span aria-hidden="true" className={`leading-none font-bold max-md:hidden ${labelled ? 'text-7xl' : 'text-4xl'}`}>
        {lang === 'ar' ? '؟' : '?'}
      </span>
    </button>
  </div>
);
