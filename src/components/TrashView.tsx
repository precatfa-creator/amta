import React, { useCallback, useEffect, useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import type { Language, ScheduleItem } from '../types';
import { apiFetch } from '../lib/api';
import { getTypeLabel } from '../lib/i18n';
import { formatDateLabel, formatTimeDisplay } from '../lib/timezone';
import { formatTrashTimeLeft, TRASH_DAYS } from '../lib/trash';
import { useNow } from '../hooks/useNow';
import { ShowMore, usePaged } from './ShowMore';
import type { ConfirmRequest } from './ConfirmDialog';

interface TrashViewProps {
  lang: Language;
  /** Current items. The list reloads when they change, e.g. after a delete is undone. */
  items: ScheduleItem[];
  onRestore: (item: ScheduleItem) => Promise<void>;
  onConfirm: (request: ConfirmRequest) => Promise<boolean>;
  onNotify: (message: string) => void;
}

export const TrashView: React.FC<TrashViewProps> = ({ lang, items, onRestore, onConfirm, onNotify }) => {
  const isAr = lang === 'ar';
  const now = useNow(60_000);
  const [trash, setTrash] = useState<ScheduleItem[] | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    try {
      setTrash((await apiFetch<{ items: ScheduleItem[] }>('/api/trash')).items);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, items]);

  const paged = usePaged(trash ?? [], 'trash');

  const restore = async (item: ScheduleItem) => {
    setTrash((prev) => prev?.filter((i) => i.id !== item.id) ?? null);
    await onRestore(item);
    onNotify(isAr ? 'تمت الاستعادة' : 'Restored');
  };

  /** Without an item, the whole trash is emptied. */
  const removeForGood = async (item?: ScheduleItem) => {
    const confirmed = await onConfirm({
      title: item
        ? isAr
          ? `حذف "${item.title}" نهائياً؟`
          : `Delete "${item.title}" for good?`
        : isAr
          ? 'إفراغ سلة المهملات؟'
          : 'Empty the trash?',
      body: isAr ? 'لا يمكن التراجع عن هذا.' : 'This cannot be undone.',
      confirmLabel: isAr ? 'حذف نهائي' : 'Delete for good',
    });
    if (!confirmed) return;
    try {
      await apiFetch(item ? `/api/trash/${encodeURIComponent(item.id)}` : '/api/trash', { method: 'DELETE' });
    } catch {
      onNotify(isAr ? 'تعذّر الحذف. حاول مرة أخرى.' : 'Could not delete. Try again.');
    }
    await reload();
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 pb-10">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            {isAr ? 'سلة المهملات' : 'Trash'}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            {isAr
              ? `تُحذف العناصر نهائياً بعد ${TRASH_DAYS} أيام من حذفها.`
              : `Items are removed for good ${TRASH_DAYS} days after you delete them.`}
          </p>
        </div>
        {trash !== null && trash.length > 0 && (
          <button
            type="button"
            onClick={() => void removeForGood()}
            className="h-10 shrink-0 rounded-full px-3.5 text-sm font-medium whitespace-nowrap text-coral transition-colors hover:bg-coral-soft"
          >
            {isAr ? 'إفراغ السلة' : 'Empty trash'}
          </button>
        )}
      </div>

      {failed ? (
        <div className="rounded-2xl border border-border-hair bg-surface px-6 py-10 text-center">
          <p className="text-sm text-ink-muted">
            {navigator.onLine
              ? isAr
                ? 'تعذّر تحميل السلة. أعد تشغيل خادم أمتى ثم حاول مرة أخرى.'
                : 'Could not load the trash. Restart the Amta server, then try again.'
              : isAr
                ? 'أنت غير متصل. تحتاج السلة إلى اتصال بالإنترنت.'
                : 'You are offline. The trash needs a connection.'}
          </p>
          <button
            type="button"
            onClick={() => void reload()}
            className="btn-secondary mt-4 h-10 px-4 text-sm font-medium"
          >
            {isAr ? 'إعادة المحاولة' : 'Try again'}
          </button>
        </div>
      ) : trash === null ? null : trash.length === 0 ? (
        <div className="rounded-2xl border border-border-hair bg-surface px-6 py-12 text-center">
          <Trash2 className="mx-auto h-6 w-6 text-ink-faint" aria-hidden="true" />
          <p className="mt-2.5 text-sm font-medium text-ink">
            {isAr ? 'السلة فارغة' : 'The trash is empty'}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border-hair overflow-hidden rounded-2xl border border-border-hair bg-surface">
          {paged.visible.map((item) => (
            <li key={item.id} className="flex items-center gap-2 px-4 py-3 sm:px-5">
              <div className="min-w-0 flex-1">
                <p
                  dir="auto"
                  className={`truncate text-sm font-medium text-ink ${isAr ? 'text-right' : 'text-left'}`}
                >
                  {item.title}
                </p>
                <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                  {[
                    getTypeLabel(item.type, lang),
                    item.date ? formatDateLabel(item.date, lang, { weekday: 'short', month: 'short' }) : '',
                    item.startTime ? formatTimeDisplay(item.startTime, lang) : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <p className="mt-0.5 text-xs font-medium text-amber-warm tabular-nums">
                  {formatTrashTimeLeft(item, now, lang)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void restore(item)}
                className="btn-soft flex h-10 shrink-0 items-center gap-1.5 px-3.5 text-sm font-medium"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                {isAr ? 'استعادة' : 'Restore'}
              </button>
              <button
                type="button"
                onClick={() => void removeForGood(item)}
                aria-label={isAr ? `حذف "${item.title}" نهائياً` : `Delete "${item.title}" for good`}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-faint transition-colors hover:bg-coral-soft hover:text-coral"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
          {paged.remaining > 0 && (
            <li>
              <ShowMore auto lang={lang} remaining={paged.remaining} onShowMore={paged.showMore} />
            </li>
          )}
        </ul>
      )}
    </div>
  );
};
