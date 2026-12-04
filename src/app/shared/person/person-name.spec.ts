import { personFullName, personInitials } from './person-name';

describe('personInitials', () => {
  it.each([
    { name: 'Marcos', parentLastName: 'Reyes', expected: 'MR' },
    { name: 'luis', parentLastName: 'pérez', expected: 'LP' },
    { name: 'Ana', parentLastName: '  ', expected: 'A' },
    { name: '', parentLastName: 'Reyes', expected: 'R' },
    { name: ' ', parentLastName: undefined, expected: '' },
    { name: '  ángel ', parentLastName: ' ñoño', expected: 'ÁÑ' },
  ])('$name / $parentLastName → "$expected"', ({ name, parentLastName, expected }) => {
    expect(personInitials({ name, parentLastName })).toBe(expected);
  });

  it('ignores the mother last name', () => {
    expect(personInitials({ name: 'Marcos', motherLastName: 'Torres' })).toBe('M');
  });

  it('returns an empty string without profile', () => {
    expect(personInitials(undefined)).toBe('');
    expect(personInitials(null)).toBe('');
  });
});

describe('personFullName', () => {
  it('joins the three names', () => {
    expect(
      personFullName({ name: 'Marcos', parentLastName: 'Reyes', motherLastName: 'Torres' })
    ).toBe('Marcos Reyes Torres');
  });

  it('skips blank parts and trims each one', () => {
    expect(
      personFullName({ name: ' Ana ', parentLastName: '  ', motherLastName: 'López' })
    ).toBe('Ana López');
  });

  it('returns an empty string when every part is blank or there is no profile', () => {
    expect(personFullName({ name: '', parentLastName: ' ' })).toBe('');
    expect(personFullName(null)).toBe('');
    expect(personFullName(undefined)).toBe('');
  });
});
