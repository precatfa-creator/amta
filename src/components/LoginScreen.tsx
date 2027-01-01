import React, { useState } from 'react';
import type { Language } from '../types';
import { AmtaLogo } from './AmtaLogo';

interface LoginScreenProps {
  lang: Language;
  /** Rejects with the reason when the login fails. */
  onLogIn: (email: string, password: string) => Promise<void>;
  onToggleLanguage: () => void;
}

const LOGIN_ERRORS: Record<string, { en: string; ar: string }> = {
  INVALID_LOGIN: {
    en: 'Wrong email or password.',
    ar: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
  },
  EMAIL_NOT_CONFIRMED: {
    en: 'This email is not confirmed yet. Open the link that was sent to it.',
    ar: 'لم يُؤكَّد هذا البريد بعد. افتح الرابط المرسل إليه.',
  },
  TOO_MANY_TRIES: {
    en: 'Too many tries. Wait 15 minutes, then try again.',
    ar: 'محاولات كثيرة. انتظر 15 دقيقة ثم أعد المحاولة.',
  },
};

export function translateLoginError(message: string, lang: Language): string {
  return LOGIN_ERRORS[message]?.[lang] ?? message;
}

const FIELD =
  'mt-1.5 w-full rounded-xl border border-border-hair bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:border-sage focus:outline-none';

export const LoginScreen: React.FC<LoginScreenProps> = ({ lang, onLogIn, onToggleLanguage }) => {
  const isAr = lang === 'ar';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await onLogIn(email, password);
    } catch (err) {
      const message = (err as Error).message;
      setError(
        message in LOGIN_ERRORS
          ? translateLoginError(message, lang)
          : isAr
            ? 'تعذّر الوصول إلى الخادم. أعد المحاولة بعد قليل.'
            : 'Could not reach the server. Try again shortly.'
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-canvas px-4 py-6">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-2xl border border-border-hair bg-surface p-6 shadow-[0_12px_36px_rgba(23,23,26,0.06)] sm:p-8"
      >
        <div className="flex items-center gap-3">
          <AmtaLogo lang={lang} size={44} />
          <h1 className="font-title flex-1 text-xl font-semibold text-ink">
            {isAr ? 'تسجيل الدخول' : 'Log in'}
          </h1>
          <button
            type="button"
            onClick={onToggleLanguage}
            className="rounded-full px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:bg-surface-subtle hover:text-ink"
          >
            {isAr ? 'English' : 'العربية'}
          </button>
        </div>
        <label className="mt-6 block">
          <span className="text-xs font-medium text-ink-muted">{isAr ? 'البريد الإلكتروني' : 'Email'}</span>
          <input
            type="email"
            name="email"
            required
            autoFocus
            dir="ltr"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={FIELD}
          />
        </label>
        <label className="mt-4 block">
          <span className="text-xs font-medium text-ink-muted">{isAr ? 'كلمة المرور' : 'Password'}</span>
          <input
            type="password"
            name="password"
            required
            dir="ltr"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={FIELD}
          />
        </label>
        {error && (
          <p role="alert" className="mt-3 text-xs text-coral">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="btn-primary mt-6 w-full px-4 py-2.5 text-sm font-medium disabled:opacity-60"
        >
          {submitting ? (isAr ? 'جارٍ الدخول…' : 'Logging in…') : isAr ? 'دخول' : 'Log in'}
        </button>
      </form>
    </div>
  );
};
