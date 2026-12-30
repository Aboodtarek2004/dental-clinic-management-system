import { apiBaseUrl } from '../../environments/data-source';

export function dateKey(date = new Date()): string {
  const year = date.getFullYear();
  const sign = year < 0 ? '-' : year > 9999 ? '+' : '';
  const isoYear = sign + String(Math.abs(year)).padStart(sign ? 6 : 4, '0');
  return [isoYear, pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}
export function localDay(key: string): Date {
  return new Date(key + 'T12:00:00');
}
export function shiftDay(key: string, offset: number): string {
  const date = localDay(key);
  date.setDate(date.getDate() + offset);
  return dateKey(date);
}
export function startOfWeek(key: string): string {
  return shiftDay(key, -localDay(key).getDay());
}
export function monthStart(key: string): string {
  return key.slice(0, -2) + '01';
}
export function shiftMonth(key: string, offset: number): string {
  const date = localDay(monthStart(key));
  date.setMonth(date.getMonth() + offset);
  return dateKey(date);
}
export function timestampDate(stamp: string): string {
  return stamp.length === 10 ? stamp : dateKey(new Date(stamp));
}
export function pad(value: number): string {
  return String(value).padStart(2, '0');
}
export function minutesAt(time: string): number {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}
export function clockAt(minutes: number): string {
  return pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60);
}
export type DayPeriod = 'AM' | 'PM';

// Convert local clock fields directly. Booking values are not UTC timestamps.
export function clockParts(value: string) {
  // Accept precise server times and preformatted search results, but show only hours and minutes.
  const match = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?(?:\s?([AP]M))?$/i.exec(value);
  if (!match) return null;
  const hour = Number(match[1]);
  let period: DayPeriod = hour < 12 ? 'AM' : 'PM';
  if (match[3]) {
    if (hour < 1 || hour > 12) return null;
    period = match[3].toUpperCase() === 'AM' ? 'AM' : 'PM';
  }
  return { hour: hour % 12 || 12, minute: Number(match[2]), period };
}

export function formatClock(value: string): string {
  const parts = clockParts(value);
  if (!parts) return '—';
  return pad(parts.hour) + ':' + pad(parts.minute) + ' ' + parts.period;
}

export function bookingTime(hour: number, minute: number, period: DayPeriod): string {
  return clockAt(((hour % 12) + (period === 'PM' ? 12 : 0)) * 60 + minute);
}
export function initials(name: string): string {
  const parts = name
    .trim()
    .replace(/^(?:Dr\.|د\.)\s*/i, '')
    .split(/\s+/);
  return (parts[0].charAt(0) + (parts.length > 1 ? parts.at(-1)!.charAt(0) : '')).toUpperCase();
}
export function newId(): string {
  return crypto.randomUUID();
}
export function nextId(prefix: string, values: readonly { id: string }[], minimum = 1): string {
  // Staff may see only a subset of records in API mode.
  if (apiBaseUrl !== null) return prefix + newId();
  const next =
    values.reduce(
      (max, item) => Math.max(max, Number(item.id.slice(prefix.length)) || 0),
      minimum - 1,
    ) + 1;
  return prefix + String(next).padStart(4, '0');
}
