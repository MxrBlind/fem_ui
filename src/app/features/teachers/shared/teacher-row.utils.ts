import { UserDto } from '@core/models/auth.model';

export const TEACHER_FALLBACK = '—';

export interface TeacherRow {
  id: number;
  name: string;
  parentLastName: string;
  motherLastName: string;
  email: string;
  phone: string;
  church: string;
  raw: UserDto;
}

/** Builds the row shown by the teacher list and summarized by the delete confirmation. */
export function toTeacherRow(user: UserDto): TeacherRow {
  const profile = user.profile ?? {};
  return {
    id: user.id,
    name: fallback(profile.name),
    parentLastName: fallback(profile.parentLastName),
    motherLastName: fallback(profile.motherLastName),
    email: fallback(profile.email),
    phone: fallback(profile.phone),
    church: fallback(profile.church),
    raw: user,
  };
}

function fallback(value: string | null | undefined): string {
  if (value === null || value === undefined) return TEACHER_FALLBACK;
  return value.trim().length === 0 ? TEACHER_FALLBACK : value;
}
