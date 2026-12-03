import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { formatDate } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginator, MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatSort, MatSortModule } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, filter, finalize, of, switchMap } from 'rxjs';

import { parseApiError } from '@core/errors/api-error';
import { NOT_FOUND_MESSAGE, resolveErrorMessage } from '@core/errors/error-messages';
import { UserDto } from '@core/models/auth.model';
import { EnrollmentService, toRow } from '@core/services/enrollment.service';
import { GradeService } from '@core/services/grade.service';
import { StudentService } from '@core/services/student.service';
import {
  EnrollmentDeleteConfirmComponent,
  EnrollmentDeleteConfirmData,
} from '@features/enrollments/enrollment-delete-confirm/enrollment-delete-confirm.component';
import { EnrollmentEditComponent } from '@features/enrollments/enrollment-edit/enrollment-edit.component';
import { EnrollmentDto } from '@features/enrollments/models/enrollment.model';
import {
  DOWNLOAD_ERROR_MESSAGE,
  GRADE_IN_PROGRESS_LABEL,
  gradeSortValue,
  isCertificateEnabled,
  toGradeLabel,
} from '@features/grades/grades.component';
import { saveBlob } from '@shared/download/save-blob';
import {
  ExcelExportColumn,
  ExcelExportConfig,
  ExportToExcelButtonComponent,
} from '@shared/table-export';
import {
  STUDENT_FALLBACK,
  studentFullName,
  studentInitials,
  toStudentRow,
} from '../shared/student-row.utils';
import {
  StudentDeleteConfirmComponent,
  StudentDeleteConfirmData,
} from '../student-delete-confirm/student-delete-confirm.component';
import { StudentEditComponent } from '../student-edit/student-edit.component';

export const STUDENT_LOAD_ERROR_MESSAGE =
  'No se pudo cargar el estudiante. Intenta de nuevo más tarde.';
export const ENROLLMENTS_LOAD_ERROR_MESSAGE =
  'No se pudieron cargar las inscripciones del estudiante. Intenta de nuevo más tarde.';
export const EMPTY_ENROLLMENTS_MESSAGE = 'El estudiante no tiene inscripciones.';
export const DELETE_SUCCESS_MESSAGE = 'Registro eliminado';
export const DELETE_ERROR_MESSAGE = 'Hubo un error con el registro';

export const UPCOMING_LABEL = 'Próximo';
export const IN_PROGRESS_TOOLTIP = 'Curso en progreso';
export const UPCOMING_TOOLTIP = 'Curso futuro';
export const CERTIFICATE_UNAVAILABLE_TOOLTIP = 'Certificado no disponible';

const STUDENTS_ROUTE = ['/students'];
// Grade sort: grades, then "En curso" (-1), "Próximo" (-1.5), "No aprobado" (-2, gradeSortValue).
const SORT_IN_PROGRESS = -1;
const SORT_UPCOMING = -1.5;

export type EnrollmentStatus = 'in-progress' | 'upcoming' | 'finished';
const DATE_FORMAT = 'dd/MM/yyyy';

export interface StudentEnrollmentRow {
  id: number;
  courseName: string;
  teacherName: string;
  cycleName: string;
  startDate: string;
  /** `startDate` formatted `dd/MM/yyyy`, or the fallback dash. */
  startDateLabel: string;
  status: EnrollmentStatus;
  grade: number;
  gradeLabel: string;
  /** Explains a status label; empty for a finished enrollment. */
  gradeTooltip: string;
  certificateEnabled: boolean;
  /** Why the certificate is unavailable; empty when it is enabled. */
  certificateTooltip: string;
  raw: EnrollmentDto;
}

interface ProfileView {
  initials: string;
  fullName: string;
  church: string | null;
  email: string | null;
}

@Component({
  selector: 'app-student-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButtonModule,
    MatCardModule,
    MatDialogModule,
    MatIconModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatProgressSpinnerModule,
    MatSnackBarModule,
    MatSortModule,
    MatTableModule,
    MatTooltipModule,
    RouterLink,
    ExportToExcelButtonComponent,
  ],
  templateUrl: './student-detail.component.html',
  styleUrl: './student-detail.component.scss',
})
export class StudentDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly studentService = inject(StudentService);
  private readonly enrollmentService = inject(EnrollmentService);
  private readonly gradeService = inject(GradeService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  readonly emptyMessage = EMPTY_ENROLLMENTS_MESSAGE;
  readonly displayedColumns = ['course', 'teacher', 'cycle', 'startDate', 'grade', 'actions'];

  readonly student = signal<UserDto | null>(null);
  readonly enrollmentRows = signal<StudentEnrollmentRow[]>([]);
  readonly loadingStudent = signal(false);
  readonly loadingEnrollments = signal(false);
  readonly deletingStudent = signal(false);
  readonly deletingEnrollmentId = signal<number | null>(null);
  readonly downloadingEnrollmentId = signal<number | null>(null);

  readonly loading = computed(() => this.loadingStudent() || this.loadingEnrollments());
  readonly showEmptyState = computed(
    () => !this.loadingEnrollments() && this.enrollmentRows().length === 0
  );
  readonly exportDisabled = computed(
    () => this.loadingEnrollments() || this.enrollmentRows().length === 0
  );

  readonly profile = computed<ProfileView | null>(() => {
    const user = this.student();
    if (!user) return null;
    return {
      initials: studentInitials(user.profile),
      fullName: studentFullName(user.profile),
      church: nonBlank(user.profile?.church),
      email: nonBlank(user.profile?.email),
    };
  });

  readonly dataSource = new MatTableDataSource<StudentEnrollmentRow>([]);

  readonly excelColumns: ExcelExportColumn<StudentEnrollmentRow>[] = [
    { header: 'Curso', key: 'courseName', value: (r) => exportCell(r.courseName) },
    { header: 'Maestro', key: 'teacherName', value: (r) => exportCell(r.teacherName) },
    { header: 'Ciclo', key: 'cycleName', value: (r) => exportCell(r.cycleName) },
    { header: 'Fecha de inicio', key: 'startDate', value: (r) => exportCell(r.startDateLabel) },
    { header: 'Calificación', key: 'gradeLabel', value: (r) => r.gradeLabel },
  ];

  readonly excelConfig = (): ExcelExportConfig<StudentEnrollmentRow> => ({
    rows: this.dataSource.data,
    columns: this.excelColumns,
    entitySlug: 'student-enrollments',
    sheetName: 'Inscripciones',
  });

  // Setters, because the table leaves the DOM while the empty state is shown.
  private paginatorRef?: MatPaginator;
  @ViewChild(MatPaginator) set paginator(paginator: MatPaginator | undefined) {
    this.paginatorRef = paginator;
    this.dataSource.paginator = paginator ?? null;
  }
  get paginator(): MatPaginator | undefined {
    return this.paginatorRef;
  }

  @ViewChild(MatSort) set sort(sort: MatSort | undefined) {
    this.dataSource.sort = sort ?? null;
  }

  private studentId: number | null = null;

  constructor() {
    this.dataSource.sortingDataAccessor = (row, columnId): string | number => {
      switch (columnId) {
        case 'course':
          return row.courseName;
        case 'teacher':
          return row.teacherName;
        case 'cycle':
          return row.cycleName;
        case 'startDate':
          return new Date(row.startDate).getTime();
        case 'grade':
          return statusSortValue(row);
        default:
          return '';
      }
    };
  }

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (!Number.isInteger(id) || id <= 0) {
      this.leaveAsNotFound();
      return;
    }
    this.studentId = id;
    this.loadStudent(id);
    this.loadEnrollments(id);
  }

  onEditStudent(): void {
    const user = this.student();
    if (!user || this.deletingStudent()) return;
    this.dialog
      .open<StudentEditComponent, { user: UserDto }, UserDto>(StudentEditComponent, {
        data: { user },
        width: '560px',
        autoFocus: 'first-tabbable',
        restoreFocus: true,
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((updated) => {
        if (updated) this.student.set(updated);
      });
  }

  onDeleteStudent(): void {
    const user = this.student();
    if (!user || this.deletingStudent()) return;
    this.dialog
      .open<StudentDeleteConfirmComponent, StudentDeleteConfirmData, boolean>(
        StudentDeleteConfirmComponent,
        {
          data: { row: toStudentRow(user) },
          width: '420px',
          autoFocus: 'first-tabbable',
          restoreFocus: true,
        }
      )
      .afterClosed()
      .pipe(
        filter((confirmed): confirmed is true => confirmed === true),
        switchMap(() => {
          this.deletingStudent.set(true);
          return this.studentService.delete(user.id).pipe(
            switchMap(() => of(true)),
            catchError((err: unknown) => {
              this.warn('failed to delete student', err);
              this.showError(DELETE_ERROR_MESSAGE);
              return of(false);
            }),
            finalize(() => this.deletingStudent.set(false))
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((deleted) => {
        if (!deleted) return;
        this.snackBar.open(DELETE_SUCCESS_MESSAGE, 'Cerrar', { duration: 3000 });
        void this.router.navigate(STUDENTS_ROUTE);
      });
  }

  onEditEnrollment(row: StudentEnrollmentRow): void {
    this.dialog
      .open<EnrollmentEditComponent, { enrollment: EnrollmentDto }, EnrollmentDto>(
        EnrollmentEditComponent,
        {
          data: { enrollment: row.raw },
          width: '480px',
          autoFocus: 'first-tabbable',
          restoreFocus: true,
        }
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((updated) => {
        // The dialog shows its own success snackbar.
        if (updated && this.studentId !== null) this.loadEnrollments(this.studentId);
      });
  }

  onDeleteEnrollment(row: StudentEnrollmentRow): void {
    if (this.deletingEnrollmentId() === row.id) return;
    this.dialog
      .open<EnrollmentDeleteConfirmComponent, EnrollmentDeleteConfirmData, boolean>(
        EnrollmentDeleteConfirmComponent,
        {
          data: { row: toRow(row.raw) },
          width: '420px',
          autoFocus: 'first-tabbable',
          restoreFocus: true,
        }
      )
      .afterClosed()
      .pipe(
        filter((confirmed): confirmed is true => confirmed === true),
        switchMap(() => {
          this.deletingEnrollmentId.set(row.id);
          return this.enrollmentService.delete(row.id).pipe(
            switchMap(() => of(true)),
            catchError((err: unknown) => {
              this.warn('failed to delete enrollment', err);
              this.showError(DELETE_ERROR_MESSAGE);
              return of(false);
            }),
            finalize(() => {
              if (this.deletingEnrollmentId() === row.id) this.deletingEnrollmentId.set(null);
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((deleted) => {
        if (!deleted || this.studentId === null) return;
        this.snackBar.open(DELETE_SUCCESS_MESSAGE, 'Cerrar', { duration: 3000 });
        this.loadEnrollments(this.studentId);
      });
  }

  onDownloadCertificate(row: StudentEnrollmentRow): void {
    if (!row.certificateEnabled || this.studentId === null) return;
    if (this.downloadingEnrollmentId() === row.id) return;

    this.downloadingEnrollmentId.set(row.id);
    // The page's student id, never the session user (an admin downloads for the student).
    this.gradeService
      .downloadCertificate(row.id, this.studentId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (this.downloadingEnrollmentId() === row.id) this.downloadingEnrollmentId.set(null);
        })
      )
      .subscribe({
        next: (blob) => saveBlob(blob, `certificate_${row.id}.pdf`),
        error: (err: unknown) => {
          this.warn('failed to download certificate', err);
          this.showError(resolveErrorMessage(err, DOWNLOAD_ERROR_MESSAGE));
        },
      });
  }

  private loadStudent(id: number): void {
    this.loadingStudent.set(true);
    this.studentService
      .getById(id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingStudent.set(false))
      )
      .subscribe({
        next: (user) => this.student.set(user),
        error: (err: unknown) => {
          const { status } = parseApiError(err);
          this.warn('failed to load student', err);
          if (status === 404) {
            this.leaveAsNotFound();
          } else if (!isHandledByInterceptor(status)) {
            this.showError(STUDENT_LOAD_ERROR_MESSAGE);
          }
        },
      });
  }

  private loadEnrollments(studentId: number): void {
    this.loadingEnrollments.set(true);
    this.enrollmentService
      .listByStudent(studentId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingEnrollments.set(false))
      )
      .subscribe({
        next: (dtos) => {
          const rows = dtos.map(toEnrollmentRow);
          this.enrollmentRows.set(rows);
          this.dataSource.data = rows;
        },
        error: (err: unknown) => {
          const { status } = parseApiError(err);
          this.warn('failed to load enrollments', err);
          // A 404 means the student does not exist; the student request reports it.
          if (status !== 404 && !isHandledByInterceptor(status)) {
            this.showError(ENROLLMENTS_LOAD_ERROR_MESSAGE);
          }
        },
      });
  }

  private leaveAsNotFound(): void {
    this.showError(NOT_FOUND_MESSAGE);
    void this.router.navigate(STUDENTS_ROUTE);
  }

  private showError(message: string): void {
    this.snackBar.open(message, 'Cerrar', { duration: 5000, panelClass: 'snackbar-error' });
  }

  // Only the status is logged: never names, emails or tokens.
  private warn(what: string, err: unknown): void {
    console.warn(`[StudentDetail] ${what}`, parseApiError(err).status);
  }
}

/**
 * In progress when flagged active or its cycle is current (current wins over open for
 * enrollment), upcoming when its cycle is open for enrollment, otherwise finished.
 * The backend sends no `active` on enrollments today; the cycle flags are embedded in each one.
 */
export function enrollmentStatus(dto: EnrollmentDto): EnrollmentStatus {
  const cycle = dto.course?.cycle;
  if (dto.active === true || cycle?.current === true) return 'in-progress';
  if (cycle?.openForEnrollment === true) return 'upcoming';
  return 'finished';
}

function toEnrollmentRow(dto: EnrollmentDto): StudentEnrollmentRow {
  const teacher = dto.course?.teacher?.profile;
  const status = enrollmentStatus(dto);
  const grade = dto.grade ?? 0;
  const startDate = dto.startDate ?? '';
  const finished = { active: false, grade };
  const certificateEnabled = status === 'finished' && isCertificateEnabled(finished);
  return {
    id: dto.id ?? 0,
    courseName: orFallback(dto.course?.subject?.description),
    teacherName: orFallback(
      [teacher?.name, teacher?.parentLastName]
        .map((part) => (part ?? '').trim())
        .filter((part) => part.length > 0)
        .join(' ')
    ),
    cycleName: orFallback(dto.course?.cycle?.description),
    startDate,
    startDateLabel: startDate ? formatDate(startDate, DATE_FORMAT, 'en-US') : STUDENT_FALLBACK,
    status,
    grade,
    gradeLabel:
      status === 'in-progress'
        ? GRADE_IN_PROGRESS_LABEL
        : status === 'upcoming'
          ? UPCOMING_LABEL
          : toGradeLabel(finished),
    gradeTooltip: statusTooltip(status),
    certificateEnabled,
    certificateTooltip: certificateEnabled
      ? ''
      : statusTooltip(status) || CERTIFICATE_UNAVAILABLE_TOOLTIP,
    raw: dto,
  };
}

function statusTooltip(status: EnrollmentStatus): string {
  if (status === 'in-progress') return IN_PROGRESS_TOOLTIP;
  if (status === 'upcoming') return UPCOMING_TOOLTIP;
  return '';
}

function statusSortValue(row: StudentEnrollmentRow): number {
  if (row.status === 'in-progress') return SORT_IN_PROGRESS;
  if (row.status === 'upcoming') return SORT_UPCOMING;
  return gradeSortValue({ active: false, grade: row.grade });
}

function nonBlank(value: string | null | undefined): string | null {
  const trimmed = (value ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

function orFallback(value: string | null | undefined): string {
  return nonBlank(value) ?? STUDENT_FALLBACK;
}

function exportCell(value: string): string {
  return value === STUDENT_FALLBACK ? '' : value;
}

function isHandledByInterceptor(status: number): boolean {
  return status === 401 || status === 403;
}
