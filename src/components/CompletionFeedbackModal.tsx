import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  CornerUpLeft,
  MessageSquareText,
  Plus,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type { AppSettings, ItemType, ScheduleItem } from '../types';
import { getCategoryLabel, getCategoryStyle, getTypeLabel, translations } from '../lib/i18n';
import { addDays, formatDateLabel, getZonedNow } from '../lib/timezone';
import { CustomDatePicker } from './CustomDatePicker';

export interface FollowUpDraft {
  id: string;
  title: string;
  type: ItemType;
  date: string | null;
}

interface CompletionFeedbackModalProps {
  item: ScheduleItem | null;
  allItems: ScheduleItem[];
  settings: AppSettings;
  onClose: () => void;
  onUndoComplete: (item: ScheduleItem) => Promise<void>;
  onSaveFeedback: (
    item: ScheduleItem,
    reflectionNote: string | null,
    followUps: FollowUpDraft[]
  ) => Promise<void>;
  onOpenFullQuickAdd: (prefillDate?: string, prefillTime?: string) => void;
}

const FOLLOWUP_TYPES: ItemType[] = ['task', 'followup', 'call', 'commitment', 'waiting'];

export const CompletionFeedbackModal: React.FC<CompletionFeedbackModalProps> = ({
  item,
  allItems,
  settings,
  onClose,
  onUndoComplete,
  onSaveFeedback,
  onOpenFullQuickAdd,
}) => {
  const lang = settings.language;
  const tz = settings.timezone;
  const isAr = lang === 'ar';
  const t = translations[lang];

  const zonedToday = useMemo(() => getZonedNow(tz).date, [tz]);
  const defaultFollowUpDate = useMemo(() => addDays(zonedToday, 1), [zonedToday]);

  const [selectedOutcome, setSelectedOutcome] = useState<string>('');
  const [note, setNote] = useState('');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftType, setDraftType] = useState<ItemType>('task');
  const [draftDate, setDraftDate] = useState<string>(defaultFollowUpDate);
  const [followUps, setFollowUps] = useState<FollowUpDraft[]>([]);
  const [saving, setSaving] = useState(false);

  const taskInputRef = useRef<HTMLInputElement>(null);

  const outcomeChips = useMemo(
    () =>
      isAr
        ? ['تم بشكل ممتاز', 'يحتاج متابعة', 'تم التأجيل', 'بانتظار رد']
        : ['Went well', 'Follow-up needed', 'Rescheduled', 'Waiting on reply'],
    [isAr]
  );

  useEffect(() => {
    if (!item) return;
    setSelectedOutcome('');
    setNote('');
    setDraftTitle('');
    setDraftType(
      item.type === 'meeting' || item.type === 'call' || item.type === 'appointment'
        ? 'followup'
        : 'task'
    );
    setDraftDate(defaultFollowUpDate);
    setFollowUps([]);
    setSaving(false);
    const id = window.setTimeout(() => taskInputRef.current?.focus(), 60);
    return () => window.clearTimeout(id);
  }, [item, defaultFollowUpDate]);

  useEffect(() => {
    if (!item) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [item, onClose]);

  if (!item) return null;

  const cat = getCategoryStyle(item.category);
  const isMeetingLike =
    item.type === 'meeting' || item.type === 'call' || item.type === 'appointment';

  const addDraftToQueue = () => {
    const clean = draftTitle.trim();
    if (!clean) return;
    setFollowUps((prev) => [
      ...prev,
      {
        id: `fu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: clean,
        type: draftType,
        date: draftDate || null,
      },
    ]);
    setDraftTitle('');
    taskInputRef.current?.focus();
  };

  const removeFollowUp = (id: string) => {
    setFollowUps((prev) => prev.filter((f) => f.id !== id));
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      // Include an unsubmitted task sitting in the input so nothing typed gets lost
      const finalFollowUps = [...followUps];
      if (draftTitle.trim()) {
        finalFollowUps.push({
          id: `fu-${Date.now()}`,
          title: draftTitle.trim(),
          type: draftType,
          date: draftDate || null,
        });
      }

      const parts: string[] = [];
      if (selectedOutcome) parts.push(selectedOutcome);
      if (note.trim()) parts.push(note.trim());
      const combinedNote = parts.length > 0 ? parts.join(' — ') : null;

      await onSaveFeedback(item, combinedNote, finalFollowUps);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const totalPendingTasks = followUps.length + (draftTitle.trim() ? 1 : 0);
  const hasAnyContent = Boolean(selectedOutcome || note.trim() || totalPendingTasks > 0);

  return (
    <div
      className="animate-amta-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/35 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'ملاحظات الإنجاز' : 'Completion feedback'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-amta-modal flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-border-hair bg-surface shadow-[0_24px_60px_rgba(15,20,17,0.22)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.55)] sm:rounded-2xl">
        {/* Mobile grab handle */}
        <div className="flex shrink-0 justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-border-hair" />
        </div>

        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border-hair px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sage-soft text-sage">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-sage">
                {isAr ? 'تم الإنجاز' : 'Marked done'}
              </p>
              <h2 className="mt-0.5 truncate text-base font-semibold text-ink">{item.title}</h2>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1">
                  <span className={`h-1.5 w-1.5 rounded-full ${cat.dot}`} aria-hidden="true" />
                  {getTypeLabel(item.type, lang)}
                </span>
                <span aria-hidden="true">·</span>
                <span>{getCategoryLabel(item.category, lang)}</span>
                {item.person && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <User className="h-3 w-3 text-ink-faint" aria-hidden="true" />
                      {item.person}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.actions.close}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-4">
          {/* Quick outcome chips + short note */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
              <MessageSquareText className="h-3.5 w-3.5 text-ink-faint" aria-hidden="true" />
              <span>
                {isMeetingLike
                  ? isAr
                    ? 'كيف كان اللقاء؟ (اختياري)'
                    : 'How did it go? (optional)'
                  : isAr
                    ? 'ملاحظة سريعة بعد الإنجاز (اختياري)'
                    : 'Quick outcome note (optional)'}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {outcomeChips.map((chip) => {
                const active = selectedOutcome === chip;
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setSelectedOutcome(active ? '' : chip)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'border-sage/35 bg-sage-soft text-sage'
                        : 'border-border-hair bg-canvas text-ink-muted hover:border-sage/35 hover:text-ink'
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>

            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                isAr
                  ? 'اكتب ملخصاً سريعاً أو أهم القرارات...'
                  : 'Key takeaways, decisions, or anything to remember...'
              }
              className="w-full resize-none rounded-xl border border-border-hair bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-faint focus:border-sage focus:bg-surface focus:outline-none"
            />
          </div>

          {/* Follow-up / next tasks section */}
          <div className="space-y-3 border-t border-border-hair pt-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                <Sparkles className="h-3.5 w-3.5 text-sage" aria-hidden="true" />
                <span>
                  {isAr ? 'مهام أو خطوات تالية جديدة' : 'Add follow-up tasks or next steps'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const targetDate = draftDate || defaultFollowUpDate;
                  onClose();
                  onOpenFullQuickAdd(targetDate);
                }}
                className="text-[11px] font-medium text-sage transition-opacity hover:opacity-80 whitespace-nowrap"
              >
                {isAr ? 'إضافة مفصّلة' : 'Full form'}
              </button>
            </div>

            <div className="space-y-2.5 rounded-2xl border border-border-hair bg-canvas/70 p-3">
              <input
                ref={taskInputRef}
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addDraftToQueue();
                  }
                }}
                placeholder={
                  item.person
                    ? isAr
                      ? `مثال: متابعة مع ${item.person} حول...`
                      : `e.g., Follow up with ${item.person} on...`
                    : isAr
                      ? 'مثال: إرسال العرض النهائي...'
                      : 'e.g., Send finalized proposal...'
                }
                className="w-full rounded-xl border border-border-hair bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-faint focus:border-sage focus:outline-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {FOLLOWUP_TYPES.map((ft) => {
                    const active = draftType === ft;
                    return (
                      <button
                        key={ft}
                        type="button"
                        onClick={() => setDraftType(ft)}
                        className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'border-sage/35 bg-sage-soft text-sage'
                            : 'border-border-hair bg-surface text-ink-muted hover:text-ink'
                        }`}
                      >
                        {getTypeLabel(ft, lang)}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1.5">
                  <CustomDatePicker
                    value={draftDate}
                    onChange={setDraftDate}
                    lang={lang}
                    timezone={tz}
                    weekStartsOn={settings.weekStartsOn}
                    ariaLabel={t.quickAdd.whenLabel}
                    items={allItems}
                    size="sm"
                    compact
                    className="min-w-[132px]"
                  />
                  <button
                    type="button"
                    disabled={!draftTitle.trim()}
                    onClick={addDraftToQueue}
                    className="flex h-9 items-center gap-1 rounded-xl bg-surface-subtle px-2.5 text-xs font-medium text-ink transition-colors hover:bg-sage hover:text-white disabled:opacity-40 dark:hover:text-[#0D151B] whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isAr ? 'أضف' : 'Add'}</span>
                  </button>
                </div>
              </div>
            </div>

            {followUps.length > 0 && (
              <ul className="space-y-1.5">
                {followUps.map((fu) => (
                  <li
                    key={fu.id}
                    className="animate-amta-in flex items-center justify-between gap-2 rounded-xl border border-border-hair bg-surface px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-ink">{fu.title}</p>
                      <p className="mt-0.5 text-[11px] text-ink-muted">
                        {getTypeLabel(fu.type, lang)}
                        {fu.date
                          ? ` · ${formatDateLabel(fu.date, lang, { weekday: 'short', month: 'short' })}`
                          : ''}
                        {item.person ? ` · ${item.person}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFollowUp(fu.id)}
                      aria-label={t.actions.delete}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-faint transition-colors hover:bg-coral-soft hover:text-coral"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border-hair bg-surface px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              void onUndoComplete(item).finally(onClose);
            }}
            className="flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink disabled:opacity-50 whitespace-nowrap"
          >
            <CornerUpLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isAr ? 'تراجع' : 'Undo'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border-hair bg-surface px-3.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink whitespace-nowrap"
            >
              {isAr ? 'تخطي' : 'Skip'}
            </button>
            <button
              type="button"
              disabled={saving || !hasAnyContent}
              onClick={() => void handleSave()}
              className="flex items-center gap-1.5 rounded-xl bg-sage px-4 py-2 text-xs font-medium text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-45 dark:text-[#0D151B] whitespace-nowrap"
            >
              <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
              <span>
                {totalPendingTasks > 0
                  ? isAr
                    ? `حفظ وإضافة (${totalPendingTasks})`
                    : `Save & add (${totalPendingTasks})`
                  : isAr
                    ? 'حفظ الملاحظة'
                    : 'Save note'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
