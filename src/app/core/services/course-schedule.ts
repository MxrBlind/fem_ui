import { CourseScheduleView, DayOfWeek } from '@features/enrollments/models/enrollment.model';

export const SCHEDULE_WARNING_MESSAGE = 'Actualiza el curso con su día y hora';

export const TIME_RANGE_MESSAGE = 'La hora de inicio no puede ser posterior a la hora de fin.';
export const MEETING_ROOM_MAX_LENGTH = 200;

const WEEKDAY_LABELS: Record<DayOfWeek, string> = {
  MONDAY: 'Lunes',
  TUESDAY: 'Martes',
  WEDNESDAY: 'Miércoles',
  THURSDAY: 'Jueves',
  FRIDAY: 'Viernes',
  SATURDAY: 'Sábado',
  SUNDAY: 'Domingo',
};

/** Monday first, as in the weekly order the table is sorted by. */
const WEEKDAY_ORDER: readonly DayOfWeek[] = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
];

/** Options of the weekday dropdown: the API value to send and the Spanish label to show. */
export const WEEKDAY_OPTIONS: readonly { value: DayOfWeek; label: string }[] = WEEKDAY_ORDER.map(
  (value) => ({ value, label: WEEKDAY_LABELS[value] }),
);

const MINUTES_PER_DAY = 24 * 60;
/** One slot per minute of the day plus one for "no time", so a missing time sorts last. */
const MINUTES_SLOTS = MINUTES_PER_DAY + 1;
const MISSING_TIME_MINUTES = MINUTES_PER_DAY;
const MISSING_WEEKDAY_INDEX = WEEKDAY_ORDER.length;

const TIME_PATTERN = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;

function parseWeekday(value: unknown): DayOfWeek | null {
  if (typeof value !== 'string' || !Object.hasOwn(WEEKDAY_LABELS, value)) return null;
  return value as DayOfWeek;
}

/** Returns minutes since midnight for `HH:mm` or `HH:mm:ss`, or `null` when it is not a valid time. */
function parseMinutes(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = TIME_PATTERN.exec(value);
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = match[3] === undefined ? 0 : Number(match[3]);
  if (hours > 23 || minutes > 59 || seconds > 59) return null;

  return hours * 60 + minutes;
}

function formatTwentyFourHour(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/** Converts an API time (`HH:mm:ss`) into the value of a time input (`HH:mm`); invalid or missing gives `''`. */
export function toTimeInputValue(apiTime: string | null | undefined): string {
  const minutes = parseMinutes(apiTime);
  return minutes === null ? '' : formatTwentyFourHour(minutes);
}

/** Converts the value of a time input (`HH:mm`) into an API time (`HH:mm:ss`); empty or invalid gives `null`. */
export function toApiTime(inputTime: string): string | null {
  const minutes = parseMinutes(inputTime);
  return minutes === null ? null : `${formatTwentyFourHour(minutes)}:00`;
}

/** False only when both times are valid and the start is later than the end (equal times are valid). */
export function isTimeRangeValid(start: string, end: string): boolean {
  const startMinutes = parseMinutes(start);
  const endMinutes = parseMinutes(end);
  if (startMinutes === null || endMinutes === null) return true;
  return startMinutes <= endMinutes;
}

function formatTime(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const hour12 = hours % 12 || 12;
  const suffix = hours < 12 ? 'A.M.' : 'P.M.';
  return `${hour12}:${String(minutes).padStart(2, '0')} ${suffix}`;
}

/**
 * Builds the display model of a course schedule from the API values.
 *
 * Parses and formats by hand on purpose: `timeStart` is a bare local time, so building a `Date`
 * would shift it by the browser timezone, and `toLocaleTimeString` prints `a. m.` / `p. m.`
 * differently across browsers. A value that cannot be interpreted counts as missing.
 */
export function formatCourseSchedule(
  dayOfWeek: string | null | undefined,
  timeStart: string | null | undefined,
): CourseScheduleView {
  const weekday = parseWeekday(dayOfWeek);
  const minutes = parseMinutes(timeStart);

  const parts: string[] = [];
  if (weekday !== null) parts.push(WEEKDAY_LABELS[weekday]);
  if (minutes !== null) parts.push(formatTime(minutes));

  const weekdayIndex = weekday === null ? MISSING_WEEKDAY_INDEX : WEEKDAY_ORDER.indexOf(weekday);

  return {
    label: parts.join(', '),
    state: parts.length === 2 ? 'complete' : parts.length === 1 ? 'partial' : 'missing',
    sortKey: weekdayIndex * MINUTES_SLOTS + (minutes ?? MISSING_TIME_MINUTES),
  };
}
