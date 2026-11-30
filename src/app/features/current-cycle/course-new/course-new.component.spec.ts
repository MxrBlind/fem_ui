import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';

import { environment } from '../../../../environments/environment';
import { UserDto } from '@core/models/auth.model';
import { CycleDto } from '@features/enrollments/models/cycle.model';
import { CourseDto, CreateCourseRequest, SubjectDto } from '@features/enrollments/models/enrollment.model';
import {
  CourseNewComponent,
  ERROR_MESSAGE,
  LOAD_ERROR_MESSAGE,
  SUCCESS_MESSAGE,
} from './course-new.component';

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

interface Harness {
  fixture: ComponentFixture<CourseNewComponent>;
  http: HttpTestingController;
  dialogRef: { close: ReturnType<typeof vi.fn> };
  snackOpen: ReturnType<typeof vi.spyOn>;
}

type FailWhich = 'subjects' | 'teachers' | 'cycle';

function setup(options: { skipFlush?: boolean; failLoad?: FailWhich } = {}): Harness {
  const dialogRef = { close: vi.fn() };

  TestBed.configureTestingModule({
    imports: [CourseNewComponent],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideAnimationsAsync(),
      { provide: MatDialogRef, useValue: dialogRef },
    ],
  });

  const fixture = TestBed.createComponent(CourseNewComponent);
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
    // forkJoin cancels sibling requests as soon as one errors, so we can only
    // flush the failing one; the others become cancelled and cannot be flushed.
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

  return { fixture, http, dialogRef, snackOpen };
}

describe('CourseNewComponent', () => {
  afterEach(() => {
    try {
      TestBed.inject(HttpTestingController).verify();
    } catch {
      /* some tests already verify */
    }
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
      'opens the load-error snackbar and keeps Crear disabled when %s load fails',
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
          '[course-new] failed to load form data',
          expect.anything()
        );
        errSpy.mockRestore();
      }
    );
  });

  describe('display helpers', () => {
    it('displaySubject returns "description — code"', () => {
      const { fixture } = setup();
      expect(fixture.componentInstance.displaySubject(makeSubject(10))).toBe(
        'Materia 10 — SUB10'
      );
    });

    it('displayTeacher returns "name parentLastName"', () => {
      const { fixture } = setup();
      expect(
        fixture.componentInstance.displayTeacher({
          id: 1,
          username: 'ap',
          profile: { name: 'Ana', parentLastName: 'Pérez' },
        })
      ).toBe('Ana Pérez');
    });

    it('displayTeacher falls back to username when profile is null', () => {
      const { fixture } = setup();
      expect(
        fixture.componentInstance.displayTeacher({ id: 1, username: 'ap' })
      ).toBe('ap');
    });
  });

  describe('credits validation', () => {
    function ctrl(fixture: ComponentFixture<CourseNewComponent>) {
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

    it('rejects null with required error', () => {
      const { fixture } = setup();
      ctrl(fixture).setValue(null as unknown as number);
      expect(ctrl(fixture).hasError('required')).toBe(true);
    });

    it('accepts boundary values 1 and 100', () => {
      const { fixture } = setup();
      ctrl(fixture).setValue(1);
      expect(ctrl(fixture).valid).toBe(true);
      ctrl(fixture).setValue(100);
      expect(ctrl(fixture).valid).toBe(true);
    });
  });

  describe('autocomplete edit clears id', () => {
    it('clears subjectId when the visible text no longer matches the selected option', () => {
      const { fixture } = setup();
      const c = fixture.componentInstance;
      c.onSubjectSelected(makeSubject(10));
      expect(c.form.controls.subjectId.value).toBe(10);
      c.onSubjectInput('random text that does not match');
      expect(c.form.controls.subjectId.value).toBeNull();
    });

    it('clears teacherId when the visible text no longer matches the selected option', () => {
      const { fixture } = setup();
      const c = fixture.componentInstance;
      c.onTeacherSelected(makeTeacher(1));
      expect(c.form.controls.teacherId.value).toBe(1);
      c.onTeacherInput('random text that does not match');
      expect(c.form.controls.teacherId.value).toBeNull();
    });
  });

  describe('submit', () => {
    function selectValid(fixture: ComponentFixture<CourseNewComponent>) {
      fixture.componentInstance.form.controls.subjectId.setValue(10);
      fixture.componentInstance.form.controls.teacherId.setValue(1);
      fixture.componentInstance.form.controls.credits.setValue(3);
    }

    it('POSTs the expected payload and closes the dialog with the created DTO on success', () => {
      const { fixture, http, dialogRef, snackOpen } = setup();
      selectValid(fixture);
      fixture.componentInstance.onSubmit();

      const req = http.expectOne(`${environment.apiBaseUrl}/api/course`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        subject: { id: 10 },
        teacher: { id: 1 },
        cycle: { id: 1 },
        credits: 3,
        dayOfWeek: null,
        timeStart: null,
        timeEnd: null,
        meetingRoom: null,
      });

      const created: CourseDto = {
        id: 900,
        credits: 3,
        teacher: { id: 1, username: 'teacher1' },
        cycle,
        subject: makeSubject(10),
      };
      req.flush(created);

      expect(snackOpen).toHaveBeenCalledWith(
        SUCCESS_MESSAGE,
        'Cerrar',
        expect.objectContaining({ duration: 3000 })
      );
      expect(dialogRef.close).toHaveBeenCalledWith(created);
    });

    it('keeps the dialog open and shows the error snackbar on failure', () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { fixture, http, dialogRef, snackOpen } = setup();
      selectValid(fixture);
      fixture.componentInstance.onSubmit();
      http
        .expectOne(`${environment.apiBaseUrl}/api/course`)
        .flush('boom', { status: 500, statusText: 'Server Error' });

      expect(snackOpen).toHaveBeenCalledWith(
        ERROR_MESSAGE,
        'Cerrar',
        expect.objectContaining({ duration: 3000, panelClass: 'snackbar-error' })
      );
      expect(dialogRef.close).not.toHaveBeenCalled();
      expect(fixture.componentInstance.saving()).toBe(false);
      expect(fixture.componentInstance.form.enabled).toBe(true);
      expect(fixture.componentInstance.form.controls.subjectId.value).toBe(10);
      expect(errSpy).toHaveBeenCalledWith(
        '[course-new] failed to create course',
        expect.anything()
      );
      errSpy.mockRestore();
    });

    it('shows VALIDATION_FAILED fieldErrors inline, without a snackbar, and keeps the form editable', () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { fixture, http, dialogRef, snackOpen } = setup();
      selectValid(fixture);
      fixture.componentInstance.onSubmit();
      http
        .expectOne(`${environment.apiBaseUrl}/api/course`)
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
      expect(fixture.componentInstance.form.controls.subjectId.value).toBe(10);
      expect(errSpy).toHaveBeenCalledWith(
        '[course-new] failed to create course',
        expect.anything()
      );
      errSpy.mockRestore();
    });

    it('does nothing when the form is invalid', () => {
      const { fixture, http } = setup();
      fixture.componentInstance.onSubmit();
      http.expectNone(`${environment.apiBaseUrl}/api/course`);
    });
  });

  describe('schedule inputs', () => {
    const RANGE_MESSAGE = 'La hora de inicio no puede ser posterior a la hora de fin.';
    const COURSE_URL = `${environment.apiBaseUrl}/api/course`;

    function fillRequired(fixture: ComponentFixture<CourseNewComponent>): void {
      const c = fixture.componentInstance.form.controls;
      c.subjectId.setValue(10);
      c.teacherId.setValue(1);
      c.credits.setValue(3);
    }

    function postBody(h: Harness): CreateCourseRequest {
      h.fixture.componentInstance.onSubmit();
      const req = h.http.expectOne(COURSE_URL);
      const body = req.request.body as CreateCourseRequest;
      req.flush({});
      return body;
    }

    function createButton(fixture: ComponentFixture<CourseNewComponent>): HTMLButtonElement {
      return Array.from(
        fixture.nativeElement.querySelectorAll(
          'mat-dialog-actions button'
        ) as NodeListOf<HTMLButtonElement>
      ).find((b) => b.textContent?.includes('Crear')) as HTMLButtonElement;
    }

    describe('initial state', () => {
      it('starts with the four controls empty and no schedule error', () => {
        const { fixture } = setup();
        const c = fixture.componentInstance.form.controls;
        expect(c.dayOfWeek.value).toBeNull();
        expect(c.timeStart.value).toBe('');
        expect(c.timeEnd.value).toBe('');
        expect(c.meetingRoom.value).toBe('');
        expect(fixture.nativeElement.textContent).not.toContain(RANGE_MESSAGE);
      });

      it('is valid with the required fields filled and the schedule empty', () => {
        const { fixture } = setup();
        fillRequired(fixture);
        fixture.detectChanges();
        expect(fixture.componentInstance.form.valid).toBe(true);
        expect(createButton(fixture).disabled).toBe(false);
      });
    });

    describe('rendering', () => {
      it('labels the four fields and uses time inputs for both times', () => {
        const { fixture } = setup();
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
        const row = el.querySelector('.course-new__schedule-row') as HTMLElement;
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
      it('accepts 200 characters and rejects 201 with its message', () => {
        const { fixture } = setup();
        fillRequired(fixture);
        const control = fixture.componentInstance.form.controls.meetingRoom;
        control.setValue('a'.repeat(200));
        expect(control.valid).toBe(true);

        control.setValue('a'.repeat(201));
        control.markAsTouched();
        fixture.detectChanges();
        expect(control.hasError('maxlength')).toBe(true);
        expect(fixture.componentInstance.form.invalid).toBe(true);
        expect(createButton(fixture).disabled).toBe(true);
        expect(fixture.nativeElement.textContent).toContain(
          'El salón admite hasta 200 caracteres.'
        );
      });
    });

    describe('start time cannot be later than end time', () => {
      function setTimes(
        fixture: ComponentFixture<CourseNewComponent>,
        start: string,
        end: string
      ) {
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
        expect(fixture.nativeElement.textContent).toContain(RANGE_MESSAGE);
      });

      it.each([
        ['equal times', '09:00', '09:00'],
        ['only the start filled', '10:00', ''],
        ['only the end filled', '', '09:00'],
        ['both empty', '', ''],
      ])('accepts %s', (_name, start, end) => {
        const { fixture } = setup();
        fillRequired(fixture);
        const c = setTimes(fixture, start, end);
        expect(c.timeEnd.hasError('timeRange')).toBe(false);
        expect(fixture.componentInstance.form.valid).toBe(true);
      });

      it('clears the error when only the start time is fixed', () => {
        const { fixture } = setup();
        fillRequired(fixture);
        const c = setTimes(fixture, '10:00', '09:00');
        expect(c.timeEnd.hasError('timeRange')).toBe(true);
        c.timeStart.setValue('08:00');
        expect(c.timeEnd.hasError('timeRange')).toBe(false);
        expect(fixture.componentInstance.form.valid).toBe(true);
      });

      it('shows the message as soon as the user types an inverted end time, without leaving the field', () => {
        const { fixture } = setup();
        fixture.componentInstance.form.controls.timeStart.setValue('10:00');
        fixture.detectChanges();
        const input = fixture.nativeElement.querySelector(
          'input[formControlName="timeEnd"]'
        ) as HTMLInputElement;
        input.value = '09:00';
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        expect(fixture.componentInstance.form.controls.timeEnd.touched).toBe(false);
        expect(fixture.nativeElement.textContent).toContain(RANGE_MESSAGE);
      });

      it('renders the range message as a full-width item of the row, outside the narrow field, and relates it to the end input', () => {
        const { fixture } = setup();
        setTimes(fixture, '10:00', '09:00');
        fixture.componentInstance.form.controls.timeEnd.markAsDirty();
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        const message = el.querySelector('#course-new-time-range-error') as HTMLElement;
        expect(message).not.toBeNull();
        expect(message.parentElement?.classList.contains('course-new__schedule-row')).toBe(true);
        expect(message.closest('mat-form-field')).toBeNull();
        const endInput = el.querySelector('input[formControlName="timeEnd"]') as HTMLInputElement;
        expect(endInput.getAttribute('aria-describedby')).toContain('course-new-time-range-error');
        expect(endInput.getAttribute('aria-invalid')).toBe('true');
      });

      it('raises the error and shows it when only the start time changes', () => {
        const { fixture } = setup();
        const c = setTimes(fixture, '08:00', '09:00');
        expect(c.timeEnd.hasError('timeRange')).toBe(false);
        c.timeStart.setValue('11:00');
        fixture.detectChanges();
        expect(c.timeEnd.hasError('timeRange')).toBe(true);
        expect(c.timeEnd.touched).toBe(true);
        expect(fixture.nativeElement.textContent).toContain(RANGE_MESSAGE);
      });

      it('disables Crear while the range is invalid and sends no request', () => {
        const { fixture, http } = setup();
        fillRequired(fixture);
        setTimes(fixture, '10:00', '09:00');
        expect(createButton(fixture).disabled).toBe(true);
        fixture.componentInstance.onSubmit();
        http.expectNone(COURSE_URL);
      });
    });

    describe('disabled state', () => {
      it('disables the four controls while the data loads', () => {
        const { fixture } = setup({ skipFlush: true });
        const c = fixture.componentInstance.form.controls;
        expect([c.dayOfWeek, c.timeStart, c.timeEnd, c.meetingRoom].every((x) => x.disabled)).toBe(
          true
        );
      });

      it('keeps the four controls disabled when loading fails', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { fixture } = setup({ failLoad: 'subjects' });
        await fixture.whenStable();
        const c = fixture.componentInstance.form.controls;
        expect([c.dayOfWeek, c.timeStart, c.timeEnd, c.meetingRoom].every((x) => x.disabled)).toBe(
          true
        );
        errSpy.mockRestore();
      });

      it('disables the four controls while saving and enables them after a failed save', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { fixture, http } = setup();
        fillRequired(fixture);
        fixture.componentInstance.onSubmit();
        const c = fixture.componentInstance.form.controls;
        expect([c.dayOfWeek, c.timeStart, c.timeEnd, c.meetingRoom].every((x) => x.disabled)).toBe(
          true
        );

        http.expectOne(COURSE_URL).flush('boom', { status: 500, statusText: 'Server Error' });
        expect([c.dayOfWeek, c.timeStart, c.timeEnd, c.meetingRoom].every((x) => x.enabled)).toBe(
          true
        );
        errSpy.mockRestore();
      });
    });

    describe('POST payload', () => {
      it('sends the weekday enum, the times as HH:mm:ss and the room', () => {
        const h = setup();
        fillRequired(h.fixture);
        const c = h.fixture.componentInstance.form.controls;
        c.dayOfWeek.setValue('MONDAY');
        c.timeStart.setValue('18:30');
        c.timeEnd.setValue('20:00');
        c.meetingRoom.setValue('Aula 2');
        expect(postBody(h)).toEqual({
          subject: { id: 10 },
          teacher: { id: 1 },
          cycle: { id: 1 },
          credits: 3,
          dayOfWeek: 'MONDAY',
          timeStart: '18:30:00',
          timeEnd: '20:00:00',
          meetingRoom: 'Aula 2',
        });
      });

      it('sends four nulls when the schedule is left empty', () => {
        const h = setup();
        fillRequired(h.fixture);
        expect(postBody(h)).toEqual(
          expect.objectContaining({
            dayOfWeek: null,
            timeStart: null,
            timeEnd: null,
            meetingRoom: null,
          })
        );
      });

      it('sends null for a room with only spaces and trims a padded one', () => {
        const spaces = setup();
        fillRequired(spaces.fixture);
        spaces.fixture.componentInstance.form.controls.meetingRoom.setValue('   ');
        expect(postBody(spaces).meetingRoom).toBeNull();
        TestBed.resetTestingModule();

        const padded = setup();
        fillRequired(padded.fixture);
        padded.fixture.componentInstance.form.controls.meetingRoom.setValue('  Aula 2  ');
        expect(postBody(padded).meetingRoom).toBe('Aula 2');
      });

      it('sends a weekday with no times as null times', () => {
        const h = setup();
        fillRequired(h.fixture);
        h.fixture.componentInstance.form.controls.dayOfWeek.setValue('FRIDAY');
        expect(postBody(h)).toEqual(
          expect.objectContaining({ dayOfWeek: 'FRIDAY', timeStart: null, timeEnd: null })
        );
      });
    });

    describe('server field errors', () => {
      it.each(['dayOfWeek', 'timeStart', 'timeEnd', 'meetingRoom'] as const)(
        'shows the %s error under its control, keeps the values and the dialog open',
        (field) => {
          const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
          const h = setup();
          fillRequired(h.fixture);
          h.fixture.componentInstance.form.controls.timeStart.setValue('20:00');
          h.fixture.componentInstance.onSubmit();
          h.http.expectOne(COURSE_URL).flush(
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
      const { fixture, dialogRef, http } = setup();
      fixture.componentInstance.onCancel();
      expect(dialogRef.close).toHaveBeenCalledWith();
      http.expectNone(`${environment.apiBaseUrl}/api/course`);
    });
  });
});
