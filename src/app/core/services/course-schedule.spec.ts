import { vi } from 'vitest';

import {
  MEETING_ROOM_MAX_LENGTH,
  SCHEDULE_WARNING_MESSAGE,
  TIME_RANGE_MESSAGE,
  WEEKDAY_OPTIONS,
  formatCourseSchedule,
  isTimeRangeValid,
  toApiTime,
  toTimeInputValue,
} from './course-schedule';

describe('formatCourseSchedule', () => {
  describe('weekday translation', () => {
    it.each([
      ['MONDAY', 'Lunes'],
      ['TUESDAY', 'Martes'],
      ['WEDNESDAY', 'Miércoles'],
      ['THURSDAY', 'Jueves'],
      ['FRIDAY', 'Viernes'],
      ['SATURDAY', 'Sábado'],
      ['SUNDAY', 'Domingo'],
    ])('translates %s to %s', (dayOfWeek, expected) => {
      const result = formatCourseSchedule(dayOfWeek, '10:00:00');

      expect(result.label).toBe(`${expected}, 10:00 A.M.`);
    });
  });

  describe('12-hour time formatting', () => {
    it.each([
      ['20:00:00', '8:00 P.M.'],
      ['09:05:00', '9:05 A.M.'],
      ['00:00:00', '12:00 A.M.'],
      ['12:00:00', '12:00 P.M.'],
      ['12:30:00', '12:30 P.M.'],
      ['23:59:00', '11:59 P.M.'],
      ['01:00', '1:00 A.M.'],
      ['18:30:45', '6:30 P.M.'],
    ])('formats %s as %s', (timeStart, expected) => {
      const result = formatCourseSchedule('TUESDAY', timeStart);

      expect(result.label).toBe(`Martes, ${expected}`);
    });

    it('does not use Date, so the output cannot depend on the timezone', () => {
      vi.stubGlobal(
        'Date',
        class {
          constructor() {
            throw new Error('Date must not be used to format a schedule');
          }
        },
      );

      try {
        expect(formatCourseSchedule('TUESDAY', '20:00:00').label).toBe('Martes, 8:00 P.M.');
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });

  describe('states', () => {
    it('is complete when the weekday and the time are present', () => {
      expect(formatCourseSchedule('TUESDAY', '20:00:00')).toMatchObject({
        label: 'Martes, 8:00 P.M.',
        state: 'complete',
      });
    });

    it('is partial with only the weekday, and has no comma', () => {
      expect(formatCourseSchedule('MONDAY', null)).toMatchObject({
        label: 'Lunes',
        state: 'partial',
      });
    });

    it('is partial with only the time, and has no comma', () => {
      expect(formatCourseSchedule(null, '18:30:00')).toMatchObject({
        label: '6:30 P.M.',
        state: 'partial',
      });
    });

    it.each([
      [null, null],
      [undefined, undefined],
      ['', ''],
      [null, undefined],
    ])('is missing with an empty label for (%j, %j)', (dayOfWeek, timeStart) => {
      expect(formatCourseSchedule(dayOfWeek, timeStart)).toMatchObject({
        label: '',
        state: 'missing',
      });
    });
  });

  describe('values that cannot be interpreted count as missing', () => {
    it.each(['FUNDAY', 'monday', 'Monday', ' MONDAY', 'MON', '1'])(
      'ignores the weekday %j',
      (dayOfWeek) => {
        expect(formatCourseSchedule(dayOfWeek, '10:00:00')).toMatchObject({
          label: '10:00 A.M.',
          state: 'partial',
        });
      },
    );

    it.each(['25:00:00', '24:00:00', '10:61:00', '10:00:61', 'abc', '8:00', '10', '10:00:00Z', ''])(
      'ignores the time %j',
      (timeStart) => {
        expect(formatCourseSchedule('FRIDAY', timeStart)).toMatchObject({
          label: 'Viernes',
          state: 'partial',
        });
      },
    );

    it('ignores a time that is not a string', () => {
      const notAString = [20, 0] as unknown as string;

      expect(formatCourseSchedule('FRIDAY', notAString)).toMatchObject({
        label: 'Viernes',
        state: 'partial',
      });
    });

    it('is missing when both values are uninterpretable', () => {
      expect(formatCourseSchedule('FUNDAY', '25:61:00')).toMatchObject({
        label: '',
        state: 'missing',
      });
    });
  });

  describe('sortKey', () => {
    it('orders by weekday, then time, with incomplete schedules last', () => {
      const entries: [string, string | null, string | null][] = [
        ['neither', null, null],
        ['time only, late', null, '20:00:00'],
        ['time only, early', null, '06:00:00'],
        ['Sunday, 11:59 P.M.', 'SUNDAY', '23:59:00'],
        ['Tuesday, 8:00 A.M.', 'TUESDAY', '08:00:00'],
        ['Monday, no time', 'MONDAY', null],
        ['Monday, 8:00 P.M.', 'MONDAY', '20:00:00'],
        ['Monday, 6:00 P.M.', 'MONDAY', '18:00:00'],
      ];

      const ordered = [...entries]
        .sort(
          (a, b) =>
            formatCourseSchedule(a[1], a[2]).sortKey - formatCourseSchedule(b[1], b[2]).sortKey,
        )
        .map(([name]) => name);

      expect(ordered).toEqual([
        'Monday, 6:00 P.M.',
        'Monday, 8:00 P.M.',
        'Monday, no time',
        'Tuesday, 8:00 A.M.',
        'Sunday, 11:59 P.M.',
        'time only, early',
        'time only, late',
        'neither',
      ]);
    });

    it('gives the same key to equal schedules', () => {
      expect(formatCourseSchedule('TUESDAY', '20:00:00').sortKey).toBe(
        formatCourseSchedule('TUESDAY', '20:00:00').sortKey,
      );
    });
  });

  it('exposes the warning tooltip text', () => {
    expect(SCHEDULE_WARNING_MESSAGE).toBe('Actualiza el curso con su día y hora');
  });
});

describe('WEEKDAY_OPTIONS', () => {
  it('lists the seven weekdays, Monday first, with the API value and the Spanish label', () => {
    expect(WEEKDAY_OPTIONS).toEqual([
      { value: 'MONDAY', label: 'Lunes' },
      { value: 'TUESDAY', label: 'Martes' },
      { value: 'WEDNESDAY', label: 'Miércoles' },
      { value: 'THURSDAY', label: 'Jueves' },
      { value: 'FRIDAY', label: 'Viernes' },
      { value: 'SATURDAY', label: 'Sábado' },
      { value: 'SUNDAY', label: 'Domingo' },
    ]);
  });
});

describe('toTimeInputValue', () => {
  it.each([
    ['20:00:00', '20:00'],
    ['09:05', '09:05'],
    ['00:00:00', '00:00'],
    ['18:30:45', '18:30'],
  ])('converts the API time %s to the input value %s', (apiTime, expected) => {
    expect(toTimeInputValue(apiTime)).toBe(expected);
  });

  it.each([null, undefined, '', '25:00:00', '10:61:00', '10:00:61', 'abc'])(
    'returns an empty string for %s',
    (apiTime) => {
      expect(toTimeInputValue(apiTime)).toBe('');
    },
  );
});

describe('toApiTime', () => {
  it.each([
    ['20:00', '20:00:00'],
    ['00:00', '00:00:00'],
    ['09:05', '09:05:00'],
  ])('converts the input value %s to the API time %s', (inputTime, expected) => {
    expect(toApiTime(inputTime)).toBe(expected);
  });

  it.each(['', '25:00', 'abc'])('returns null for %j', (inputTime) => {
    expect(toApiTime(inputTime)).toBeNull();
  });
});

describe('isTimeRangeValid', () => {
  it.each([
    ['09:00', '10:00', true],
    ['09:00', '09:00', true],
    ['10:00', '09:00', false],
    ['09:00', '', true],
    ['', '09:00', true],
    ['', '', true],
    ['abc', '09:00', true],
    ['10:00', 'abc', true],
  ])('start %j and end %j gives %s', (start, end, expected) => {
    expect(isTimeRangeValid(start, end)).toBe(expected);
  });

  it('does not use Date, so the result cannot depend on the timezone', () => {
    vi.stubGlobal(
      'Date',
      class {
        constructor() {
          throw new Error('Date must not be used');
        }
      },
    );
    try {
      expect(toTimeInputValue('20:00:00')).toBe('20:00');
      expect(toApiTime('20:00')).toBe('20:00:00');
      expect(isTimeRangeValid('10:00', '09:00')).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('course schedule form constants', () => {
  it('limits the meeting room to 200 characters', () => {
    expect(MEETING_ROOM_MAX_LENGTH).toBe(200);
  });

  it('words the time range error', () => {
    expect(TIME_RANGE_MESSAGE).toBe('La hora de inicio no puede ser posterior a la hora de fin.');
  });
});
