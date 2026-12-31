import React, { useState } from 'react';
import type { Language } from '../types';
import { translations } from '../lib/i18n';
import { AmtaLogo } from './AmtaLogo';

interface LockScreenProps {
  lang: Language;
  onUnlock: (passcode: string) => Promise<boolean>;
}

export const LockScreen: React.FC<LockScreenProps> = ({ lang, onUnlock }) => {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const t = translations[lang];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) return;
    setSubmitting(true);
    setError('');
    const ok = await onUnlock(passcode);
    if (!ok) {
      setError(t.auth.invalid);
    }
    setSubmitting(false);
  };

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-canvas px-4 py-6">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl border border-border-hair bg-surface p-6 shadow-[0_12px_36px_rgba(20,24,22,0.06)] sm:p-8"
      >
        <div className="flex items-center gap-3">
          <AmtaLogo size={36} />
          <div>
            <h1 className="text-lg font-semibold text-ink">{t.auth.title}</h1>
            <p className="text-xs text-ink-muted">{t.brand}</p>
          </div>
        </div>
        <p className="mt-4 text-sm text-ink-muted">{t.auth.subtitle}</p>
        <input
          type="password"
          autoFocus
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          placeholder={t.auth.placeholder}
          aria-label={t.auth.placeholder}
          className="mt-4 w-full rounded-xl border border-border-hair bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:border-sage focus:outline-none"
        />
        {error && <p className="mt-2 text-xs text-coral">{error}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="mt-5 w-full rounded-xl bg-sage px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50 dark:text-[#0D151B]"
        >
          {t.auth.submit}
        </button>
      </form>
    </div>
  );
};
