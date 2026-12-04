import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatSort } from '@angular/material/sort';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';

import { NOT_FOUND_MESSAGE } from '@core/errors/error-messages';
import { UserDto } from '@core/models/auth.model';
import { SCHEDULE_WARNING_MESSAGE } from '@core/services/course-schedule';
import { CourseService } from '@core/services/course.service';
import { TeacherService } from '@core/services/teacher.service';
import { CourseDto } from '@features/enrollments/models/enrollment.model';
import { toTeacherRow } from '../shared/teacher-row.utils';
import { TeacherDeleteConfirmComponent } from '../teacher-delete-confirm/teacher-delete-confirm.component';
import { TeacherEditComponent } from '../teacher-edit/teacher-edit.component';
import {
  DELETE_ERROR_MESSAGE,
  DELETE_SUCCESS_MESSAGE,
} from '../teacher-list/teacher-list.component';
import { TEACHER_HAS_COURSES_MESSAGE } from '../teachers.constants';
import {
  COURSES_LOAD_ERROR_MESSAGE,
  EMPTY_COURSES_MESSAGE,
  TEACHER_LOAD_ERROR_MESSAGE,
  TeacherCourseRow,
  TeacherDetailComponent,
  toTeacherCourseRow,
} from './teacher-detail.component';

function makeUser(overrides: Partial<UserDto> = {}): UserDto {
  return {
    id: 7,
    username: 'mreyes',
    profile: {
      name: 'Marcos',
      parentLastName: 'Reyes',
      motherLastName: 'Torres',
      church: 'Iglesia Nacional Presbiteriana Emmanuel',
      email: 'marcos.reyes@mail.com',
    },
    ...overrides,
  };
}

function makeCourse(overrides: Partial<CourseDto> = {}): CourseDto {
  return {
    id: 5,
    credits: 2,
    teacher: makeUser(),
    subject: {
      code: 'ROM',
      description: 'Romanos',
      category: { title: 'NT', description: 'Nuevo Testamento', code: 'NT' },
      level: { id: 1, title: 'Básico' },
    },
    cycle: {
      id: 3,
      description: '2026-A',
      startDate: '2026-02-03T12:00:00',
      endDate: '2026-06-30T12:00:00',
    },
    dayOfWeek: 'MONDAY',
    timeStart: '20:00:00',
    ...overrides,
  };
}

const COURSES: CourseDto[] = [
  makeCourse(),
  makeCourse({
    id: 4,
    subject: {
      code: 'HCH',
      description: 'Hechos',
      category: { title: 'NT', description: '', code: 'NT' },
      level: {},
    },
    cycle: {
      id: 2,
      description: '2025-B',
      startDate: '2025-08-10T12:00:00',
      endDate: '',
    },
    dayOfWeek: 'FRIDAY',
    timeStart: null,
  }),
  makeCourse({
    id: 3,
    subject: {
      code: 'GEN',
      description: 'Génesis',
      category: { title: 'AT', description: 'Antiguo Testamento', code: 'AT' },
      level: { id: 2, title: 'Intermedio' },
    },
    cycle: {
      id: 1,
      description: '2025-A',
      startDate: '2025-02-01T12:00:00',
      endDate: '2025-06-28T12:00:00',
    },
    dayOfWeek: null,
    timeStart: null,
  }),
];

interface SetupOptions {
  id?: string;
  user$?: Observable<UserDto>;
  courses$?: Observable<CourseDto[]>;
  delete$?: () => Observable<void>;
}

interface Harness {
  fixture: ComponentFixture<TeacherDetailComponent>;
  component: TeacherDetailComponent;
  teacherService: { getById: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn> };
  courseService: { listByTeacher: ReturnType<typeof vi.fn> };
  snackOpen: ReturnType<typeof vi.spyOn>;
  navigate: ReturnType<typeof vi.spyOn>;
  warn: ReturnType<typeof vi.spyOn>;
}

function setup(options: SetupOptions = {}): Harness {
  const teacherService = {
    getById: vi.fn(() => options.user$ ?? of(makeUser())),
    delete: vi.fn(options.delete$ ?? (() => of(undefined))),
  };
  const courseService = {
    listByTeacher: vi.fn(() => options.courses$ ?? of(COURSES)),
  };

  TestBed.configureTestingModule({
    imports: [TeacherDetailComponent],
    providers: [
      provideAnimationsAsync(),
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: convertToParamMap({ id: options.id ?? '7' }) } },
      },
      { provide: TeacherService, useValue: teacherService },
      { provide: CourseService, useValue: courseService },
    ],
  });

  const snackOpen = vi.spyOn(MatSnackBar.prototype, 'open').mockReturnValue({} as never);
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

  const fixture = TestBed.createComponent(TeacherDetailComponent);
  fixture.detectChanges();

  return {
    fixture,
    component: fixture.componentInstance,
    teacherService,
    courseService,
    snackOpen,
    navigate,
    warn,
  };
}

function mockDialog<R>(): { open: ReturnType<typeof vi.spyOn>; closed: Subject<R | undefined> } {
  const closed = new Subject<R | undefined>();
  const open = vi
    .spyOn(MatDialog.prototype, 'open')
    .mockReturnValue({ afterClosed: () => closed.asObservable() } as unknown as MatDialogRef<
      unknown,
      R
    >);
  return { open, closed };
}

function el(fixture: ComponentFixture<unknown>, testId: string): HTMLElement | null {
  const found = fixture.debugElement.query(By.css(`[data-testid="${testId}"]`));
  return found ? (found.nativeElement as HTMLElement) : null;
}

function all(fixture: ComponentFixture<unknown>, testId: string): HTMLElement[] {
  return fixture.debugElement
    .queryAll(By.css(`[data-testid="${testId}"]`))
    .map((d) => d.nativeElement as HTMLElement);
}

function httpError(status: number, code?: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: code ? { status, code } : null });
}

function rowCells(fixture: ComponentFixture<unknown>, index: number): string[] {
  const row = all(fixture, 'teacher-course-row')[index];
  return Array.from(row.querySelectorAll('td')).map((td) => (td.textContent ?? '').trim());
}

/** Opens the delete confirmation, confirms it and renders the result. */
function confirmDelete(h: Harness): void {
  const { closed } = mockDialog<boolean>();
  el(h.fixture, 'teacher-detail-delete-btn')?.click();
  closed.next(true);
  h.fixture.detectChanges();
}

describe('TeacherDetailComponent', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('loading', () => {
    it('requests the teacher and the courses once with the route id', () => {
      const { teacherService, courseService } = setup();
      expect(teacherService.getById).toHaveBeenCalledTimes(1);
      expect(teacherService.getById).toHaveBeenCalledWith(7);
      expect(courseService.listByTeacher).toHaveBeenCalledTimes(1);
      expect(courseService.listByTeacher).toHaveBeenCalledWith(7);
    });

    it('shows the progress bar while either request is pending', () => {
      const user$ = new Subject<UserDto>();
      const courses$ = new Subject<CourseDto[]>();
      const { fixture } = setup({ user$, courses$ });
      expect(fixture.debugElement.query(By.css('mat-progress-bar'))).toBeTruthy();

      user$.next(makeUser());
      user$.complete();
      fixture.detectChanges();
      expect(fixture.debugElement.query(By.css('mat-progress-bar'))).toBeTruthy();

      courses$.next(COURSES);
      courses$.complete();
      fixture.detectChanges();
      expect(fixture.debugElement.query(By.css('mat-progress-bar'))).toBeFalsy();
    });

    it.each(['abc', '0', '-3', '1.5'])('treats id "%s" as not found without any request', (id) => {
      const { teacherService, courseService, snackOpen, navigate } = setup({ id });
      expect(teacherService.getById).not.toHaveBeenCalled();
      expect(courseService.listByTeacher).not.toHaveBeenCalled();
      expect(snackOpen).toHaveBeenCalledWith(
        NOT_FOUND_MESSAGE,
        'Cerrar',
        expect.objectContaining({ duration: 5000, panelClass: 'snackbar-error' })
      );
      expect(navigate).toHaveBeenCalledWith(['/teachers']);
    });

    it('renders a back link to /teachers', () => {
      const { fixture } = setup();
      const back = el(fixture, 'teacher-detail-back') as HTMLAnchorElement;
      expect(back.getAttribute('href')).toBe('/teachers');
      expect(back.textContent).toContain('Volver a maestros');
      expect(back.querySelector('mat-icon')?.textContent?.trim()).toBe('arrow_back');
    });
  });

  describe('profile card', () => {
    it('renders initials, full name, church and email', () => {
      const { fixture } = setup();
      const avatar = el(fixture, 'teacher-detail-avatar');
      expect(avatar?.textContent?.trim()).toBe('MR');
      expect(avatar?.getAttribute('aria-hidden')).toBe('true');
      expect(el(fixture, 'teacher-detail-name')?.textContent?.trim()).toBe('Marcos Reyes Torres');
      expect(el(fixture, 'teacher-detail-church')?.textContent?.trim()).toBe(
        'Iglesia Nacional Presbiteriana Emmanuel'
      );
      expect(el(fixture, 'teacher-detail-email')?.textContent?.trim()).toBe(
        'marcos.reyes@mail.com'
      );
    });

    it('does not render blank church or email', () => {
      const { fixture } = setup({
        user$: of(
          makeUser({
            profile: { name: 'Ana', motherLastName: 'López', church: '   ', email: undefined },
          })
        ),
      });
      expect(el(fixture, 'teacher-detail-avatar')?.textContent?.trim()).toBe('A');
      expect(el(fixture, 'teacher-detail-name')?.textContent?.trim()).toBe('Ana López');
      expect(el(fixture, 'teacher-detail-church')).toBeNull();
      expect(el(fixture, 'teacher-detail-email')).toBeNull();
      expect(el(fixture, 'teacher-detail-card')?.textContent).not.toContain('—');
    });

    it('shows the person icon when there are no initials', () => {
      const { fixture } = setup({ user$: of(makeUser({ profile: undefined })) });
      const avatar = el(fixture, 'teacher-detail-avatar');
      expect(avatar?.querySelector('mat-icon')?.textContent?.trim()).toBe('person');
      expect(el(fixture, 'teacher-detail-name')).toBeNull();
    });

    it('uppercases lowercase initials', () => {
      const { fixture } = setup({
        user$: of(makeUser({ profile: { name: 'luis', parentLastName: 'pérez' } })),
      });
      expect(el(fixture, 'teacher-detail-avatar')?.textContent?.trim()).toBe('LP');
    });
  });

  describe('edit teacher', () => {
    it('opens the edit dialog with the loaded user', () => {
      const { fixture } = setup();
      const { open } = mockDialog<UserDto>();
      el(fixture, 'teacher-detail-edit-btn')?.click();
      expect(open).toHaveBeenCalledWith(
        TeacherEditComponent,
        expect.objectContaining({
          data: { user: makeUser() },
          width: '560px',
          autoFocus: 'first-tabbable',
          restoreFocus: true,
        })
      );
    });

    it('shows the updated user without another request or page snackbar', () => {
      const { fixture, teacherService, snackOpen } = setup();
      const { closed } = mockDialog<UserDto>();
      el(fixture, 'teacher-detail-edit-btn')?.click();
      closed.next(makeUser({ profile: { ...makeUser().profile, church: 'Bethel' } }));
      fixture.detectChanges();
      expect(el(fixture, 'teacher-detail-church')?.textContent?.trim()).toBe('Bethel');
      expect(teacherService.getById).toHaveBeenCalledTimes(1);
      expect(snackOpen).not.toHaveBeenCalled();
    });

    it('changes nothing when the dialog is cancelled', () => {
      const { fixture } = setup();
      const { closed } = mockDialog<UserDto>();
      el(fixture, 'teacher-detail-edit-btn')?.click();
      closed.next(undefined);
      fixture.detectChanges();
      expect(el(fixture, 'teacher-detail-church')?.textContent?.trim()).toBe(
        'Iglesia Nacional Presbiteriana Emmanuel'
      );
    });
  });

  describe('delete teacher', () => {
    it('opens the confirmation with the teacher row', () => {
      const { fixture } = setup();
      const { open } = mockDialog<boolean>();
      el(fixture, 'teacher-detail-delete-btn')?.click();
      expect(open).toHaveBeenCalledWith(
        TeacherDeleteConfirmComponent,
        expect.objectContaining({
          data: { row: toTeacherRow(makeUser()) },
          width: '420px',
          restoreFocus: true,
        })
      );
    });

    it('sends no request when the confirmation is cancelled', () => {
      const { fixture, teacherService } = setup();
      const { closed } = mockDialog<boolean>();
      el(fixture, 'teacher-detail-delete-btn')?.click();
      closed.next(false);
      expect(teacherService.delete).not.toHaveBeenCalled();
    });

    it('deletes, shows the success snackbar and returns to /teachers', () => {
      const h = setup();
      confirmDelete(h);
      expect(h.teacherService.delete).toHaveBeenCalledWith(7);
      expect(h.snackOpen).toHaveBeenCalledWith(DELETE_SUCCESS_MESSAGE, 'Cerrar', {
        duration: 3000,
      });
      expect(h.navigate).toHaveBeenCalledWith(['/teachers']);
    });

    it('disables both buttons while the request is in flight and ignores more clicks', () => {
      const pending$ = new Subject<void>();
      const h = setup({ delete$: () => pending$ });
      confirmDelete(h);

      const edit = el(h.fixture, 'teacher-detail-edit-btn') as HTMLButtonElement;
      const del = el(h.fixture, 'teacher-detail-delete-btn') as HTMLButtonElement;
      expect(edit.disabled).toBe(true);
      expect(del.disabled).toBe(true);

      // Same spy as the confirmation's; only count the calls from the clicks below.
      const open = vi.spyOn(MatDialog.prototype, 'open');
      open.mockClear();
      h.component.onDeleteTeacher();
      h.component.onEditTeacher();
      expect(open).not.toHaveBeenCalled();
      expect(h.teacherService.delete).toHaveBeenCalledTimes(1);

      pending$.error(httpError(500));
      h.fixture.detectChanges();
      expect(edit.disabled).toBe(false);
      expect(del.disabled).toBe(false);
    });

    it('shows the "tiene cursos asignados" message on 409 and stays on the page', () => {
      const h = setup({
        delete$: () => throwError(() => httpError(409, 'DEPENDENT_RECORDS_CONFLICT')),
      });
      confirmDelete(h);
      expect(h.snackOpen).toHaveBeenCalledWith(
        TEACHER_HAS_COURSES_MESSAGE,
        'Cerrar',
        expect.objectContaining({ duration: 5000, panelClass: 'snackbar-error' })
      );
      expect(h.navigate).not.toHaveBeenCalled();
      expect((el(h.fixture, 'teacher-detail-delete-btn') as HTMLButtonElement).disabled).toBe(
        false
      );
    });

    it('shows the not-found message on 404 and returns to /teachers', () => {
      const h = setup({ delete$: () => throwError(() => httpError(404, 'ENTITY_NOT_FOUND')) });
      confirmDelete(h);
      expect(h.snackOpen).toHaveBeenCalledWith(
        NOT_FOUND_MESSAGE,
        'Cerrar',
        expect.objectContaining({ duration: 5000, panelClass: 'snackbar-error' })
      );
      expect(h.navigate).toHaveBeenCalledWith(['/teachers']);
    });

    it.each([401, 403])('shows no snackbar on %i and re-enables the buttons', (status) => {
      const h = setup({ delete$: () => throwError(() => httpError(status)) });
      confirmDelete(h);
      expect(h.snackOpen).not.toHaveBeenCalled();
      expect(h.navigate).not.toHaveBeenCalled();
      expect((el(h.fixture, 'teacher-detail-edit-btn') as HTMLButtonElement).disabled).toBe(false);
    });

    it('shows the generic error on any other failure and stays on the page', () => {
      const h = setup({ delete$: () => throwError(() => httpError(500)) });
      confirmDelete(h);
      expect(h.snackOpen).toHaveBeenCalledWith(
        DELETE_ERROR_MESSAGE,
        'Cerrar',
        expect.objectContaining({ duration: 5000, panelClass: 'snackbar-error' })
      );
      expect(h.navigate).not.toHaveBeenCalled();
      expect(h.warn).toHaveBeenCalledWith('[TeacherDetail] failed to delete teacher', 500);
    });
  });

  describe('courses table', () => {
    it('renders the seven headers in order and no actions column', () => {
      const { fixture } = setup();
      const headers = fixture.debugElement
        .queryAll(By.css('th'))
        .map((th) => (th.nativeElement as HTMLElement).textContent?.trim());
      expect(headers).toEqual([
        'Curso',
        'Categoría',
        'Nivel',
        'Ciclo',
        'Impartido',
        'Fecha de inicio',
        'Fecha de fin',
      ]);
    });

    it('renders the row values in the backend order', () => {
      const { fixture } = setup();
      expect(all(fixture, 'teacher-course-row').length).toBe(3);
      expect(rowCells(fixture, 0)).toEqual([
        'Romanos',
        'Nuevo Testamento',
        'Básico',
        '2026-A',
        'Lunes, 8:00 P.M.',
        '03/02/2026',
        '30/06/2026',
      ]);
      expect(rowCells(fixture, 1)[0]).toBe('Hechos');
      expect(rowCells(fixture, 2)[0]).toBe('Génesis');
    });

    it('renders — for missing text and dates', () => {
      const { fixture } = setup();
      const cells = rowCells(fixture, 1);
      expect(cells[1]).toBe('—');
      expect(cells[2]).toBe('—');
      expect(cells[6]).toBe('—');
    });

    it('shows the empty state and no rows for an empty list', () => {
      const { fixture } = setup({ courses$: of([]) });
      expect(el(fixture, 'teacher-courses-empty')?.textContent).toContain(EMPTY_COURSES_MESSAGE);
      expect(EMPTY_COURSES_MESSAGE).toBe('El maestro no tiene cursos asignados.');
      expect(all(fixture, 'teacher-course-row').length).toBe(0);
    });

    it('paginates with 10, 25 and 50 per page, 10 by default', () => {
      const { component } = setup();
      expect(component.paginator?.pageSize).toBe(10);
      expect(component.paginator?.pageSizeOptions).toEqual([10, 25, 50]);
    });
  });

  describe('schedule cell', () => {
    it('shows only the text for a complete schedule', () => {
      const { fixture } = setup();
      const row = all(fixture, 'teacher-course-row')[0];
      expect(row.querySelector('[data-testid="schedule-text"]')?.textContent?.trim()).toBe(
        'Lunes, 8:00 P.M.'
      );
      expect(row.querySelector('[data-testid="schedule-warning"]')).toBeNull();
    });

    it('shows the text and the warning for a partial schedule', () => {
      const { fixture } = setup();
      const row = all(fixture, 'teacher-course-row')[1];
      expect(row.querySelector('[data-testid="schedule-text"]')?.textContent?.trim()).toBe(
        'Viernes'
      );
      expect(row.querySelector('[data-testid="schedule-warning"]')).not.toBeNull();
    });

    it('shows only a focusable, labelled warning icon when there is no schedule', () => {
      const { fixture } = setup();
      const row = all(fixture, 'teacher-course-row')[2];
      expect(row.querySelector('[data-testid="schedule-text"]')).toBeNull();
      const icon = row.querySelector('[data-testid="schedule-warning"]') as HTMLElement;
      expect(icon.textContent?.trim()).toBe('warning_amber');
      expect(icon.getAttribute('aria-label')).toBe(SCHEDULE_WARNING_MESSAGE);
      expect(icon.getAttribute('tabindex')).toBe('0');
      const tooltip = fixture.debugElement
        .queryAll(By.directive(MatTooltip))
        .map((d) => d.injector.get(MatTooltip))
        .find((t) => t.message === SCHEDULE_WARNING_MESSAGE);
      expect(tooltip).toBeDefined();
    });
  });

  describe('sorting', () => {
    function sorted(component: TeacherDetailComponent, active: string): string[] {
      const sort = { active, direction: 'asc' } as MatSort;
      return component.dataSource
        .sortData([...component.dataSource.data], sort)
        .map((row) => row.courseName);
    }

    it('sorts Impartido by weekday then time, with missing schedules last', () => {
      const { component } = setup();
      expect(sorted(component, 'schedule')).toEqual(['Romanos', 'Hechos', 'Génesis']);
    });

    it('sorts dates by time with missing dates last', () => {
      const { component } = setup();
      expect(sorted(component, 'startDate')).toEqual(['Génesis', 'Hechos', 'Romanos']);
      expect(sorted(component, 'endDate')).toEqual(['Génesis', 'Romanos', 'Hechos']);
    });

    it('sorts text columns case-insensitively', () => {
      const { component } = setup();
      expect(sorted(component, 'course')).toEqual(['Génesis', 'Hechos', 'Romanos']);
      expect(sorted(component, 'cycle')).toEqual(['Génesis', 'Hechos', 'Romanos']);
    });
  });

  describe('load errors', () => {
    it('shows the not-found message and returns to /teachers on a teacher 404', () => {
      const { snackOpen, navigate } = setup({ user$: throwError(() => httpError(404)) });
      expect(snackOpen).toHaveBeenCalledWith(
        NOT_FOUND_MESSAGE,
        'Cerrar',
        expect.objectContaining({ duration: 5000, panelClass: 'snackbar-error' })
      );
      expect(navigate).toHaveBeenCalledWith(['/teachers']);
    });

    it('reports an unknown teacher once when both requests answer 404', () => {
      const { snackOpen } = setup({
        user$: throwError(() => httpError(404)),
        courses$: throwError(() => httpError(404)),
      });
      expect(snackOpen).toHaveBeenCalledTimes(1);
      expect(snackOpen).toHaveBeenCalledWith(NOT_FOUND_MESSAGE, 'Cerrar', expect.anything());
    });

    it('shows the teacher load error and no card on another teacher failure', () => {
      const { fixture, snackOpen } = setup({ user$: throwError(() => httpError(500)) });
      expect(snackOpen).toHaveBeenCalledWith(
        TEACHER_LOAD_ERROR_MESSAGE,
        'Cerrar',
        expect.objectContaining({ duration: 5000, panelClass: 'snackbar-error' })
      );
      expect(el(fixture, 'teacher-detail-card')).toBeNull();
    });

    it('shows the courses load error and keeps the card when only the courses fail', () => {
      const { fixture, snackOpen } = setup({ courses$: throwError(() => httpError(500)) });
      expect(snackOpen).toHaveBeenCalledWith(
        COURSES_LOAD_ERROR_MESSAGE,
        'Cerrar',
        expect.objectContaining({ duration: 5000, panelClass: 'snackbar-error' })
      );
      expect(el(fixture, 'teacher-detail-card')).not.toBeNull();
    });

    it.each([401, 403])('shows no snackbar when a request answers %i', (status) => {
      const { snackOpen } = setup({
        user$: throwError(() => httpError(status)),
        courses$: throwError(() => httpError(status)),
      });
      expect(snackOpen).not.toHaveBeenCalled();
    });

    it('logs only the tag and the status', () => {
      const { warn } = setup({
        user$: throwError(() => httpError(500)),
        courses$: throwError(() => httpError(502)),
      });
      expect(warn).toHaveBeenCalledWith('[TeacherDetail] failed to load teacher', 500);
      expect(warn).toHaveBeenCalledWith('[TeacherDetail] failed to load courses', 502);
      for (const call of warn.mock.calls) {
        expect(call).toHaveLength(2);
        expect(typeof call[1]).toBe('number');
      }
    });
  });

  describe('export', () => {
    it('exports all rows with the table headers and displayed values', () => {
      const { component } = setup();
      const config = component.excelConfig();
      expect(config.entitySlug).toBe('teacher-courses');
      expect(config.sheetName).toBe('Cursos');
      expect(config.rows.length).toBe(3);
      expect(config.columns.map((c) => c.header)).toEqual([
        'Curso',
        'Categoría',
        'Nivel',
        'Ciclo',
        'Impartido',
        'Fecha de inicio',
        'Fecha de fin',
      ]);
      const values = (row: TeacherCourseRow) => config.columns.map((c) => c.value(row));
      expect(values(config.rows[0])).toEqual([
        'Romanos',
        'Nuevo Testamento',
        'Básico',
        '2026-A',
        'Lunes, 8:00 P.M.',
        '03/02/2026',
        '30/06/2026',
      ]);
      expect(values(config.rows[1])).toEqual(['Hechos', '', '', '2025-B', 'Viernes', '10/08/2025', '']);
      expect(values(config.rows[2])[4]).toBe('');
    });

    it('exports every row, not only the visible page', () => {
      const many = Array.from({ length: 12 }, (_, i) => makeCourse({ id: i + 1 }));
      const { component } = setup({ courses$: of(many) });
      expect(component.excelConfig().rows.length).toBe(12);
    });

    it('disables the export button while loading and when there are no courses', () => {
      const courses$ = new Subject<CourseDto[]>();
      const { component } = setup({ courses$ });
      expect(component.exportDisabled()).toBe(true);
      courses$.next([]);
      courses$.complete();
      expect(component.exportDisabled()).toBe(true);
    });

    it('enables the export button when there are courses', () => {
      const { component } = setup();
      expect(component.exportDisabled()).toBe(false);
    });
  });
});

describe('toTeacherCourseRow', () => {
  it('maps a complete course', () => {
    const dto = makeCourse();
    const row = toTeacherCourseRow(dto);
    expect(row).toMatchObject({
      id: 5,
      courseName: 'Romanos',
      categoryName: 'Nuevo Testamento',
      levelName: 'Básico',
      cycleName: '2026-A',
      startDateLabel: '03/02/2026',
      endDateLabel: '30/06/2026',
      raw: dto,
    });
    expect(row.schedule).toMatchObject({ label: 'Lunes, 8:00 P.M.', state: 'complete' });
  });

  it('shows UTC-midnight cycle dates as their calendar day, whatever the timezone', () => {
    const row = toTeacherCourseRow(
      makeCourse({
        cycle: {
          id: 9,
          description: 'Primavera 2027',
          startDate: '2027-01-01T00:00:00.000+00:00',
          endDate: '2027-03-31T00:00:00.000+00:00',
        },
      })
    );
    expect(row.startDateLabel).toBe('01/01/2027');
    expect(row.endDateLabel).toBe('31/03/2027');
  });

  it('reads the calendar day from a date-only value too', () => {
    const row = toTeacherCourseRow(
      makeCourse({ cycle: { id: 9, description: 'X', startDate: '2026-07-09', endDate: '' } })
    );
    expect(row.startDateLabel).toBe('09/07/2026');
  });

  it('uses — for an unparsable date instead of throwing', () => {
    const dto = makeCourse({
      cycle: { id: 1, description: 'X', startDate: 'not-a-date', endDate: '' },
    });
    const row = toTeacherCourseRow(dto);
    expect(row.startDateLabel).toBe('—');
    expect(row.endDateLabel).toBe('—');
  });
});
