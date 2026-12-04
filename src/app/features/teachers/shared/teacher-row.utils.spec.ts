import { UserDto } from '@core/models/auth.model';

import { TEACHER_FALLBACK, toTeacherRow } from './teacher-row.utils';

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
    ...overrides,
  };
}

describe('toTeacherRow', () => {
  it('maps every field of a complete user', () => {
    const user = makeUser();
    expect(toTeacherRow(user)).toEqual({
      id: 7,
      name: 'Marcos',
      parentLastName: 'Reyes',
      motherLastName: 'Torres',
      email: 'marcos@mail.com',
      phone: '5551234',
      church: 'Iglesia Emmanuel',
      raw: user,
    });
  });

  it('uses the fallback for null, undefined, empty and blank profile values', () => {
    const row = toTeacherRow(
      makeUser({
        profile: {
          name: null as unknown as string,
          parentLastName: undefined,
          motherLastName: '   ',
          email: '',
          phone: 'ok',
          church: undefined,
        },
      })
    );
    expect(row.name).toBe(TEACHER_FALLBACK);
    expect(row.parentLastName).toBe(TEACHER_FALLBACK);
    expect(row.motherLastName).toBe(TEACHER_FALLBACK);
    expect(row.email).toBe(TEACHER_FALLBACK);
    expect(row.phone).toBe('ok');
    expect(row.church).toBe(TEACHER_FALLBACK);
  });

  it('uses the fallback for every profile field of a user without profile', () => {
    const row = toTeacherRow(makeUser({ profile: undefined }));
    expect(row).toMatchObject({
      id: 7,
      name: TEACHER_FALLBACK,
      parentLastName: TEACHER_FALLBACK,
      motherLastName: TEACHER_FALLBACK,
      email: TEACHER_FALLBACK,
      phone: TEACHER_FALLBACK,
      church: TEACHER_FALLBACK,
    });
  });
});
