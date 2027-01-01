import { GoogleGenAI } from '@google/genai';
import type {
  AppSettings,
  AssistantActionSuggestion,
  ParsedInputResult,
  ScheduleItem,
} from '../src/types.ts';
import {
  findNextAvailableSlot,
  getOccurrencesForDate,
  getOverdueItems,
} from '../src/lib/schedule.ts';
import { addDays, formatTimeDisplay, getZonedNow } from '../src/lib/timezone.ts';
import { parseNaturalInput } from '../src/lib/nlp.ts';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey });
}

/** Keeps the AI request small and quick however long the history gets. */
const MAX_CONTEXT_ITEMS = 80;

function buildScheduleContext(items: ScheduleItem[], settings: AppSettings): string {
  const tz = settings.timezone || 'Africa/Tripoli';
  const now = new Date();
  const zoned = getZonedNow(tz, now);

  const upcomingLines: string[] = [];
  for (let d = 0; d < 10; d++) {
    const dateStr = addDays(zoned.date, d);
    const label = d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : dateStr;
    const occs = getOccurrencesForDate(items, dateStr, true);
    if (occs.length === 0) continue;
    upcomingLines.push(`## ${label} (${dateStr})`);
    for (const occ of occs) {
      const timeStr = occ.startTime
        ? `${occ.startTime} (${occ.item.durationMinutes}m)`
        : 'All day / unscheduled time';
      const extras = [
        occ.item.type,
        occ.item.status,
        occ.item.person ? `person: ${occ.item.person}` : '',
        occ.item.location ? `at: ${occ.item.location}` : '',
        occ.item.notes ? `notes: ${occ.item.notes}` : '',
        occ.hasConflict ? 'CONFLICT' : '',
      ]
        .filter(Boolean)
        .join(', ');
      upcomingLines.push(`- ${timeStr} | ${occ.item.title} [${extras}]`);
    }
  }

  const overdue = getOverdueItems(items, tz, now);
  const unscheduled = items.filter((i) => !i.deleted && i.status === 'scheduled' && !i.date);
  const nextFree = findNextAvailableSlot(items, settings.workingHours, 60, tz, 14, now);

  return [
    `Current date/time in ${tz}: ${zoned.date} ${zoned.time}`,
    `Working hours: ${settings.workingHours.startTime}-${settings.workingHours.endTime} on weekday indices ${settings.workingHours.workingDays.join(',')} (0=Sun, 6=Sat)`,
    `Next available 1-hour slot: ${nextFree ? `${nextFree.date} ${nextFree.slot.startTime}-${nextFree.slot.endTime}` : 'None in next 14 days'}`,
    '',
    '### Upcoming 10 Days',
    upcomingLines.length ? upcomingLines.join('\n') : 'No scheduled items in next 10 days.',
    '',
    '### Overdue Items',
    overdue.length
      ? overdue
          .slice(-MAX_CONTEXT_ITEMS)
          .map(
            (i) =>
              `- ${i.date || 'no date'} ${i.startTime || ''} | ${i.title} (${i.type}${i.person ? `, person: ${i.person}` : ''}${i.notes ? `, notes: ${i.notes}` : ''})`
          )
          .join('\n')
      : 'None',
    '',
    '### Unscheduled Tasks & Commitments',
    unscheduled.length
      ? unscheduled
          .slice(-MAX_CONTEXT_ITEMS)
          .map(
            (i) =>
              `- ${i.title} (${i.type}, priority: ${i.priority}${i.person ? `, person: ${i.person}` : ''})`
          )
          .join('\n')
      : 'None',
    '',
    '### All Promises, Commitments, Follow-ups, Waiting-For',
    items
      .filter(
        (i) =>
          !i.deleted &&
          ['commitment', 'followup', 'waiting'].includes(i.type)
      )
      // Open ones first, then the most recently changed.
      .sort(
        (a, b) =>
          Number(b.status === 'scheduled') - Number(a.status === 'scheduled') ||
          b.updatedAt.localeCompare(a.updatedAt)
      )
      .slice(0, MAX_CONTEXT_ITEMS)
      .map(
        (i) =>
          `- [${i.status}] ${i.date || 'unscheduled'} | ${i.title} (${i.type}${i.person ? `, person: ${i.person}` : ''}${i.notes ? `, notes: ${i.notes}` : ''})`
      )
      .join('\n') || 'None',
  ].join('\n');
}

export async function runAssistantChat(
  message: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  items: ScheduleItem[],
  settings: AppSettings
): Promise<{ reply: string; suggestedAction: AssistantActionSuggestion | null }> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const context = buildScheduleContext(items, settings);
  const systemInstruction = `You are Amta (أمتى), a calm, concise, intelligent personal scheduling assistant.
Answer strictly using the user's real schedule data below — never invent appointments or promises.
Always use Western Arabic numerals (0-9), never Eastern Arabic numerals (٠-٩).
Match the user's language (Arabic if they write Arabic, English if they write English).
Always write Arabic in formal Modern Standard Arabic (الفصحى), never in a dialect, even when the user writes in one.
Keep answers clear, warm, concise, and immediately useful (mention exact dates/times, conflicts, or free slots).
If the user explicitly asks to add, schedule, create, remind, or register a new appointment/meeting/call/task/commitment, populate suggestedAction with type "create_item" and a clean confirmation label so the user can add it in one tap. Otherwise set suggestedAction to null.

User Schedule Context:
${context}`;

  const recentHistory = history
    .slice(-8)
    .map((h) => `${h.role === 'user' ? 'User' : 'Amta'}: ${h.content}`)
    .join('\n');

  const prompt = recentHistory
    ? `Recent conversation:\n${recentHistory}\n\nUser: ${message}`
    : message;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    system_instruction: systemInstruction,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          reply: { type: 'string', description: 'Helpful concise answer grounded in the schedule.' },
          hasSuggestedAction: { type: 'boolean' },
          suggestedLabel: { type: 'string' },
          itemTitle: { type: 'string' },
          itemType: {
            type: 'string',
            enum: ['appointment', 'meeting', 'task', 'call', 'followup', 'deadline', 'personal', 'commitment', 'waiting'],
          },
          category: {
            type: 'string',
            enum: ['work', 'personal', 'family', 'health', 'finance', 'errands'],
          },
          priority: { type: 'string', enum: ['low', 'normal', 'high'] },
          date: { type: 'string', description: 'YYYY-MM-DD or empty string if unscheduled' },
          startTime: { type: 'string', description: 'HH:mm 24h or empty string if timeless' },
          durationMinutes: { type: 'integer' },
          person: { type: 'string' },
          location: { type: 'string' },
          notes: { type: 'string' },
        },
        required: ['reply', 'hasSuggestedAction'],
      },
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Empty response received from Gemini API.');
  }

  const parsed = JSON.parse(rawText) as {
    reply: string;
    hasSuggestedAction?: boolean;
    suggestedLabel?: string;
    itemTitle?: string;
    itemType?: AssistantActionSuggestion['item']['itemType'];
    category?: AssistantActionSuggestion['item']['category'];
    priority?: AssistantActionSuggestion['item']['priority'];
    date?: string;
    startTime?: string;
    durationMinutes?: number;
    person?: string;
    location?: string;
    notes?: string;
  };

  let suggestedAction: AssistantActionSuggestion | null = null;
  if (parsed.hasSuggestedAction && parsed.itemTitle?.trim()) {
    const cleanDate = parsed.date && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? parsed.date : null;
    const cleanTime = parsed.startTime && /^\d{2}:\d{2}$/.test(parsed.startTime) ? parsed.startTime : null;
    suggestedAction = {
      type: 'create_item',
      label:
        parsed.suggestedLabel ||
        `${settings.language === 'ar' ? 'إضافة' : 'Add'} "${parsed.itemTitle}"${cleanDate ? ` · ${cleanDate}` : ''}${cleanTime ? ` ${formatTimeDisplay(cleanTime, settings.language)}` : ''}`,
      item: {
        title: parsed.itemTitle.trim(),
        itemType: parsed.itemType || 'task',
        category: parsed.category || 'work',
        priority: parsed.priority || 'normal',
        date: cleanDate,
        startTime: cleanTime,
        durationMinutes:
          typeof parsed.durationMinutes === 'number' && parsed.durationMinutes >= 0
            ? parsed.durationMinutes
            : cleanTime
              ? 60
              : 0,
        person: parsed.person || undefined,
        location: parsed.location || undefined,
        notes: parsed.notes || undefined,
        reminders: cleanTime ? [60, 15] : cleanDate ? [0] : [],
      },
    };
  }

  return {
    reply: parsed.reply || '',
    suggestedAction,
  };
}

export async function smartParseWithAi(
  rawInput: string,
  timezone: string
): Promise<ParsedInputResult> {
  const ai = getGeminiClient();
  const local = parseNaturalInput(rawInput, timezone);
  if (!ai) {
    return local;
  }

  const zoned = getZonedNow(timezone);
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: `Current date/time in ${timezone}: ${zoned.date} ${zoned.time}.\nParse this scheduling input into structured fields (preserve Arabic or English language in title/person/location):\n"${rawInput}"`,
    store: false,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          type: {
            type: 'string',
            enum: ['appointment', 'meeting', 'task', 'call', 'followup', 'deadline', 'personal', 'commitment', 'waiting'],
          },
          category: {
            type: 'string',
            enum: ['work', 'personal', 'family', 'health', 'finance', 'errands'],
          },
          priority: { type: 'string', enum: ['low', 'normal', 'high'] },
          date: { type: 'string', description: 'YYYY-MM-DD or empty string if unscheduled' },
          startTime: { type: 'string', description: 'HH:mm 24h or empty string if timeless' },
          durationMinutes: { type: 'integer' },
          person: { type: 'string' },
          location: { type: 'string' },
          recurrence: { type: 'string', enum: ['none', 'daily', 'weekly', 'monthly'] },
        },
        required: ['title', 'type', 'category', 'priority'],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) return local;
  const json = JSON.parse(text) as {
    title?: string;
    type?: ParsedInputResult['type'];
    category?: ParsedInputResult['category'];
    priority?: ParsedInputResult['priority'];
    date?: string;
    startTime?: string;
    durationMinutes?: number;
    person?: string;
    location?: string;
    recurrence?: ParsedInputResult['recurrence']['frequency'];
  };

  const cleanDate = json.date && /^\d{4}-\d{2}-\d{2}$/.test(json.date) ? json.date : null;
  const cleanTime = json.startTime && /^\d{2}:\d{2}$/.test(json.startTime) ? json.startTime : null;

  return {
    title: json.title?.trim() || local.title,
    type: json.type || local.type,
    category: json.category || local.category,
    priority: json.priority || local.priority,
    date: cleanDate,
    startTime: cleanTime,
    durationMinutes:
      typeof json.durationMinutes === 'number' && json.durationMinutes >= 0
        ? json.durationMinutes
        : cleanTime
          ? 60
          : 0,
    person: json.person?.trim() || undefined,
    location: json.location?.trim() || undefined,
    reminders: cleanTime ? [60, 15] : cleanDate ? [0] : [],
    recurrence: { frequency: json.recurrence || 'none', interval: 1 },
    confidence: cleanDate && cleanTime ? 'high' : cleanDate || json.person ? 'medium' : 'low',
    source: 'ai',
  };
}
