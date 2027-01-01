import type {
  AppSettings,
  AssistantActionSuggestion,
  Language,
  ScheduleItem,
} from '../types';
import { parseNaturalInput } from './nlp';
import {
  findNextAvailableSlot,
  getAvailableSlots,
  getOccurrencesForDate,
  getOverdueItems,
} from './schedule';
import { getCategoryLabel, getTypeLabel } from './i18n';
import { addDays, formatDateLabel, formatDuration, formatTimeDisplay, getZonedNow } from './timezone';

export interface SlashCommandDef {
  command: string;
  labelEn: string;
  labelAr: string;
  descEn: string;
  descAr: string;
  hasArg?: boolean;
  argHintEn?: string;
  argHintAr?: string;
}

export const SLASH_COMMANDS: SlashCommandDef[] = [
  {
    command: '/today',
    labelEn: 'Today',
    labelAr: 'اليوم',
    descEn: 'Full schedule, conflicts & free time for today',
    descAr: 'جدول اليوم كاملاً مع التعارضات والأوقات المتاحة',
  },
  {
    command: '/tomorrow',
    labelEn: 'Tomorrow',
    labelAr: 'غداً',
    descEn: 'Preview tomorrow’s appointments & tasks',
    descAr: 'نظرة على مواعيد ومهام الغد',
  },
  {
    command: '/week',
    labelEn: 'This week',
    labelAr: 'الأسبوع',
    descEn: '7-day overview table with counts & highlights',
    descAr: 'جدول ملخص للأيام السبعة القادمة',
  },
  {
    command: '/free',
    labelEn: 'Free slots',
    labelAr: 'الأوقات المتاحة',
    descEn: 'Find the next open 1-hour slot & gaps today',
    descAr: 'اعرض أقرب ساعة متاحة وفراغات اليوم',
  },
  {
    command: '/overdue',
    labelEn: 'Overdue',
    labelAr: 'المتأخرات',
    descEn: 'Review overdue commitments & missed tasks',
    descAr: 'عرض الالتزامات والمهام المتأخرة',
  },
  {
    command: '/people',
    labelEn: 'People & follow-ups',
    labelAr: 'الأشخاص والمتابعات',
    descEn: 'Commitments, follow-ups & waiting items by person',
    descAr: 'الالتزامات والمتابعات مجمّعة حسب الشخص',
  },
  {
    command: '/add',
    labelEn: 'Quick add',
    labelAr: 'إضافة سريعة',
    descEn: 'Draft a new event or task right from chat',
    descAr: 'أنشئ موعداً أو مهمة مباشرة من المحادثة',
    hasArg: true,
    argHintEn: 'Call Sara tomorrow at 4pm',
    argHintAr: 'اتصال مع سارة غداً الساعة 4',
  },
  {
    command: '/clear',
    labelEn: 'Clear chat',
    labelAr: 'مسح المحادثة',
    descEn: 'Start a fresh conversation',
    descAr: 'بدء محادثة جديدة',
  },
];

export interface LocalCommandResult {
  reply: string;
  suggestedAction: AssistantActionSuggestion | null;
  clearChat?: boolean;
}

function formatDaySection(dateStr: string, items: ScheduleItem[], lang: Language): string {
  const isAr = lang === 'ar';
  const occs = getOccurrencesForDate(items, dateStr, true).filter((o) => o.item.status !== 'cancelled');
  if (occs.length === 0) {
    return isAr
      ? '> اليوم متاح بالكامل — وقت ممتاز للتركيز أو الراحة.'
      : '> Your day is completely open — great time for deep work or rest.';
  }

  const header = isAr
    ? '| الوقت | العنصر | النوع | الحالة |'
    : '| Time | Item | Type | Status |';
  const sep = '| --- | --- | --- | --- |';
  const rows = occs.map((occ) => {
    const time = occ.startTime
      ? `\`${formatTimeDisplay(occ.startTime, lang)}\`${occ.item.durationMinutes ? ` (${formatDuration(occ.item.durationMinutes, lang)})` : ''}`
      : isAr
        ? 'طوال اليوم'
        : 'All day';
    const title = occ.item.person ? `**${occ.item.title}** · @${occ.item.person}` : `**${occ.item.title}**`;
    const type = getTypeLabel(occ.item.type, lang);
    const status = occ.hasConflict
      ? isAr
        ? 'تعارض'
        : 'Conflict'
      : occ.item.status === 'completed'
        ? isAr
          ? 'مكتمل'
          : 'Done'
        : isAr
          ? 'مجدول'
          : 'Scheduled';
    return `| ${time} | ${title} | ${type} | ${status} |`;
  });

  return [header, sep, ...rows].join('\n');
}

export function runLocalSlashCommand(
  rawInput: string,
  items: ScheduleItem[],
  settings: AppSettings
): LocalCommandResult | null {
  const trimmed = rawInput.trim();
  if (!trimmed.startsWith('/')) return null;

  const spaceIdx = trimmed.indexOf(' ');
  const cmd = (spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx)).toLowerCase();
  const arg = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx + 1).trim();

  const lang = settings.language;
  const isAr = lang === 'ar';
  const tz = settings.timezone || 'Africa/Tripoli';
  const zoned = getZonedNow(tz);

  if (cmd === '/clear') {
    return { reply: '', suggestedAction: null, clearChat: true };
  }

  if (cmd === '/today') {
    const occs = getOccurrencesForDate(items, zoned.date, false);
    const conflicts = occs.filter((o) => o.hasConflict).length;
    const freeSlots = getAvailableSlots(items, zoned.date, settings.workingHours, {
      minStartMinutes: zoned.minutes,
    });
    const title = `# ${isAr ? 'جدول اليوم' : "Today's Schedule"} — ${formatDateLabel(zoned.date, lang, { weekday: 'long', month: 'long' })}`;
    const summary =
      conflicts > 0
        ? isAr
          ? `> لديك **${occs.length}** عناصر اليوم مع **${conflicts}** تعارضات تحتاج مراجعة.`
          : `> You have **${occs.length}** item${occs.length === 1 ? '' : 's'} today with **${conflicts}** scheduling conflict${conflicts === 1 ? '' : 's'}.`
        : isAr
          ? `> لديك **${occs.length}** عناصر اليوم و **${freeSlots.length}** فترات متاحة.`
          : `> You have **${occs.length}** item${occs.length === 1 ? '' : 's'} today and **${freeSlots.length}** open slot${freeSlots.length === 1 ? '' : 's'}.`;
    const table = formatDaySection(zoned.date, items, lang);
    return {
      reply: [title, '', summary, '', table].join('\n'),
      suggestedAction: null,
    };
  }

  if (cmd === '/tomorrow') {
    const tomorrow = addDays(zoned.date, 1);
    const title = `# ${isAr ? 'نظرة على الغد' : "Tomorrow's Preview"} — ${formatDateLabel(tomorrow, lang, { weekday: 'long', month: 'long' })}`;
    const table = formatDaySection(tomorrow, items, lang);
    return {
      reply: [title, '', table].join('\n'),
      suggestedAction: null,
    };
  }

  if (cmd === '/week') {
    const lines = [
      `# ${isAr ? 'ملخص الأسبوع القادم' : 'Next 7 Days'}`,
      '',
      isAr ? '| اليوم | التاريخ | العدد | أبرز موعد |' : '| Day | Date | Items | First highlight |',
      '| --- | --- | --- | --- |',
    ];
    for (let i = 0; i < 7; i++) {
      const d = addDays(zoned.date, i);
      const occs = getOccurrencesForDate(items, d, false).filter((o) => o.item.status === 'scheduled');
      const dayLabel =
        i === 0
          ? isAr
            ? '**اليوم**'
            : '**Today**'
          : i === 1
            ? isAr
              ? '**غداً**'
              : '**Tomorrow**'
            : formatDateLabel(d, lang, { weekday: 'short', day: false });
      const dateLabel = formatDateLabel(d, lang, { month: 'short' });
      const first = occs[0]
        ? `${occs[0].startTime ? `\`${formatTimeDisplay(occs[0].startTime, lang)}\` ` : ''}**${occs[0].item.title}**`
        : isAr
          ? 'يوم مفتوح'
          : 'Open day';
      lines.push(`| ${dayLabel} | ${dateLabel} | \`${occs.length}\` | ${first} |`);
    }
    return { reply: lines.join('\n'), suggestedAction: null };
  }

  if (cmd === '/free') {
    const nextFree = findNextAvailableSlot(items, settings.workingHours, 60, tz, 14);
    const todaySlots = getAvailableSlots(items, zoned.date, settings.workingHours, {
      minStartMinutes: zoned.minutes,
    });
    const lines = [`# ${isAr ? 'الأوقات المتاحة' : 'Available Windows'}`, ''];
    if (nextFree) {
      lines.push(
        isAr
          ? `> أقرب **ساعة متاحة**: **${formatDateLabel(nextFree.date, lang, { weekday: 'long', month: 'short' })}** من \`${formatTimeDisplay(nextFree.slot.startTime, lang)}\` إلى \`${formatTimeDisplay(nextFree.slot.endTime, lang)}\``
          : `> Next **free hour**: **${formatDateLabel(nextFree.date, lang, { weekday: 'long', month: 'short' })}** from \`${formatTimeDisplay(nextFree.slot.startTime, lang)}\` to \`${formatTimeDisplay(nextFree.slot.endTime, lang)}\``
      );
    } else {
      lines.push(
        isAr
          ? '> لا توجد ساعة فارغة متواصلة ضمن أوقات العمل خلال 14 يوماً القادمة.'
          : '> No continuous free hour found inside working hours in the next 14 days.'
      );
    }
    if (todaySlots.length > 0) {
      lines.push('', `### ${isAr ? 'فراغات اليوم' : "Today's open gaps"}`);
      for (const s of todaySlots.slice(0, 6)) {
        lines.push(
          `- \`${formatTimeDisplay(s.startTime, lang)} – ${formatTimeDisplay(s.endTime, lang)}\` (${formatDuration(s.durationMinutes, lang)})`
        );
      }
    }
    return { reply: lines.join('\n'), suggestedAction: null };
  }

  if (cmd === '/overdue') {
    const overdue = getOverdueItems(items, tz);
    if (overdue.length === 0) {
      return {
        reply: [
          `# ${isAr ? 'المتأخرات' : 'Overdue Items'}`,
          '',
          isAr
            ? '> رائع! ليس لديك أي التزامات أو مهام متأخرة حالياً.'
            : '> All clear! You have no overdue commitments or tasks.',
        ].join('\n'),
        suggestedAction: null,
      };
    }
    const lines = [
      `# ${isAr ? 'المتأخرات' : 'Overdue Items'} (\`${overdue.length}\`)`,
      '',
      isAr
        ? `> لديك **${overdue.length}** عناصر متأخرة تحتاج متابعة أو إعادة جدولة.`
        : `> You have **${overdue.length}** overdue item${overdue.length === 1 ? '' : 's'} to finish or reschedule.`,
      '',
    ];
    for (const i of overdue) {
      const meta = [
        i.date ? formatDateLabel(i.date, lang, { weekday: 'short', month: 'short' }) : '',
        getTypeLabel(i.type, lang),
        i.person ? `@${i.person}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      lines.push(`- [ ] **${i.title}** — ${meta}`);
    }
    return { reply: lines.join('\n'), suggestedAction: null };
  }

  if (cmd === '/people') {
    const withPeople = items.filter((i) => !i.deleted && i.status === 'scheduled' && i.person);
    if (withPeople.length === 0) {
      return {
        reply: [
          `# ${isAr ? 'الأشخاص والمتابعات' : 'People & Follow-ups'}`,
          '',
          isAr
            ? '> لا توجد مهام أو التزامات مرتبطة بأشخاص حالياً.'
            : '> No open tasks or commitments are currently linked to people.',
        ].join('\n'),
        suggestedAction: null,
      };
    }
    const grouped = new Map<string, ScheduleItem[]>();
    for (const item of withPeople) {
      const key = item.person!.trim();
      const arr = grouped.get(key) || [];
      arr.push(item);
      grouped.set(key, arr);
    }
    const lines = [`# ${isAr ? 'الأشخاص والمتابعات' : 'People & Follow-ups'}`, ''];
    for (const [person, list] of grouped.entries()) {
      lines.push(`### @${person}`);
      for (const item of list) {
        const when = item.date
          ? formatDateLabel(item.date, lang, { weekday: 'short', month: 'short' })
          : isAr
            ? 'بدون تاريخ'
            : 'No date';
        lines.push(`- [ ] **${item.title}** · ${getTypeLabel(item.type, lang)} · ${when}`);
      }
      lines.push('');
    }
    return { reply: lines.join('\n').trim(), suggestedAction: null };
  }

  if (cmd === '/add') {
    if (!arg) {
      return {
        reply: isAr
          ? '### طريقة استخدام `/add`\nاكتب تفاصيل الموعد أو المهمة بعد الأمر، مثلاً:\n- `/add اجتماع مع سارة غداً الساعة 3`\n- `/add إرسال التقرير الخميس`'
          : '### How to use `/add`\nType the details right after the command, for example:\n- `/add Call Sara tomorrow at 4pm`\n- `/add Send proposal on Sunday`',
        suggestedAction: null,
      };
    }
    const parsed = parseNaturalInput(arg, tz);
    const suggestedAction: AssistantActionSuggestion = {
      type: 'create_item',
      label: isAr ? `إضافة "${parsed.title}"` : `Add "${parsed.title}"`,
      item: {
        title: parsed.title,
        itemType: parsed.type,
        category: parsed.category,
        priority: parsed.priority,
        date: parsed.date,
        startTime: parsed.startTime,
        durationMinutes: parsed.durationMinutes || (parsed.startTime ? 60 : 0),
        person: parsed.person,
        location: parsed.location,
        reminders: parsed.reminders,
      },
    };
    const reply = isAr
      ? `> جهّزت لك مسودة **${parsed.title}** — اضغط زر التأكيد بالأسفل لإضافتها فوراً.`
      : `> Ready to add **${parsed.title}** — tap confirm below to save it to your schedule.`;
    return { reply, suggestedAction };
  }

  return null;
}

/**
 * Provides a helpful local fallback when someone mentions @person or @category while
 * the AI backend is offline or GEMINI_API_KEY is not configured.
 */
export function buildLocalMentionFallback(
  rawInput: string,
  items: ScheduleItem[],
  settings: AppSettings
): string | null {
  const mentions = Array.from(rawInput.matchAll(/@([\p{L}\p{N}_-]+(?:\s+[\p{L}\p{N}_-]+)?)/gu)).map(
    (m) => m[1].trim().toLowerCase()
  );
  if (mentions.length === 0) return null;

  const lang = settings.language;
  const isAr = lang === 'ar';
  const active = items.filter((i) => !i.deleted);
  const matched = active.filter((i) => {
    const fields = [
      i.person || '',
      i.title,
      i.category,
      getCategoryLabel(i.category, lang),
      i.organization || '',
    ]
      .join(' ')
      .toLowerCase();
    return mentions.some((q) => {
      const firstToken = q.split(/\s+/)[0];
      return fields.includes(q) || (firstToken.length >= 2 && fields.includes(firstToken));
    });
  });

  if (matched.length === 0) return null;

  const lines = [
    `## ${isAr ? 'نتائج سريعة من جدولك' : 'Matches from your schedule'}`,
    '',
    isAr
      ? `> عثرت على **${matched.length}** عناصر مطابقة لـ ${mentions.map((m) => `\`@${m}\``).join(' ')}:`
      : `> Found **${matched.length}** item${matched.length === 1 ? '' : 's'} matching ${mentions.map((m) => `\`@${m}\``).join(' ')}:`,
    '',
  ];
  for (const item of matched.slice(0, 12)) {
    const doneMark = item.status === 'completed' ? 'x' : ' ';
    const when = item.date
      ? `${formatDateLabel(item.date, lang, { weekday: 'short', month: 'short' })}${item.startTime ? ` · \`${formatTimeDisplay(item.startTime, lang)}\`` : ''}`
      : isAr
        ? 'بدون تاريخ'
        : 'Unscheduled';
    lines.push(
      `- [${doneMark}] **${item.title}** — ${getTypeLabel(item.type, lang)} · ${getCategoryLabel(item.category, lang)} · ${when}`
    );
  }
  return lines.join('\n');
}
