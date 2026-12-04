import { ProfileDto } from '@core/models/auth.model';

type NameParts = Pick<ProfileDto, 'name' | 'parentLastName' | 'motherLastName'>;

/** Uppercase first letters of the name and the parent last name; blank parts are skipped. */
export function personInitials(profile: NameParts | null | undefined): string {
  return [profile?.name, profile?.parentLastName]
    .map((part) => (part ?? '').trim())
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toLocaleUpperCase('es'))
    .join('');
}

/** Name, parent last name and mother last name joined by single spaces; blank parts are skipped. */
export function personFullName(profile: NameParts | null | undefined): string {
  return [profile?.name, profile?.parentLastName, profile?.motherLastName]
    .map((part) => (part ?? '').trim())
    .filter((part) => part.length > 0)
    .join(' ');
}
