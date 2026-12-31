import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  Calendar,
  Check,
  Clock,
  Copy,
  ListPlus,
  MapPin,
  Mic,
  MicOff,
  PencilLine,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  User,
} from 'lucide-react';
import type { AppSettings, ChatMessage, ScheduleItem } from '../types';
import { CATEGORY_STYLE, translations } from '../lib/i18n';
import { apiFetch } from '../lib/api';
import { formatDateLabel, formatDuration, formatTimeDisplay } from '../lib/timezone';
import { AmtaLogo } from './AmtaLogo';

interface AssistantViewProps {
  settings: AppSettings;
  isOnline: boolean;
  onAddSuggestedItem: (item: ScheduleItem) => Promise<void>;
  onReviewSuggestedItem?: (item: ScheduleItem) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

/**
 * Safely renders inline bold (**text**) and inline code (`text`) as React nodes (no HTML injection).
 */
function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="font-semibold text-ink">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <span
          key={key++}
          className="rounded-md bg-sage-soft/80 px-1.5 py-0.5 text-[12px] font-medium text-sage tabular-nums"
        >
          {token.slice(1, -1)}
        </span>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

/**
 * Safely parses assistant message paragraphs, bullet lists, and numbered lists into refined UI blocks.
 */
function RichAssistantContent({ content }: { content: string }) {
  const blocks = useMemo(() => {
    const lines = content.split(/\r?\n/);
    const out: Array<
      | { kind: 'p'; text: string }
      | { kind: 'ul'; items: string[] }
      | { kind: 'ol'; items: string[] }
    > = [];

    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;

      const bullet = line.match(/^[-*•]\s+(.+)$/);
      if (bullet) {
        const last = out[out.length - 1];
        if (last && last.kind === 'ul') last.items.push(bullet[1]);
        else out.push({ kind: 'ul', items: [bullet[1]] });
        continue;
      }

      const numbered = line.match(/^\d+[.)]\s+(.+)$/);
      if (numbered) {
        const last = out[out.length - 1];
        if (last && last.kind === 'ol') last.items.push(numbered[1]);
        else out.push({ kind: 'ol', items: [numbered[1]] });
        continue;
      }

      out.push({ kind: 'p', text: line });
    }
    return out;
  }, [content]);

  return (
    <div className="space-y-2 text-sm leading-relaxed text-ink">
      {blocks.map((block, idx) => {
        if (block.kind === 'ul') {
          return (
            <ul key={idx} className="space-y-1.5 ps-1">
              {block.items.map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sage"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">{renderInlineFormatting(item)}</span>
                </li>
              ))}
            </ul>
          );
        }
        if (block.kind === 'ol') {
          return (
            <ol key={idx} className="space-y-1.5 ps-1">
              {block.items.map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md bg-sage-soft text-[10px] font-semibold text-sage tabular-nums">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">{renderInlineFormatting(item)}</span>
                </li>
              ))}
            </ol>
          );
        }
        return (
          <p key={idx} className="whitespace-pre-wrap">
            {renderInlineFormatting(block.text)}
          </p>
        );
      })}
    </div>
  );
}

export const AssistantView: React.FC<AssistantViewProps> = ({
  settings,
  isOnline,
  onAddSuggestedItem,
  onReviewSuggestedItem,
}) => {
  const lang = settings.language;
  const t = translations[lang];

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [thinkingIdx, setThinkingIdx] = useState(0);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showQuickPrompts, setShowQuickPrompts] = useState(false);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [lastUserText, setLastUserText] = useState('');

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const thinkingPhrases = useMemo(
    () =>
      lang === 'ar'
        ? ['أراجع جدولك الآن…', 'أفحص الأوقات المتاحة…', 'أتحقق من وعودك والتزاماتك…']
        : ['Scanning your timeline…', 'Checking open windows…', 'Weighing your promises…'],
    [lang]
  );

  const quickBarPills = useMemo(
    () =>
      lang === 'ar'
        ? [
            { label: 'اليوم', prompt: 'شو عندي اليوم؟' },
            { label: 'بكرة', prompt: 'شو عندي بكرة؟' },
            { label: 'ساعة فاضية', prompt: 'ابحث لي عن ساعة فاضية بكرة' },
            { label: 'متابعات', prompt: 'مع من لازم أتابع اليوم؟' },
          ]
        : [
            { label: 'Today', prompt: 'What do I have today?' },
            { label: 'Tomorrow', prompt: 'What do I have tomorrow?' },
            { label: 'Free hour', prompt: 'Find me a free hour tomorrow' },
            { label: 'Follow-ups', prompt: 'Who should I follow up with today?' },
          ],
    [lang]
  );

  const followUpSuggestions = useMemo(
    () =>
      lang === 'ar'
        ? ['أعطني ساعة فاضية بكرة', 'هل عندي أي تعارض؟', 'ما هي التزاماتي المتأخرة؟']
        : ['Find a free hour tomorrow', 'Any clashes this week?', 'Show overdue promises'],
    [lang]
  );

  useEffect(() => {
    if (!loading) return;
    setThinkingIdx(0);
    const id = window.setInterval(() => {
      setThinkingIdx((i) => (i + 1) % thinkingPhrases.length);
    }, 1800);
    return () => window.clearInterval(id);
  }, [loading, thinkingPhrases.length]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, loading]);

  // Auto-grow composer textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 124)}px`;
  }, [input]);

  const handleThreadScroll = () => {
    const el = threadRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollDown(distanceFromBottom > 120);
  };

  const scrollToBottom = () => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  };

  const sendMessage = async (textToSend?: string) => {
    const clean = (textToSend ?? input).trim();
    if (!clean || loading) return;
    setInput('');
    setVoiceNote('');
    setShowQuickPrompts(false);
    setLastUserText(clean);

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: clean,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);

    if (!isOnline) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: t.assistant.offlineNotice,
          timestamp: new Date().toISOString(),
          isError: true,
        },
      ]);
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch<{
        reply: string;
        suggestedAction: ChatMessage['suggestedAction'];
      }>('/api/assistant', {
        method: 'POST',
        body: JSON.stringify({
          message: clean,
          history: nextHistory
            .filter((m) => !m.isError)
            .slice(-8)
            .map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          timestamp: new Date().toISOString(),
          suggestedAction: res.suggestedAction || null,
          actionApplied: false,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content:
            (err as Error)?.message ||
            (lang === 'ar' ? 'تعذّر الاتصال بالمساعد حالياً.' : 'Could not reach the assistant right now.'),
          timestamp: new Date().toISOString(),
          isError: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const toggleVoice = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setVoiceNote(t.assistant.voiceUnsupported);
      return;
    }

    const rec = new Ctor();
    rec.lang = lang === 'ar' ? 'ar-LY' : 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setVoiceNote('');
    setListening(true);
    rec.start();
  };

  const buildSuggestedItem = (action: NonNullable<ChatMessage['suggestedAction']>): ScheduleItem => {
    const nowIso = new Date().toISOString();
    return {
      id:
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `asst-${Date.now()}`,
      title: action.item.title,
      type: action.item.itemType,
      category: action.item.category,
      priority: action.item.priority,
      status: 'scheduled',
      date: action.item.date,
      startTime: action.item.startTime,
      durationMinutes: action.item.durationMinutes,
      person: action.item.person,
      location: action.item.location,
      notes: action.item.notes,
      reminders: action.item.reminders || (action.item.startTime ? [60, 15] : []),
      recurrence: { frequency: 'none', interval: 1 },
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  };

  const handleConfirmAction = async (
    msgId: string,
    action: NonNullable<ChatMessage['suggestedAction']>
  ) => {
    await onAddSuggestedItem(buildSuggestedItem(action));
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, actionApplied: true } : m))
    );
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {}
  };

  const formatMsgTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString(lang === 'ar' ? 'ar-LY-u-nu-latn' : 'en-US', {
        hour: 'numeric',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  const suggestionIcons = [Calendar, Clock, Clock, User, RefreshCw, Calendar];

  return (
    <div className="mx-auto flex h-[calc(100dvh-52px-4.75rem-12px-env(safe-area-inset-bottom))] min-h-[360px] max-w-3xl flex-col md:h-[calc(100dvh-3rem)]">
      {/* Header + instant 1-tap schedule quick bar */}
      <div className="shrink-0 pb-2.5 sm:pb-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
              {t.assistant.title}
            </h1>
            <p className="mt-0.5 text-xs text-ink-muted">{t.assistant.subtitle}</p>
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setShowQuickPrompts(false);
              }}
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-border-hair bg-surface px-3 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:border-sage/40 hover:bg-surface-subtle hover:text-ink whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.assistant.clearChat}</span>
            </button>
          )}
        </div>

        {/* One-tap quick schedule prompts bar */}
        <div className="amta-scroll mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {quickBarPills.map((pill) => (
            <button
              key={pill.label}
              type="button"
              disabled={loading}
              onClick={() => void sendMessage(pill.prompt)}
              className="shrink-0 rounded-lg border border-border-hair bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-muted transition-all hover:-translate-y-0.5 hover:border-sage/40 hover:bg-sage-soft hover:text-sage disabled:opacity-50 whitespace-nowrap"
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* Conversation thread container */}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border-hair bg-surface">
        <div
          ref={threadRef}
          onScroll={handleThreadScroll}
          className="amta-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6"
        >
          {messages.length === 0 ? (
            <div className="flex min-h-full flex-col items-center justify-center py-4 text-center">
              <div className="relative flex items-center justify-center">
                <span
                  className="animate-amta-ripple absolute h-14 w-14 rounded-2xl bg-sage-soft"
                  aria-hidden="true"
                />
                <AmtaLogo size={44} className="relative shadow-sm" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-ink sm:text-lg">
                {t.assistant.emptyHeading}
              </h2>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-ink-muted">
                {t.assistant.emptyDesc}
              </p>

              <div className="mt-6 grid w-full max-w-xl grid-cols-1 gap-2 sm:grid-cols-2">
                {t.assistant.suggestions.map((suggestion, idx) => {
                  const Icon = suggestionIcons[idx % suggestionIcons.length];
                  return (
                    <button
                      key={suggestion}
                      type="button"
                      style={{ animationDelay: `${Math.min(idx * 45, 270)}ms` }}
                      onClick={() => void sendMessage(suggestion)}
                      className="animate-amta-stagger group flex items-center gap-2.5 rounded-xl border border-border-hair bg-canvas px-3.5 py-2.5 text-start text-xs font-medium text-ink transition-all hover:-translate-y-0.5 hover:border-sage/45 hover:bg-sage-soft/55"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-surface text-sage transition-colors group-hover:bg-sage group-hover:text-white dark:group-hover:text-[#0D151B]">
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 leading-snug">{suggestion}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {messages.map((msg, msgIdx) => {
                const isLastAssistant =
                  msg.role === 'assistant' && !msg.isError && msgIdx === messages.length - 1;

                return (
                  <div
                    key={msg.id}
                    className={`animate-amta-msg flex flex-col ${
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`flex max-w-[90%] items-end gap-2 sm:max-w-[82%] ${
                        msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'
                      }`}
                    >
                      {msg.role === 'assistant' && (
                        <AmtaLogo size={22} className="mb-1 shrink-0" />
                      )}
                      <div
                        className={`rounded-2xl px-4 py-3 ${
                          msg.role === 'user'
                            ? 'bg-sage text-sm leading-relaxed text-white shadow-sm dark:text-[#0D151B]'
                            : msg.isError
                              ? 'border border-coral/30 bg-coral-soft text-sm leading-relaxed text-coral'
                              : 'border border-border-hair/80 bg-canvas'
                        }`}
                      >
                        {msg.role === 'assistant' && !msg.isError ? (
                          <RichAssistantContent content={msg.content} />
                        ) : (
                          <p className="whitespace-pre-wrap">{msg.content}</p>
                        )}
                      </div>
                    </div>

                    {/* Subtle timestamp & interactive message micro-actions */}
                    <div
                      className={`mt-1.5 flex items-center gap-2 px-1 text-[10px] text-ink-faint tabular-nums ${
                        msg.role === 'assistant' ? 'ms-7' : ''
                      }`}
                    >
                      <span>{formatMsgTime(msg.timestamp)}</span>
                      {msg.role === 'assistant' && !msg.isError && (
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.id, msg.content)}
                          aria-label={lang === 'ar' ? 'نسخ الرد' : 'Copy reply'}
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-ink-faint transition-colors hover:bg-surface-subtle hover:text-ink"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3 w-3 text-sage" aria-hidden="true" />
                              <span className="text-sage">
                                {lang === 'ar' ? 'تم النسخ' : 'Copied'}
                              </span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" aria-hidden="true" />
                              <span>{lang === 'ar' ? 'نسخ' : 'Copy'}</span>
                            </>
                          )}
                        </button>
                      )}
                      {msg.isError && lastUserText && (
                        <button
                          type="button"
                          onClick={() => void sendMessage(lastUserText)}
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-coral transition-colors hover:bg-coral-soft"
                        >
                          <RefreshCw className="h-3 w-3" aria-hidden="true" />
                          <span>{lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}</span>
                        </button>
                      )}
                    </div>

                    {/* Interactive suggested schedule card */}
                    {msg.suggestedAction && (() => {
                      const action = msg.suggestedAction;
                      const cat = CATEGORY_STYLE[action.item.category] || CATEGORY_STYLE.work;
                      return (
                        <div className="animate-amta-stagger ms-7 mt-2.5 w-full max-w-sm overflow-hidden rounded-2xl border border-border-hair bg-canvas shadow-sm">
                          <div className="flex items-start justify-between gap-2 px-4 pt-3.5 pb-2.5">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 text-[10px] font-medium text-ink-muted">
                                <span
                                  className={`h-2 w-2 rounded-full ${cat.dot}`}
                                  aria-hidden="true"
                                />
                                <span>{t.types[action.item.itemType]}</span>
                                <span aria-hidden="true">·</span>
                                <span>{t.categories[action.item.category]}</span>
                              </div>
                              <p className="mt-1 text-sm font-semibold text-ink">
                                {action.item.title}
                              </p>
                              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted tabular-nums">
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="h-3 w-3 text-ink-faint" aria-hidden="true" />
                                  {action.item.date
                                    ? formatDateLabel(action.item.date, lang, {
                                        weekday: 'short',
                                        month: 'short',
                                      })
                                    : t.tasks.noDate}
                                </span>
                                {action.item.startTime && (
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="h-3 w-3 text-ink-faint" aria-hidden="true" />
                                    {formatTimeDisplay(action.item.startTime, lang)}
                                    {action.item.durationMinutes > 0
                                      ? ` (${formatDuration(action.item.durationMinutes, lang)})`
                                      : ''}
                                  </span>
                                )}
                                {action.item.person && (
                                  <span className="inline-flex items-center gap-1">
                                    <User className="h-3 w-3 text-ink-faint" aria-hidden="true" />
                                    {action.item.person}
                                  </span>
                                )}
                                {action.item.location && (
                                  <span className="inline-flex items-center gap-1">
                                    <MapPin className="h-3 w-3 text-ink-faint" aria-hidden="true" />
                                    {action.item.location}
                                  </span>
                                )}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-2 border-t border-border-hair bg-surface/70 px-3.5 py-2.5">
                            {msg.actionApplied ? (
                              <span className="animate-amta-in flex items-center gap-1.5 text-xs font-semibold text-sage">
                                <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                                <span>{t.assistant.added}</span>
                              </span>
                            ) : (
                              <>
                                {onReviewSuggestedItem && (
                                  <button
                                    type="button"
                                    onClick={() => onReviewSuggestedItem(buildSuggestedItem(action))}
                                    className="flex items-center gap-1 rounded-lg border border-border-hair bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink whitespace-nowrap"
                                  >
                                    <PencilLine className="h-3 w-3" aria-hidden="true" />
                                    <span>{t.actions.edit}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => void handleConfirmAction(msg.id, action)}
                                  className="flex items-center gap-1 rounded-lg bg-sage px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 dark:text-[#0D151B] whitespace-nowrap"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  <span>{t.actions.confirmAdd}</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Smart follow-up chips under the latest assistant reply */}
                    {isLastAssistant && !loading && (
                      <div className="animate-amta-in ms-7 mt-2.5 flex flex-wrap gap-1.5">
                        {followUpSuggestions.map((chip) => (
                          <button
                            key={chip}
                            type="button"
                            onClick={() => void sendMessage(chip)}
                            className="rounded-lg border border-border-hair bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-muted transition-all hover:border-sage/45 hover:bg-sage-soft/70 hover:text-sage"
                          >
                            {chip}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Animated watery wave thinking indicator */}
              {loading && (
                <div className="animate-amta-msg flex items-end gap-2">
                  <AmtaLogo size={22} className="mb-1 shrink-0" />
                  <div className="flex items-center gap-2.5 rounded-2xl border border-border-hair/80 bg-canvas px-4 py-3">
                    <div className="flex items-center gap-1" aria-hidden="true">
                      <span
                        className="animate-amta-wave h-1.5 w-1.5 rounded-full bg-sage"
                        style={{ animationDelay: '0ms' }}
                      />
                      <span
                        className="animate-amta-wave h-1.5 w-1.5 rounded-full bg-sage"
                        style={{ animationDelay: '160ms' }}
                      />
                      <span
                        className="animate-amta-wave h-1.5 w-1.5 rounded-full bg-sage"
                        style={{ animationDelay: '320ms' }}
                      />
                    </div>
                    <span className="text-xs text-ink-muted">
                      {thinkingPhrases[thinkingIdx]}
                    </span>
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>
          )}
        </div>

        {/* Floating scroll-to-latest pill button */}
        {showScrollDown && (
          <button
            type="button"
            onClick={scrollToBottom}
            aria-label={lang === 'ar' ? 'النزول لآخر رسالة' : 'Scroll to latest'}
            className="animate-amta-in absolute bottom-3 end-3 flex h-8 w-8 items-center justify-center rounded-full border border-border-hair bg-surface-elevated text-sage shadow-md transition-transform hover:scale-105"
          >
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Expandable mid-chat prompt tray */}
      {showQuickPrompts && messages.length > 0 && (
        <div className="animate-amta-popover mt-2 flex shrink-0 flex-wrap gap-1.5 rounded-xl border border-border-hair bg-surface p-2.5">
          {t.assistant.suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => void sendMessage(suggestion)}
              className="rounded-lg border border-border-hair bg-canvas px-2.5 py-1.5 text-[11px] font-medium text-ink transition-colors hover:border-sage/45 hover:bg-sage-soft/60 hover:text-sage"
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}

      {/* Auto-growing interactive composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="mt-2.5 shrink-0 sm:mt-3"
      >
        <div className="flex items-end gap-1.5 rounded-2xl border border-border-hair bg-surface px-2.5 py-2 shadow-sm transition-colors focus-within:border-sage sm:gap-2 sm:px-3">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setShowQuickPrompts((s) => !s)}
              aria-label={lang === 'ar' ? 'اقتراحات سريعة' : 'Quick prompts'}
              aria-expanded={showQuickPrompts}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                showQuickPrompts
                  ? 'bg-sage-soft text-sage'
                  : 'text-ink-muted hover:bg-surface-subtle hover:text-ink'
              }`}
            >
              <ListPlus className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={toggleVoice}
            aria-label={listening ? t.actions.stopListening : t.actions.listen}
            className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
              listening
                ? 'bg-coral-soft text-coral'
                : 'text-ink-muted hover:bg-surface-subtle hover:text-ink'
            }`}
          >
            {listening && (
              <span
                className="animate-amta-ripple absolute inset-0 rounded-xl border border-coral/50"
                aria-hidden="true"
              />
            )}
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendMessage();
              }
            }}
            placeholder={listening ? t.assistant.listening : t.assistant.placeholder}
            aria-label={t.assistant.placeholder}
            className="max-h-[124px] min-h-[36px] min-w-0 flex-1 resize-none bg-transparent py-2 text-sm leading-snug text-ink placeholder:text-ink-faint focus:outline-none"
          />

          <button
            type="submit"
            disabled={!input.trim() || loading}
            aria-label={t.actions.ask}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sage text-white transition-all dark:text-[#0D151B] ${
              input.trim() && !loading
                ? 'scale-100 opacity-100 hover:opacity-90'
                : 'scale-95 opacity-40'
            }`}
          >
            <Send className={`h-4 w-4 ${lang === 'ar' ? 'rotate-180' : ''}`} />
          </button>
        </div>
        {voiceNote && <p className="mt-1.5 text-xs text-ink-faint">{voiceNote}</p>}
      </form>
    </div>
  );
};
