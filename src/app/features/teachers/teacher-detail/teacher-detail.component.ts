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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginator, MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatSort, MatSortModule } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, filter, finalize, map, of, switchMap } from 'rxjs';

import { parseApiError } from '@core/errors/api-error';
import { NOT_FOUND_MESSAGE } from '@core/errors/error-messages';
import { UserDto } from '@core/models/auth.model';
import { SCHEDULE_WARNING_MESSAGE, formatCourseSchedule } from '@core/services/course-schedule';
import { CourseService } from '@core/services/course.service';
import { TeacherService } from '@core/services/teacher.service';
import { CourseDto, CourseScheduleView } from '@features/enrollments/models/enrollment.model';
import { personFullName, personInitials } from '@shared/person/person-name';
import {
  ExcelExportColumn,
  ExcelExportConfig,
  ExportToExcelButtonComponent,
} from '@shared/table-export';
import { TEACHER_FALLBACK, toTeacherRow } from '../shared/teacher-row.utils';
import {
  TeacherDeleteConfirmComponent,
  TeacherDeleteConfirmData,
} from '../teacher-delete-confirm/teacher-delete-confirm.component';
import {
  TeacherEditComponent,
  TeacherEditDialogData,
} from '../teacher-edit/teacher-edit.component';
import {
  DELETE_ERROR_MESSAGE,
  DELETE_SUCCESS_MESSAGE,
} from '../teacher-list/teacher-list.component';
import { TEACHER_HAS_COURSES_MESSAGE } from '../teachers.constants';

export const TEACHER_LOAD_ERROR_MESSAGE =
  'No se pudo cargar el maestro. Intenta de nuevo más tarde.';
export const COURSES_LOAD_ERROR_MESSAGE =
  'No se pudieron cargar los cursos del maestro. Intenta de nuevo más tarde.';
export const EMPTY_COURSES_MESSAGE = 'El maestro no tiene cursos asignados.';

const TEACHERS_ROUTE = ['/teachers'];
const CALENDAR_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})/;
/** Sort value of a missing date, so it goes last in ascending order. */
const MISSING_DATE_SORT = Number.MAX_SAFE_INTEGER;

type DeleteOutcome = 'deleted' | 'not-found' | 'failed';

export interface TeacherCourseRow {
  id: number;
  courseName: string;
  categoryName: string;
  levelName: string;
  cycleName: string;
  schedule: CourseScheduleView;
  startDate: string;
  /** `startDate` formatted `dd/MM/yyyy`, or the fallback dash. */
  startDateLabel: string;
  endDate: string;
  /** `endDate` formatted `dd/MM/yyyy`, or the fallback dash. */
  endDateLabel: string;
  raw: CourseDto;
}

interface ProfileView {
  initials: string;
  fullName: string;
  church: string | null;
  email: string | null;
}

@Component({
  selector: 'app-teacher-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButtonModule,
    MatCardModule,
    MatDialogModule,
    MatIconModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatSnackBarModule,
    MatSortModule,
    MatTableModule,
    MatTooltipModule,
    RouterLink,
    ExportToExcelButtonComponent,
  ],
  templateUrl: './teacher-detail.component.html',
  styleUrl: './teacher-detail.component.scss',
})
export class TeacherDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly teacherService = inject(TeacherService);
  private readonly courseService = inject(CourseService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  readonly emptyMessage = EMPTY_COURSES_MESSAGE;
  readonly scheduleWarningMessage = SCHEDULE_WARNING_MESSAGE;
  readonly displayedColumns = [
    'course',
    'category',
    'level',
    'cycle',
    'schedule',
    'startDate',
    'endDate',
  ];

  readonly teacher = signal<UserDto | null>(null);
  readonly courseRows = signal<TeacherCourseRow[]>([]);
  readonly loadingTeacher = signal(false);
  readonly loadingCourses = signal(false);
  readonly deleting = signal(false);

  readonly loading = computed(() => this.loadingTeacher() || this.loadingCourses());
  readonly showEmptyState = computed(
    () => !this.loadingCourses() && this.courseRows().length === 0
  );
  readonly exportDisabled = computed(
    () => this.loadingCourses() || this.courseRows().length === 0
  );

  readonly profile = computed<ProfileView | null>(() => {
    const user = this.teacher();
    if (!user) return null;
    return {
      initials: personInitials(user.profile),
      fullName: personFullName(user.profile),
      church: nonBlank(user.profile?.church),
      email: nonBlank(user.profile?.email),
    };
  });

  readonly dataSource = new MatTableDataSource<TeacherCourseRow>([]);

  readonly excelColumns: ExcelExportColumn<TeacherCourseRow>[] = [
    { header: 'Curso', key: 'courseName', value: (r) => exportCell(r.courseName) },
    { header: 'Categoría', key: 'categoryName', value: (r) => exportCell(r.categoryName) },
    { header: 'Nivel', key: 'levelName', value: (r) => exportCell(r.levelName) },
    { header: 'Ciclo', key: 'cycleName', value: (r) => exportCell(r.cycleName) },
    { header: 'Impartido', key: 'schedule', value: (r) => r.schedule.label },
    { header: 'Fecha de inicio', key: 'startDate', value: (r) => exportCell(r.startDateLabel) },
    { header: 'Fecha de fin', key: 'endDate', value: (r) => exportCell(r.endDateLabel) },
  ];

  readonly excelConfig = (): ExcelExportConfig<TeacherCourseRow> => ({
    rows: this.dataSource.data,
    columns: this.excelColumns,
    entitySlug: 'teacher-courses',
    sheetName: 'Cursos',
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

  constructor() {
    this.dataSource.sortingDataAccessor = (row, columnId): string | number => {
      switch (columnId) {
        case 'course':
          return row.courseName.toLocaleLowerCase('es');
        case 'category':
          return row.categoryName.toLocaleLowerCase('es');
        case 'level':
          return row.levelName.toLocaleLowerCase('es');
        case 'cycle':
          return row.cycleName.toLocaleLowerCase('es');
        case 'schedule':
          return row.schedule.sortKey;
        case 'startDate':
          return dateSortValue(row.startDate);
        case 'endDate':
          return dateSortValue(row.endDate);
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
    this.loadTeacher(id);
    this.loadCourses(id);
  }

  onEditTeacher(): void {
    const user = this.teacher();
    if (!user || this.deleting()) return;
    this.dialog
      .open<TeacherEditComponent, TeacherEditDialogData, UserDto>(TeacherEditComponent, {
        data: { user },
        width: '560px',
        autoFocus: 'first-tabbable',
        restoreFocus: true,
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((updated) => {
        // The dialog shows its own success snackbar.
        if (updated) this.teacher.set(updated);
      });
  }

  onDeleteTeacher(): void {
    const user = this.teacher();
    if (!user || this.deleting()) return;
    this.dialog
      .open<TeacherDeleteConfirmComponent, TeacherDeleteConfirmData, boolean>(
        TeacherDeleteConfirmComponent,
        {
          data: { row: toTeacherRow(user) },
          width: '420px',
          autoFocus: 'first-tabbable',
          restoreFocus: true,
        }
      )
      .afterClosed()
      .pipe(
        filter((confirmed): confirmed is true => confirmed === true),
        switchMap(() => {
          this.deleting.set(true);
          return this.teacherService.delete(user.id).pipe(
            map((): DeleteOutcome => 'deleted'),
            catchError((err: unknown) => of(this.handleDeleteError(err))),
            finalize(() => this.deleting.set(false))
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((outcome) => {
        if (outcome === 'deleted') {
          this.snackBar.open(DELETE_SUCCESS_MESSAGE, 'Cerrar', { duration: 3000 });
          void this.router.navigate(TEACHERS_ROUTE);
        } else if (outcome === 'not-found') {
          this.leaveAsNotFound();
        }
      });
  }

  private handleDeleteError(err: unknown): DeleteOutcome {
    const { status } = parseApiError(err);
    this.warn('failed to delete teacher', err);
    if (status === 404) return 'not-found';
    // 409: the teacher still has courses assigned.
    if (status === 409) {
      this.showError(TEACHER_HAS_COURSES_MESSAGE);
    } else if (!isHandledByInterceptor(status)) {
      this.showError(DELETE_ERROR_MESSAGE);
    }
    return 'failed';
  }

  private loadTeacher(id: number): void {
    this.loadingTeacher.set(true);
    this.teacherService
      .getById(id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingTeacher.set(false))
      )
      .subscribe({
        next: (user) => this.teacher.set(user),
        error: (err: unknown) => {
          const { status } = parseApiError(err);
          this.warn('failed to load teacher', err);
          if (status === 404) {
            this.leaveAsNotFound();
          } else if (!isHandledByInterceptor(status)) {
            this.showError(TEACHER_LOAD_ERROR_MESSAGE);
          }
        },
      });
  }

  private loadCourses(teacherId: number): void {
    this.loadingCourses.set(true);
    this.courseService
      .listByTeacher(teacherId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingCourses.set(false))
      )
      .subscribe({
        next: (dtos) => {
          const rows = dtos.map(toTeacherCourseRow);
          this.courseRows.set(rows);
          this.dataSource.data = rows;
        },
        error: (err: unknown) => {
          const { status } = parseApiError(err);
          this.warn('failed to load courses', err);
          // A 404 means the teacher does not exist; the teacher request reports it.
          if (status !== 404 && !isHandledByInterceptor(status)) {
            this.showError(COURSES_LOAD_ERROR_MESSAGE);
          }
        },
      });
  }

  private leaveAsNotFound(): void {
    this.showError(NOT_FOUND_MESSAGE);
    void this.router.navigate(TEACHERS_ROUTE);
  }

  private showError(message: string): void {
    this.snackBar.open(message, 'Cerrar', { duration: 5000, panelClass: 'snackbar-error' });
  }

  // Only the status is logged: never names, emails or tokens.
  private warn(what: string, err: unknown): void {
    console.warn(`[TeacherDetail] ${what}`, parseApiError(err).status);
  }
}

/** Builds the table row of a course; every label is computed once here. */
export function toTeacherCourseRow(dto: CourseDto): TeacherCourseRow {
  const startDate = dto.cycle?.startDate ?? '';
  const endDate = dto.cycle?.endDate ?? '';
  return {
    id: dto.id ?? 0,
    courseName: orFallback(dto.subject?.description),
    categoryName: orFallback(dto.subject?.category?.description),
    levelName: orFallback(dto.subject?.level?.title),
    cycleName: orFallback(dto.cycle?.description),
    schedule: formatCourseSchedule(dto.dayOfWeek, dto.timeStart),
    startDate,
    startDateLabel: formatDateLabel(startDate),
    endDate,
    endDateLabel: formatDateLabel(endDate),
    raw: dto,
  };
}

/**
 * `dd/MM/yyyy` read from the leading `yyyy-MM-dd`, or the fallback dash.
 * Cycle dates are calendar values sent as UTC midnight; formatting the instant in the browser
 * timezone would show the previous day west of UTC.
 */
function formatDateLabel(value: string): string {
  const match = CALENDAR_DATE_PATTERN.exec(value);
  if (!match) return TEACHER_FALLBACK;
  const [, year, month, day] = match;
  return `${day}/${month}/${year}`;
}

function dateSortValue(value: string): number {
  const time = value ? new Date(value).getTime() : NaN;
  return Number.isNaN(time) ? MISSING_DATE_SORT : time;
}

function nonBlank(value: string | null | undefined): string | null {
  const trimmed = (value ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

function orFallback(value: string | null | undefined): string {
  return nonBlank(value) ?? TEACHER_FALLBACK;
}

function exportCell(value: string): string {
  return value === TEACHER_FALLBACK ? '' : value;
}

function isHandledByInterceptor(status: number): boolean {
  return status === 401 || status === 403;
}
