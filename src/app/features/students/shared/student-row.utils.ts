import { ProfileDto, UserDto } from '@core/models/auth.model';

export const STUDENT_FALLBACK = '—';

export interface StudentRow {
  id: number;
  name: string;
  parentLastName: string;
  motherLastName: string;
  /** Not shown in the table; still used by the delete confirmation summary. */
  email: string;
  /** Level title, or an empty string when the student has no assigned level. */
  levelTitle: string;
  phone: string;
  church: string;
  raw: UserDto;
}

type NameParts = Pick<ProfileDto, 'name' | 'parentLastName' | 'motherLastName'>;

/** Builds the row shown by the student list and summarized by the delete confirmation. */
export function toStudentRow(user: UserDto): StudentRow {
  const profile = user.profile ?? {};
  return {
    id: user.id,
    name: fallback(profile.name),
    parentLastName: fallback(profile.parentLastName),
    motherLastName: fallback(profile.motherLastName),
    email: fallback(profile.email),
    levelTitle: user.level?.title?.trim() ?? '',
    phone: fallback(profile.phone),
    church: fallback(profile.church),
    raw: user,
  };
}

/** Uppercase first letters of the name and the parent last name; blank parts are skipped. */
export function studentInitials(profile: NameParts | null | undefined): string {
  return [profile?.name, profile?.parentLastName]
    .map((part) => (part ?? '').trim())
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toLocaleUpperCase('es'))
    .join('');
}

/** Name, parent last name and mother last name joined by single spaces; blank parts are skipped. */
export function studentFullName(profile: NameParts | null | undefined): string {
  return [profile?.name, profile?.parentLastName, profile?.motherLastName]
    .map((part) => (part ?? '').trim())
    .filter((part) => part.length > 0)
    .join(' ');
}

function fallback(value: string | null | undefined): string {
  if (value === null || value === undefined) return STUDENT_FALLBACK;
  return value.trim().length === 0 ? STUDENT_FALLBACK : value;
}
