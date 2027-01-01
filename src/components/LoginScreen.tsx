import React, { useState } from 'react';
import type { Language } from '../types';
import { ENTRY_FIELD, EntryFields, EntryPage } from './EntryPage';
import { PrivatePasswordInput } from './PrivatePasswordInput';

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

export const LoginScreen: React.FC<LoginScreenProps> = ({ lang, onLogIn, onToggleLanguage }) => {
  const isAr = lang === 'ar';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // Read from the form itself, because a browser may fill in a saved login without telling React.
    const form = new FormData(e.currentTarget);
    setSubmitting(true);
    setError('');
    try {
      await onLogIn(String(form.get('email')), String(form.get('password')));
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
    <EntryPage
      lang={lang}
      subtitle={isAr ? 'سجّل الدخول لترى يومك.' : 'Log in to see your day.'}
      openPetals={(email ? 3 : 0) + (password ? 2 : 0)}
      busy={submitting}
      onToggleLanguage={onToggleLanguage}
      onSubmit={submit}
    >
      <EntryFields
        lang={lang}
        submitLabel={submitting ? (isAr ? 'جارٍ الدخول…' : 'Logging in…') : isAr ? 'تسجيل الدخول' : 'Log in'}
        error={error}
        busy={submitting}
        labelled
      >
        <label className="block">
          <span className="mb-2 block text-sm font-medium flat:mb-1 keyboard:mb-1">{isAr ? 'البريد الإلكتروني' : 'Email'}</span>
          <input
            type="email"
            name="email"
            required
            dir="ltr"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint={password ? 'go' : 'next'}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || password) return;
              e.preventDefault();
              e.currentTarget.form?.querySelector<HTMLInputElement>('[name=password]')?.focus();
            }}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={ENTRY_FIELD}
          />
        </label>
        <label className="mt-4 block flat:mt-3 keyboard:mt-3">
          <span className="mb-2 block text-sm font-medium flat:mb-1 keyboard:mb-1">{isAr ? 'كلمة المرور' : 'Password'}</span>
          <PrivatePasswordInput
            lang={lang}
            name="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
            className={ENTRY_FIELD}
          />
        </label>
      </EntryFields>
    </EntryPage>
  );
};
