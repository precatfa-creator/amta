import type { Language, ScheduleItem } from '../types';

/** How long a deleted item can still be restored. */
export const TRASH_DAYS = 3;
const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

/** When a deleted item is removed for good. Items deleted by older versions have no `deletedAt`. */
export function trashExpiresAt(item: ScheduleItem): number {
  return Date.parse(item.deletedAt ?? item.updatedAt) + TRASH_DAYS * DAY_MS;
}

export function formatTrashTimeLeft(item: ScheduleItem, nowMs: number, lang: Language): string {
  const left = Math.max(0, trashExpiresAt(item) - nowMs);
  const isAr = lang === 'ar';
  if (left < HOUR_MS) return isAr ? 'أقل من ساعة' : 'Less than an hour left';
  if (left < DAY_MS) {
    const hours = Math.floor(left / HOUR_MS);
    return isAr ? `يتبقى ${hours} س` : `${hours}h left`;
  }
  const days = Math.ceil(left / DAY_MS);
  if (!isAr) return `${days} day${days === 1 ? '' : 's'} left`;
  return days === 1 ? 'يتبقى يوم' : days === 2 ? 'يتبقى يومان' : `يتبقى ${days} أيام`;
}
