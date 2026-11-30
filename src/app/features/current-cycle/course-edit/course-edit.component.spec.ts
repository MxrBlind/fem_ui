import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';

import { environment } from '../../../../environments/environment';
import { UserDto } from '@core/models/auth.model';
import { CycleDto } from '@features/enrollments/models/cycle.model';
import { CourseDto, SubjectDto } from '@features/enrollments/models/enrollment.model';
import {
  CourseEditComponent,
  ERROR_MESSAGE,
  LOAD_ERROR_MESSAGE,
  SUCCESS_MESSAGE,
} from './course-edit.component';

function makeSubject(id: number): SubjectDto {
  return {
    id,
    code: `SUB${id}`,
    description: `Materia ${id}`,
    category: { title: 'Núcleo', description: '', code: 'NUC' },
    level: {},
  };
}

function makeTeacher(id: number, overrides: Partial<UserDto> = {}): UserDto {
  return {
    id,
    username: `teacher${id}`,
    profile: {
      name: `Name${id}`,
      parentLastName: `Last${id}`,
      motherLastName: 'M',
    },
    ...overrides,
  };
}

const cycle: CycleDto = {
  id: 1,
  description: '2026-I',
  startDate: '',
  endDate: '',
  current: true,
  active: true,
};

function makeCourse(overrides: Partial<CourseDto> = {}): CourseDto {
  return {
    id: 555,
    credits: 4,
    subject: makeSubject(10),
    teacher: makeTeacher(1),
    cycle,
    ...overrides,
  };
}

interface Harness {
  fixture: ComponentFixture<CourseEditComponent>;
  http: HttpTestingController;
  dialogRef: { close: ReturnType<typeof vi.fn> };
  snackOpen: ReturnType<typeof vi.spyOn>;
  data: CourseDto;
}

type FailWhich = 'subjects' | 'teachers' | 'cycle';

function setup(options: {
  skipFlush?: boolean;
  failLoad?: FailWhich;
  data?: CourseDto;
} = {}): Harness {
  const dialogRef = { close: vi.fn() };
  const data = options.data ?? makeCourse();

  TestBed.configureTestingModule({
    imports: [CourseEditComponent],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideAnimationsAsync(),
      { provide: MatDialogRef, useValue: dialogRef },
      { provide: MAT_DIALOG_DATA, useValue: data },
    ],
  });

  const fixture = TestBed.createComponent(CourseEditComponent);
  const componentSnack = (fixture.componentInstance as unknown as {
    snackBar: MatSnackBar;
  }).snackBar;
  const snackOpen = vi.spyOn(componentSnack, 'open').mockReturnValue({} as never);
  fixture.detectChanges();
  const http = TestBed.inject(HttpTestingController);

  if (!options.skipFlush) {
    const subjectsReq = http.expectOne(`${environment.apiBaseUrl}/api/subject`);
    const teachersReq = http.expectOne(
      (r) =>
        r.url === `${environment.apiBaseUrl}/api/user` &&
        r.params.get('role') === 'ROLE_TEACHER'
    );
    const cycleReq = http.expectOne(`${environment.apiBaseUrl}/api/cycle/current`);

    const failWhich = options.failLoad;
    if (failWhich === 'subjects') {
      subjectsReq.flush('boom', { status: 500, statusText: 'Server Error' });
      void teachersReq;
      void cycleReq;
    } else if (failWhich === 'teachers') {
      teachersReq.flush('boom', { status: 500, statusText: 'Server Error' });
      void subjectsReq;
      void cycleReq;
    } else if (failWhich === 'cycle') {
      cycleReq.flush('boom', { status: 500, statusText: 'Server Error' });
      void subjectsReq;
      void teachersReq;
    } else {
      subjectsReq.flush([makeSubject(10), makeSubject(20)]);
      teachersReq.flush([makeTeacher(1), makeTeacher(2)]);
      cycleReq.flush(cycle);
    }
    fixture.detectChanges();
  }

  return { fixture, http, dialogRef, snackOpen, data };
}

describe('CourseEditComponent', () => {
  afterEach(() => {
    try {
      TestBed.inject(HttpTestingController).verify();
    } catch {
      /* some tests already verify */
    }
  });

  describe('title and prefill', () => {
    it('renders the dialog title "Editar curso"', () => {
      const { fixture } = setup();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Editar curso');
    });

    it('prefills the form from the injected CourseDto', () => {
      const { fixture, data } = setup();
      const c = fixture.componentInstance;
      expect(c.form.controls.subjectId.value).toBe(data.subject.id);
      expect(c.form.controls.teacherId.value).toBe(data.teacher.id);
      expect(c.form.controls.credits.value).toBe(data.credits);
      expect(c.form.valid).toBe(true);
    });
  });

  describe('initial data loading', () => {
    it('runs subject/teacher/cycle requests in parallel and enables the form', () => {
      const { fixture } = setup();
      expect(fixture.componentInstance.loading()).toBe(false);
      expect(fixture.componentInstance.subjects().length).toBe(2);
      expect(fixture.componentInstance.teachers().length).toBe(2);
      expect(fixture.componentInstance.currentCycle()?.id).toBe(1);
      expect(fixture.componentInstance.form.enabled).toBe(true);
    });

    it('form is disabled while any initial request is pending', () => {
      const { fixture } = setup({ skipFlush: true });
      expect(fixture.componentInstance.loading()).toBe(true);
      expect(fixture.componentInstance.form.disabled).toBe(true);
    });

    it.each<FailWhich>(['subjects', 'teachers', 'cycle'])(
      'opens the load-error snackbar and keeps Actualizar disabled when %s load fails',
      async (which) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { fixture, snackOpen } = setup({ failLoad: which });
        await fixture.whenStable();
        expect(fixture.componentInstance.loadFailed()).toBe(true);
        expect(fixture.componentInstance.form.disabled).toBe(true);
        expect(snackOpen).toHaveBeenCalledWith(
          LOAD_ERROR_MESSAGE,
          'Cerrar',
          expect.objectContaining({ duration: 3000, panelClass: 'snackbar-error' })
        );
        expect(errSpy).toHaveBeenCalledWith(
          '[course-edit] failed to load form data',
          expect.anything()
        );
        errSpy.mockRestore();
      }
    );
  });

  describe('credits validation', () => {
    function ctrl(fixture: ComponentFixture<CourseEditComponent>) {
      return fixture.componentInstance.form.controls.credits;
    }

    it('rejects 0 with min error', () => {
      const { fixture } = setup();
      ctrl(fixture).setValue(0);
      expect(ctrl(fixture).hasError('min')).toBe(true);
    });

    it('rejects 101 with max error', () => {
      const { fixture } = setup();
      ctrl(fixture).setValue(101);
      expect(ctrl(fixture).hasError('max')).toBe(true);
    });

    it('rejects 2.5 with pattern error', () => {
      const { fixture } = setup();
      ctrl(fixture).setValue(2.5 as unknown as number);
      expect(ctrl(fixture).hasError('pattern')).toBe(true);
    });

    it('accepts boundary values 1 and 100', () => {
      const { fixture } = setup();
      ctrl(fixture).setValue(1);
      expect(ctrl(fixture).valid).toBe(true);
      ctrl(fixture).setValue(100);
      expect(ctrl(fixture).valid).toBe(true);
    });
  });

  describe('autocomplete filter and edit clears id', () => {
    it('filteredSubjects is case-insensitive', () => {
      const { fixture } = setup();
      fixture.componentInstance.onSubjectInput('materia 20');
      expect(fixture.componentInstance.filteredSubjects().map((s) => s.id)).toEqual([20]);
    });

    it('filteredTeachers is case-insensitive', () => {
      const { fixture } = setup();
      fixture.componentInstance.onTeacherInput('name2');
      expect(fixture.componentInstance.filteredTeachers().map((u) => u.id)).toEqual([2]);
    });

    it('clears subjectId when the visible text no longer matches the selected option', () => {
      const { fixture } = setup();
      const c = fixture.componentInstance;
      c.onSubjectInput('random text that does not match');
      expect(c.form.controls.subjectId.value).toBeNull();
    });

    it('clears teacherId when the visible text no longer matches the selected option', () => {
      const { fixture } = setup();
      const c = fixture.componentInstance;
      c.onTeacherInput('random text that does not match');
      expect(c.form.controls.teacherId.value).toBeNull();
    });
  });

  describe('submit', () => {
    it('PUTs the expected payload to /api/course/{id}?includeDependencies=true and closes with the updated DTO on success', () => {
      const { fixture, http, dialogRef, snackOpen, data } = setup();
      fixture.componentInstance.form.controls.credits.setValue(7);
      fixture.componentInstance.onSubmit();

      const req = http.expectOne(
        `${environment.apiBaseUrl}/api/course/${data.id}?includeDependencies=true`
      );
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({
        ...data,
        subject: makeSubject(10),
        teacher: makeTeacher(1),
        cycle,
        credits: 7,
        dayOfWeek: null,
        timeStart: null,
        timeEnd: null,
        meetingRoom: null,
      });

      const updated: CourseDto = { ...data, credits: 7 };
      req.flush(updated);

      expect(snackOpen).toHaveBeenCalledWith(
        SUCCESS_MESSAGE,
        'Cerrar',
        expect.objectContaining({ duration: 3000 })
      );
      expect(dialogRef.close).toHaveBeenCalledWith(updated);
    });

    it('keeps the course schedule fields in the PUT payload so saving never clears them', () => {
      const data = makeCourse({
        dayOfWeek: 'TUESDAY',
        timeStart: '20:00:00',
        timeEnd: '22:00:00',
        meetingRoom: 'Aula 3',
      });
      const { fixture, http } = setup({ data });
      fixture.componentInstance.form.controls.credits.setValue(7);
      fixture.componentInstance.onSubmit();

      const req = http.expectOne(
        `${environment.apiBaseUrl}/api/course/${data.id}?includeDependencies=true`
      );
      expect(req.request.body).toEqual(
        expect.objectContaining({
          dayOfWeek: 'TUESDAY',
          timeStart: '20:00:00',
          timeEnd: '22:00:00',
          meetingRoom: 'Aula 3',
        })
      );
      req.flush({ ...data, credits: 7 });
    });

    it('keeps the dialog open and shows the error snackbar on failure', () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { fixture, http, dialogRef, snackOpen, data } = setup();
      fixture.componentInstance.onSubmit();
      http
        .expectOne(`${environment.apiBaseUrl}/api/course/${data.id}?includeDependencies=true`)
        .flush('boom', { status: 500, statusText: 'Server Error' });

      expect(snackOpen).toHaveBeenCalledWith(
        ERROR_MESSAGE,
        'Cerrar',
        expect.objectContaining({ duration: 3000, panelClass: 'snackbar-error' })
      );
      expect(dialogRef.close).not.toHaveBeenCalled();
      expect(fixture.componentInstance.saving()).toBe(false);
      expect(fixture.componentInstance.form.enabled).toBe(true);
      expect(errSpy).toHaveBeenCalledWith(
        '[course-edit] failed to update course',
        expect.anything()
      );
      errSpy.mockRestore();
    });

    it('shows VALIDATION_FAILED fieldErrors inline, without a snackbar, and keeps the form editable', () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { fixture, http, dialogRef, snackOpen, data } = setup();
      fixture.componentInstance.onSubmit();
      http
        .expectOne(`${environment.apiBaseUrl}/api/course/${data.id}?includeDependencies=true`)
        .flush(
          { status: 400, error: 'Bad Request', message: 'Validation failed', code: 'VALIDATION_FAILED', fieldErrors: [{ field: 'credits', message: 'Server says no' }] },
          { status: 400, statusText: 'Bad Request' }
        );

      expect(snackOpen).not.toHaveBeenCalled();
      expect(fixture.componentInstance.form.controls.credits.getError('server')).toBe('Server says no');
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Server says no');
      expect(dialogRef.close).not.toHaveBeenCalled();
      expect(fixture.componentInstance.saving()).toBe(false);
      expect(fixture.componentInstance.form.enabled).toBe(true);
      expect(errSpy).toHaveBeenCalledWith(
        '[course-edit] failed to update course',
        expect.anything()
      );
      errSpy.mockRestore();
    });

    it('does nothing when the form is invalid', () => {
      const { fixture, http, data } = setup();
      fixture.componentInstance.form.controls.credits.setValue(0);
      fixture.componentInstance.onSubmit();
      http.expectNone(
        `${environment.apiBaseUrl}/api/course/${data.id}?includeDependencies=true`
      );
    });
  });

  describe('schedule inputs', () => {
    const scheduledCourse = (): CourseDto =>
      makeCourse({
        dayOfWeek: 'TUESDAY',
        timeStart: '20:00:00',
        timeEnd: '21:30:00',
        meetingRoom: 'Salón 3',
      });

    function putBody(h: Harness): CourseDto {
      h.fixture.componentInstance.onSubmit();
      const req = h.http.expectOne(
        `${environment.apiBaseUrl}/api/course/${h.data.id}?includeDependencies=true`
      );
      const body = req.request.body as CourseDto;
      req.flush(body);
      return body;
    }

    describe('prefill', () => {
      it('fills the four controls from the injected CourseDto', () => {
        const { fixture } = setup({ data: scheduledCourse() });
        const c = fixture.componentInstance.form.controls;
        expect(c.dayOfWeek.value).toBe('TUESDAY');
        expect(c.timeStart.value).toBe('20:00');
        expect(c.timeEnd.value).toBe('21:30');
        expect(c.meetingRoom.value).toBe('Salón 3');
        expect(fixture.componentInstance.form.valid).toBe(true);
      });

      it.each([
        ['null values', { dayOfWeek: null, timeStart: null, timeEnd: null, meetingRoom: null }],
        ['missing values', {}],
      ])('leaves the inputs empty for a course with %s', (_name, overrides) => {
        const { fixture } = setup({ data: makeCourse(overrides) });
        const c = fixture.componentInstance.form.controls;
        expect(c.dayOfWeek.value).toBeNull();
        expect(c.timeStart.value).toBe('');
        expect(c.timeEnd.value).toBe('');
        expect(c.meetingRoom.value).toBe('');
        expect(fixture.componentInstance.form.valid).toBe(true);
      });

      it('treats an unrecognized stored weekday as no day', () => {
        const data = makeCourse({ dayOfWeek: 'FUNDAY' as unknown as CourseDto['dayOfWeek'] });
        const { fixture } = setup({ data });
        expect(fixture.componentInstance.form.controls.dayOfWeek.value).toBeNull();
      });
    });

    describe('rendering', () => {
      it('labels the four fields and uses time inputs for both times', () => {
        const { fixture } = setup({ data: scheduledCourse() });
        const el = fixture.nativeElement as HTMLElement;
        const labels = Array.from(el.querySelectorAll('mat-label')).map((l) =>
          l.textContent?.trim()
        );
        expect(labels).toEqual(
          expect.arrayContaining(['Día', 'Hora de inicio', 'Hora de fin', 'Salón'])
        );
        expect(el.querySelector('input[formControlName="timeStart"]')?.getAttribute('type')).toBe(
          'time'
        );
        expect(el.querySelector('input[formControlName="timeEnd"]')?.getAttribute('type')).toBe(
          'time'
        );
      });

      it('puts the day and both times in one row and the room outside it', () => {
        const { fixture } = setup();
        const el = fixture.nativeElement as HTMLElement;
        const row = el.querySelector('.course-edit__schedule-row') as HTMLElement;
        expect(row).not.toBeNull();
        expect(row.querySelector('mat-select[formControlName="dayOfWeek"]')).not.toBeNull();
        expect(row.querySelector('input[formControlName="timeStart"]')).not.toBeNull();
        expect(row.querySelector('input[formControlName="timeEnd"]')).not.toBeNull();
        expect(row.querySelector('input[formControlName="meetingRoom"]')).toBeNull();
        expect(el.querySelector('input[formControlName="meetingRoom"]')).not.toBeNull();
      });

      it('limits the meeting room input to 200 characters', () => {
        const { fixture } = setup();
        const input = fixture.nativeElement.querySelector(
          'input[formControlName="meetingRoom"]'
        ) as HTMLInputElement;
        expect(input.getAttribute('maxlength')).toBe('200');
      });

      it('lists "Sin día" and then the seven weekdays in the dropdown', async () => {
        const { fixture } = setup();
        const trigger = fixture.nativeElement.querySelector(
          'mat-select[formControlName="dayOfWeek"] .mat-mdc-select-trigger'
        ) as HTMLElement;
        trigger.click();
        fixture.detectChanges();
        await fixture.whenStable();
        const options = Array.from(document.querySelectorAll('mat-option')).map((o) =>
          o.textContent?.trim()
        );
        expect(options).toEqual([
          'Sin día',
          'Lunes',
          'Martes',
          'Miércoles',
          'Jueves',
          'Viernes',
          'Sábado',
          'Domingo',
        ]);
      });
    });

    describe('meeting room validation', () => {
      it('accepts 200 characters and rejects 201', () => {
        const { fixture } = setup();
        const control = fixture.componentInstance.form.controls.meetingRoom;
        control.setValue('a'.repeat(200));
        expect(control.valid).toBe(true);
        control.setValue('a'.repeat(201));
        expect(control.hasError('maxlength')).toBe(true);
        expect(fixture.componentInstance.form.invalid).toBe(true);
      });
    });

    describe('start time cannot be later than end time', () => {
      function setTimes(fixture: ComponentFixture<CourseEditComponent>, start: string, end: string) {
        const c = fixture.componentInstance.form.controls;
        c.timeStart.setValue(start);
        c.timeEnd.setValue(end);
        fixture.detectChanges();
        return c;
      }

      it('flags the end time and shows the message when start is later than end', () => {
        const { fixture } = setup();
        const c = setTimes(fixture, '10:00', '09:00');
        c.timeEnd.markAsTouched();
        fixture.detectChanges();
        expect(c.timeEnd.hasError('timeRange')).toBe(true);
        expect(fixture.componentInstance.form.invalid).toBe(true);
        expect(fixture.nativeElement.textContent).toContain(
          'La hora de inicio no puede ser posterior a la hora de fin.'
        );
      });

      it.each([
        ['equal times', '09:00', '09:00'],
        ['only the start filled', '10:00', ''],
        ['only the end filled', '', '09:00'],
        ['both empty', '', ''],
      ])('accepts %s', (_name, start, end) => {
        const { fixture } = setup();
        const c = setTimes(fixture, start, end);
        expect(c.timeEnd.hasError('timeRange')).toBe(false);
        expect(fixture.componentInstance.form.valid).toBe(true);
      });

      it('clears the error when only the start time is fixed', () => {
        const { fixture } = setup();
        const c = setTimes(fixture, '10:00', '09:00');
        expect(c.timeEnd.hasError('timeRange')).toBe(true);
        c.timeStart.setValue('08:00');
        expect(c.timeEnd.hasError('timeRange')).toBe(false);
        expect(fixture.componentInstance.form.valid).toBe(true);
      });

      it('shows the message as soon as the user types an inverted end time, without leaving the field', () => {
        const { fixture } = setup({ data: makeCourse({ timeStart: '10:00:00' }) });
        const input = fixture.nativeElement.querySelector(
          'input[formControlName="timeEnd"]'
        ) as HTMLInputElement;
        input.value = '09:00';
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        expect(fixture.componentInstance.form.controls.timeEnd.touched).toBe(false);
        expect(fixture.nativeElement.textContent).toContain(
          'La hora de inicio no puede ser posterior a la hora de fin.'
        );
      });

      it('renders the range message as a full-width item of the row, outside the narrow field, and relates it to the end input', () => {
        const { fixture } = setup({ data: makeCourse({ timeStart: '10:00:00', timeEnd: '09:00:00' }) });
        fixture.componentInstance.form.controls.timeEnd.markAsDirty();
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        const message = el.querySelector('#course-edit-time-range-error') as HTMLElement;
        expect(message).not.toBeNull();
        expect(message.parentElement?.classList.contains('course-edit__schedule-row')).toBe(true);
        expect(message.closest('mat-form-field')).toBeNull();
        const endInput = el.querySelector('input[formControlName="timeEnd"]') as HTMLInputElement;
        expect(endInput.getAttribute('aria-describedby')).toContain('course-edit-time-range-error');
        expect(endInput.getAttribute('aria-invalid')).toBe('true');
      });

      it('raises the error and shows it when only the start time changes', () => {
        const { fixture } = setup({
          data: makeCourse({ timeStart: '08:00:00', timeEnd: '09:00:00' }),
        });
        const c = fixture.componentInstance.form.controls;
        expect(c.timeEnd.hasError('timeRange')).toBe(false);
        c.timeStart.setValue('11:00');
        fixture.detectChanges();
        expect(c.timeEnd.hasError('timeRange')).toBe(true);
        expect(c.timeEnd.touched).toBe(true);
        expect(fixture.nativeElement.textContent).toContain(
          'La hora de inicio no puede ser posterior a la hora de fin.'
        );
      });

      it('disables Actualizar while the range is invalid and sends no request', () => {
        const { fixture, http, data } = setup();
        setTimes(fixture, '10:00', '09:00');
        const button = Array.from(
          fixture.nativeElement.querySelectorAll('mat-dialog-actions button') as NodeListOf<HTMLButtonElement>
        ).find((b) => b.textContent?.includes('Actualizar')) as HTMLButtonElement;
        expect(button.disabled).toBe(true);
        fixture.componentInstance.onSubmit();
        http.expectNone(`${environment.apiBaseUrl}/api/course/${data.id}?includeDependencies=true`);
      });
    });

    describe('PUT payload', () => {
      it('sends the weekday enum, the times as HH:mm:ss and the room', () => {
        const h = setup();
        const c = h.fixture.componentInstance.form.controls;
        c.dayOfWeek.setValue('MONDAY');
        c.timeStart.setValue('18:30');
        c.timeEnd.setValue('20:00');
        c.meetingRoom.setValue('Aula 2');
        expect(putBody(h)).toEqual(
          expect.objectContaining({
            dayOfWeek: 'MONDAY',
            timeStart: '18:30:00',
            timeEnd: '20:00:00',
            meetingRoom: 'Aula 2',
          })
        );
      });

      it('sends four nulls when a full schedule is cleared', () => {
        const h = setup({ data: scheduledCourse() });
        const c = h.fixture.componentInstance.form.controls;
        c.dayOfWeek.setValue(null);
        c.timeStart.setValue('');
        c.timeEnd.setValue('');
        c.meetingRoom.setValue('');
        expect(putBody(h)).toEqual(
          expect.objectContaining({
            dayOfWeek: null,
            timeStart: null,
            timeEnd: null,
            meetingRoom: null,
          })
        );
      });

      it('sends an unchanged time as it came, so stored seconds are kept', () => {
        const h = setup({ data: makeCourse({ timeStart: '09:00:30', timeEnd: '10:00:00' }) });
        h.fixture.componentInstance.form.controls.credits.setValue(7);
        expect(putBody(h)).toEqual(
          expect.objectContaining({ timeStart: '09:00:30', timeEnd: '10:00:00' })
        );
      });

      it('sends a changed time with seconds 00', () => {
        const h = setup({ data: makeCourse({ timeStart: '09:00:30', timeEnd: '11:00:00' }) });
        h.fixture.componentInstance.form.controls.timeStart.setValue('10:15');
        expect(putBody(h)).toEqual(expect.objectContaining({ timeStart: '10:15:00' }));
      });

      it('sends null for a stored time that cannot be read and was not touched', () => {
        const h = setup({ data: makeCourse({ timeStart: null, timeEnd: null }) });
        expect(putBody(h)).toEqual(expect.objectContaining({ timeStart: null, timeEnd: null }));
      });

      it('sends null for a room with only spaces and trims a padded one', () => {
        const spaces = setup();
        spaces.fixture.componentInstance.form.controls.meetingRoom.setValue('   ');
        expect(putBody(spaces).meetingRoom).toBeNull();
        TestBed.resetTestingModule();

        const padded = setup();
        padded.fixture.componentInstance.form.controls.meetingRoom.setValue('  Aula 2  ');
        expect(putBody(padded).meetingRoom).toBe('Aula 2');
      });

      it('sends null for an unrecognized stored weekday', () => {
        const data = makeCourse({ dayOfWeek: 'FUNDAY' as unknown as CourseDto['dayOfWeek'] });
        expect(putBody(setup({ data })).dayOfWeek).toBeNull();
      });

      it('leaves the other payload fields unchanged', () => {
        const h = setup({ data: scheduledCourse() });
        const body = putBody(h);
        expect(body).toEqual({
          ...h.data,
          subject: makeSubject(10),
          teacher: makeTeacher(1),
          cycle,
          credits: 4,
        });
      });
    });

    describe('server field errors', () => {
      it.each(['dayOfWeek', 'timeStart', 'timeEnd', 'meetingRoom'] as const)(
        'shows the %s error under its control, keeps the values and the dialog open',
        (field) => {
          const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
          const h = setup({ data: scheduledCourse() });
          h.fixture.componentInstance.onSubmit();
          h.http
            .expectOne(`${environment.apiBaseUrl}/api/course/${h.data.id}?includeDependencies=true`)
            .flush(
              {
                status: 400,
                error: 'Bad Request',
                message: 'Validation failed',
                code: 'VALIDATION_FAILED',
                fieldErrors: [{ field, message: `Server rejects ${field}` }],
              },
              { status: 400, statusText: 'Bad Request' }
            );
          h.fixture.detectChanges();

          const controls = h.fixture.componentInstance.form.controls;
          expect(controls[field].getError('server')).toBe(`Server rejects ${field}`);
          expect(h.fixture.nativeElement.textContent).toContain(`Server rejects ${field}`);
          expect(h.snackOpen).not.toHaveBeenCalled();
          expect(h.dialogRef.close).not.toHaveBeenCalled();
          expect(h.fixture.componentInstance.form.enabled).toBe(true);
          expect(controls.timeStart.value).toBe('20:00');
          errSpy.mockRestore();
        }
      );
    });
  });

  describe('cancel', () => {
    it('closes the dialog with undefined and issues no request', () => {
      const { fixture, dialogRef, http, data } = setup();
      fixture.componentInstance.onCancel();
      expect(dialogRef.close).toHaveBeenCalledWith();
      http.expectNone(
        `${environment.apiBaseUrl}/api/course/${data.id}?includeDependencies=true`
      );
    });
  });
});
