import React, { useState } from 'react';
import { Bell, CheckCircle2, Info, Share, ShieldAlert, Smartphone, X } from 'lucide-react';
import type { Language } from '../types';
import { getNotificationCapabilities } from '../lib/pushClient';

interface NotificationOnboardingProps {
  lang: Language;
  pushSubscribed: boolean;
  onEnable: () => Promise<void>;
  onDismiss?: () => void;
  compact?: boolean;
}

const DISMISS_KEY = 'amta-notif-onboarding-dismissed';

export function isOnboardingDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

export const NotificationOnboarding: React.FC<NotificationOnboardingProps> = ({
  lang,
  pushSubscribed,
  onEnable,
  onDismiss,
  compact = false,
}) => {
  const [enabling, setEnabling] = useState(false);
  const caps = getNotificationCapabilities();
  const isAr = lang === 'ar';

  const handleDismiss = () => {
    try {
      window.localStorage.setItem(DISMISS_KEY, '1');
    } catch {}
    onDismiss?.();
  };

  const handleEnable = async () => {
    setEnabling(true);
    try {
      await onEnable();
    } finally {
      setEnabling(false);
    }
  };

  if (pushSubscribed) {
    if (!compact) return null;
    return (
      <div className="flex items-start gap-3 rounded-xl border border-sage/25 bg-sage-soft/50 p-3.5 text-xs text-ink">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sage" aria-hidden="true" />
        <div>
          <p className="font-medium text-ink">
            {isAr ? 'التنبيهات مفعّلة على هذا الجهاز' : 'Notifications are active on this device'}
          </p>
          <p className="mt-0.5 text-ink-muted">
            {isAr
              ? 'ستصلك التذكيرات وملخصات اليوم حتى عند إغلاق التطبيق.'
              : 'You will receive reminders and daily summaries even when Amta is closed.'}
          </p>
        </div>
      </div>
    );
  }

  // iOS Safari (outside Home Screen PWA) guidance
  if (caps.needsIOSInstallForPush) {
    return (
      <div className="rounded-2xl border border-border-hair bg-surface p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sage-soft text-sage">
              <Smartphone className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-ink">
                {isAr
                  ? 'أضف أمتى إلى الشاشة الرئيسية لتفعيل التنبيهات'
                  : 'Add Amta to your Home Screen for push alerts'}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                {isAr
                  ? 'على أجهزة iPhone و iPad، تتطلب إشعارات الويب فتح التطبيق من الشاشة الرئيسية.'
                  : 'On iOS and iPadOS, Web Push notifications require installing Amta as a Home Screen app first.'}
              </p>
              <ol className="mt-2.5 space-y-1 text-xs text-ink-muted list-decimal list-inside">
                <li>
                  {isAr ? 'اضغط على أيقونة المشاركة' : 'Tap the Share button'}{' '}
                  <Share className="inline h-3 w-3 text-sage" aria-hidden="true" />
                </li>
                <li>
                  {isAr
                    ? 'اختر «إضافة إلى الشاشة الرئيسية»'
                    : 'Select "Add to Home Screen"'}
                </li>
                <li>
                  {isAr
                    ? 'افتح أمتى من الشاشة الرئيسية وفعّل التنبيهات'
                    : 'Open Amta from your Home Screen and enable reminders'}
                </li>
              </ol>
            </div>
          </div>
          {onDismiss && (
            <button
              type="button"
              onClick={handleDismiss}
              aria-label={isAr ? 'إغلاق' : 'Dismiss'}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-faint hover:bg-surface-subtle hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  }

  // Permission explicitly blocked — show calm recovery instructions
  if (caps.permission === 'denied') {
    return (
      <div className="rounded-2xl border border-amber-warm/30 bg-amber-soft/50 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-warm" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-ink">
              {isAr ? 'التنبيهات محظورة في المتصفح' : 'Notifications are blocked by your browser'}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              {isAr
                ? 'لا تقلق — يمكنك السماح بها يدوياً من إعدادات الموقع:'
                : 'To turn reminders back on, allow notifications in your browser site settings:'}
            </p>
            <ul className="mt-2 space-y-1 text-xs text-ink-muted list-disc list-inside">
              <li>
                {isAr
                  ? 'اضغط على أيقونة الإعدادات أو القفل بجانب عنوان الموقع.'
                  : 'Click the lock or site-settings icon beside the address bar.'}
              </li>
              <li>
                {isAr
                  ? 'غيّر خيار «الإشعارات» إلى «سماح» ثم أعد تحميل الصفحة.'
                  : 'Change Notifications from "Block" to "Allow", then reload Amta.'}
              </li>
            </ul>
          </div>
        </div>
      </div>
    );
  }

  // Unsupported browser fallback
  if (!caps.supported) {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-border-hair bg-surface-subtle/60 p-4 text-xs text-ink-muted">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint" aria-hidden="true" />
        <p>
          {isAr
            ? 'هذا المتصفح لا يدعم إشعارات الدفع في الخلفية. ستظل جميع التنبيهات متاحة داخل مركز الإشعارات المباشر.'
            : 'Background push isn’t supported in this browser. Live alerts remain fully available inside your in-app Notification Center.'}
        </p>
      </div>
    );
  }

  // Friendly opt-in prompt (only shown on user action / gentle dismissible card — never auto-prompts!)
  return (
    <div className="rounded-2xl border border-sage/25 bg-gradient-to-br from-sage-soft/60 via-surface to-surface p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sage text-white dark:text-[#0D151B]">
            <Bell className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-ink">
              {isAr ? 'لا تفوّت أي موعد أو وعد' : 'Stay ahead of every commitment'}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              {isAr
                ? 'فعّل التنبيهات لتصلك تذكيرات قبل مواعيدك وملخص الصباح والمساء حتى عند إغلاق التطبيق. يمكنك إيقافها أو إخفاء تفاصيلها من شاشة القفل في أي وقت.'
                : 'Enable push reminders for upcoming meetings, promises, and daily summaries—even when Amta is closed. You can pause them or hide lock-screen details anytime.'}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={enabling}
                onClick={() => void handleEnable()}
                className="rounded-xl bg-sage px-3.5 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50 dark:text-[#0D151B]"
              >
                {enabling
                  ? isAr
                    ? 'جارٍ التفعيل…'
                    : 'Enabling…'
                  : isAr
                    ? 'تفعيل التنبيهات'
                    : 'Enable reminders'}
              </button>
              {onDismiss && (
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="rounded-xl px-3 py-2 text-xs font-medium text-ink-muted hover:bg-surface-subtle hover:text-ink"
                >
                  {isAr ? 'لاحقاً' : 'Maybe later'}
                </button>
              )}
            </div>
          </div>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={handleDismiss}
            aria-label={isAr ? 'إغلاق' : 'Dismiss'}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-faint hover:bg-surface-subtle hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
