import type { AppSettings, ScheduleItem } from '../types';
import { runLocalSlashCommand } from './assistantCommands';
import { formatUpcoming, getUpcoming } from './countdown';
import { getTypeLabel, translations } from './i18n';
import { checkAvailabilityAt, findNextAvailableSlot, getAvailableSlots } from './schedule';
import { addDays, formatDateLabel, formatTimeDisplay, getZonedNow } from './timezone';

export type QuestionId = keyof (typeof translations)['en']['assistant']['questions'];

export interface SuggestedQuestion {
  id: QuestionId;
  text: string;
}

const MAX_LISTED = 15;

const isOpenPromise = (i: ScheduleItem) =>
  !i.deleted && i.status === 'scheduled' && i.type === 'commitment';

/** The person with the most open promises, so the suggestion names someone real. */
function getMostPromisedPerson(items: ScheduleItem[]): string | undefined {
  const counts = new Map<string, number>();
  for (const item of items) {
    const person = item.person?.trim();
    if (person && isOpenPromise(item)) counts.set(person, (counts.get(person) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

export function getSuggestedQuestions(
  items: ScheduleItem[],
  lang: AppSettings['language']
): SuggestedQuestion[] {
  const text = translations[lang].assistant.questions;
  const person = getMostPromisedPerson(items);
  return [
    { id: 'tomorrow', text: text.tomorrow },
    { id: 'freeAtNoon', text: text.freeAtNoon },
    { id: 'nextMeeting', text: text.nextMeeting },
    { id: 'freeHour', text: text.freeHour },
    person
      ? { id: 'promisedTo', text: text.promisedTo.replace('{name}', person) }
      : { id: 'openPromises', text: text.openPromises },
    { id: 'followUp', text: text.followUp },
  ];
}

/** Answers a suggested question from the schedule itself, so it needs no AI key and works offline. */
export function answerSuggestedQuestion(
  id: QuestionId,
  items: ScheduleItem[],
  settings: AppSettings,
  now: Date = new Date()
): string {
  const lang = settings.language;
  const isAr = lang === 'ar';
  const tz = settings.timezone;
  const today = getZonedNow(tz, now).date;
  const tomorrow = addDays(today, 1);

  const day = (date: string) => formatDateLabel(date, lang, { weekday: 'long', month: 'long' });
  const range = (slot: { startTime: string; endTime: string }) =>
    `\`${formatTimeDisplay(slot.startTime, lang)} – ${formatTimeDisplay(slot.endTime, lang)}\``;
  const itemLine = (item: ScheduleItem) =>
    [
      `- **${item.title}**`,
      getTypeLabel(item.type, lang),
      item.person ? `**${item.person}**` : '',
      item.date
        ? formatDateLabel(item.date, lang, { weekday: 'short', month: 'short' })
        : isAr
          ? 'بدون تاريخ'
          : 'No date',
    ]
      .filter(Boolean)
      .join(' · ');
  const itemList = (list: ScheduleItem[]) => {
    const lines = [...list]
      .sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'))
      .slice(0, MAX_LISTED)
      .map(itemLine);
    const hidden = list.length - lines.length;
    if (hidden > 0) lines.push('', isAr ? `عناصر أخرى: ${hidden}` : `${hidden} more`);
    return lines;
  };

  switch (id) {
    case 'tomorrow':
      return runLocalSlashCommand('/tomorrow', items, settings)!.reply;

    case 'freeAtNoon': {
      const { available, conflicts, suggestedSlots } = checkAvailabilityAt(items, tomorrow, '12:00', 60);
      if (available) {
        return isAr
          ? `> نعم، أنت متفرغ غداً (${day(tomorrow)}) الساعة \`12:00 م\` لمدة ساعة.`
          : `> Yes, you are free tomorrow (${day(tomorrow)}) at \`12:00 PM\` for an hour.`;
      }
      const lines = [
        isAr
          ? `> لا، لديك ما يشغلك غداً (${day(tomorrow)}) الساعة \`12:00 م\`:`
          : `> No, you are busy tomorrow (${day(tomorrow)}) at \`12:00 PM\`:`,
        '',
        ...conflicts.map((c) => `- **${c.item.title}** · \`${formatTimeDisplay(c.startTime, lang)}\``),
      ];
      if (suggestedSlots.length > 0) {
        lines.push('', isAr ? '### أوقات متاحة غداً' : '### Open tomorrow');
        lines.push(...suggestedSlots.map((s) => `- ${range(s)}`));
      }
      return lines.join('\n');
    }

    case 'nextMeeting': {
      const next = getUpcoming(items, tz, now.getTime(), 90).find(
        (u) => u.occurrence.item.type === 'meeting'
      );
      if (!next) {
        return isAr
          ? '> لا توجد اجتماعات خلال التسعين يوماً القادمة.'
          : '> You have no meetings in the next 90 days.';
      }
      const { item, date, startTime } = next.occurrence;
      return [
        isAr ? `### اجتماعك القادم: **${item.title}**` : `### Your next meeting: **${item.title}**`,
        `- ${day(date)}${startTime ? ` · \`${formatTimeDisplay(startTime, lang)}\`` : ''} (${formatUpcoming(next, now.getTime(), lang)})`,
        item.person ? `- ${isAr ? 'مع' : 'With'} **${item.person}**` : '',
        item.location ? `- ${isAr ? 'المكان:' : 'Where:'} **${item.location}**` : '',
      ]
        .filter(Boolean)
        .join('\n');
    }

    case 'freeHour': {
      const slots = getAvailableSlots(items, tomorrow, settings.workingHours, { minSlotMinutes: 60 });
      if (slots.length > 0) {
        return [
          isAr ? `### أوقات متاحة غداً (${day(tomorrow)})` : `### Open tomorrow (${day(tomorrow)})`,
          ...slots.slice(0, 5).map((s) => `- ${range(s)}`),
        ].join('\n');
      }
      const next = findNextAvailableSlot(items, settings.workingHours, 60, tz, 14, now);
      const none = isAr
        ? '> لا توجد ساعة متاحة غداً ضمن ساعات عملك.'
        : '> There is no free hour tomorrow within your working hours.';
      if (!next) return none;
      return [none, '', `- ${isAr ? 'أقرب ساعة متاحة:' : 'Next free hour:'} ${day(next.date)} · ${range(next.slot)}`].join('\n');
    }

    case 'promisedTo':
    case 'openPromises': {
      const person = id === 'promisedTo' ? getMostPromisedPerson(items) : undefined;
      const promises = items.filter(
        (i) => isOpenPromise(i) && (!person || i.person?.trim() === person)
      );
      if (promises.length === 0) {
        return isAr ? '> ليس لديك أي وعود مفتوحة.' : '> You have no open promises.';
      }
      const heading = person
        ? isAr ? `### وعودك المفتوحة إلى **${person}**` : `### Your open promises to **${person}**`
        : isAr ? '### وعودك المفتوحة' : '### Your open promises';
      return [heading, ...itemList(promises)].join('\n');
    }

    case 'followUp': {
      const open = items.filter(
        (i) =>
          !i.deleted && i.status === 'scheduled' && ['followup', 'call', 'waiting'].includes(i.type)
      );
      const due = open.filter((i) => i.date && i.date <= today);
      if (due.length > 0) {
        return [isAr ? '### متابعات اليوم' : '### Follow up today', ...itemList(due)].join('\n');
      }
      const none = isAr ? '> لا توجد متابعات مستحقة اليوم.' : '> Nobody needs a follow-up today.';
      if (open.length === 0) return none;
      return [none, '', isAr ? '### المتابعات الأخرى' : '### Other follow-ups', ...itemList(open)].join('\n');
    }
  }
}
