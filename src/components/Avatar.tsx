import React from 'react';
import type { Profile } from '../types';

/** The profile photo, or the first letter of the name or email. */
export const Avatar: React.FC<{ profile: Profile; size: number }> = ({ profile, size }) => {
  const style = { width: size, height: size };
  if (profile.photo) {
    return <img src={profile.photo} alt="" style={style} className="shrink-0 rounded-full object-cover" />;
  }
  return (
    <span
      aria-hidden="true"
      style={{ ...style, fontSize: size * 0.42 }}
      className="flex shrink-0 items-center justify-center rounded-full bg-sage-soft font-semibold text-sage uppercase"
    >
      {Array.from(profile.name || profile.email || '؟')[0]}
    </span>
  );
};
