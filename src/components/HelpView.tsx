import React from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { AppView, Language } from '../types';
import { translations } from '../lib/i18n';
import { HELP_TOPICS } from '../lib/helpContent';
import type { HelpTopicId } from '../lib/helpContent';

interface HelpViewProps {
  lang: Language;
  /** Null or an unknown topic shows the list of all articles. */
  topicId: string | null;
  onSelectTopic: (topic: HelpTopicId) => void;
  onNavigate: (view: AppView) => void;
}

/** Renders `backticked` parts as keys or commands. */
function renderHelpText(text: string): React.ReactNode[] {
  return text.split(/`([^`]+)`/).map((part, i) =>
    i % 2 === 1 ? (
      <code
        key={i}
        dir="auto"
        className="rounded-md bg-sage-soft px-1.5 py-0.5 font-mono text-[0.88em] text-sage"
      >
        {part}
      </code>
    ) : (
      part
    )
  );
}

export const HelpView: React.FC<HelpViewProps> = ({
  lang,
  topicId,
  onSelectTopic,
  onNavigate,
}) => {
  const isAr = lang === 'ar';
  const t = translations[lang];
  const index = HELP_TOPICS.findIndex((topic) => topic.id === topicId);
  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const ForwardIcon = isAr ? ArrowLeft : ArrowRight;

  if (index === -1) {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-5 pb-10">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{t.nav.help}</h1>
        <ul className="divide-y divide-border-hair overflow-hidden rounded-2xl border border-border-hair bg-surface">
          {HELP_TOPICS.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                onClick={() => onSelectTopic(entry.id)}
                className="flex w-full items-center gap-4 px-4 py-3.5 text-start transition-colors hover:bg-surface-subtle/50 sm:px-5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-ink">{entry[lang].title}</span>
                  <span className="mt-0.5 block text-sm text-ink-muted">{entry[lang].summary}</span>
                </span>
                <ForwardIcon className="h-4 w-4 shrink-0 text-ink-faint" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const topic = HELP_TOPICS[index];
  const article = topic[lang];
  const previous = HELP_TOPICS[index - 1];
  const next = HELP_TOPICS[index + 1];

  return (
    <article className="mx-auto w-full max-w-2xl pb-10">
      <button
        type="button"
        onClick={() => onNavigate('help')}
        className="flex items-center gap-1.5 text-sm text-ink-muted transition-colors hover:text-ink"
      >
        <BackIcon className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t.nav.help}</span>
      </button>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">{article.title}</h1>
      <p className="mt-2 text-base leading-relaxed text-ink-muted">{article.summary}</p>

      <div className="mt-8 space-y-8">
        {article.sections.map((section) => (
          <section key={section.heading}>
            <h2 className="text-base font-semibold text-ink">{section.heading}</h2>
            {section.body && (
              <p className="mt-2 text-[15px] leading-relaxed text-ink">
                {renderHelpText(section.body)}
              </p>
            )}
            {section.bullets && (
              <ul className="mt-2 list-disc space-y-2 ps-5 text-[15px] leading-relaxed text-ink marker:text-sage">
                {section.bullets.map((bullet) => (
                  <li key={bullet}>{renderHelpText(bullet)}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      {topic.relatedView && (
        <button
          type="button"
          onClick={() => onNavigate(topic.relatedView!)}
          className="mt-8 rounded-xl bg-sage px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 dark:text-[#0D151B]"
        >
          {isAr ? `فتح ${t.nav[topic.relatedView]}` : `Open ${t.nav[topic.relatedView]}`}
        </button>
      )}

      <nav
        aria-label={isAr ? 'صفحات المساعدة' : 'Help pages'}
        className="mt-10 flex justify-between gap-4 border-t border-border-hair pt-5 text-sm"
      >
        {previous ? (
          <button
            type="button"
            onClick={() => onSelectTopic(previous.id)}
            className="flex items-center gap-2 text-start text-ink-muted transition-colors hover:text-ink"
          >
            <BackIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{previous[lang].title}</span>
          </button>
        ) : (
          <span />
        )}
        {next && (
          <button
            type="button"
            onClick={() => onSelectTopic(next.id)}
            className="flex items-center gap-2 text-end text-ink-muted transition-colors hover:text-ink"
          >
            <span>{next[lang].title}</span>
            <ForwardIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>
        )}
      </nav>
    </article>
  );
};
