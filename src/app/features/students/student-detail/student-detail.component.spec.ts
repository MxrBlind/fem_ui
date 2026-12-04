import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';

import { NOT_FOUND_MESSAGE } from '@core/errors/error-messages';
import { UserDto } from '@core/models/auth.model';
import { CycleService } from '@core/services/cycle.service';
import { EnrollmentService, toRow } from '@core/services/enrollment.service';
import { GradeService } from '@core/services/grade.service';
import { StudentService } from '@core/services/student.service';
import { EnrollmentDeleteConfirmComponent } from '@features/enrollments/enrollment-delete-confirm/enrollment-delete-confirm.component';
import { EnrollmentEditComponent } from '@features/enrollments/enrollment-edit/enrollment-edit.component';
import { EnrollmentDto } from '@features/enrollments/models/enrollment.model';
import { DOWNLOAD_ERROR_MESSAGE } from '@features/grades/grades.component';
import { toStudentRow } from '../shared/student-row.utils';
import { StudentDeleteConfirmComponent } from '../student-delete-confirm/student-delete-confirm.component';
import { StudentEditComponent } from '../student-edit/student-edit.component';
import {
  DELETE_ERROR_MESSAGE,
  DELETE_SUCCESS_MESSAGE,
  EMPTY_ENROLLMENTS_MESSAGE,
  ENROLLMENTS_LOAD_ERROR_MESSAGE,
  IN_PROGRESS_TOOLTIP,
  STUDENT_LOAD_ERROR_MESSAGE,
  StudentDetailComponent,
  UPCOMING_LABEL,
  UPCOMING_TOOLTIP,
} from './student-detail.component';

function makeUser(overrides: Partial<UserDto> = {}): UserDto {
  return {
    id: 42,
    username: 'marcos',
    profile: {
      name: 'Marcos',
      parentLastName: 'Reyes',
      motherLastName: 'Torres',
      church: 'Iglesia Emmanuel',
      email: 'marcos@mail.com',
    },
    ...overrides,
  };
}

function makeEnrollment(overrides: Partial<EnrollmentDto> = {}): EnrollmentDto {
  return {
    id: 9,
    active: false,
    grade: 95,
    startDate: '2026-02-03T12:00:00',
    student: makeUser(),
    course: {
      id: 5,
      credits: 4,
      subject: {
        code: 'ROM',
        description: 'Romanos',
        category: { title: 'Biblia', description: '', code: 'BIB' },
        level: {},
      },
      teacher: { id: 99, username: 'jp', profile: { name: 'Juan', parentLastName: 'Pérez' } },
      cycle: { id: 3, description: '2026-A', startDate: '', endDate: '' },
    },
    ...overrides,
  };
}

const ENROLLMENTS: EnrollmentDto[] = [
  makeEnrollment(),
  makeEnrollment({
    id: 8,
    active: true,
    grade: 0,
    startDate: '2025-08-10T12:00:00',
    course: {
      ...makeEnrollment().course!,
      subject: { ...makeEnrollment().course!.subject, description: 'Hechos' },
      teacher: { id: 98, username: 'x', profile: { name: '  ', parentLastName: '' } },
      cycle: { id: 2, description: '2025-B', startDate: '', endDate: '' },
    },
  }),
  makeEnrollment({
    id: 7,
    active: false,
    grade: 60,
    startDate: '2025-02-01T12:00:00',
    course: {
      ...makeEnrollment().course!,
      subject: { ...makeEnrollment().course!.subject, description: 'Génesis' },
      cycle: { id: 1, description: '2025-A', startDate: '', endDate: '' },
    },
  }),
];

interface SetupOptions {
  id?: string;
  user$?: Observable<UserDto>;
  enrollments$?: Observable<EnrollmentDto[]>;
}

interface Harness {
  fixture: ComponentFixture<StudentDetailComponent>;
  component: StudentDetailComponent;
  studentService: { getById: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn> };
  enrollmentService: {
    listByStudent: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  gradeService: { downloadCertificate: ReturnType<typeof vi.fn> };
  cycleService: { getCurrent: ReturnType<typeof vi.fn> };
  snackOpen: ReturnType<typeof vi.spyOn>;
  navigate: ReturnType<typeof vi.spyOn>;
  warn: ReturnType<typeof vi.spyOn>;
}

function setup(options: SetupOptions = {}): Harness {
  const studentService = {
    getById: vi.fn(() => options.user$ ?? of(makeUser())),
    delete: vi.fn(() => of(undefined)),
  };
  const enrollmentService = {
    listByStudent: vi.fn(() => options.enrollments$ ?? of(ENROLLMENTS)),
    delete: vi.fn(() => of(undefined)),
  };
  const gradeService = {
    downloadCertificate: vi.fn(() => of(new Blob(['%PDF']))),
  };
  // Provided only to prove the page never asks for a cycle.
  const cycleService = { getCurrent: vi.fn() };

  TestBed.configureTestingModule({
    imports: [StudentDetailComponent],
    providers: [
      provideAnimationsAsync(),
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: convertToParamMap({ id: options.id ?? '42' }) } },
      },
      { provide: StudentService, useValue: studentService },
      { provide: EnrollmentService, useValue: enrollmentService },
      { provide: GradeService, useValue: gradeService },
      { provide: CycleService, useValue: cycleService },
    ],
  });

  const snackOpen = vi.spyOn(MatSnackBar.prototype, 'open').mockReturnValue({} as never);
  const navigate = vi
    .spyOn(TestBed.inject(Router), 'navigate')
    .mockResolvedValue(true);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

  const fixture = TestBed.createComponent(StudentDetailComponent);
  fixture.detectChanges();

  return {
    fixture,
    component: fixture.componentInstance,
    studentService,
    enrollmentService,
    gradeService,
    cycleService,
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
  const row = all(fixture, 'student-enrollment-row')[index];
  return Array.from(row.querySelectorAll('td')).map((td) => (td.textContent ?? '').trim());
}

describe('StudentDetailComponent', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('loading', () => {
    it('requests the student and the enrollments once with the route id', () => {
      const { studentService, enrollmentService } = setup();
      expect(studentService.getById).toHaveBeenCalledTimes(1);
      expect(studentService.getById).toHaveBeenCalledWith(42);
      expect(enrollmentService.listByStudent).toHaveBeenCalledTimes(1);
      expect(enrollmentService.listByStudent).toHaveBeenCalledWith(42);
    });

    it('shows the progress bar while either request is pending', () => {
      const user$ = new Subject<UserDto>();
      const enrollments$ = new Subject<EnrollmentDto[]>();
      const { fixture } = setup({ user$, enrollments$ });
      expect(fixture.debugElement.query(By.css('mat-progress-bar'))).toBeTruthy();

      user$.next(makeUser());
      user$.complete();
      fixture.detectChanges();
      expect(fixture.debugElement.query(By.css('mat-progress-bar'))).toBeTruthy();

      enrollments$.next(ENROLLMENTS);
      enrollments$.complete();
      fixture.detectChanges();
      expect(fixture.debugElement.query(By.css('mat-progress-bar'))).toBeFalsy();
    });

    it.each(['abc', '0', '-3', '1.5'])(
      'treats id "%s" as not found without any request',
      (id) => {
        const { studentService, enrollmentService, snackOpen, navigate } = setup({ id });
        expect(studentService.getById).not.toHaveBeenCalled();
        expect(enrollmentService.listByStudent).not.toHaveBeenCalled();
        expect(snackOpen).toHaveBeenCalledWith(
          NOT_FOUND_MESSAGE,
          'Cerrar',
          expect.objectContaining({ duration: 5000, panelClass: 'snackbar-error' })
        );
        expect(navigate).toHaveBeenCalledWith(['/students']);
      }
    );

    it('renders a back link to /students', () => {
      const { fixture } = setup();
      const back = el(fixture, 'student-detail-back') as HTMLAnchorElement;
      expect(back.getAttribute('href')).toBe('/students');
      expect(back.textContent).toContain('Volver a estudiantes');
    });
  });

  describe('profile card', () => {
    it('renders initials, full name, church and email', () => {
      const { fixture } = setup();
      expect(el(fixture, 'student-detail-avatar')?.textContent?.trim()).toBe('MR');
      expect(el(fixture, 'student-detail-avatar')?.getAttribute('aria-hidden')).toBe('true');
      expect(el(fixture, 'student-detail-name')?.textContent?.trim()).toBe(
        'Marcos Reyes Torres'
      );
      expect(el(fixture, 'student-detail-church')?.textContent?.trim()).toBe(
        'Iglesia Emmanuel'
      );
      expect(el(fixture, 'student-detail-email')?.textContent?.trim()).toBe('marcos@mail.com');
    });

    it('does not render blank church or email', () => {
      const { fixture } = setup({
        user$: of(
          makeUser({
            profile: { name: 'Ana', motherLastName: 'López', church: '   ', email: undefined },
          })
        ),
      });
      expect(el(fixture, 'student-detail-avatar')?.textContent?.trim()).toBe('A');
      expect(el(fixture, 'student-detail-name')?.textContent?.trim()).toBe('Ana López');
      expect(el(fixture, 'student-detail-church')).toBeNull();
      expect(el(fixture, 'student-detail-email')).toBeNull();
      expect(el(fixture, 'student-detail-card')?.textContent).not.toContain('—');
    });

    it('shows the person icon when there are no initials', () => {
      const { fixture } = setup({ user$: of(makeUser({ profile: undefined })) });
      const avatar = el(fixture, 'student-detail-avatar');
      expect(avatar?.querySelector('mat-icon')?.textContent?.trim()).toBe('person');
      expect(el(fixture, 'student-detail-name')).toBeNull();
    });
  });

  describe('edit student', () => {
    it('opens the edit dialog with the loaded user', () => {
      const { fixture } = setup();
      const { open } = mockDialog<UserDto>();
      el(fixture, 'student-detail-edit-btn')?.click();
      expect(open).toHaveBeenCalledWith(
        StudentEditComponent,
        expect.objectContaining({ data: { user: makeUser() }, width: '560px', restoreFocus: true })
      );
    });

    it('shows the updated user without another request', () => {
      const { fixture, studentService } = setup();
      const { closed } = mockDialog<UserDto>();
      el(fixture, 'student-detail-edit-btn')?.click();
      closed.next(makeUser({ profile: { ...makeUser().profile, church: 'Bethel' } }));
      fixture.detectChanges();
      expect(el(fixture, 'student-detail-church')?.textContent?.trim()).toBe('Bethel');
      expect(studentService.getById).toHaveBeenCalledTimes(1);
    });

    it('changes nothing when the dialog is cancelled', () => {
      const { fixture } = setup();
      const { closed } = mockDialog<UserDto>();
      el(fixture, 'student-detail-edit-btn')?.click();
      closed.next(undefined);
      fixture.detectChanges();
      expect(el(fixture, 'student-detail-church')?.textContent?.trim()).toBe('Iglesia Emmanuel');
    });
  });

  describe('delete student', () => {
    it('opens the confirmation with the student row', () => {
      const { fixture } = setup();
      const { open } = mockDialog<boolean>();
      el(fixture, 'student-detail-delete-btn')?.click();
      expect(open).toHaveBeenCalledWith(
        StudentDeleteConfirmComponent,
        expect.objectContaining({ data: { row: toStudentRow(makeUser()) }, width: '420px' })
      );
    });

    it('deletes, shows the success snackbar and goes back to the list', () => {
      const { fixture, studentService, snackOpen, navigate } = setup();
      const { closed } = mockDialog<boolean>();
      el(fixture, 'student-detail-delete-btn')?.click();
      closed.next(true);
      expect(studentService.delete).toHaveBeenCalledWith(42);
      expect(snackOpen).toHaveBeenCalledWith(DELETE_SUCCESS_MESSAGE, 'Cerrar', {
        duration: 3000,
      });
      expect(navigate).toHaveBeenCalledWith(['/students']);
    });

    it('disables both card buttons while the delete is in flight', () => {
      const { fixture, studentService } = setup();
      const pending = new Subject<void>();
      studentService.delete.mockReturnValue(pending);
      const { closed } = mockDialog<boolean>();
      el(fixture, 'student-detail-delete-btn')?.click();
      closed.next(true);
      fixture.detectChanges();
      expect((el(fixture, 'student-detail-edit-btn') as HTMLButtonElement).disabled).toBe(true);
      expect((el(fixture, 'student-detail-delete-btn') as HTMLButtonElement).disabled).toBe(true);
    });

    it('keeps the page and re-enables the buttons when the delete fails', () => {
      const { fixture, studentService, snackOpen, navigate } = setup();
      studentService.delete.mockReturnValue(throwError(() => httpError(500)));
      const { closed } = mockDialog<boolean>();
      el(fixture, 'student-detail-delete-btn')?.click();
      closed.next(true);
      fixture.detectChanges();
      expect(snackOpen).toHaveBeenCalledWith(DELETE_ERROR_MESSAGE, 'Cerrar', {
        duration: 5000,
        panelClass: 'snackbar-error',
      });
      expect(navigate).not.toHaveBeenCalled();
      expect((el(fixture, 'student-detail-delete-btn') as HTMLButtonElement).disabled).toBe(
        false
      );
    });

    it('sends no request when the confirmation is cancelled', () => {
      const { fixture, studentService } = setup();
      const { closed } = mockDialog<boolean>();
      el(fixture, 'student-detail-delete-btn')?.click();
      closed.next(false);
      expect(studentService.delete).not.toHaveBeenCalled();
    });
  });

  describe('enrollments table', () => {
    it('renders the columns in order', () => {
      const { fixture } = setup();
      const headers = fixture.debugElement
        .queryAll(By.css('th'))
        .map((th) => (th.nativeElement as HTMLElement).textContent?.trim());
      expect(headers).toEqual([
        'Curso',
        'Maestro',
        'Ciclo',
        'Fecha de inicio',
        'Calificación',
        'Acciones',
      ]);
    });

    it('renders the row values in backend order', () => {
      const { fixture } = setup();
      expect(all(fixture, 'student-enrollment-row').length).toBe(3);
      expect(rowCells(fixture, 0).slice(0, 5)).toEqual([
        'Romanos',
        'Juan Pérez',
        '2026-A',
        '03/02/2026',
        '95',
      ]);
      expect(rowCells(fixture, 1).slice(0, 5)).toEqual([
        'Hechos',
        '—',
        '2025-B',
        '10/08/2025',
        'En curso',
      ]);
      expect(rowCells(fixture, 2)[4]).toBe('No aprobado');
    });

    it('sorts by start date and by grade value', () => {
      const { component } = setup();
      const rows = component.dataSource.data;
      const accessor = component.dataSource.sortingDataAccessor;
      expect(accessor(rows[0], 'startDate')).toBe(new Date('2026-02-03T12:00:00').getTime());
      expect(accessor(rows[0], 'grade')).toBe(95);
      expect(accessor(rows[1], 'grade')).toBe(-1);
      expect(accessor(rows[2], 'grade')).toBe(-2);
      expect(accessor(rows[0], 'course')).toBe('Romanos');
    });

    it('paginates with 10/25/50, default 10', () => {
      const { component } = setup();
      expect(component.paginator?.pageSize).toBe(10);
      expect(component.paginator?.pageSizeOptions).toEqual([10, 25, 50]);
    });

    it('shows the empty state when there are no enrollments', () => {
      const { fixture } = setup({ enrollments$: of([]) });
      expect(el(fixture, 'student-enrollments-empty')?.textContent).toContain(
        EMPTY_ENROLLMENTS_MESSAGE
      );
      expect(all(fixture, 'student-enrollment-row').length).toBe(0);
    });
  });

  describe('certificate download', () => {
    it('enables the button only for inactive enrollments with a passing grade', () => {
      const { fixture } = setup();
      expect(all(fixture, 'certificate-btn').length).toBe(1);
      expect(all(fixture, 'certificate-btn-disabled').length).toBe(2);
      expect(all(fixture, 'certificate-btn-disabled')[0].getAttribute('disabled')).not.toBeNull();
    });

    it('downloads with the page student id and saves certificate_<id>.pdf', () => {
      const { fixture, gradeService } = setup();
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
      let filename = '';
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
        this: HTMLAnchorElement
      ) {
        filename = this.download;
      });

      el(fixture, 'certificate-btn')?.click();

      expect(gradeService.downloadCertificate).toHaveBeenCalledWith(9, 42);
      expect(filename).toBe('certificate_9.pdf');
    });

    it('shows a spinner while downloading and ignores a second click', () => {
      const { fixture, component, gradeService } = setup();
      const pending = new Subject<Blob>();
      gradeService.downloadCertificate.mockReturnValue(pending);
      const row = component.dataSource.data[0];

      component.onDownloadCertificate(row);
      fixture.detectChanges();
      expect(el(fixture, 'certificate-spinner')).toBeTruthy();
      expect(el(fixture, 'certificate-btn')).toBeNull();

      component.onDownloadCertificate(row);
      expect(gradeService.downloadCertificate).toHaveBeenCalledTimes(1);
    });

    it('ignores rows whose certificate is not available', () => {
      const { component, gradeService } = setup();
      component.onDownloadCertificate(component.dataSource.data[1]);
      expect(gradeService.downloadCertificate).not.toHaveBeenCalled();
    });

    it('shows the error snackbar and the button again when the download fails', () => {
      const { fixture, gradeService, snackOpen } = setup();
      gradeService.downloadCertificate.mockReturnValue(throwError(() => httpError(500)));
      el(fixture, 'certificate-btn')?.click();
      fixture.detectChanges();
      expect(snackOpen).toHaveBeenCalledWith(
        DOWNLOAD_ERROR_MESSAGE,
        'Cerrar',
        expect.objectContaining({ panelClass: 'snackbar-error' })
      );
      expect(el(fixture, 'certificate-btn')).toBeTruthy();
    });
  });

  describe('edit enrollment', () => {
    it('opens the enrollment edit dialog with the row enrollment', () => {
      const { fixture } = setup();
      const { open } = mockDialog<EnrollmentDto>();
      all(fixture, 'student-enrollment-edit-btn')[0].click();
      expect(open).toHaveBeenCalledWith(
        EnrollmentEditComponent,
        expect.objectContaining({ data: { enrollment: ENROLLMENTS[0] }, width: '480px' })
      );
    });

    it('reloads the enrollments after a save, without a page snackbar', () => {
      const { fixture, enrollmentService, snackOpen } = setup();
      const { closed } = mockDialog<EnrollmentDto>();
      enrollmentService.listByStudent.mockReturnValue(
        of([makeEnrollment({ grade: 88 }), ...ENROLLMENTS.slice(1)])
      );
      all(fixture, 'student-enrollment-edit-btn')[0].click();
      closed.next(makeEnrollment({ grade: 88 }));
      fixture.detectChanges();
      expect(enrollmentService.listByStudent).toHaveBeenCalledTimes(2);
      expect(rowCells(fixture, 0)[4]).toBe('88');
      expect(snackOpen).not.toHaveBeenCalled();
    });

    it('changes nothing when the dialog is cancelled', () => {
      const { fixture, enrollmentService } = setup();
      const { closed } = mockDialog<EnrollmentDto>();
      all(fixture, 'student-enrollment-edit-btn')[0].click();
      closed.next(undefined);
      expect(enrollmentService.listByStudent).toHaveBeenCalledTimes(1);
    });
  });

  describe('delete enrollment', () => {
    it('opens the confirmation with the enrollment summary row', () => {
      const { fixture } = setup();
      const { open } = mockDialog<boolean>();
      all(fixture, 'student-enrollment-delete-btn')[0].click();
      expect(open).toHaveBeenCalledWith(
        EnrollmentDeleteConfirmComponent,
        expect.objectContaining({ data: { row: toRow(ENROLLMENTS[0]) }, width: '420px' })
      );
    });

    it('deletes, reloads and shows the success snackbar', () => {
      const { fixture, enrollmentService, snackOpen } = setup();
      const { closed } = mockDialog<boolean>();
      enrollmentService.listByStudent.mockReturnValue(of(ENROLLMENTS.slice(1)));
      all(fixture, 'student-enrollment-delete-btn')[0].click();
      closed.next(true);
      fixture.detectChanges();
      expect(enrollmentService.delete).toHaveBeenCalledWith(9);
      expect(enrollmentService.listByStudent).toHaveBeenCalledTimes(2);
      expect(all(fixture, 'student-enrollment-row').length).toBe(2);
      expect(snackOpen).toHaveBeenCalledWith(DELETE_SUCCESS_MESSAGE, 'Cerrar', {
        duration: 3000,
      });
    });

    it('disables the row delete button while the request is in flight', () => {
      const { fixture, enrollmentService } = setup();
      enrollmentService.delete.mockReturnValue(new Subject<void>());
      const { closed } = mockDialog<boolean>();
      all(fixture, 'student-enrollment-delete-btn')[0].click();
      closed.next(true);
      fixture.detectChanges();
      const buttons = all(fixture, 'student-enrollment-delete-btn') as HTMLButtonElement[];
      expect(buttons[0].disabled).toBe(true);
      expect(buttons[1].disabled).toBe(false);
    });

    it('keeps the rows and shows the error snackbar when the delete fails', () => {
      const { fixture, enrollmentService, snackOpen } = setup();
      enrollmentService.delete.mockReturnValue(throwError(() => httpError(500)));
      const { closed } = mockDialog<boolean>();
      all(fixture, 'student-enrollment-delete-btn')[0].click();
      closed.next(true);
      fixture.detectChanges();
      expect(all(fixture, 'student-enrollment-row').length).toBe(3);
      expect(snackOpen).toHaveBeenCalledWith(DELETE_ERROR_MESSAGE, 'Cerrar', {
        duration: 5000,
        panelClass: 'snackbar-error',
      });
      expect(enrollmentService.listByStudent).toHaveBeenCalledTimes(1);
    });

    it('sends no request when the confirmation is cancelled', () => {
      const { fixture, enrollmentService } = setup();
      const { closed } = mockDialog<boolean>();
      all(fixture, 'student-enrollment-delete-btn')[0].click();
      closed.next(undefined);
      expect(enrollmentService.delete).not.toHaveBeenCalled();
    });

    it('labels every row action with the course name', () => {
      const { fixture } = setup();
      expect(all(fixture, 'student-enrollment-edit-btn')[0].getAttribute('aria-label')).toBe(
        'Editar inscripción de Romanos'
      );
      expect(all(fixture, 'student-enrollment-delete-btn')[0].getAttribute('aria-label')).toBe(
        'Eliminar inscripción de Romanos'
      );
      expect(el(fixture, 'certificate-btn')?.getAttribute('aria-label')).toBe(
        'Descargar certificado de Romanos'
      );
    });
  });

  describe('load errors', () => {
    it('navigates back with the not-found message when the student does not exist', () => {
      const { snackOpen, navigate } = setup({
        user$: throwError(() => httpError(404, 'ENTITY_NOT_FOUND')),
      });
      expect(snackOpen).toHaveBeenCalledWith(
        NOT_FOUND_MESSAGE,
        'Cerrar',
        expect.objectContaining({ panelClass: 'snackbar-error' })
      );
      expect(navigate).toHaveBeenCalledWith(['/students']);
    });

    it('shows only the not-found message when both requests answer 404', () => {
      const { snackOpen } = setup({
        user$: throwError(() => httpError(404, 'ENTITY_NOT_FOUND')),
        enrollments$: throwError(() => httpError(404, 'ENTITY_NOT_FOUND')),
      });
      expect(snackOpen).toHaveBeenCalledTimes(1);
      expect(snackOpen).toHaveBeenCalledWith(NOT_FOUND_MESSAGE, 'Cerrar', expect.anything());
    });

    it('shows the student load message and no card on other failures', () => {
      const { fixture, snackOpen, navigate } = setup({
        user$: throwError(() => httpError(500)),
      });
      fixture.detectChanges();
      expect(snackOpen).toHaveBeenCalledWith(
        STUDENT_LOAD_ERROR_MESSAGE,
        'Cerrar',
        expect.objectContaining({ duration: 5000, panelClass: 'snackbar-error' })
      );
      expect(el(fixture, 'student-detail-card')).toBeNull();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('keeps the card when only the enrollments fail', () => {
      const { fixture, snackOpen } = setup({ enrollments$: throwError(() => httpError(500)) });
      fixture.detectChanges();
      expect(el(fixture, 'student-detail-card')).toBeTruthy();
      expect(snackOpen).toHaveBeenCalledWith(
        ENROLLMENTS_LOAD_ERROR_MESSAGE,
        'Cerrar',
        expect.objectContaining({ duration: 5000, panelClass: 'snackbar-error' })
      );
    });

    it.each([401, 403])('shows no page snackbar on %i', (status) => {
      const { snackOpen } = setup({
        user$: throwError(() => httpError(status)),
        enrollments$: throwError(() => httpError(status)),
      });
      expect(snackOpen).not.toHaveBeenCalled();
    });

    it('logs only the status', () => {
      const { warn } = setup({ enrollments$: throwError(() => httpError(500)) });
      expect(warn).toHaveBeenCalledWith('[StudentDetail] failed to load enrollments', 500);
    });
  });

  describe('enrollment status', () => {
    function inCycle(
      flags: { current?: boolean; openForEnrollment?: boolean },
      overrides: Partial<EnrollmentDto> = {}
    ): EnrollmentDto {
      const base = makeEnrollment(overrides);
      const copy: EnrollmentDto = {
        ...base,
        course: { ...base.course!, cycle: { ...base.course!.cycle, ...flags } },
      };
      if (!('active' in overrides)) delete copy.active;
      return copy;
    }

    function gradeCell(fixture: ComponentFixture<unknown>, index: number): HTMLElement {
      return all(fixture, 'student-enrollment-row')[index].querySelectorAll('td')[4] as HTMLElement;
    }

    it('never asks for a cycle', () => {
      const { cycleService } = setup();
      expect(cycleService.getCurrent).not.toHaveBeenCalled();
    });

    it('marks a current-cycle enrollment as in progress', () => {
      const { fixture, component } = setup({
        enrollments$: of([inCycle({ current: true, openForEnrollment: false }, { grade: 95 })]),
      });
      const row = component.dataSource.data[0];
      expect(row.status).toBe('in-progress');
      expect(rowCells(fixture, 0)[4]).toBe('En curso');
      expect(row.gradeTooltip).toBe(IN_PROGRESS_TOOLTIP);
      expect(row.certificateEnabled).toBe(false);
      expect(row.certificateTooltip).toBe(IN_PROGRESS_TOOLTIP);
      expect(el(fixture, 'certificate-btn')).toBeNull();
    });

    it('marks an open-for-enrollment enrollment as upcoming instead of "No aprobado"', () => {
      const { fixture, component } = setup({
        enrollments$: of([inCycle({ current: false, openForEnrollment: true }, { grade: 0 })]),
      });
      const row = component.dataSource.data[0];
      expect(row.status).toBe('upcoming');
      expect(rowCells(fixture, 0)[4]).toBe(UPCOMING_LABEL);
      expect(row.gradeTooltip).toBe(UPCOMING_TOOLTIP);
      expect(row.certificateEnabled).toBe(false);
      expect(row.certificateTooltip).toBe(UPCOMING_TOOLTIP);
    });

    it('lets current win when both flags are true', () => {
      const { component } = setup({
        enrollments$: of([inCycle({ current: true, openForEnrollment: true })]),
      });
      expect(component.dataSource.data[0].status).toBe('in-progress');
    });

    it('lets active: true win over a cycle without flags', () => {
      const { component } = setup({ enrollments$: of([inCycle({}, { active: true })]) });
      expect(component.dataSource.data[0].status).toBe('in-progress');
    });

    it('keeps a past-cycle enrollment finished: grade, no tooltip, certificate by grade', () => {
      const { fixture, component } = setup({
        enrollments$: of([
          inCycle({ current: false, openForEnrollment: false }, { id: 4, grade: 77 }),
          inCycle({ current: false, openForEnrollment: false }, { id: 5, grade: 60 }),
        ]),
      });
      const [passed, failed] = component.dataSource.data;
      expect(passed.status).toBe('finished');
      expect(passed.gradeLabel).toBe('77');
      expect(passed.gradeTooltip).toBe('');
      expect(passed.certificateEnabled).toBe(true);
      expect(failed.gradeLabel).toBe('No aprobado');
      expect(failed.certificateEnabled).toBe(false);
      expect(failed.certificateTooltip).toBe('Certificado no disponible');
      expect(gradeCell(fixture, 1).textContent?.trim()).toBe('No aprobado');
    });

    it('binds the status tooltip to the grade label and to the disabled certificate', () => {
      const { fixture } = setup({
        enrollments$: of([inCycle({ openForEnrollment: true }, { grade: 0 }), inCycle({}, { grade: 85 })]),
      });
      const labels = fixture.debugElement.queryAll(By.css('[data-testid="grade-status"]'));
      const upcomingLabel = labels[0].injector.get(MatTooltip);
      expect(upcomingLabel.message).toBe(UPCOMING_TOOLTIP);
      expect(upcomingLabel.disabled).toBe(false);
      expect(labels[1].injector.get(MatTooltip).disabled).toBe(true);

      const disabledCert = fixture.debugElement.query(
        By.css('[data-testid="certificate-btn-disabled"]')
      ).parent!;
      expect(disabledCert.injector.get(MatTooltip).message).toBe(UPCOMING_TOOLTIP);
    });

    it('sorts "No aprobado" < "Próximo" < "En curso" < grades', () => {
      const { component } = setup({
        enrollments$: of([
          inCycle({ current: true }, { id: 1, grade: 0 }),
          inCycle({ openForEnrollment: true }, { id: 2, grade: 0 }),
          inCycle({}, { id: 3, grade: 50 }),
          inCycle({}, { id: 4, grade: 80 }),
        ]),
      });
      const accessor = component.dataSource.sortingDataAccessor;
      const values = component.dataSource.data.map((r) => Number(accessor(r, 'grade')));
      const [inProgress, upcoming, failed, passed] = values;
      expect(failed).toBeLessThan(upcoming);
      expect(upcoming).toBeLessThan(inProgress);
      expect(inProgress).toBeLessThan(passed);
    });
  });

  describe('excel export', () => {
    it('exports every enrollment with the table headers and values', () => {
      const many = Array.from({ length: 12 }, (_, i) => makeEnrollment({ id: i + 1 }));
      const { component } = setup({ enrollments$: of(many) });
      const config = component.excelConfig();
      expect(config.rows.length).toBe(12);
      expect(config.entitySlug).toBe('student-enrollments');
      expect(config.sheetName).toBe('Inscripciones');
      expect(config.columns.map((c) => c.header)).toEqual([
        'Curso',
        'Maestro',
        'Ciclo',
        'Fecha de inicio',
        'Calificación',
      ]);
      const values = config.columns.map((c) => c.value(config.rows[0]));
      expect(values).toEqual(['Romanos', 'Juan Pérez', '2026-A', '03/02/2026', '95']);
    });

    it('writes an empty cell instead of the dash', () => {
      const { component } = setup();
      const config = component.excelConfig();
      const teacher = config.columns.find((c) => c.header === 'Maestro')!;
      expect(teacher.value(config.rows[1])).toBe('');
    });

    it('disables the export button when there are no enrollments', () => {
      const { fixture } = setup({ enrollments$: of([]) });
      const button = el(fixture, 'student-enrollments-export-btn')?.querySelector('button');
      expect(button?.disabled).toBe(true);
    });
  });
});
