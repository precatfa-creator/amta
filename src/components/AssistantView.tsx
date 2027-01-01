import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  AtSign,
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
  Slash,
  Tag,
  User,
} from 'lucide-react';
import type { AppSettings, ChatMessage, ScheduleItem } from '../types';
import {
  ITEM_CATEGORIES,
  getCategoryLabel,
  getCategoryStyle,
  getTypeLabel,
  translations,
} from '../lib/i18n';
import { apiFetch } from '../lib/api';
import {
  SLASH_COMMANDS,
  buildLocalMentionFallback,
  runLocalSlashCommand,
} from '../lib/assistantCommands';
import { formatDateLabel, formatDuration, formatTimeDisplay } from '../lib/timezone';
import { AmtaLogo } from './AmtaLogo';

interface AssistantViewProps {
  items: ScheduleItem[];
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

interface MentionOption {
  id: string;
  insertText: string;
  label: string;
  subtitle: string;
  kind: 'person' | 'category' | 'item';
  dotColor?: string;
}

type TriggerState =
  | { kind: 'slash'; start: number; end: number; query: string }
  | { kind: 'mention'; start: number; end: number; query: string }
  | null;

/**
 * Safely renders inline formatting: **bold**, *italic*, `code`, @mentions, and /commands as React nodes.
 */
function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex =
    /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*|(?<=^|\s)@[\p{L}\p{N}_-]+|(?<=^|\s)\/[a-z]+)/gu;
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
        <strong key={key++} className="font-bold text-ink">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <span
          key={key++}
          className="inline-flex items-center rounded-lg bg-sage-soft px-2 py-0.5 font-mono text-[0.88em] font-medium text-sage tabular-nums"
        >
          {token.slice(1, -1)}
        </span>
      );
    } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      parts.push(
        <em key={key++} className="italic text-ink/90">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('@')) {
      parts.push(
        <span
          key={key++}
          className="inline-flex items-center rounded-lg bg-lavender-soft px-1.5 py-0.5 text-[0.92em] font-semibold text-lavender"
        >
          {token}
        </span>
      );
    } else if (token.startsWith('/')) {
      parts.push(
        <span
          key={key++}
          className="inline-flex items-center rounded-lg bg-sky-soft px-1.5 py-0.5 font-mono text-[0.88em] font-semibold text-sky"
        >
          {token}
        </span>
      );
    } else {
      parts.push(token);
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

type MdBlock =
  | { kind: 'h1' | 'h2' | 'h3'; text: string }
  | { kind: 'quote'; lines: string[] }
  | { kind: 'code'; code: string; lang: string }
  | { kind: 'table'; headers: string[]; rows: string[][] }
  | { kind: 'check'; items: Array<{ checked: boolean; text: string }> }
  | { kind: 'ul'; items: string[] }
  | { kind: 'ol'; items: string[] }
  | { kind: 'hr' }
  | { kind: 'p'; text: string };

/**
 * Safely parses rich Markdown (headings, callouts, tables, checklists, code blocks, lists)
 * into clean, generously sized React UI blocks without HTML injection.
 */
function RichAssistantContent({ content }: { content: string }) {
  const blocks = useMemo(() => {
    const lines = content.split(/\r?\n/);
    const out: MdBlock[] = [];
    let i = 0;

    const parseTableRow = (line: string) =>
      line
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());

    while (i < lines.length) {
      const raw = lines[i];
      const line = raw.trim();

      if (!line) {
        i++;
        continue;
      }

      // Fenced code block
      if (line.startsWith('```')) {
        const lang = line.slice(3).trim();
        const codeLines: string[] = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          codeLines.push(lines[i]);
          i++;
        }
        i++; // skip closing ```
        out.push({ kind: 'code', code: codeLines.join('\n'), lang });
        continue;
      }

      // Horizontal rule
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
        out.push({ kind: 'hr' });
        i++;
        continue;
      }

      // Headings
      const hMatch = line.match(/^(#{1,3})\s+(.+)$/);
      if (hMatch) {
        const level = hMatch[1].length;
        out.push({
          kind: level === 1 ? 'h1' : level === 2 ? 'h2' : 'h3',
          text: hMatch[2],
        });
        i++;
        continue;
      }

      // Markdown table
      if (
        line.includes('|') &&
        i + 1 < lines.length &&
        /^\|?[\s:-]+\|[\s|:-]+\|?$/.test(lines[i + 1].trim())
      ) {
        const headers = parseTableRow(line);
        i += 2;
        const rows: string[][] = [];
        while (i < lines.length && lines[i].trim().includes('|')) {
          rows.push(parseTableRow(lines[i]));
          i++;
        }
        out.push({ kind: 'table', headers, rows });
        continue;
      }

      // Blockquote / callout card
      if (line.startsWith('>')) {
        const quoteLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) {
          quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i++;
        }
        out.push({ kind: 'quote', lines: quoteLines });
        continue;
      }

      // Checklist (- [ ] / - [x])
      const checkMatch = line.match(/^[-*•]\s+\[([ xX])\]\s+(.+)$/);
      if (checkMatch) {
        const entry = {
          checked: checkMatch[1].toLowerCase() === 'x',
          text: checkMatch[2],
        };
        const last = out[out.length - 1];
        if (last && last.kind === 'check') last.items.push(entry);
        else out.push({ kind: 'check', items: [entry] });
        i++;
        continue;
      }

      // Unordered list
      const bullet = line.match(/^[-*•]\s+(.+)$/);
      if (bullet) {
        const last = out[out.length - 1];
        if (last && last.kind === 'ul') last.items.push(bullet[1]);
        else out.push({ kind: 'ul', items: [bullet[1]] });
        i++;
        continue;
      }

      // Ordered list
      const numbered = line.match(/^\d+[.)]\s+(.+)$/);
      if (numbered) {
        const last = out[out.length - 1];
        if (last && last.kind === 'ol') last.items.push(numbered[1]);
        else out.push({ kind: 'ol', items: [numbered[1]] });
        i++;
        continue;
      }

      out.push({ kind: 'p', text: line });
      i++;
    }
    return out;
  }, [content]);

  return (
    <div className="space-y-3 text-[16px] leading-[1.78] text-ink sm:text-[17px]">
      {blocks.map((block, idx) => {
        if (block.kind === 'h1') {
          return (
            <h3
              key={idx}
              className="border-b border-border-hair/80 pb-2 text-xl font-bold tracking-tight text-ink sm:text-2xl"
            >
              {renderInlineFormatting(block.text)}
            </h3>
          );
        }
        if (block.kind === 'h2') {
          return (
            <h4 key={idx} className="pt-1 text-lg font-semibold tracking-tight text-ink sm:text-xl">
              {renderInlineFormatting(block.text)}
            </h4>
          );
        }
        if (block.kind === 'h3') {
          return (
            <h5 key={idx} className="pt-0.5 text-[16px] font-semibold text-sage sm:text-[18px]">
              {renderInlineFormatting(block.text)}
            </h5>
          );
        }
        if (block.kind === 'quote') {
          return (
            <div
              key={idx}
              className="rounded-e-xl border-s-4 border-sage bg-sage-soft/60 px-4 py-3 text-[15.5px] leading-relaxed text-ink sm:text-[16.5px]"
            >
              {block.lines.map((ql, qi) => (
                <p key={qi}>{renderInlineFormatting(ql)}</p>
              ))}
            </div>
          );
        }
        if (block.kind === 'code') {
          return (
            <pre
              key={idx}
              dir="ltr"
              className="amta-scroll overflow-x-auto rounded-xl border border-border-hair bg-surface-subtle/70 p-4 font-mono text-[13.5px] leading-relaxed text-ink"
            >
              <code>{block.code}</code>
            </pre>
          );
        }
        if (block.kind === 'hr') {
          return <hr key={idx} className="border-border-hair" />;
        }
        if (block.kind === 'table') {
          return (
            <div
              key={idx}
              className="amta-scroll overflow-x-auto rounded-xl border border-border-hair bg-surface"
            >
              <table className="w-full min-w-[380px] border-collapse text-start text-[14.5px] sm:text-[15.5px]">
                <thead>
                  <tr className="border-b border-border-hair bg-surface-subtle/80">
                    {block.headers.map((h, hi) => (
                      <th
                        key={hi}
                        className="px-3.5 py-2.5 text-start text-[12px] font-semibold uppercase tracking-wide text-ink-muted whitespace-nowrap"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hair/75">
                  {block.rows.map((row, ri) => (
                    <tr key={ri} className="transition-colors hover:bg-surface-subtle/40">
                      {row.map((cell, ci) => (
                        <td key={ci} className="px-3.5 py-2.5 text-ink align-top">
                          {renderInlineFormatting(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (block.kind === 'check') {
          return (
            <ul key={idx} className="space-y-2 ps-0.5">
              {block.items.map((item, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span
                    className={`mt-1.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-[6px] border-[1.5px] ${
                      item.checked
                        ? 'border-sage bg-sage text-white dark:text-[#0D151B]'
                        : 'border-border-hair bg-surface'
                    }`}
                    aria-hidden="true"
                  >
                    {item.checked && <Check className="h-3 w-3" strokeWidth={3} />}
                  </span>
                  <span
                    className={`min-w-0 flex-1 ${
                      item.checked ? 'text-ink-faint line-through' : 'text-ink'
                    }`}
                  >
                    {renderInlineFormatting(item.text)}
                  </span>
                </li>
              ))}
            </ul>
          );
        }
        if (block.kind === 'ul') {
          return (
            <ul key={idx} className="space-y-2 ps-1">
              {block.items.map((item, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span
                    className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-sage"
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
            <ol key={idx} className="space-y-2 ps-1">
              {block.items.map((item, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span className="mt-1 flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-md bg-sage-soft text-[12px] font-semibold text-sage tabular-nums">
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

function detectTrigger(text: string, caret: number): TriggerState {
  const before = text.slice(0, caret);

  // Slash command only at the start of the message (no spaces yet)
  const slashMatch = before.match(/^\/([a-zA-Z]*)$/);
  if (slashMatch) {
    return {
      kind: 'slash',
      start: 0,
      end: caret,
      query: slashMatch[1].toLowerCase(),
    };
  }

  // @ mention at start or immediately after whitespace
  const mentionMatch = before.match(/(?:^|\s)@([^\s@]*)$/);
  if (mentionMatch) {
    const query = mentionMatch[1];
    return {
      kind: 'mention',
      start: caret - query.length - 1,
      end: caret,
      query: query.toLowerCase(),
    };
  }

  return null;
}

export const AssistantView: React.FC<AssistantViewProps> = ({
  items,
  settings,
  isOnline,
  onAddSuggestedItem,
  onReviewSuggestedItem,
}) => {
  const lang = settings.language;
  const isAr = lang === 'ar';
  const t = translations[lang];

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [caretPos, setCaretPos] = useState(0);
  const [paletteIdx, setPaletteIdx] = useState(0);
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
      isAr
        ? ['أراجع جدولك الآن…', 'أفحص الأوقات المتاحة…', 'أتحقق من وعودك والتزاماتك…']
        : ['Scanning your timeline…', 'Checking open windows…', 'Weighing your promises…'],
    [isAr]
  );

  const quickBarPills = useMemo(
    () =>
      isAr
        ? [
            { label: '/today', prompt: '/today' },
            { label: '/tomorrow', prompt: '/tomorrow' },
            { label: '/week', prompt: '/week' },
            { label: '/free', prompt: '/free' },
            { label: '/overdue', prompt: '/overdue' },
            { label: '/people', prompt: '/people' },
          ]
        : [
            { label: '/today', prompt: '/today' },
            { label: '/tomorrow', prompt: '/tomorrow' },
            { label: '/week', prompt: '/week' },
            { label: '/free', prompt: '/free' },
            { label: '/overdue', prompt: '/overdue' },
            { label: '/people', prompt: '/people' },
          ],
    [isAr]
  );

  const followUpSuggestions = useMemo(
    () =>
      isAr
        ? ['/free', '/week', '/overdue', '/people']
        : ['/free', '/week', '/overdue', '/people'],
    [isAr]
  );

  // Build live @mention candidates (people, categories, active items)
  const mentionOptions = useMemo<MentionOption[]>(() => {
    const out: MentionOption[] = [];
    const seenPeople = new Set<string>();
    const active = items.filter((i) => !i.deleted);

    for (const item of active) {
      const p = item.person?.trim();
      if (p && !seenPeople.has(p.toLowerCase())) {
        seenPeople.add(p.toLowerCase());
        out.push({
          id: `person:${p}`,
          insertText: `@${p} `,
          label: p,
          subtitle: isAr ? 'شخص' : 'Person',
          kind: 'person',
        });
      }
    }

    const allCats = [
      ...ITEM_CATEGORIES,
      ...(settings.customOptions?.categories || []).filter(
        (c) => !ITEM_CATEGORIES.includes(c as (typeof ITEM_CATEGORIES)[number])
      ),
    ];
    for (const cat of allCats) {
      const label = getCategoryLabel(cat, lang);
      out.push({
        id: `cat:${cat}`,
        insertText: `@${label} `,
        label,
        subtitle: isAr ? 'تصنيف' : 'Category',
        kind: 'category',
        dotColor: getCategoryStyle(cat).dot,
      });
    }

    for (const item of active.slice(0, 14)) {
      out.push({
        id: `item:${item.id}`,
        insertText: `@${item.title} `,
        label: item.title,
        subtitle: [
          getTypeLabel(item.type, lang),
          item.date ? formatDateLabel(item.date, lang, { weekday: 'short', month: 'short' }) : '',
        ]
          .filter(Boolean)
          .join(' · '),
        kind: 'item',
        dotColor: getCategoryStyle(item.category).dot,
      });
    }

    return out;
  }, [items, settings.customOptions?.categories, lang, isAr]);

  const trigger = useMemo(() => detectTrigger(input, caretPos), [input, caretPos]);

  const slashMatches = useMemo(() => {
    if (!trigger || trigger.kind !== 'slash') return [];
    const q = trigger.query;
    if (!q) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter(
      (c) =>
        c.command.slice(1).includes(q) ||
        c.labelEn.toLowerCase().includes(q) ||
        c.labelAr.includes(q)
    );
  }, [trigger]);

  const mentionMatches = useMemo(() => {
    if (!trigger || trigger.kind !== 'mention') return [];
    const q = trigger.query;
    if (!q) return mentionOptions.slice(0, 10);
    return mentionOptions
      .filter(
        (m) => m.label.toLowerCase().includes(q) || m.subtitle.toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [trigger, mentionOptions]);

  const paletteCount =
    trigger?.kind === 'slash'
      ? slashMatches.length
      : trigger?.kind === 'mention'
        ? mentionMatches.length
        : 0;

  useEffect(() => {
    setPaletteIdx(0);
  }, [trigger?.kind, trigger?.query]);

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

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 148)}px`;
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

  const applySlashCommand = (command: string, hasArg?: boolean) => {
    if (command === '/clear') {
      setMessages([]);
      setInput('');
      setCaretPos(0);
      return;
    }
    if (hasArg) {
      const next = `${command} `;
      setInput(next);
      setCaretPos(next.length);
      window.setTimeout(() => {
        textareaRef.current?.focus();
        textareaRef.current?.setSelectionRange(next.length, next.length);
      }, 10);
      return;
    }
    void sendMessage(command);
  };

  const applyMention = (opt: MentionOption) => {
    if (!trigger || trigger.kind !== 'mention') return;
    const before = input.slice(0, trigger.start);
    const after = input.slice(trigger.end);
    const next = `${before}${opt.insertText}${after}`;
    const nextCaret = before.length + opt.insertText.length;
    setInput(next);
    setCaretPos(nextCaret);
    window.setTimeout(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(nextCaret, nextCaret);
    }, 10);
  };

  const insertPrefixChar = (char: '@' | '/') => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? input.length;
    const end = el?.selectionEnd ?? input.length;
    const needsSpace = start > 0 && !/\s/.test(input[start - 1]);
    const insert = char === '/' ? '/' : `${needsSpace ? ' ' : ''}@`;
    const next =
      char === '/' && input.trim() === ''
        ? '/'
        : `${input.slice(0, start)}${insert}${input.slice(end)}`;
    const nextPos = char === '/' && input.trim() === '' ? 1 : start + insert.length;
    setInput(next);
    setCaretPos(nextPos);
    window.setTimeout(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(nextPos, nextPos);
    }, 10);
  };

  const sendMessage = async (textToSend?: string) => {
    const clean = (textToSend ?? input).trim();
    if (!clean || loading) return;
    setInput('');
    setCaretPos(0);
    setVoiceNote('');
    setShowQuickPrompts(false);
    setLastUserText(clean);

    // Handle local slash commands immediately (works even offline or without GEMINI_API_KEY!)
    const localCmd = runLocalSlashCommand(clean, items, settings);
    if (localCmd) {
      if (localCmd.clearChat) {
        setMessages([]);
        return;
      }
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: clean,
        timestamp: new Date().toISOString(),
      };
      const botMsg: ChatMessage = {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        content: localCmd.reply,
        timestamp: new Date().toISOString(),
        suggestedAction: localCmd.suggestedAction,
        actionApplied: false,
      };
      setMessages((prev) => [...prev, userMsg, botMsg]);
      return;
    }

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: clean,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);

    if (!isOnline) {
      const mentionReply = buildLocalMentionFallback(clean, items, settings);
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: mentionReply || t.assistant.offlineNotice,
          timestamp: new Date().toISOString(),
          isError: !mentionReply,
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
      const mentionReply = buildLocalMentionFallback(clean, items, settings);
      if (mentionReply) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            content: mentionReply,
            timestamp: new Date().toISOString(),
          },
        ]);
      } else {
        const rawErr = (err as Error)?.message || '';
        const slashHint = isAr
          ? '\n\n> جرّب الأوامر السريعة مثل `/today` أو `/week` أو `/free` أو `/overdue` أو `/people` أو `/add` — تعمل فوراً من جدولك مباشرة.'
          : '\n\n> Try instant commands like `/today`, `/week`, `/free`, `/overdue`, `/people`, or `/add` — they work directly from your schedule.';
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            content: `${rawErr || (isAr ? 'تعذّر الاتصال بالمساعد حالياً.' : 'Could not reach the assistant right now.')}${slashHint}`,
            timestamp: new Date().toISOString(),
            isError: true,
          },
        ]);
      }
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
    rec.lang = isAr ? 'ar-LY' : 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setInput((prev) => {
          const next = prev ? `${prev} ${transcript}` : transcript;
          setCaretPos(next.length);
          return next;
        });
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
      return new Date(iso).toLocaleTimeString(isAr ? 'ar-LY-u-nu-latn' : 'en-US', {
        hour: 'numeric',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  const suggestionIcons = [Calendar, Clock, Clock, User, RefreshCw, Calendar];

  return (
    <div className="mx-auto flex h-[calc(100dvh-52px-4.75rem-12px-env(safe-area-inset-bottom))] min-h-[380px] max-w-4xl flex-col md:h-[calc(100dvh-3rem)]">
      {/* Header + instant slash command quick bar */}
      <div className="shrink-0 pb-3 sm:pb-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-[26px]">
              {t.assistant.title}
            </h1>
            <p className="mt-0.5 text-sm text-ink-muted">{t.assistant.subtitle}</p>
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setShowQuickPrompts(false);
              }}
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-border-hair bg-surface px-3.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:border-sage/40 hover:bg-surface-subtle hover:text-ink whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.assistant.clearChat}</span>
            </button>
          )}
        </div>

        {/* One-tap slash command pills */}
        <div className="amta-scroll mt-3 flex items-center gap-2 overflow-x-auto pb-0.5">
          {quickBarPills.map((pill) => (
            <button
              key={pill.label}
              type="button"
              disabled={loading}
              onClick={() => void sendMessage(pill.prompt)}
              className="shrink-0 rounded-xl border border-border-hair bg-surface px-3 py-1.5 font-mono text-xs font-semibold text-sage transition-all hover:-translate-y-0.5 hover:border-sage/45 hover:bg-sage-soft disabled:opacity-50 whitespace-nowrap"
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
          className="amta-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 sm:p-7"
        >
          {messages.length === 0 ? (
            <div className="flex min-h-full flex-col items-center justify-center py-4 text-center">
              <div className="relative flex items-center justify-center">
                <span
                  className="animate-amta-ripple absolute h-16 w-16 rounded-2xl bg-sage-soft"
                  aria-hidden="true"
                />
                <AmtaLogo size={48} className="relative shadow-sm" />
              </div>
              <h2 className="mt-5 text-xl font-bold text-ink sm:text-2xl">
                {t.assistant.emptyHeading}
              </h2>
              <p className="mt-2 max-w-lg text-[15px] leading-relaxed text-ink-muted">
                {t.assistant.emptyDesc}
              </p>

              <p className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs text-ink-faint">
                <span>{isAr ? 'اكتب' : 'Type'}</span>
                <span className="rounded-lg bg-sky-soft px-2 py-0.5 font-mono font-semibold text-sky">
                  /
                </span>
                <span>{isAr ? 'للأوامر السريعة أو' : 'for commands or'}</span>
                <span className="rounded-lg bg-lavender-soft px-2 py-0.5 font-mono font-semibold text-lavender">
                  @
                </span>
                <span>{isAr ? 'للإشارة إلى شخص أو تصنيف' : 'to mention people & categories'}</span>
              </p>

              <div className="mt-7 grid w-full max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2">
                {t.assistant.suggestions.map((suggestion, idx) => {
                  const Icon = suggestionIcons[idx % suggestionIcons.length];
                  return (
                    <button
                      key={suggestion}
                      type="button"
                      style={{ animationDelay: `${Math.min(idx * 45, 270)}ms` }}
                      onClick={() => void sendMessage(suggestion)}
                      className="animate-amta-stagger group flex items-center gap-3 rounded-2xl border border-border-hair bg-canvas px-4 py-3 text-start text-[14.5px] font-medium text-ink transition-all hover:-translate-y-0.5 hover:border-sage/45 hover:bg-sage-soft/55"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface text-sage transition-colors group-hover:bg-sage group-hover:text-white dark:group-hover:text-[#0D151B]">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 leading-snug">{suggestion}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-6">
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
                      className={`flex max-w-[94%] items-end gap-2.5 sm:max-w-[88%] ${
                        msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'
                      }`}
                    >
                      {msg.role === 'assistant' && (
                        <AmtaLogo size={26} className="mb-1 shrink-0" />
                      )}
                      <div
                        className={`rounded-2xl px-5 py-4 ${
                          msg.role === 'user'
                            ? 'bg-sage text-[15.5px] leading-relaxed text-white shadow-sm dark:text-[#0D151B] sm:text-[16px]'
                            : msg.isError
                              ? 'border border-coral/30 bg-coral-soft text-[15px] leading-relaxed text-coral'
                              : 'w-full border border-border-hair/85 bg-canvas/85 shadow-[0_2px_12px_rgba(18,35,46,0.03)]'
                        }`}
                      >
                        {msg.role === 'assistant' ? (
                          <RichAssistantContent content={msg.content} />
                        ) : (
                          <p className="whitespace-pre-wrap">
                            {msg.content}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Subtle timestamp & interactive message micro-actions */}
                    <div
                      className={`mt-1.5 flex items-center gap-2.5 px-1 text-[11px] text-ink-faint tabular-nums ${
                        msg.role === 'assistant' ? 'ms-9' : ''
                      }`}
                    >
                      <span>{formatMsgTime(msg.timestamp)}</span>
                      {msg.role === 'assistant' && !msg.isError && (
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.id, msg.content)}
                          aria-label={isAr ? 'نسخ الرد' : 'Copy reply'}
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-ink-faint transition-colors hover:bg-surface-subtle hover:text-ink"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-sage" aria-hidden="true" />
                              <span className="text-sage">
                                {isAr ? 'تم النسخ' : 'Copied'}
                              </span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{isAr ? 'نسخ' : 'Copy'}</span>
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
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isAr ? 'إعادة المحاولة' : 'Retry'}</span>
                        </button>
                      )}
                    </div>

                    {/* Interactive suggested schedule card */}
                    {msg.suggestedAction && (() => {
                      const action = msg.suggestedAction;
                      const cat = getCategoryStyle(action.item.category);
                      return (
                        <div className="animate-amta-stagger ms-9 mt-3 w-full max-w-md overflow-hidden rounded-2xl border border-border-hair bg-canvas shadow-sm">
                          <div className="flex items-start justify-between gap-2 px-4 pt-4 pb-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                                <span
                                  className={`h-2 w-2 rounded-full ${cat.dot}`}
                                  aria-hidden="true"
                                />
                                <span>{getTypeLabel(action.item.itemType, lang)}</span>
                                <span aria-hidden="true">·</span>
                                <span>{getCategoryLabel(action.item.category, lang)}</span>
                              </div>
                              <p className="mt-1.5 text-base font-semibold text-ink">
                                {action.item.title}
                              </p>
                              <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-muted tabular-nums">
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="h-3.5 w-3.5 text-ink-faint" aria-hidden="true" />
                                  {action.item.date
                                    ? formatDateLabel(action.item.date, lang, {
                                        weekday: 'short',
                                        month: 'short',
                                      })
                                    : t.tasks.noDate}
                                </span>
                                {action.item.startTime && (
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="h-3.5 w-3.5 text-ink-faint" aria-hidden="true" />
                                    {formatTimeDisplay(action.item.startTime, lang)}
                                    {action.item.durationMinutes > 0
                                      ? ` (${formatDuration(action.item.durationMinutes, lang)})`
                                      : ''}
                                  </span>
                                )}
                                {action.item.person && (
                                  <span className="inline-flex items-center gap-1">
                                    <User className="h-3.5 w-3.5 text-ink-faint" aria-hidden="true" />
                                    {action.item.person}
                                  </span>
                                )}
                                {action.item.location && (
                                  <span className="inline-flex items-center gap-1">
                                    <MapPin className="h-3.5 w-3.5 text-ink-faint" aria-hidden="true" />
                                    {action.item.location}
                                  </span>
                                )}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-2 border-t border-border-hair bg-surface/75 px-4 py-3">
                            {msg.actionApplied ? (
                              <span className="animate-amta-in flex items-center gap-1.5 text-xs font-semibold text-sage">
                                <Check className="h-4 w-4" strokeWidth={2.5} />
                                <span>{t.assistant.added}</span>
                              </span>
                            ) : (
                              <>
                                {onReviewSuggestedItem && (
                                  <button
                                    type="button"
                                    onClick={() => onReviewSuggestedItem(buildSuggestedItem(action))}
                                    className="flex items-center gap-1.5 rounded-xl border border-border-hair bg-surface px-3 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink whitespace-nowrap"
                                  >
                                    <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>{t.actions.edit}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => void handleConfirmAction(msg.id, action)}
                                  className="flex items-center gap-1.5 rounded-xl bg-sage px-3.5 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 dark:text-[#0D151B] whitespace-nowrap"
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

                    {/* Follow-up slash chips */}
                    {isLastAssistant && !loading && (
                      <div className="animate-amta-in ms-9 mt-2.5 flex flex-wrap gap-1.5">
                        {followUpSuggestions.map((chip) => (
                          <button
                            key={chip}
                            type="button"
                            onClick={() => void sendMessage(chip)}
                            className="rounded-lg border border-border-hair bg-surface px-2.5 py-1 font-mono text-xs font-medium text-ink-muted transition-all hover:border-sage/45 hover:bg-sage-soft/70 hover:text-sage"
                          >
                            {chip}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Animated thinking indicator */}
              {loading && (
                <div className="animate-amta-msg flex items-end gap-2.5">
                  <AmtaLogo size={26} className="mb-1 shrink-0" />
                  <div className="flex items-center gap-3 rounded-2xl border border-border-hair/80 bg-canvas px-5 py-4">
                    <div className="flex items-center gap-1.5" aria-hidden="true">
                      <span
                        className="animate-amta-wave h-2 w-2 rounded-full bg-sage"
                        style={{ animationDelay: '0ms' }}
                      />
                      <span
                        className="animate-amta-wave h-2 w-2 rounded-full bg-sage"
                        style={{ animationDelay: '160ms' }}
                      />
                      <span
                        className="animate-amta-wave h-2 w-2 rounded-full bg-sage"
                        style={{ animationDelay: '320ms' }}
                      />
                    </div>
                    <span className="text-[15px] text-ink-muted">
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
            aria-label={isAr ? 'النزول لآخر رسالة' : 'Scroll to latest'}
            className="animate-amta-in absolute bottom-3 end-3 flex h-9 w-9 items-center justify-center rounded-full border border-border-hair bg-surface-elevated text-sage shadow-md transition-transform hover:scale-105"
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
              className="rounded-lg border border-border-hair bg-canvas px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-sage/45 hover:bg-sage-soft/60 hover:text-sage"
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}

      {/* Composer with live @ mentions & / slash command popups */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="relative mt-2.5 shrink-0 sm:mt-3"
      >
        {/* Slash Commands autocomplete popup */}
        {trigger?.kind === 'slash' && slashMatches.length > 0 && (
          <div
            role="listbox"
            aria-label={isAr ? 'الأوامر السريعة' : 'Slash commands'}
            className="animate-amta-popover absolute inset-x-0 bottom-full z-40 mb-2 max-h-72 overflow-y-auto rounded-2xl border border-border-hair bg-surface-elevated p-1.5 shadow-[0_16px_42px_rgba(18,35,46,0.16)] dark:shadow-[0_18px_46px_rgba(0,0,0,0.52)]"
          >
            <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
              {isAr ? 'الأوامر السريعة' : 'Slash commands'}
            </p>
            {slashMatches.map((cmd, idx) => {
              const active = idx === paletteIdx;
              return (
                <button
                  key={cmd.command}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => setPaletteIdx(idx)}
                  onClick={() => applySlashCommand(cmd.command, cmd.hasArg)}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-start transition-colors ${
                    active ? 'bg-sage-soft text-sage' : 'text-ink hover:bg-surface-subtle'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-sage">
                        {cmd.command}
                      </span>
                      <span className="text-xs font-medium text-ink">
                        {isAr ? cmd.labelAr : cmd.labelEn}
                      </span>
                      {cmd.hasArg && (
                        <span className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink-faint">
                          {isAr ? cmd.argHintAr : cmd.argHintEn}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-ink-muted">
                      {isAr ? cmd.descAr : cmd.descEn}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* @ Mentions autocomplete popup */}
        {trigger?.kind === 'mention' && mentionMatches.length > 0 && (
          <div
            role="listbox"
            aria-label={isAr ? 'إشارات (@)' : 'Mentions (@)'}
            className="animate-amta-popover absolute inset-x-0 bottom-full z-40 mb-2 max-h-72 overflow-y-auto rounded-2xl border border-border-hair bg-surface-elevated p-1.5 shadow-[0_16px_42px_rgba(18,35,46,0.16)] dark:shadow-[0_18px_46px_rgba(0,0,0,0.52)]"
          >
            <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
              {isAr ? 'أشخاص وتصنيفات وعناصر' : 'Mention people, categories & items'}
            </p>
            {mentionMatches.map((opt, idx) => {
              const active = idx === paletteIdx;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => setPaletteIdx(idx)}
                  onClick={() => applyMention(opt)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-start transition-colors ${
                    active ? 'bg-sage-soft' : 'hover:bg-surface-subtle'
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                      opt.kind === 'person'
                        ? 'bg-lavender-soft text-lavender'
                        : opt.kind === 'category'
                          ? 'bg-sage-soft text-sage'
                          : 'bg-surface-subtle text-ink-muted'
                    }`}
                    aria-hidden="true"
                  >
                    {opt.kind === 'person' ? (
                      <User className="h-3.5 w-3.5" />
                    ) : opt.kind === 'category' ? (
                      <Tag className="h-3.5 w-3.5" />
                    ) : (
                      <span
                        className={`h-2 w-2 rounded-full ${opt.dotColor || 'bg-sage'}`}
                      />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">@{opt.label}</p>
                    <p className="truncate text-xs text-ink-muted">{opt.subtitle}</p>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-end gap-1.5 rounded-2xl border border-border-hair bg-surface px-2.5 py-2 shadow-sm transition-colors focus-within:border-sage focus-within:ring-2 focus-within:ring-sage/12 sm:gap-2 sm:px-3.5 sm:py-2.5">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setShowQuickPrompts((s) => !s)}
              aria-label={isAr ? 'اقتراحات سريعة' : 'Quick prompts'}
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
            onClick={() => insertPrefixChar('/')}
            aria-label={isAr ? 'أوامر سريعة (/)' : 'Slash commands (/)'}
            title={isAr ? 'أوامر سريعة (/)' : 'Slash commands (/)'}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-sky-soft hover:text-sky"
          >
            <Slash className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => insertPrefixChar('@')}
            aria-label={isAr ? 'إشارة (@)' : 'Mention (@)'}
            title={isAr ? 'إشارة (@)' : 'Mention (@)'}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-lavender-soft hover:text-lavender"
          >
            <AtSign className="h-4 w-4" aria-hidden="true" />
          </button>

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
            onChange={(e) => {
              setInput(e.target.value);
              setCaretPos(e.target.selectionStart ?? e.target.value.length);
            }}
            onClick={(e) => setCaretPos(e.currentTarget.selectionStart ?? input.length)}
            onKeyUp={(e) => {
              if (!['ArrowUp', 'ArrowDown', 'Enter', 'Tab', 'Escape'].includes(e.key)) {
                setCaretPos(e.currentTarget.selectionStart ?? input.length);
              }
            }}
            onKeyDown={(e) => {
              if (paletteCount > 0 && trigger) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setPaletteIdx((i) => (i + 1) % paletteCount);
                  return;
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setPaletteIdx((i) => (i - 1 + paletteCount) % paletteCount);
                  return;
                }
                if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
                  e.preventDefault();
                  if (trigger.kind === 'slash') {
                    const picked = slashMatches[paletteIdx];
                    if (picked) applySlashCommand(picked.command, picked.hasArg);
                  } else {
                    const picked = mentionMatches[paletteIdx];
                    if (picked) applyMention(picked);
                  }
                  return;
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setCaretPos(-1);
                  return;
                }
              }

              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendMessage();
              }
            }}
            placeholder={
              listening
                ? t.assistant.listening
                : isAr
                  ? 'اسأل أمتى… أو اكتب / للأوامر أو @ للإشارة'
                  : 'Ask Amta… or type / for commands, @ to mention'
            }
            aria-label={t.assistant.placeholder}
            className="max-h-[148px] min-h-[38px] min-w-0 flex-1 resize-none bg-transparent py-2 text-[15.5px] leading-snug text-ink placeholder:text-ink-faint focus:outline-none sm:text-[16px]"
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
            <Send className={`h-4 w-4 ${isAr ? 'rotate-180' : ''}`} />
          </button>
        </div>
        {voiceNote && <p className="mt-1.5 text-xs text-ink-faint">{voiceNote}</p>}
      </form>
    </div>
  );
};
