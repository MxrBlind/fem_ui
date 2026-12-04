import { UserDto } from '@core/models/auth.model';

import {
  STUDENT_FALLBACK,
  studentFullName,
  studentInitials,
  toStudentRow,
} from './student-row.utils';

function makeUser(overrides: Partial<UserDto> = {}): UserDto {
  return {
    id: 7,
    username: 'marcos',
    profile: {
      name: 'Marcos',
      parentLastName: 'Reyes',
      motherLastName: 'Torres',
      email: 'marcos@mail.com',
      phone: '5551234',
      church: 'Iglesia Emmanuel',
    },
    level: { id: 1, title: 'Básico' },
    ...overrides,
  };
}

describe('toStudentRow', () => {
  it('maps every field of a complete user', () => {
    const user = makeUser();
    expect(toStudentRow(user)).toEqual({
      id: 7,
      name: 'Marcos',
      parentLastName: 'Reyes',
      motherLastName: 'Torres',
      email: 'marcos@mail.com',
      levelTitle: 'Básico',
      phone: '5551234',
      church: 'Iglesia Emmanuel',
      raw: user,
    });
  });

  it('uses the fallback for missing or blank profile values and an empty level title', () => {
    const row = toStudentRow(
      makeUser({ profile: { name: '   ', church: undefined }, level: null })
    );
    expect(row.name).toBe(STUDENT_FALLBACK);
    expect(row.parentLastName).toBe(STUDENT_FALLBACK);
    expect(row.motherLastName).toBe(STUDENT_FALLBACK);
    expect(row.email).toBe(STUDENT_FALLBACK);
    expect(row.phone).toBe(STUDENT_FALLBACK);
    expect(row.church).toBe(STUDENT_FALLBACK);
    expect(row.levelTitle).toBe('');
  });

  it('handles a user without profile', () => {
    const row = toStudentRow(makeUser({ profile: undefined }));
    expect(row.name).toBe(STUDENT_FALLBACK);
  });
});

describe('studentInitials', () => {
  it.each([
    { name: 'Marcos', parentLastName: 'Reyes', expected: 'MR' },
    { name: 'luis', parentLastName: 'pérez', expected: 'LP' },
    { name: 'Ana', parentLastName: '  ', expected: 'A' },
    { name: '', parentLastName: 'Reyes', expected: 'R' },
    { name: ' ', parentLastName: undefined, expected: '' },
    { name: '  ángel ', parentLastName: ' ñoño', expected: 'ÁÑ' },
  ])('$name / $parentLastName → "$expected"', ({ name, parentLastName, expected }) => {
    expect(studentInitials({ name, parentLastName })).toBe(expected);
  });

  it('returns an empty string without profile', () => {
    expect(studentInitials(undefined)).toBe('');
    expect(studentInitials(null)).toBe('');
  });
});

describe('studentFullName', () => {
  it('joins the three names', () => {
    expect(
      studentFullName({ name: 'Marcos', parentLastName: 'Reyes', motherLastName: 'Torres' })
    ).toBe('Marcos Reyes Torres');
  });

  it('skips blank parts and trims each one', () => {
    expect(
      studentFullName({ name: ' Ana ', parentLastName: '  ', motherLastName: 'López' })
    ).toBe('Ana López');
  });

  it('returns an empty string when every part is blank or there is no profile', () => {
    expect(studentFullName({ name: '', parentLastName: ' ' })).toBe('');
    expect(studentFullName(null)).toBe('');
  });
});
