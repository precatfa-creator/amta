import type { ResolvedOccurrence } from '../types';

/** Geometry of the sun's path, in SVG units. */
export const ARC = { width: 360, height: 184, cx: 180, cy: 158, rx: 158, ry: 134 } as const;

/** The arc always covers the whole day, midnight to midnight. */
export const DAY_MINUTES = 24 * 60;
/** Latest time that can be picked on the arc, which moves in 15-minute steps. */
export const LAST_PICKABLE = DAY_MINUTES - 15;

export function toFraction(minutes: number): number {
  return Math.max(0, Math.min(1, minutes / DAY_MINUTES));
}

/** Midnight starts on the left and time runs to the right, in Arabic too. */
export function arcPoint(fraction: number): { x: number; y: number } {
  const angle = Math.PI * (1 - fraction);
  return { x: ARC.cx + ARC.rx * Math.cos(angle), y: ARC.cy - ARC.ry * Math.sin(angle) };
}

export function arcPath(from: number, to: number): string {
  const a = arcPoint(from);
  const b = arcPoint(to);
  return `M${a.x.toFixed(2)} ${a.y.toFixed(2)}A${ARC.rx} ${ARC.ry} 0 0 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

/** Inverse of arcPoint for any pointer position, snapped to 15 minutes. */
export function pointToMinutes(x: number, y: number): number {
  const dx = (x - ARC.cx) / ARC.rx;
  const dy = Math.max(0, (ARC.cy - y) / ARC.ry);
  const turn = Math.atan2(dy, dx) / Math.PI;
  const minutes = (1 - turn) * DAY_MINUTES;
  return Math.min(LAST_PICKABLE, Math.round(minutes / 15) * 15);
}

export interface MomentStatus {
  busyWith: ResolvedOccurrence[];
  /** When the current state ends; null when free for the rest of the day. */
  until: number | null;
}

export function describeMoment(occurrences: ResolvedOccurrence[], minutes: number): MomentStatus {
  const active = occurrences.filter(
    (o) => o.item.status === 'scheduled' && o.startMinutes !== null && o.endMinutes !== null
  );
  const busyWith = active.filter((o) => o.startMinutes! <= minutes && minutes < o.endMinutes!);
  if (busyWith.length > 0) {
    return { busyWith, until: Math.max(...busyWith.map((o) => o.endMinutes!)) };
  }
  const nextStarts = active.map((o) => o.startMinutes!).filter((start) => start > minutes);
  return { busyWith, until: nextStarts.length > 0 ? Math.min(...nextStarts) : null };
}
