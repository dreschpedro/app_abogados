import { TZ } from '@/lib/format';

// Argentina no tiene horario de verano: UTC-3 fijo. Sin librerías de fechas.
const ART_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const INPUT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** Interpreta el valor de un input datetime-local como hora de Argentina y devuelve ISO UTC (null si es inválido). */
export function parseArtInput(value: string): string | null {
  if (!INPUT_RE.test(value)) return null;
  const d = new Date(`${value}:00-03:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

const partsFormat = new Intl.DateTimeFormat('es-AR', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** ISO UTC -> valor para un input datetime-local ("YYYY-MM-DDTHH:mm") en hora de Argentina. */
export function toArtInput(iso: string): string {
  const p: Record<string, string> = {};
  for (const part of partsFormat.formatToParts(new Date(iso))) p[part.type] = part.value;
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** Número de día (desde 1970) según el calendario de Argentina. */
export function artDayNumber(isoOrDate: string | Date): number {
  const ms = typeof isoOrDate === 'string' ? Date.parse(isoOrDate) : isoOrDate.getTime();
  return Math.floor((ms - ART_OFFSET_MS) / DAY_MS);
}

const dayFormat = new Intl.DateTimeFormat('es-AR', {
  timeZone: TZ,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

/** "miércoles, 3 de enero" en hora de Argentina. */
export function formatDayLong(iso: string): string {
  return dayFormat.format(new Date(iso));
}

const timeFormat = new Intl.DateTimeFormat('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export function formatTime(iso: string): string {
  return timeFormat.format(new Date(iso));
}
