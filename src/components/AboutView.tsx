import React, { useEffect, useState } from 'react';
import { Github, Heart } from 'lucide-react';
import type { Language } from '../types';
import { translations } from '../lib/i18n';
import {
  CURRENT_VERSION,
  RELEASES,
  REPO_URL,
  fetchGitHubStatus,
  fetchReleases,
  type GitHubStatus,
} from '../lib/releases';
import { AmtaLogo } from './AmtaLogo';
import { ShowMore, usePaged } from './ShowMore';

/** Filled in by vite.config.ts. */
declare const __AMTA_COMMIT__: string;

interface AboutViewProps {
  lang: Language;
}

/** Noon keeps the day the same in every time zone. */
const formatDate = (date: string, lang: Language) =>
  new Date(`${date}T12:00:00`).toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

function describeStatus(status: GitHubStatus | null, isAr: boolean): string {
  switch (status?.state) {
    case undefined:
      return isAr ? 'جارٍ المقارنة مع GitHub…' : 'Comparing with GitHub…';
    case 'latest':
      return isAr ? 'لديك أحدث نسخة من GitHub.' : 'Up to date with GitHub.';
    case 'behind':
      return isAr
        ? `توجد نسخة أحدث على GitHub (عدد التغييرات: ${status.commits}). ينتقل إليها التطبيق تلقائيًا بعد نشرها.`
        : `GitHub has a newer version (changes: ${status.commits}). The app switches to it by itself once it is published.`;
    case 'unpublished':
      return isAr ? 'هذه نسخة تجريبية ليست على GitHub.' : 'This is a test build that is not on GitHub.';
    default:
      return isAr ? 'تعذرت المقارنة مع GitHub الآن.' : 'Could not compare with GitHub right now.';
  }
}

export const AboutView: React.FC<AboutViewProps> = ({ lang }) => {
  const isAr = lang === 'ar';
  const t = translations[lang];
  const [releases, setReleases] = useState(RELEASES);
  const paged = usePaged(releases, 'releases', 3);
  const [status, setStatus] = useState<GitHubStatus | null>(null);

  useEffect(() => {
    let isOpen = true;
    void fetchGitHubStatus(__AMTA_COMMIT__).then((next) => isOpen && setStatus(next));
    void fetchReleases().then((next) => isOpen && next && setReleases(next));
    return () => {
      isOpen = false;
    };
  }, []);

  return (
    <div className="mx-auto w-full max-w-2xl pb-10">
      <h1 className="text-2xl font-semibold tracking-tight text-ink">{t.nav.about}</h1>

      <div className="mt-6 flex items-center gap-5">
        <AmtaLogo lang={lang} size={72} />
        <div className="min-w-0">
          <p className="font-title text-xl font-semibold text-ink">{t.brand}</p>
          <p className="mt-0.5 text-sm text-ink-muted">{t.tagline}</p>
          <p className="mt-1.5 text-sm font-medium text-sage">
            {isAr ? 'الإصدار' : 'Version'} <bdi className="tabular-nums">{CURRENT_VERSION}</bdi>
            {__AMTA_COMMIT__ && (
              <>
                {' · '}
                <a
                  href={`${REPO_URL}/commit/${__AMTA_COMMIT__}`}
                  target="_blank"
                  rel="noreferrer"
                  dir="ltr"
                  className="font-mono text-xs underline-offset-2 hover:underline"
                >
                  {__AMTA_COMMIT__.slice(0, 7)}
                </a>
              </>
            )}
          </p>
        </div>
      </div>

      <p role="status" className="mt-5 text-sm leading-relaxed text-ink-muted">
        {describeStatus(status, isAr)}
      </p>
      <a
        href={REPO_URL}
        target="_blank"
        rel="noreferrer"
        className="mt-3 inline-flex items-center gap-2 rounded-xl border border-border-hair bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-subtle"
      >
        <Github className="h-4 w-4" aria-hidden="true" />
        {isAr ? 'أمتى على GitHub' : 'Amta on GitHub'}
      </a>

      <h2 className="mt-10 text-base font-semibold text-ink">{isAr ? 'ما الجديد' : "What's new"}</h2>
      <ol className="mt-3 divide-y divide-border-hair overflow-hidden rounded-2xl border border-border-hair bg-surface">
        {paged.visible.map((release) => (
          <li key={release.version} className="px-4 py-4 sm:px-5">
            <h3 className="flex flex-wrap items-baseline justify-between gap-x-3">
              <bdi className="text-sm font-semibold text-ink tabular-nums">{release.version}</bdi>
              <time dateTime={release.date} className="text-xs text-ink-muted tabular-nums">
                {formatDate(release.date, lang)}
              </time>
            </h3>
            <ul className="mt-2 list-disc space-y-1.5 ps-5 text-sm leading-relaxed text-ink marker:text-sage">
              {release.changes[lang].map((change) => (
                <li key={change}>{change}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      <ShowMore lang={lang} remaining={paged.remaining} onShowMore={paged.showMore} />

      <footer className="mt-10 flex flex-col items-center gap-3 text-sm text-ink-muted">
        {/* The artwork is solid black. */}
        <img src="/catfa-logo.svg" alt="" width={44} height={44} className="dark:invert" />
        <p dir="ltr" className="flex items-baseline gap-1.5 font-sans">
          Built with
          <Heart role="img" aria-label="Love" className="h-3.5 w-3.5 translate-y-px fill-current text-coral" />
          By Catfa Labs
        </p>
      </footer>
    </div>
  );
};
