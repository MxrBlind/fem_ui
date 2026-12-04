import { UserDto } from '@core/models/auth.model';

// The name helpers are shared with the teacher pages; the student names stay for existing imports.
export {
  personFullName as studentFullName,
  personInitials as studentInitials,
} from '@shared/person/person-name';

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

function fallback(value: string | null | undefined): string {
  if (value === null || value === undefined) return STUDENT_FALLBACK;
  return value.trim().length === 0 ? STUDENT_FALLBACK : value;
}
