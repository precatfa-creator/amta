import React, { useEffect } from 'react';
import { Bell, X } from 'lucide-react';
import type { Language, NotificationItem } from '../types';

const CARD_MS = 10_000;

interface NotificationCardProps {
  notification: NotificationItem;
  lang: Language;
  onOpen: () => void;
  onClose: () => void;
}

/** Shows a notification with its details when it arrives while the app is open. */
export const NotificationCard: React.FC<NotificationCardProps> = ({ notification, lang, onOpen, onClose }) => {
  useEffect(() => {
    const timer = window.setTimeout(onClose, CARD_MS);
    return () => window.clearTimeout(timer);
  }, [notification.id, notification.deliveredAt]);

  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(0.75rem+env(safe-area-inset-top))] z-50 flex justify-center px-4">
      <div
        role="alert"
        className="animate-amta-in pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border border-border-hair bg-surface p-3.5 text-ink shadow-lg"
      >
        <Bell className="mt-0.5 h-5 w-5 shrink-0 text-sage" aria-hidden="true" />
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-start">
          <span dir="auto" className="block text-sm font-semibold break-words">{notification.title}</span>
          <span dir="auto" className="mt-0.5 block text-xs leading-relaxed break-words text-ink-muted">
            {notification.body}
          </span>
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
          className="-m-1.5 shrink-0 p-1.5 text-ink-muted"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
