import React, { useState } from 'react';
import type { Language } from '../types';
import { translations } from '../lib/i18n';
import { ENTRY_FIELD, EntryFields, EntryPage } from './EntryPage';
import { PrivatePasswordInput } from './PrivatePasswordInput';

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
    <EntryPage
      lang={lang}
      subtitle={t.auth.subtitle}
      openPetals={passcode ? 5 : 0}
      busy={submitting}
      onSubmit={handleSubmit}
    >
      <EntryFields lang={lang} submitLabel={t.auth.submit} error={error} busy={submitting}>
        <PrivatePasswordInput
          lang={lang}
          autoFocus
          value={passcode}
          onChange={setPasscode}
          aria-label={t.auth.placeholder}
          className={ENTRY_FIELD}
        />
      </EntryFields>
    </EntryPage>
  );
};
