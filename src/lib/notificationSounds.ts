import type { NotificationKind, Priority } from '../types';

export const NOTIFICATION_SOUNDS = {
  reminder: '/sounds/amta-reminder.mp3',
  urgent: '/sounds/amta-urgent.mp3',
  summary: '/sounds/amta-summary.mp3',
} as const;

export type NotificationSound = keyof typeof NOTIFICATION_SOUNDS;

export function getNotificationSound(kind?: NotificationKind, priority?: Priority): NotificationSound {
  if (kind === 'morning_summary' || kind === 'evening_summary') return 'summary';
  if (kind === 'conflict' || priority === 'high') return 'urgent';
  return 'reminder';
}

let current: HTMLAudioElement | null = null;

/** Browsers may refuse sound before the first tap, which is fine to ignore. */
export function playNotificationSound(sound: NotificationSound): void {
  current?.pause();
  current = new Audio(NOTIFICATION_SOUNDS[sound]);
  current.play().catch(() => {});
}
