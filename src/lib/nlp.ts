import type {
  ItemCategory,
  ItemType,
  ParsedInputResult,
  Priority,
  RecurrenceRule,
} from '../types';
import { DEFAULT_TIMEZONE, addDays, getWeekday, getZonedNow, minutesToTime } from './timezone';

const ENGLISH_DAYS: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

const ARABIC_DAYS: Array<{ patterns: string[]; day: number }> = [
  { patterns: ['الأحد', 'الاحد', 'احد', 'أحد'], day: 0 },
  { patterns: ['الإثنين', 'الاثنين', 'اثنين', 'إثنين'], day: 1 },
  { patterns: ['الثلاثاء', 'ثلاثاء'], day: 2 },
  { patterns: ['الأربعاء', 'الاربعاء', 'اربعاء', 'أربعاء'], day: 3 },
  { patterns: ['الخميس', 'خميس'], day: 4 },
  { patterns: ['الجمعة', 'جمعة'], day: 5 },
  { patterns: ['السبت', 'سبت'], day: 6 },
];

function nextWeekdayDate(baseDate: string, targetDay: number, forceNext = false): string {
  const current = getWeekday(baseDate);
  let delta = (targetDay - current + 7) % 7;
  if (delta === 0 || (forceNext && delta < 7)) {
    delta = delta === 0 ? 7 : delta;
  }
  return addDays(baseDate, delta);
}

function normalizeArabicDigits(input: string): string {
  return input.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

function detectType(text: string): ItemType {
  const lower = text.toLowerCase();
  if (/اجتماع|meeting|sync|standup|zoom|teams/.test(lower)) return 'meeting';
  if (/اتصال|اتصل|مكالمة|نتصل|call|phone|ring/.test(lower)) return 'call';
  if (/متابعة|تابع|follow[- ]?up/.test(lower)) return 'followup';
  if (/وعد|وعدت|تعهد|التزام|promise|commit/.test(lower)) return 'commitment';
  if (/انتظر|بانتظار|waiting for|wait for/.test(lower)) return 'waiting';
  if (/موعد نهائي|تسليم|أخر موعد|آخر موعد|deadline|due|submit|send the/.test(lower)) return 'deadline';
  if (/طبيب|دكتور|عيادة|appointment|dentist|clinic|visit|موعد/.test(lower)) return 'appointment';
  if (/عشاء|غداء|عائلة|رياضة|شخصي|dinner|lunch|gym|birthday|personal/.test(lower)) return 'personal';
  return 'task';
}

function detectCategory(text: string, type: ItemType): ItemCategory {
  const lower = text.toLowerCase();
  if (/طبيب|دكتور|صحة|عيادة|رياضة|دواء|doctor|dentist|clinic|health|gym|workout/.test(lower)) return 'health';
  if (/فاتورة|بنك|راتب|ميزانية|دفع|مبلغ|invoice|bank|pay|payment|budget|rent|finance/.test(lower)) return 'finance';
  if (/عائلة|أمي|أبي|زوجتي|ابني|بيت|family|mom|dad|wife|kids|home|dinner/.test(lower)) return 'family';
  if (/بقالة|سوق|مشتريات|شراء|سيارة|errand|buy|groceries|market|car|pick up/.test(lower)) return 'errands';
  if (type === 'personal') return 'personal';
  return 'work';
}

function detectPriority(text: string): Priority {
  const lower = text.toLowerCase();
  if (/عاجل|مهم جدا|مهم جدًا|ضروري|urgent|asap|critical|high priority|important/.test(lower)) return 'high';
  if (/لاحقا|ممكن|بسيط|low priority|later|whenever|maybe/.test(lower)) return 'low';
  return 'normal';
}

function detectRecurrence(text: string): RecurrenceRule {
  const lower = text.toLowerCase();
  if (/كل يوم|يوميا|يوميًا|every day|daily/.test(lower)) return { frequency: 'daily', interval: 1 };
  if (/كل أسبوع|كل اسبوع|أسبوعيا|اسبوعيًا|every week|weekly/.test(lower)) return { frequency: 'weekly', interval: 1 };
  if (/كل شهر|شهريا|شهريًا|every month|monthly/.test(lower)) return { frequency: 'monthly', interval: 1 };
  return { frequency: 'none', interval: 1 };
}

function extractPerson(raw: string): string | undefined {
  // Arabic: مع أحمد / نتصل بمحمد / اتصل بـ سارة / لخالد
  const arAttachedCall = raw.match(/(?:نتصل|اتصل|أتصل|تواصل)\s+بـ?([\u0621-\u064A]{2,20})/);
  const arMatch = arAttachedCall || raw.match(/(?:مع|متابعة مع|وعدت|لـ)\s+([\u0621-\u064A]{2,20}(?:\s+[\u0621-\u064A]{2,20})?)/);
  if (arMatch) {
    const candidate = arMatch[1]
      .replace(/\s+(بكرة|غدا?(?=\s|$)|اليوم|بعد|الساعة|يوم|الاحد|الأحد|الخميس|الجمعة|السبت|الاثنين|الإثنين|الثلاثاء|الاربعاء|الأربعاء).*$/u, '')
      .trim();
    if (candidate && candidate.length >= 2 && !/^(ساعتين|ساعة|اليوم|بكرة|غدا?)$/.test(candidate)) {
      return candidate;
    }
  }

  // English: with Ahmed / Call Mohammed / promise Sara
  const enMatch = raw.match(/(?:with|call|meet|promise|email|follow[- ]?up with|waiting for)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i);
  if (enMatch) {
    const rawCandidate = enMatch[1].trim();
    const firstWord = rawCandidate.split(/\s+/)[0];
    const stopWords = /^(tomorrow|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next|at|on|in|the|me|him|her)$/i;
    if (/^[A-Z]/.test(firstWord) && !stopWords.test(firstWord)) {
      const words = rawCandidate.split(/\s+/).filter((w) => !stopWords.test(w));
      if (words.length > 0) return words.join(' ');
    }
  }

  return undefined;
}

function extractLocation(raw: string): string | undefined {
  const enLoc = raw.match(/\b(?:at|in)\s+(the\s+[A-Za-z]+|[A-Za-z][A-Za-z\s]{2,24})(?=\s+(?:on|tomorrow|today|next|at|for|\d)|$)/);
  if (enLoc) {
    const val = enLoc[1].trim();
    if (!/^(morning|afternoon|evening|night|\d|pm|am|noon|midnight)/i.test(val) && !/^(a|an|two|one|three)\s+(hour|hours|minute|minutes)/i.test(val)) {
      return val;
    }
  }
  const arLoc = raw.match(/في\s+([\u0621-\u064A\s]{3,24})(?=\s+(?:بكرة|غدا|غدًا|الساعة|يوم|بعد)|$)/);
  if (arLoc) {
    const val = arLoc[1].trim();
    if (!/^(الصباح|المساء|الليل|ساعة|ساعتين)/.test(val)) return val;
  }
  return undefined;
}

function extractDuration(text: string): number | null {
  const lower = text.toLowerCase();
  const enMin = lower.match(/\bfor\s+(\d+)\s*(?:min|mins|minute|minutes)\b/);
  if (enMin) return Math.min(480, Math.max(5, Number(enMin[1])));
  const enHr = lower.match(/\bfor\s+(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/);
  if (enHr) return Math.min(480, Math.max(15, Math.round(Number(enHr[1]) * 60)));
  if (/\bfor\s+(?:half an hour|30 min)/i.test(lower)) return 30;
  if (/\bfor\s+(?:an hour|1 hour)/i.test(lower)) return 60;
  if (/لمدة\s*ساعتين/.test(text)) return 120;
  if (/لمدة\s*ساعة/.test(text)) return 60;
  if (/لمدة\s*نصف\s*ساعة/.test(text)) return 30;
  const arMin = text.match(/لمدة\s*(\d+)\s*دقيق/);
  if (arMin) return Math.min(480, Math.max(5, Number(arMin[1])));
  return null;
}

/**
 * Fast, deterministic bilingual (EN + AR) natural language parser.
 * Works 100% offline with zero AI dependency.
 */
export function parseNaturalInput(
  rawInput: string,
  timezone = DEFAULT_TIMEZONE,
  now: Date = new Date()
): ParsedInputResult {
  const raw = normalizeArabicDigits(rawInput).trim();
  const zoned = getZonedNow(timezone, now);
  const lower = raw.toLowerCase();

  let date: string | null = null;
  let startTime: string | null = null;
  let matchedDate = false;
  let matchedTime = false;

  // 1. Relative offset: "in 2 hours", "in 30 minutes", "بعد ساعتين", "بعد ساعة", "بعد 3 ساعات", "بعد 30 دقيقة"
  const relEnHr = lower.match(/\bin\s+(\d+|an?)\s*(?:hour|hours|hr|hrs)\b/);
  const relEnMin = lower.match(/\bin\s+(\d+)\s*(?:minute|minutes|min|mins)\b/);
  const relArDualHr = /بعد\s+ساعتين/.test(raw);
  const relArSingleHr = /بعد\s+ساعة(?!\s)/.test(raw) || /بعد\s+ساعة\b/.test(raw);
  const relArNumHr = raw.match(/بعد\s+(\d+)\s*(?:ساعات|ساعة)/);
  const relArNumMin = raw.match(/بعد\s+(\d+)\s*(?:دقيقة|دقائق|دقيقتين)/);
  const relArHalfHr = /بعد\s+نصف\s+ساعة/.test(raw);

  let offsetMinutes: number | null = null;
  if (relEnHr) {
    offsetMinutes = (relEnHr[1] === 'a' || relEnHr[1] === 'an' ? 1 : Number(relEnHr[1])) * 60;
  } else if (relEnMin) {
    offsetMinutes = Number(relEnMin[1]);
  } else if (relArDualHr) {
    offsetMinutes = 120;
  } else if (relArNumHr) {
    offsetMinutes = Number(relArNumHr[1]) * 60;
  } else if (relArNumMin) {
    offsetMinutes = Number(relArNumMin[1]);
  } else if (relArHalfHr) {
    offsetMinutes = 30;
  } else if (relArSingleHr) {
    offsetMinutes = 60;
  }

  if (offsetMinutes !== null) {
    const total = zoned.minutes + offsetMinutes;
    const dayShift = Math.floor(total / 1440);
    date = addDays(zoned.date, dayShift);
    startTime = minutesToTime(total % 1440);
    matchedDate = true;
    matchedTime = true;
  }

  // 2. Date phrases
  if (!matchedDate) {
    if (/بعد\s*بكرة|بعد\s*غد(?!اء)|day after tomorrow/.test(lower)) {
      date = addDays(zoned.date, 2);
      matchedDate = true;
    } else if (/بكرة|بكرا|غد(?!اء)[اً]|الغد(?!اء)|\btomorrow\b/.test(lower)) {
      date = addDays(zoned.date, 1);
      matchedDate = true;
    } else if (/اليوم|النهارده|\btoday\b|\btonight\b/.test(lower)) {
      date = zoned.date;
      matchedDate = true;
    } else {
      // ISO date YYYY-MM-DD
      const isoMatch = raw.match(/\b(\d{4}-\d{2}-\d{2})\b/);
      if (isoMatch) {
        date = isoMatch[1];
        matchedDate = true;
      }
    }
  }

  // 3. Weekday names (EN + AR)
  if (!matchedDate) {
    const enDayMatch = lower.match(/\b(?:(next|this|on)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|wed|thu|fri|sat)\b/);
    if (enDayMatch) {
      const targetDay = ENGLISH_DAYS[enDayMatch[2]];
      date = nextWeekdayDate(zoned.date, targetDay, enDayMatch[1] === 'next');
      matchedDate = true;
    } else {
      for (const entry of ARABIC_DAYS) {
        if (entry.patterns.some((p) => raw.includes(p))) {
          const forceNext = /القادم|الجاي/.test(raw);
          date = nextWeekdayDate(zoned.date, entry.day, forceNext);
          matchedDate = true;
          break;
        }
      }
    }
  }

  // 4. Explicit time parsing
  if (!matchedTime) {
    // English: at 12 PM, at 4:30 pm, 16:00, noon, midnight
    if (/\bnoon\b|الظهر/.test(lower)) {
      startTime = '12:00';
      matchedTime = true;
    } else if (/\bmidnight\b|منتصف الليل/.test(lower)) {
      startTime = '00:00';
      matchedTime = true;
    } else {
      // Arabic: الساعة 12، الساعة 4:30 مساء، الساعة 9 صباحا
      const arTimeMatch = raw.match(/(?:الساعة|الساعه|ساعة|ع\s*الـ?)\s*(\d{1,2})(?::(\d{2}))?\s*((?:صباح[اً]+|مساء[اً]*|ظهر[اً]+|عصر[اً]+|ليل[اً]+|ص|م)(?![\u0621-\u0652]))?/);
      const en12Match = lower.match(/(?:\bat\s+)?\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
      const en24Match = lower.match(/(?:\bat\s+)?\b([01]?\d|2[0-3]):([0-5]\d)\b/);
      const enAtBare = lower.match(/\bat\s+(\d{1,2})\b/);

      if (arTimeMatch) {
        let hour = Number(arTimeMatch[1]);
        const min = Number(arTimeMatch[2] || 0);
        const meridiem = arTimeMatch[3] || '';
        const lateNight = meridiem.startsWith('ليل') && (hour === 12 || hour < 6);
        const noonHour = meridiem.startsWith('ظهر') && hour < 6;
        if (!lateNight && hour < 12 && (noonHour || /^(م|عصر|ليل)/.test(meridiem))) {
          hour += 12;
        } else if (hour === 12 && (lateNight || meridiem.startsWith('ص'))) {
          hour = 0;
        } else if (!meridiem && hour >= 1 && hour <= 6) {
          // Practical daytime heuristic: "الساعة 4" usually means 4 PM
          hour += 12;
        }
        if (hour >= 0 && hour <= 23 && min >= 0 && min <= 59) {
          startTime = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
          matchedTime = true;
        }
      } else if (en12Match) {
        let hour = Number(en12Match[1]);
        const min = Number(en12Match[2] || 0);
        const isPm = en12Match[3] === 'pm';
        if (isPm && hour < 12) hour += 12;
        if (!isPm && hour === 12) hour = 0;
        if (hour >= 0 && hour <= 23) {
          startTime = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
          matchedTime = true;
        }
      } else if (en24Match) {
        startTime = `${String(Number(en24Match[1])).padStart(2, '0')}:${en24Match[2]}`;
        matchedTime = true;
      } else if (enAtBare) {
        let hour = Number(enAtBare[1]);
        if (hour >= 1 && hour <= 6) hour += 12;
        if (hour >= 0 && hour <= 23) {
          startTime = `${String(hour).padStart(2, '0')}:00`;
          matchedTime = true;
        }
      } else if (/\btonight\b|مساء/.test(lower)) {
        startTime = '19:00';
        matchedTime = true;
      } else if (/\bmorning\b|صباح/.test(lower)) {
        startTime = '09:00';
        matchedTime = true;
      } else if (/\bafternoon\b|العصر/.test(lower)) {
        startTime = '15:00';
        matchedTime = true;
      }
    }
  }

  // If time was provided without explicit date, default to today (or tomorrow if already passed)
  if (matchedTime && !matchedDate) {
    date = zoned.date;
    const targetMins = Number(startTime!.split(':')[0]) * 60 + Number(startTime!.split(':')[1]);
    if (targetMins <= zoned.minutes) {
      date = addDays(zoned.date, 1);
    }
    matchedDate = true;
  }

  const type = detectType(raw);
  const category = detectCategory(raw, type);
  const priority = detectPriority(raw);
  const recurrence = detectRecurrence(raw);
  const person = extractPerson(raw);
  const location = extractLocation(raw);
  const extractedDuration = extractDuration(raw);

  const defaultDuration =
    type === 'meeting' || type === 'appointment' || type === 'personal'
      ? 60
      : type === 'call'
        ? 30
        : startTime
          ? 30
          : 0;
  const durationMinutes = extractedDuration ?? defaultDuration;

  // Clean title by removing parsed temporal suffixes while keeping natural meaning
  let title = raw
    .replace(/^(?:ذكرني|ذكّرني|remind me to|remind me)\s+/i, '')
    .replace(/\b(?:day after tomorrow|tomorrow|today|tonight|next week|every day|daily|every week|weekly|every month|monthly)\b/gi, '')
    .replace(/\b(?:on|next|this)\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|wed|thu|fri|sat)\b/gi, '')
    .replace(/\bin\s+(?:\d+|an?)\s*(?:hour|hours|hr|hrs|minute|minutes|min|mins)\b/gi, '')
    .replace(/\bat\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?\b/gi, '')
    .replace(/\b\d{1,2}(?::\d{2})\s*(?:am|pm)?\b/gi, '')
    .replace(/\b\d{1,2}\s*(?:am|pm)\b/gi, '')
    .replace(/\bfor\s+(?:\d+(?:\.\d+)?|half an|an?)\s*(?:h|hr|hrs|hour|hours|min|mins|minute|minutes)\b/gi, '')
    .replace(/(?:بعد\s*بكرة|بعد\s*غد(?!اء)[اً]*|بكرة|بكرا|غد(?!اء)[اً]+|اليوم|النهارده|القادم|الجاي)/g, '')
    .replace(/بعد\s+(?:ساعتين|نصف\s+ساعة|ساعة|\d+\s*(?:ساعات|ساعة|دقيقة|دقائق|دقيقتين))/g, '')
    .replace(/(?:الساعة|الساعه|ساعة)\s*\d{1,2}(?::\d{2})?\s*(?:(?:صباح[اً]+|مساء[اً]*|ظهر[اً]+|عصر[اً]+|ليل[اً]+|ص|م)(?![\u0621-\u0652]))?/g, '')
    .replace(/(?:يوم\s+)?(?:الأحد|الاحد|الإثنين|الاثنين|الثلاثاء|الأربعاء|الاربعاء|الخميس|الجمعة|السبت)/g, '')
    .replace(/\b(?:كل\s+يوم|يوميا|يوميًا|كل\s+أسبوع|كل\s+اسبوع|أسبوعيا|اسبوعيًا|كل\s+شهر|شهريا|شهريًا)\b/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,،.\-:]+|[\s,،.\-:]+$/g, '')
    .trim();

  if (!title) {
    title = raw;
  } else if (/^[a-z]/.test(title)) {
    title = title.charAt(0).toUpperCase() + title.slice(1);
  }

  const reminders = startTime
    ? type === 'meeting' || type === 'appointment'
      ? [60, 15]
      : [15]
    : date
      ? [0]
      : [];

  const confidence: 'high' | 'medium' | 'low' =
    matchedDate && matchedTime ? 'high' : matchedDate || matchedTime || person ? 'medium' : 'low';

  return {
    title,
    type,
    category,
    priority,
    date,
    startTime,
    durationMinutes,
    person,
    location,
    reminders,
    recurrence,
    confidence,
    source: 'local',
  };
}
