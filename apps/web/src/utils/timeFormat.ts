import { MINUTES_PER_DAY } from '@trycycle/shared';

/**
 * Formats a minute of day [0..1440] in either 24-hour (HH:MM, military time)
 * or 12-hour (h:mm AM/PM) form.
 */
export function formatClockMinute(minute: number, use24Hour: boolean): string {
  const clamped = Math.max(0, Math.min(MINUTES_PER_DAY, Math.round(minute)));
  if (use24Hour) {
    if (clamped === MINUTES_PER_DAY) return '24:00';
    return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
  }
  const normalized = clamped % MINUTES_PER_DAY;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${h12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

/**
 * Formats a fractional hour [0..24) (e.g., SunCalc sunrise/sunset) in either 24-hour or 12-hour form.
 */
export function formatFractionalHour(hour: number, use24Hour: boolean): string {
  const safeHour = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 0;
  const totalMinutes = Math.round(safeHour * 60) % MINUTES_PER_DAY;
  return formatClockMinute(totalMinutes, use24Hour);
}
