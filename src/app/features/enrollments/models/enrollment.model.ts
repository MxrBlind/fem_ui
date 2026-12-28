import { UserDto } from '@core/models/auth.model';
import { CycleDto } from './cycle.model';

export interface CategoryDto {
  id?: number;
  title: string;
  description: string;
  code: string;
  active?: boolean;
}

export interface LevelDto {
  id?: number;
  title?: string;
  code?: string;
  active?: boolean;
}

export interface SubjectDto {
  id?: number;
  code: string;
  description: string;
  category: CategoryDto;
  level: LevelDto;
}

export interface CreateSubjectRequest {
  code: string;
  description: string;
  category: { id: number };
  level: { id: number };
}

export type DayOfWeek =
  | 'MONDAY'
  | 'TUESDAY'
  | 'WEDNESDAY'
  | 'THURSDAY'
  | 'FRIDAY'
  | 'SATURDAY'
  | 'SUNDAY';

export interface CourseDto {
  id?: number;
  subject: SubjectDto;
  teacher: UserDto;
  credits: number;
  cycle: CycleDto;
  dayOfWeek?: DayOfWeek | null;
  meetingRoom?: string | null;
  /** ISO local time, `HH:mm:ss` (for example `20:00:00`). */
  timeStart?: string | null;
  /** ISO local time, `HH:mm:ss`. Modelled but not displayed yet. */
  timeEnd?: string | null;
}

export interface EnrollmentDto {
  id?: number;
  student?: UserDto;
  course?: CourseDto;
  active?: boolean;
  scholarshipPercent?: number;
  grade?: number;
  startDate?: string;
  /** The backend stores any string up to 15 chars; only `MULTIPLE` changes how payment is shown. */
  paymentMode?: PaymentMode | string | null;
  /** `null` on legacy rows whose value was never set; treated as `false`. */
  paid?: boolean | null;
  /** Percentage (0-100) of the cost already paid. */
  paymentPercent?: number | null;
}

export interface CreateEnrollmentRequest {
  student: { id: number };
  course: { id: number };
  scholarshipPercent: number;
  /** `paid` and `paymentPercent` are never sent on create: the API defaults them to `false` and `0`. */
  paymentMode: PaymentMode;
  active: true;
}

export type PaymentMode = 'SINGLE' | 'MULTIPLE';

/** Options of every "Forma de pago" dropdown (self-enrollment, enrollment create and edit). */
export const PAYMENT_MODE_OPTIONS: ReadonlyArray<{ label: string; value: PaymentMode }> = [
  { label: 'Un pago', value: 'SINGLE' },
  { label: 'Varios pagos', value: 'MULTIPLE' },
];

export interface SelfEnrollmentRequest {
  cycleId: number;
  studentId: number;
  courseIds: number[];
  paymentMode: PaymentMode;
}

export interface SelfEnrollmentResult {
  created: EnrollmentDto[];
  skippedCourseIds: number[];
}

export interface CreateCourseRequest {
  subject: { id: number };
  teacher: { id: number };
  cycle: { id: number };
  credits: number;
  dayOfWeek: DayOfWeek | null;
  /** ISO local time, `HH:mm:ss`; `null` when not set. */
  timeStart: string | null;
  /** ISO local time, `HH:mm:ss`; `null` when not set. */
  timeEnd: string | null;
  meetingRoom: string | null;
}

export interface EnrollmentRow {
  id: number;
  fullName: string;
  church: string;
  subject: string;
  category: string;
  grade: number;
  payment: EnrollmentPaymentView;
  raw: EnrollmentDto;
}

/** Display model of when a course is taught, derived once per row. */
export interface CourseScheduleView {
  /** Text shown in the table and the export; empty when both values are missing. */
  label: string;
  state: 'complete' | 'partial' | 'missing';
  /** Orders rows by weekday, then start time, with incomplete schedules last. */
  sortKey: number;
}

export type PaymentState = 'paid' | 'partial' | 'unpaid';

/** Display model of an enrollment's payment status, derived once per row. */
export interface EnrollmentPaymentView {
  /** Text shown in the table and the export: "Sí", "No" or "<n>%". */
  label: string;
  state: PaymentState;
  /** Orders unpaid (-1), then partial by percentage (0-100), then paid (101). */
  sortKey: number;
}

export interface CourseRow {
  id: number;
  subjectDescription: string;
  credits: number;
  teacherFullName: string;
  categoryTitle: string;
  levelTitle: string;
  schedule: CourseScheduleView;
  raw: CourseDto;
}
