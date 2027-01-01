import type { ResolvedOccurrence } from '../types';

/** Geometry of the sun's path, in SVG units. */
export const ARC = { width: 360, height: 184, cx: 180, cy: 158, rx: 158, ry: 134 } as const;

const DAY_MINUTES = 24 * 60;
const DEFAULT_START = 6 * 60;
const DEFAULT_END = 22 * 60;

export interface ArcWindow {
  start: number;
  end: number;
}

/** Normally 06:00–22:00, widened so that no event (and never the current time) falls off the arc. */
export function arcWindow(occurrences: ResolvedOccurrence[], nowMinutes: number | null): ArcWindow {
  const now = nowMinutes === null ? [] : [nowMinutes];
  const starts = occurrences.flatMap((o) => (o.startMinutes === null ? [] : [o.startMinutes]));
  const ends = occurrences.flatMap((o) => (o.endMinutes === null ? [] : [o.endMinutes]));
  const earliest = Math.min(DEFAULT_START, ...starts, ...now);
  const latest = Math.max(DEFAULT_END, ...ends, ...now);
  return {
    start: Math.floor(earliest / 60) * 60,
    end: Math.min(DAY_MINUTES, Math.ceil(latest / 60) * 60),
  };
}

export function toFraction(minutes: number, { start, end }: ArcWindow): number {
  return Math.max(0, Math.min(1, (minutes - start) / (end - start)));
}

/** Morning sits where reading starts: left in English, right in Arabic. */
export function arcPoint(fraction: number, rtl: boolean): { x: number; y: number } {
  const angle = Math.PI * (rtl ? fraction : 1 - fraction);
  return { x: ARC.cx + ARC.rx * Math.cos(angle), y: ARC.cy - ARC.ry * Math.sin(angle) };
}

export function arcPath(from: number, to: number, rtl: boolean): string {
  const a = arcPoint(from, rtl);
  const b = arcPoint(to, rtl);
  const sweep = rtl ? 0 : 1;
  return `M${a.x.toFixed(2)} ${a.y.toFixed(2)}A${ARC.rx} ${ARC.ry} 0 0 ${sweep} ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

/** Inverse of arcPoint for any pointer position, snapped to 15 minutes. */
export function pointToMinutes(x: number, y: number, range: ArcWindow, rtl: boolean): number {
  const dx = (x - ARC.cx) / ARC.rx;
  const dy = Math.max(0, (ARC.cy - y) / ARC.ry);
  const turn = Math.atan2(dy, dx) / Math.PI;
  const minutes = range.start + (rtl ? turn : 1 - turn) * (range.end - range.start);
  return Math.max(range.start, Math.min(range.end - 15, Math.round(minutes / 15) * 15));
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
