import React, { useRef, useState } from 'react';
import { Camera, LogOut, Trash2 } from 'lucide-react';
import type { Language, Profile } from '../types';
import { apiFetch } from '../lib/api';
import { makeProfilePhoto } from '../lib/photo';
import { Avatar } from './Avatar';
import { translateLoginError } from './LoginScreen';
import { PrivatePasswordInput } from './PrivatePasswordInput';

interface ProfileViewProps {
  lang: Language;
  profile: Profile;
  /** False when Amta runs without accounts, so there is no email, password or log out. */
  hasAccount: boolean;
  onChange: (profile: Profile) => void;
  onLogOut: () => void;
  onNotify: (message: string) => void;
}

const CARD = 'rounded-2xl border border-border-hair bg-surface p-5 sm:p-6';
const FIELD =
  'w-full rounded-xl border border-border-hair bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:border-sage focus:outline-none';

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="block space-y-1.5">
    <span className="text-xs font-medium text-ink-muted">{label}</span>
    {children}
  </label>
);

export const ProfileView: React.FC<ProfileViewProps> = ({
  lang,
  profile,
  hasAccount,
  onChange,
  onLogOut,
  onNotify,
}) => {
  const isAr = lang === 'ar';
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(profile.name);
  const [phone, setPhone] = useState(profile.phone);
  const [about, setAbout] = useState(profile.about);
  const [saving, setSaving] = useState(false);
  const [shown, setShown] = useState(profile);
  // Changed on another device: take the new text, except in fields being edited here.
  if (profile !== shown) {
    setShown(profile);
    if (name === shown.name) setName(profile.name);
    if (phone === shown.phone) setPhone(profile.phone);
    if (about === shown.about) setAbout(profile.about);
  }
  const isChanged = name !== profile.name || phone !== profile.phone || about !== profile.about;

  const save = async (changes: Partial<Profile>) => {
    setSaving(true);
    try {
      const res = await apiFetch<{ profile: Profile }>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify(changes),
      });
      onChange(res.profile);
      onNotify(isAr ? 'حُفظ الملف الشخصي' : 'Profile saved');
    } catch {
      onNotify(
        isAr ? 'تعذّر الحفظ. تحقق من الاتصال ثم أعد المحاولة.' : 'Could not save. Check your connection and try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  const pickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    let photo: string;
    try {
      photo = await makeProfilePhoto(file);
    } catch {
      onNotify(isAr ? 'تعذّر فتح هذه الصورة. جرّب صورة أخرى.' : 'Could not open this image. Try another one.');
      return;
    }
    await save({ photo });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <h1 className="font-title text-2xl font-semibold text-ink">{isAr ? 'الملف الشخصي' : 'Profile'}</h1>

      <section className={`${CARD} flex flex-wrap items-center gap-5`}>
        <Avatar profile={profile} size={88} />
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <p dir="auto" className="truncate text-lg font-semibold text-ink">
              {profile.name || (isAr ? 'أضف اسمك' : 'Add your name')}
            </p>
            {profile.email && (
              <p className="truncate text-sm text-ink-muted">
                <bdi>{profile.email}</bdi>
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => fileRef.current?.click()}
              className="btn-soft flex items-center gap-2 px-3.5 py-2 text-xs font-medium"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              {profile.photo ? (isAr ? 'تغيير الصورة' : 'Change photo') : isAr ? 'إضافة صورة' : 'Add photo'}
            </button>
            {profile.photo && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void save({ photo: null })}
                className="btn-secondary flex items-center gap-2 px-3.5 py-2 text-xs font-medium"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {isAr ? 'إزالة' : 'Remove'}
              </button>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            onChange={(e) => void pickPhoto(e)}
            aria-label={isAr ? 'صورة الملف الشخصي' : 'Profile photo'}
            className="hidden"
          />
        </div>
      </section>

      <form
        className={`${CARD} space-y-4`}
        onSubmit={(e) => {
          e.preventDefault();
          void save({ name, phone, about });
        }}
      >
        <Field label={isAr ? 'الاسم' : 'Name'}>
          <input
            dir="auto"
            value={name}
            maxLength={80}
            autoComplete="name"
            onChange={(e) => setName(e.target.value)}
            className={FIELD}
          />
        </Field>
        <Field label={isAr ? 'رقم الهاتف' : 'Phone'}>
          <input
            type="tel"
            dir="ltr"
            value={phone}
            maxLength={30}
            autoComplete="tel"
            onChange={(e) => setPhone(e.target.value)}
            className={`${FIELD} ${isAr ? 'text-right' : ''}`}
          />
        </Field>
        <Field label={isAr ? 'نبذة عنك' : 'About you'}>
          <textarea
            dir="auto"
            rows={3}
            value={about}
            maxLength={300}
            onChange={(e) => setAbout(e.target.value)}
            className={`${FIELD} resize-none`}
          />
        </Field>
        <button
          type="submit"
          disabled={saving || !isChanged}
          className="btn-primary px-5 py-2.5 text-sm font-medium disabled:opacity-50"
        >
          {isAr ? 'حفظ' : 'Save'}
        </button>
      </form>

      {hasAccount && (
        <>
          <PasswordForm lang={lang} onNotify={onNotify} />
          <button
            type="button"
            onClick={onLogOut}
            className="btn-secondary flex items-center gap-2 px-4 py-2.5 text-sm font-medium"
          >
            <LogOut className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
            {isAr ? 'تسجيل الخروج' : 'Log out'}
          </button>
        </>
      )}
    </div>
  );
};

const PasswordForm: React.FC<Pick<ProfileViewProps, 'lang' | 'onNotify'>> = ({ lang, onNotify }) => {
  const isAr = lang === 'ar';
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeated, setRepeated] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Nothing typed can be seen, so a typing mistake would lock the person out.
    if (next !== repeated) {
      setError(isAr ? 'كلمتا المرور الجديدتان غير متطابقتين.' : 'The new passwords do not match.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await apiFetch('/api/auth/password', { method: 'POST', body: JSON.stringify({ current, next }) });
      setCurrent('');
      setNext('');
      setRepeated('');
      onNotify(isAr ? 'تغيّرت كلمة المرور، وسُجّل الخروج من الأجهزة الأخرى' : 'Password changed. Other devices are logged out.');
    } catch (err) {
      const message = (err as Error).message;
      setError(
        message === 'INVALID_LOGIN'
          ? isAr
            ? 'كلمة المرور الحالية غير صحيحة.'
            : 'The current password is wrong.'
          : translateLoginError(message, lang)
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className={`${CARD} space-y-4`}>
      <h2 className="font-title text-base font-semibold text-ink">{isAr ? 'تغيير كلمة المرور' : 'Change password'}</h2>
      <Field label={isAr ? 'كلمة المرور الحالية' : 'Current password'}>
        <PrivatePasswordInput
          lang={lang}
          required
          autoComplete="current-password"
          value={current}
          onChange={setCurrent}
          className={FIELD}
        />
      </Field>
      <Field label={isAr ? 'كلمة المرور الجديدة (8 أحرف على الأقل)' : 'New password (at least 8 characters)'}>
        <PrivatePasswordInput
          lang={lang}
          required
          minLength={8}
          autoComplete="new-password"
          value={next}
          onChange={setNext}
          className={FIELD}
        />
      </Field>
      <Field label={isAr ? 'أعد كتابة كلمة المرور الجديدة' : 'New password again'}>
        <PrivatePasswordInput
          lang={lang}
          required
          autoComplete="new-password"
          value={repeated}
          onChange={setRepeated}
          className={FIELD}
        />
      </Field>
      {error && (
        <p role="alert" className="text-xs text-coral">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={saving || !current || !next || !repeated}
        className="btn-secondary px-5 py-2.5 text-sm font-medium disabled:opacity-50"
      >
        {isAr ? 'تغيير' : 'Change'}
      </button>
    </form>
  );
};
