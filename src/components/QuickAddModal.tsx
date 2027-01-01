import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  Plus,
  Repeat,
  Trash2,
  User,
  Wand2,
  X,
} from 'lucide-react';
import type {
  CustomTaxonomyOptions,
  ItemCategory,
  ItemType,
  Language,
  Priority,
  RecurrenceFrequency,
  ScheduleItem,
} from '../types';
import {
  ITEM_CATEGORIES,
  ITEM_PRIORITIES,
  ITEM_TYPES,
  formatReminderLabel,
  getCategoryLabel,
  getCategoryStyle,
  getPriorityDot,
  getPriorityLabel,
  getTypeLabel,
  translations,
} from '../lib/i18n';
import { parseNaturalInput } from '../lib/nlp';
import { findConflictsForDraft } from '../lib/schedule';
import { addDays, formatDateLabel, formatTimeDisplay, getZonedNow } from '../lib/timezone';
import { apiFetch } from '../lib/api';
import { CustomSelect } from './CustomSelect';
import { CustomDatePicker } from './CustomDatePicker';
import { CustomCheckbox } from './CustomCheck';
import { SearchableSelect } from './SearchableSelect';

interface QuickAddModalProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
  timezone: string;
  weekStartsOn?: 0 | 6 | 1;
  items: ScheduleItem[];
  defaultReminders: number[];
  customOptions?: CustomTaxonomyOptions;
  onAddCustomOption?: (field: 'types' | 'categories' | 'priorities', value: string) => void;
  onRemoveCustomOption?: (field: 'types' | 'categories' | 'priorities', value: string) => void;
  editingItem?: ScheduleItem | null;
  prefillDate?: string | null;
  prefillTime?: string | null;
  onSave: (item: ScheduleItem, isEdit: boolean) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  aiConfigured: boolean;
  isOnline: boolean;
}

const REMINDER_PRESETS = [0, 10, 15, 30, 60, 120, 1440];
const DURATION_PRESETS = [15, 30, 45, 60, 90, 120];

export const QuickAddModal: React.FC<QuickAddModalProps> = ({
  open,
  onClose,
  lang,
  timezone,
  weekStartsOn = 0,
  items,
  defaultReminders,
  customOptions,
  onAddCustomOption,
  onRemoveCustomOption,
  editingItem,
  prefillDate,
  prefillTime,
  onSave,
  onDelete,
  aiConfigured,
  isOnline,
}) => {
  const t = translations[lang];
  const qt = t.quickAdd;
  const isEdit = Boolean(editingItem);

  const [nlInput, setNlInput] = useState('');
  const [title, setTitle] = useState('');
  const [type, setType] = useState<ItemType>('meeting');
  const [category, setCategory] = useState<ItemCategory>('work');
  const [priority, setPriority] = useState<Priority>('normal');
  const [unscheduled, setUnscheduled] = useState(false);
  const [allDay, setAllDay] = useState(false);
  const [date, setDate] = useState<string>('');
  const [startTime, setStartTime] = useState<string>('');
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  const [person, setPerson] = useState('');
  const [organization, setOrganization] = useState('');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [reminders, setReminders] = useState<number[]>(defaultReminders);
  const [recurrence, setRecurrence] = useState<RecurrenceFrequency>('none');
  const [showMore, setShowMore] = useState(false);
  const [customReminderMin, setCustomReminderMin] = useState('');
  const [validationError, setValidationError] = useState('');
  const [aiParsing, setAiParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [parsedHint, setParsedHint] = useState<string | null>(null);
  const [addedCount, setAddedCount] = useState(0);
  const keepOpenRef = React.useRef(false);
  const whatInputRef = React.useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const zoned = getZonedNow(timezone);
    setNlInput('');
    setParsedHint(null);
    setValidationError('');
    setCustomReminderMin('');
    setAddedCount(0);
    keepOpenRef.current = false;

    if (editingItem) {
      setTitle(editingItem.title);
      setType(editingItem.type);
      setCategory(editingItem.category);
      setPriority(editingItem.priority);
      setUnscheduled(!editingItem.date);
      setAllDay(Boolean(editingItem.allDay));
      setDate(editingItem.date || zoned.date);
      setStartTime(editingItem.startTime || '');
      setDurationMinutes(editingItem.durationMinutes || (editingItem.startTime ? 60 : 0));
      setPerson(editingItem.person || '');
      setOrganization(editingItem.organization || '');
      setLocation(editingItem.location || '');
      setNotes(editingItem.notes || '');
      setReminders(editingItem.reminders || []);
      setRecurrence(editingItem.recurrence?.frequency || 'none');
      setShowMore(
        Boolean(
          editingItem.person ||
            editingItem.organization ||
            editingItem.location ||
            editingItem.notes ||
            (editingItem.recurrence?.frequency && editingItem.recurrence.frequency !== 'none')
        )
      );
    } else {
      setTitle('');
      setType(prefillTime ? 'meeting' : 'task');
      setCategory('work');
      setPriority('normal');
      setUnscheduled(false);
      setAllDay(false);
      setDate(prefillDate || zoned.date);
      setStartTime(prefillTime || '');
      setDurationMinutes(prefillTime ? 60 : 30);
      setPerson('');
      setOrganization('');
      setLocation('');
      setNotes('');
      setReminders(prefillTime ? defaultReminders : [0]);
      setRecurrence('none');
      setShowMore(false);
    }
  }, [open, editingItem, prefillDate, prefillTime, timezone, defaultReminders]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const applyParsed = (text: string) => {
    if (!text.trim()) {
      setParsedHint(null);
      return;
    }
    const parsed = parseNaturalInput(text, timezone);
    setTitle(parsed.title);
    setType(parsed.type);
    setCategory(parsed.category);
    setPriority(parsed.priority);
    if (parsed.date) {
      setUnscheduled(false);
      setDate(parsed.date);
    }
    if (parsed.startTime) {
      setAllDay(false);
      setStartTime(parsed.startTime);
      setDurationMinutes(parsed.durationMinutes || 60);
    } else if (parsed.date) {
      setStartTime('');
    }
    if (parsed.person) setPerson(parsed.person);
    if (parsed.location) setLocation(parsed.location);
    if (parsed.reminders.length > 0) setReminders(parsed.reminders);
    if (parsed.recurrence.frequency !== 'none') setRecurrence(parsed.recurrence.frequency);

    const bits: string[] = [getTypeLabel(parsed.type, lang)];
    if (parsed.date) bits.push(formatDateLabel(parsed.date, lang, { weekday: 'short', month: 'short' }));
    if (parsed.startTime) bits.push(formatTimeDisplay(parsed.startTime, lang));
    if (parsed.person) bits.push(parsed.person);
    setParsedHint(bits.join(' · '));
  };

  const handleSmartAiParse = async () => {
    const sourceText = nlInput.trim() || title.trim();
    if (!sourceText || !isOnline) return;
    setAiParsing(true);
    try {
      const res = await apiFetch<{ parsed: ReturnType<typeof parseNaturalInput> }>('/api/parse', {
        method: 'POST',
        body: JSON.stringify({ text: sourceText }),
      });
      const p = res.parsed;
      setTitle(p.title);
      setType(p.type);
      setCategory(p.category);
      setPriority(p.priority);
      setUnscheduled(!p.date);
      if (p.date) setDate(p.date);
      if (p.startTime) {
        setAllDay(false);
        setStartTime(p.startTime);
      } else {
        setStartTime('');
      }
      setDurationMinutes(p.durationMinutes || (p.startTime ? 60 : 0));
      if (p.person) setPerson(p.person);
      if (p.location) setLocation(p.location);
      if (p.reminders?.length) setReminders(p.reminders);
      if (p.recurrence?.frequency) setRecurrence(p.recurrence.frequency);
      setParsedHint(
        [
          getTypeLabel(p.type, lang),
          p.date ? formatDateLabel(p.date, lang, { weekday: 'short', month: 'short' }) : t.tasks.noDate,
          p.startTime ? formatTimeDisplay(p.startTime, lang) : '',
          p.person || '',
        ]
          .filter(Boolean)
          .join(' · ')
      );
    } catch {
      applyParsed(sourceText);
    } finally {
      setAiParsing(false);
    }
  };

  const conflicts = useMemo(() => {
    if (unscheduled || allDay || !date || !startTime) return [];
    return findConflictsForDraft(items, {
      id: editingItem?.id,
      date,
      startTime,
      durationMinutes: durationMinutes || 30,
      allDay,
    });
  }, [items, editingItem?.id, unscheduled, allDay, date, startTime, durationMinutes]);

  const toggleReminder = (mins: number) => {
    setReminders((prev) =>
      prev.includes(mins) ? prev.filter((m) => m !== mins) : [...prev, mins].sort((a, b) => b - a)
    );
  };

  const addCustomReminder = () => {
    const num = Number(customReminderMin);
    if (!Number.isFinite(num) || num < 0 || num > 10080) return;
    if (!reminders.includes(num)) {
      setReminders((prev) => [...prev, Math.round(num)].sort((a, b) => b - a));
    }
    setCustomReminderMin('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setValidationError(qt.validationTitle);
      return;
    }
    setSaving(true);
    setValidationError('');
    try {
      const nowIso = new Date().toISOString();
      const item: ScheduleItem = {
        id: editingItem?.id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `local-${Date.now()}`),
        title: cleanTitle,
        type,
        category,
        priority,
        status: editingItem?.status || 'scheduled',
        date: unscheduled ? null : date || null,
        startTime: unscheduled || allDay ? null : startTime || null,
        durationMinutes: unscheduled || allDay || !startTime ? 0 : durationMinutes || 60,
        allDay: !unscheduled && allDay,
        person: person.trim() || undefined,
        organization: organization.trim() || undefined,
        location: location.trim() || undefined,
        notes: notes.trim() || undefined,
        reminders,
        recurrence: {
          frequency: recurrence,
          interval: editingItem?.recurrence?.interval || 1,
          until: editingItem?.recurrence?.until || null,
        },
        createdAt: editingItem?.createdAt || nowIso,
        updatedAt: nowIso,
        completedAt: editingItem?.completedAt || null,
      };
      await onSave(item, isEdit);
      if (keepOpenRef.current && !isEdit) {
        keepOpenRef.current = false;
        setAddedCount((c) => c + 1);
        setTitle('');
        setNlInput('');
        setStartTime('');
        setPerson('');
        setOrganization('');
        setLocation('');
        setNotes('');
        setParsedHint(null);
        setTimeout(() => whatInputRef.current?.focus(), 40);
      } else {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const zonedToday = getZonedNow(timezone).date;
  const zonedTomorrow = addDays(zonedToday, 1);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? qt.editTitle : qt.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-amta-modal flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-border-hair bg-surface shadow-[0_24px_60px_rgba(15,20,17,0.22)] sm:rounded-2xl">
        {/* Handle bar on mobile */}
        <div className="flex shrink-0 justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-border-hair" />
        </div>

        <div className="flex shrink-0 items-center justify-between border-b border-border-hair px-5 py-3.5 sm:px-6">
          <h2 className="text-base font-semibold text-ink">
            {isEdit ? qt.editTitle : qt.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.actions.close}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="amta-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6 sm:py-5">
          {/* Natural language quick capture bar */}
          {!isEdit && (
            <div className="mb-5">
              <div className="flex items-center gap-2 rounded-xl border border-border-hair bg-surface-subtle/70 px-3 py-2 focus-within:border-sage focus-within:bg-surface">
                <input
                  type="text"
                  value={nlInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNlInput(val);
                    applyParsed(val);
                  }}
                  placeholder={qt.nlPlaceholder}
                  aria-label={qt.nlPlaceholder}
                  autoFocus
                  className="min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-ink-faint focus:outline-none"
                />
                {aiConfigured && isOnline && (
                  <button
                    type="button"
                    disabled={aiParsing || (!nlInput.trim() && !title.trim())}
                    onClick={handleSmartAiParse}
                    className="flex shrink-0 items-center gap-1.5 rounded-lg bg-lavender-soft px-2.5 py-1.5 text-xs font-medium text-lavender transition-opacity hover:opacity-85 disabled:opacity-40 whitespace-nowrap"
                  >
                    <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{qt.enhanceWithAi}</span>
                  </button>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-faint">
                <span>{parsedHint ? `${qt.parsedPreview}: ${parsedHint}` : qt.nlHint}</span>
              </div>
            </div>
          )}

          {/* Minimal required field 1: What? */}
          <div className="space-y-4">
            <div>
              <label htmlFor="amta-what" className="mb-1.5 block text-xs font-medium text-ink-muted">
                {qt.whatLabel}
              </label>
              <input
                ref={whatInputRef}
                id="amta-what"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (validationError) setValidationError('');
                }}
                placeholder={qt.whatPlaceholder}
                className="w-full rounded-xl border border-border-hair bg-surface px-3.5 py-2.5 text-sm font-medium text-ink placeholder:font-normal placeholder:text-ink-faint focus:border-sage focus:outline-none"
              />
              {validationError && (
                <p className="mt-1.5 text-xs text-coral" role="alert">
                  {validationError}
                </p>
              )}
            </div>

            {/* Minimal required field 2: When? */}
            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="amta-date" className="text-xs font-medium text-ink-muted">
                  {qt.whenLabel}
                </label>
                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setUnscheduled(false);
                      setDate(zonedToday);
                    }}
                    className={`transition-colors ${!unscheduled && date === zonedToday ? 'font-semibold text-sage' : 'text-ink-muted hover:text-ink'}`}
                  >
                    {t.actions.today}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUnscheduled(false);
                      setDate(zonedTomorrow);
                    }}
                    className={`transition-colors ${!unscheduled && date === zonedTomorrow ? 'font-semibold text-sage' : 'text-ink-muted hover:text-ink'}`}
                  >
                    {t.actions.tomorrow}
                  </button>
                  <CustomCheckbox
                    checked={unscheduled}
                    onChange={setUnscheduled}
                    label={qt.unscheduledToggle}
                    pill
                  />
                </div>
              </div>

              {!unscheduled && (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  <CustomDatePicker
                    id="amta-date"
                    value={date}
                    onChange={setDate}
                    lang={lang}
                    timezone={timezone}
                    weekStartsOn={weekStartsOn}
                    ariaLabel={qt.whenLabel}
                    items={items}
                    compact
                    className="col-span-2 min-w-0 w-full sm:col-span-1"
                  />
                  <input
                    id="amta-time"
                    type="time"
                    value={allDay ? '' : startTime}
                    disabled={allDay}
                    aria-label={qt.whenLabel}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full rounded-xl border border-border-hair bg-surface px-3 py-2 text-sm text-ink tabular-nums disabled:opacity-45 focus:border-sage focus:outline-none"
                  />
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-border-hair bg-surface px-3 py-2">
                    <CustomCheckbox
                      checked={allDay}
                      onChange={(checked) => {
                        setAllDay(checked);
                        if (checked) setStartTime('');
                      }}
                      label={qt.allDayToggle}
                      variant="circle"
                      className="whitespace-nowrap"
                    />
                    {!allDay && startTime && (
                      <select
                        aria-label={qt.durationLabel}
                        value={durationMinutes}
                        onChange={(e) => setDurationMinutes(Number(e.target.value))}
                        className="bg-transparent text-xs font-medium text-ink tabular-nums focus:outline-none"
                      >
                        {DURATION_PRESETS.map((m) => (
                          <option key={m} value={m} className="bg-surface text-ink">
                            {m}m
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              )}

              {conflicts.length > 0 && (
                <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-warm/30 bg-amber-soft px-3 py-2 text-xs text-amber-warm">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {qt.conflictWarning}{' '}
                    <strong>
                      {conflicts.map((c) => `${c.item.title} (${formatTimeDisplay(c.startTime, lang)})`).join(', ')}
                    </strong>
                  </span>
                </div>
              )}
            </div>

            {/* Primary quick classification row — searchable & creatable */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="amta-type" className="mb-1 block text-xs font-medium text-ink-muted">
                  {qt.typeLabel}
                </label>
                <SearchableSelect
                  id="amta-type"
                  size="sm"
                  lang={lang}
                  value={type}
                  onChange={setType}
                  ariaLabel={qt.typeLabel}
                  searchPlaceholder={lang === 'ar' ? 'ابحث أو أضف نوعاً...' : 'Search or add type...'}
                  onCreate={
                    onAddCustomOption ? (val) => onAddCustomOption('types', val) : undefined
                  }
                  onRemoveCustom={
                    onRemoveCustomOption ? (val) => onRemoveCustomOption('types', val) : undefined
                  }
                  options={[
                    ...ITEM_TYPES.map((val) => ({
                      value: val,
                      label: getTypeLabel(val, lang),
                    })),
                    ...(customOptions?.types || [])
                      .filter((v) => !ITEM_TYPES.includes(v as (typeof ITEM_TYPES)[number]))
                      .map((val) => ({
                        value: val,
                        label: val,
                        isCustom: true,
                      })),
                  ]}
                />
              </div>
              <div>
                <label htmlFor="amta-category" className="mb-1 block text-xs font-medium text-ink-muted">
                  {qt.categoryLabel}
                </label>
                <SearchableSelect
                  id="amta-category"
                  size="sm"
                  lang={lang}
                  value={category}
                  onChange={setCategory}
                  ariaLabel={qt.categoryLabel}
                  searchPlaceholder={
                    lang === 'ar' ? 'ابحث أو أضف تصنيفاً...' : 'Search or add category...'
                  }
                  onCreate={
                    onAddCustomOption ? (val) => onAddCustomOption('categories', val) : undefined
                  }
                  onRemoveCustom={
                    onRemoveCustomOption
                      ? (val) => onRemoveCustomOption('categories', val)
                      : undefined
                  }
                  options={[
                    ...ITEM_CATEGORIES.map((val) => ({
                      value: val,
                      label: getCategoryLabel(val, lang),
                      dotColor: getCategoryStyle(val).dot,
                    })),
                    ...(customOptions?.categories || [])
                      .filter((v) => !ITEM_CATEGORIES.includes(v as (typeof ITEM_CATEGORIES)[number]))
                      .map((val) => ({
                        value: val,
                        label: val,
                        dotColor: getCategoryStyle(val).dot,
                        isCustom: true,
                      })),
                  ]}
                />
              </div>
              <div>
                <label htmlFor="amta-priority" className="mb-1 block text-xs font-medium text-ink-muted">
                  {qt.priorityLabel}
                </label>
                <SearchableSelect
                  id="amta-priority"
                  size="sm"
                  lang={lang}
                  value={priority}
                  onChange={setPriority}
                  ariaLabel={qt.priorityLabel}
                  searchPlaceholder={
                    lang === 'ar' ? 'ابحث أو أضف أولوية...' : 'Search or add priority...'
                  }
                  onCreate={
                    onAddCustomOption ? (val) => onAddCustomOption('priorities', val) : undefined
                  }
                  onRemoveCustom={
                    onRemoveCustomOption
                      ? (val) => onRemoveCustomOption('priorities', val)
                      : undefined
                  }
                  options={[
                    ...ITEM_PRIORITIES.map((val) => ({
                      value: val,
                      label: getPriorityLabel(val, lang),
                      dotColor: getPriorityDot(val),
                    })),
                    ...(customOptions?.priorities || [])
                      .filter((v) => !ITEM_PRIORITIES.includes(v as (typeof ITEM_PRIORITIES)[number]))
                      .map((val) => ({
                        value: val,
                        label: val,
                        dotColor: getPriorityDot(val),
                        isCustom: true,
                      })),
                  ]}
                />
              </div>
            </div>

            {/* Expand optional details */}
            <button
              type="button"
              onClick={() => setShowMore((s) => !s)}
              className="flex w-full items-center justify-between border-t border-border-hair pt-3 text-xs font-medium text-ink-muted transition-colors hover:text-ink"
            >
              <span>{showMore ? qt.lessDetails : qt.moreDetails}</span>
              {showMore ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>

            {showMore && (
              <div className="space-y-4 pt-1">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="amta-person" className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                      <User className="h-3 w-3" aria-hidden="true" />
                      {qt.personLabel}
                    </label>
                    <input
                      id="amta-person"
                      type="text"
                      value={person}
                      onChange={(e) => setPerson(e.target.value)}
                      placeholder={qt.personPlaceholder}
                      className="w-full rounded-xl border border-border-hair bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-sage focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="amta-org" className="mb-1 block text-xs font-medium text-ink-muted">
                      {qt.orgLabel}
                    </label>
                    <input
                      id="amta-org"
                      type="text"
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                      placeholder={qt.orgPlaceholder}
                      className="w-full rounded-xl border border-border-hair bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-sage focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="amta-location" className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                      <MapPin className="h-3 w-3" aria-hidden="true" />
                      {qt.locationLabel}
                    </label>
                    <input
                      id="amta-location"
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder={qt.locationPlaceholder}
                      className="w-full rounded-xl border border-border-hair bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-sage focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="amta-recurrence" className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                      <Repeat className="h-3 w-3" aria-hidden="true" />
                      {qt.recurrenceLabel}
                    </label>
                    <CustomSelect
                      id="amta-recurrence"
                      size="sm"
                      value={recurrence}
                      onChange={setRecurrence}
                      options={(['none', 'daily', 'weekly', 'monthly'] as RecurrenceFrequency[]).map((val) => ({
                        value: val,
                        label: t.recurrence[val],
                      }))}
                    />
                  </div>
                </div>

                {/* Multiple reminders & custom interval */}
                <div>
                  <span className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                    <Bell className="h-3 w-3" aria-hidden="true" />
                    {qt.remindersLabel}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {REMINDER_PRESETS.map((min) => {
                      const active = reminders.includes(min);
                      return (
                        <button
                          key={min}
                          type="button"
                          onClick={() => toggleReminder(min)}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                            active
                              ? 'border-sage bg-sage-soft text-sage'
                              : 'border-border-hair bg-surface text-ink-muted hover:text-ink'
                          }`}
                        >
                          {formatReminderLabel(min, lang)}
                        </button>
                      );
                    })}
                  </div>
                  {reminders.filter((m) => !REMINDER_PRESETS.includes(m)).length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {reminders
                        .filter((m) => !REMINDER_PRESETS.includes(m))
                        .map((min) => (
                          <button
                            key={min}
                            type="button"
                            onClick={() => toggleReminder(min)}
                            className="rounded-lg border border-sage bg-sage-soft px-2.5 py-1 text-xs font-medium text-sage"
                          >
                            {formatReminderLabel(min, lang)} ×
                          </button>
                        ))}
                    </div>
                  )}
                  <div className="mt-2 flex items-center gap-2">
                    <Clock className="h-3.5 w-3.5 text-ink-faint" aria-hidden="true" />
                    <input
                      type="number"
                      min={0}
                      max={10080}
                      value={customReminderMin}
                      onChange={(e) => setCustomReminderMin(e.target.value)}
                      placeholder={lang === 'ar' ? 'دقائق مخصصة قبل الموعد' : 'Custom min before'}
                      className="min-w-0 flex-1 rounded-lg border border-border-hair bg-surface px-2.5 py-1 text-xs text-ink tabular-nums focus:border-sage focus:outline-none sm:w-40 sm:flex-none"
                    />
                    <button
                      type="button"
                      onClick={addCustomReminder}
                      className="flex items-center gap-1 rounded-lg border border-border-hair px-2.5 py-1 text-xs font-medium text-ink-muted hover:bg-surface-subtle hover:text-ink"
                    >
                      <Plus className="h-3 w-3" />
                      <span>{t.actions.apply}</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="amta-notes" className="mb-1 block text-xs font-medium text-ink-muted">
                    {qt.notesLabel}
                  </label>
                  <textarea
                    id="amta-notes"
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={qt.notesPlaceholder}
                    className="w-full rounded-xl border border-border-hair bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-sage focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border-hair bg-surface px-5 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-6">
            <div>
              {isEdit && editingItem && onDelete ? (
                <button
                  type="button"
                  onClick={async () => {
                    await onDelete(editingItem.id);
                    onClose();
                  }}
                  className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-coral transition-colors hover:bg-coral-soft"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.actions.delete}</span>
                </button>
              ) : addedCount > 0 ? (
                <span className="animate-amta-in inline-flex items-center gap-1 text-xs font-medium text-sage tabular-nums">
                  {lang === 'ar' ? `تمت إضافة ${addedCount} ✓` : `Added ${addedCount} ✓`}
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-border-hair bg-surface px-3.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink whitespace-nowrap sm:text-sm"
              >
                {addedCount > 0 ? t.actions.done : t.actions.cancel}
              </button>
              {!isEdit && (
                <button
                  type="submit"
                  disabled={saving}
                  onClick={() => {
                    keepOpenRef.current = true;
                  }}
                  className="rounded-xl border border-sage/35 bg-sage-soft px-3.5 py-2 text-xs font-medium text-sage transition-colors hover:bg-sage hover:text-white disabled:opacity-50 dark:hover:text-[#0D151B] whitespace-nowrap sm:text-sm"
                >
                  {lang === 'ar' ? 'حفظ وإضافة آخر' : 'Save & add another'}
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                onClick={() => {
                  keepOpenRef.current = false;
                }}
                className="rounded-xl bg-sage px-4 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50 dark:text-[#0D151B] whitespace-nowrap sm:px-5 sm:text-sm"
              >
                {t.actions.save}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
