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
  'petal w-full border-2 border-transparent bg-canvas px-4 py-3.5 text-base text-ink outline-none transition-colors focus:border-sage wide:bg-surface flat:py-2 dark:bg-surface-subtle short:py-3 keyboard:scroll-mb-28 keyboard:py-2.5';

/**
 * The page in front of the app. Its large symbol opens petal by petal as the form is filled in.
 * Computers and phones held sideways show the form beside the symbol. Other phones show a sheet under it, within reach of the thumb,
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
      data-entry-page
      className="flex min-h-[100dvh] flex-col overflow-x-clip bg-brand-lilac text-ink narrow:bg-sage narrow:text-white dark:bg-canvas narrow:dark:bg-canvas"
    >
      <header className="flex h-[calc(4rem+env(safe-area-inset-top))] short:h-[calc(3.25rem+env(safe-area-inset-top))] shrink-0 items-center justify-between px-5 pt-[env(safe-area-inset-top)] wide:px-10 flat:h-12 flat:px-[max(1.5rem,env(safe-area-inset-left),env(safe-area-inset-right))] keyboard:hidden">
        {/* In English the headline is already the name. */}
        {isAr && <span className="text-base font-semibold tracking-tight">Amta</span>}
        {onToggleLanguage && (
          <button
            type="button"
            onClick={onToggleLanguage}
            lang={isAr ? 'en' : 'ar'}
            className="ms-auto rounded-full px-3 py-2 text-sm font-medium transition-colors hover:bg-surface/50 narrow:hover:bg-white/15"
          >
            {isAr ? 'English' : 'العربية'}
          </button>
        )}
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center wide:flex-row-reverse wide:justify-center wide:gap-16 wide:px-10 wide:py-2 flat:gap-8 flat:py-0 flat:px-[max(1.5rem,env(safe-area-inset-left),env(safe-area-inset-right))]">
        <svg
          viewBox={PETALS_VIEW_BOX}
          data-dive="symbol"
          role="img"
          aria-label={isAr ? 'أمتى' : 'Amta'}
          className="h-0 min-h-24 w-full shrink-0 grow overflow-visible px-8 fill-brand-lilac wide:h-auto wide:w-[min(44vw,35rem)] flat:w-[30vw] wide:grow-0 wide:px-0 wide:fill-sage short:min-h-14 keyboard:my-2 keyboard:h-8 keyboard:min-h-0 keyboard:grow-0"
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

        <form onSubmit={onSubmit} className="w-full wide:max-w-md keyboard:flex keyboard:grow keyboard:flex-col">
          <div className="px-6 pt-6 pb-5 wide:px-0 wide:pt-0 wide:pb-7 flat:pb-3 short:pt-3 short:pb-4 keyboard:hidden">
            <h1 className="text-6xl leading-none font-bold tracking-tight wide:text-8xl flat:text-5xl short:text-5xl">
              {isAr ? (
                <>
                  أمتى<span className="wide:hidden">؟</span>
                </>
              ) : (
                'Amta'
              )}
            </h1>
            <p className="mt-3 text-base wide:mt-5 wide:text-lg flat:mt-2 flat:text-base">{subtitle}</p>
          </div>
          <div className="entry-sheet narrow:rounded-ss-[2.5rem] narrow:rounded-se-xl narrow:bg-surface narrow:px-6 narrow:pt-7 narrow:text-ink short:pt-5 keyboard:grow keyboard:pt-4 keyboard:pb-4">
            {children}
          </div>
        </form>
      </main>

      <footer className="shrink-0 px-5 pt-5 pb-[max(1rem,env(safe-area-inset-bottom))] text-center text-xs font-medium narrow:bg-surface narrow:text-ink-muted wide:px-10 flat:pt-2 flat:pb-2 short:pt-3 short:pb-[max(0.75rem,env(safe-area-inset-bottom))] keyboard:hidden">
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
  <div className="wide:grid wide:grid-cols-[1fr_6.5rem] flat:grid-cols-[1fr_5rem] wide:gap-x-3">
    <div className="min-w-0">{children}</div>
    {error && (
      <p
        role="alert"
        className="petal mt-4 bg-coral-soft px-4 py-2.5 text-sm font-medium text-coral wide:col-span-2 wide:row-start-2"
      >
        {error}
      </p>
    )}
    <button
      type="submit"
      disabled={busy}
      aria-label={submitLabel}
      title={submitLabel}
      className={`btn-primary mt-6 w-full px-4 py-3.5 text-base font-semibold wide:col-start-2 wide:row-start-1 wide:bg-transparent wide:p-0 wide:text-sage wide:transition-transform wide:hover:scale-110 wide:active:scale-95 wide:disabled:opacity-100 short:mt-5 keyboard:mt-4 keyboard:narrow:py-3 ${
        labelled ? 'wide:mt-7 flat:mt-6 keyboard:wide:mt-6' : 'wide:mt-0 keyboard:wide:mt-0'
      }`}
    >
      <span className="wide:hidden">{submitLabel}</span>
      <span aria-hidden="true" data-dive="mark" className={`leading-none font-bold narrow:hidden ${labelled ? 'text-9xl flat:text-8xl' : 'text-6xl'}`}>
        {lang === 'ar' ? '؟' : '?'}
      </span>
    </button>
  </div>
);
