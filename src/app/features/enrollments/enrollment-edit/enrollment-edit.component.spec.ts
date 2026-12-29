import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { signal } from '@angular/core';
import {
  MAT_DIALOG_DATA,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { By } from '@angular/platform-browser';

import { environment } from '../../../../environments/environment';
import { AuthService } from '@core/services/auth.service';
import { AuthUser } from '@core/auth/rbac';
import { EnrollmentDto } from '../models/enrollment.model';
import {
  EnrollmentEditComponent,
  SUCCESS_MESSAGE,
  ERROR_MESSAGE,
  LOAD_ERROR_MESSAGE,
} from './enrollment-edit.component';

const admin: AuthUser = { id: 1, username: 'admin', role: 'admin', rawRole: 'admin' };
const teacher: AuthUser = { id: 2, username: 'teacher', role: 'teacher', rawRole: 'teacher' };

const baseEnrollment: EnrollmentDto = {
  id: 9,
  active: true,
  grade: 15,
  startDate: '2026-02-01T00:00:00Z',
  student: {
    id: 42,
    username: 'student42',
    profile: { name: 'Ana', parentLastName: 'López', motherLastName: 'Ruiz' },
  },
  course: {
    id: 7,
    subject: { code: 'MAT-101', description: 'Álgebra', category: { title: 'Núcleo', description: '', code: 'NUC' }, level: {} },
    teacher: { id: 99, username: 'tch' },
    credits: 4,
    cycle: { description: '2026-I', startDate: '', endDate: '' },
  },
  scholarshipPercent: 25,
};

interface Harness {
  fixture: ComponentFixture<EnrollmentEditComponent>;
  http: HttpTestingController;
  snackOpen: ReturnType<typeof vi.spyOn>;
  dialogClose: ReturnType<typeof vi.fn>;
}

function setup(user: AuthUser, enrollment: EnrollmentDto = baseEnrollment): Harness {
  const currentUser = signal<AuthUser | null>(user);
  const fakeAuth = {
    currentUser: currentUser.asReadonly(),
    hasRole: (role: string | readonly string[]) => {
      const r = user.role;
      return Array.isArray(role) ? role.includes(r!) : role === r;
    },
  } as unknown as AuthService;

  const dialogClose = vi.fn();
  const fakeDialogRef = { close: dialogClose } as unknown as MatDialogRef<EnrollmentEditComponent, EnrollmentDto>;

  // Spy on prototype so the mock works regardless of injector hierarchy
  const snackOpen = vi.spyOn(MatSnackBar.prototype, 'open').mockReturnValue({} as never);

  TestBed.configureTestingModule({
    imports: [EnrollmentEditComponent],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideAnimationsAsync(),
      { provide: AuthService, useValue: fakeAuth },
      { provide: MatDialogRef, useValue: fakeDialogRef },
      { provide: MAT_DIALOG_DATA, useValue: { enrollment } },
    ],
  });

  const fixture = TestBed.createComponent(EnrollmentEditComponent);
  fixture.detectChanges();
  const http = TestBed.inject(HttpTestingController);

  return { fixture, http, snackOpen, dialogClose };
}

function flushLoad(http: HttpTestingController, fixture: ComponentFixture<EnrollmentEditComponent>): void {
  http.expectOne((req) => req.url.includes('/api/user') && req.params.get('role') === 'ROLE_STUDENT').flush([
    baseEnrollment.student!,
  ]);
  http.expectOne(`${environment.apiBaseUrl}/api/cycle/current`).flush({
    id: 1,
    description: '2026-I',
    startDate: '',
    endDate: '',
  });
  http.expectOne(`${environment.apiBaseUrl}/api/course/cycle/1`).flush([
    baseEnrollment.course!,
  ]);
  fixture.detectChanges();
}

describe('EnrollmentEditComponent', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    try {
      TestBed.inject(HttpTestingController).verify();
    } catch { /* some tests already verify */ }
  });

  describe('initial data loading', () => {
    it('issues GET /api/user, /api/cycle/current, /api/course/cycle/{id} on open', () => {
      const { fixture, http } = setup(admin);
      http.expectOne((req) => req.url.includes('/api/user') && req.params.get('role') === 'ROLE_STUDENT').flush([]);
      http.expectOne(`${environment.apiBaseUrl}/api/cycle/current`).flush({ id: 1, description: '2026-I', startDate: '', endDate: '' });
      http.expectOne(`${environment.apiBaseUrl}/api/course/cycle/1`).flush([]);
      fixture.detectChanges();
    });

    it('form is disabled while loading', () => {
      const { fixture, http } = setup(admin);
      expect(fixture.componentInstance.form.disabled).toBe(true);
      http.expectOne((req) => req.url.includes('/api/user')).flush([]);
      http.expectOne(`${environment.apiBaseUrl}/api/cycle/current`).flush({ id: 1, description: '2026-I', startDate: '', endDate: '' });
      http.expectOne(`${environment.apiBaseUrl}/api/course/cycle/1`).flush([]);
      fixture.detectChanges();
    });

    it('shows progress bar while loading', () => {
      const { fixture, http } = setup(admin);
      expect(fixture.debugElement.query(By.css('mat-progress-bar'))).toBeTruthy();
      http.expectOne((req) => req.url.includes('/api/user')).flush([]);
      http.expectOne(`${environment.apiBaseUrl}/api/cycle/current`).flush({ id: 1, description: '2026-I', startDate: '', endDate: '' });
      http.expectOne(`${environment.apiBaseUrl}/api/course/cycle/1`).flush([]);
      fixture.detectChanges();
      expect(fixture.debugElement.query(By.css('mat-progress-bar'))).toBeFalsy();
    });
  });

  describe('prefill', () => {
    it('prefills studentId, courseId, scholarshipPercent, grade from injected enrollment', () => {
      const { fixture, http } = setup(admin);
      flushLoad(http, fixture);
      const form = fixture.componentInstance.form;
      expect(form.getRawValue().studentId).toBe(42);
      expect(form.getRawValue().courseId).toBe(7);
      expect(form.getRawValue().scholarshipPercent).toBe(25);
      expect(form.getRawValue().grade).toBe(15);
    });

    it('defaults grade to 0 when enrollment.grade is undefined', () => {
      const { fixture, http } = setup(admin, { ...baseEnrollment, grade: undefined });
      flushLoad(http, fixture);
      expect(fixture.componentInstance.form.getRawValue().grade).toBe(0);
    });

    it('prefills grade with 87 when enrollment.grade is 87', () => {
      const { fixture, http } = setup(admin, { ...baseEnrollment, grade: 87 });
      flushLoad(http, fixture);
      expect(fixture.componentInstance.form.getRawValue().grade).toBe(87);
    });
  });

  describe('course of another cycle', () => {
    const pastCourse = {
      id: 3,
      subject: { code: 'HIS-1', description: 'Historia', category: { title: 'Núcleo', description: '', code: 'NUC' }, level: {} },
      teacher: { id: 98, username: 'old' },
      credits: 3,
      cycle: { id: 0, description: '2025-II', startDate: '', endDate: '' },
    };
    const currentCourse = { ...baseEnrollment.course!, id: 7 };

    function flushWithCourses(
      http: HttpTestingController,
      fixture: ComponentFixture<EnrollmentEditComponent>,
      courses: unknown[]
    ): void {
      http.expectOne((req) => req.url.includes('/api/user')).flush([baseEnrollment.student!]);
      http.expectOne(`${environment.apiBaseUrl}/api/cycle/current`).flush({ id: 1, description: '2026-I', startDate: '', endDate: '' });
      http.expectOne(`${environment.apiBaseUrl}/api/course/cycle/1`).flush(courses);
      fixture.detectChanges();
    }

    it('adds the enrollment course to the options when it is not in the current cycle', () => {
      const { fixture, http } = setup(admin, { ...baseEnrollment, course: pastCourse });
      flushWithCourses(http, fixture, [currentCourse]);
      const cmp = fixture.componentInstance;
      expect(cmp.courses().map((c) => c.id)).toEqual([3, 7]);
      expect(cmp.form.getRawValue().courseId).toBe(3);
      expect(cmp.displayCourseById(3)).toBe('Historia — HIS-1');
      http.verify();
    });

    it('does not duplicate a course that is already in the current cycle', () => {
      const { fixture, http } = setup(admin);
      flushWithCourses(http, fixture, [currentCourse]);
      expect(fixture.componentInstance.courses().map((c) => c.id)).toEqual([7]);
    });

    it('lets the past course be replaced by a current-cycle course', () => {
      const { fixture, http } = setup(admin, { ...baseEnrollment, course: pastCourse });
      flushWithCourses(http, fixture, [currentCourse]);
      const cmp = fixture.componentInstance;
      cmp.onCourseSelected(currentCourse);
      cmp.onSubmit();
      const req = http.expectOne(`${environment.apiBaseUrl}/api/enrollment/9`);
      expect(req.request.body.course.id).toBe(7);
      req.flush(baseEnrollment);
    });
  });

  describe('load failure', () => {
    it('opens LOAD_ERROR_MESSAGE snackbar on failure', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { fixture, http, snackOpen } = setup(admin);
      http.expectOne((req) => req.url.includes('/api/user')).flush('boom', { status: 500, statusText: 'Server Error' });
      http.expectOne(`${environment.apiBaseUrl}/api/cycle/current`).flush({ id: 1, description: '2026-I', startDate: '', endDate: '' });
      fixture.detectChanges();
      expect(snackOpen).toHaveBeenCalledWith(LOAD_ERROR_MESSAGE, 'Cerrar', expect.objectContaining({ duration: 3000, panelClass: 'snackbar-error' }));
      expect(errorSpy).toHaveBeenCalledWith('[enrollment-edit]', expect.anything());
      errorSpy.mockRestore();
    });

    it('keeps Actualizar disabled after load failure', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { fixture, http } = setup(admin);
      http.expectOne((req) => req.url.includes('/api/user')).flush('boom', { status: 500, statusText: 'Server Error' });
      http.expectOne(`${environment.apiBaseUrl}/api/cycle/current`).flush({ id: 1, description: '2026-I', startDate: '', endDate: '' });
      fixture.detectChanges();
      const btn = fixture.debugElement.query(By.css('button[color="primary"]'));
      expect(btn.nativeElement.disabled).toBe(true);
      errorSpy.mockRestore();
    });
  });

  describe('displayStudent and displayCourse', () => {
    it('returns name + parentLastName for user with profile', () => {
      const { fixture, http } = setup(admin);
      flushLoad(http, fixture);
      const result = fixture.componentInstance.displayStudent({
        id: 1,
        username: 'u',
        profile: { name: 'Ana', parentLastName: 'López' },
      });
      expect(result).toBe('Ana López');
    });

    it('falls back to username when profile is null', () => {
      const { fixture, http } = setup(admin);
      flushLoad(http, fixture);
      const result = fixture.componentInstance.displayStudent({
        id: 1,
        username: 'ana.lopez',
        profile: undefined,
      });
      expect(result).toBe('ana.lopez');
    });

    it('displayCourse returns description — code', () => {
      const { fixture, http } = setup(admin);
      flushLoad(http, fixture);
      const result = fixture.componentInstance.displayCourse({
        id: 7,
        subject: { code: 'MAT-101', description: 'Álgebra', category: { title: 'N', description: '', code: 'N' }, level: {} },
        teacher: { id: 99, username: 'tch' },
        credits: 4,
        cycle: { description: '2026-I', startDate: '', endDate: '' },
      });
      expect(result).toBe('Álgebra — MAT-101');
    });
  });

  describe('scholarship validators', () => {
    let fixture: ComponentFixture<EnrollmentEditComponent>;
    let http: HttpTestingController;

    beforeEach(() => {
      const harness = setup(admin);
      fixture = harness.fixture;
      http = harness.http;
      flushLoad(http, fixture);
    });

    it('invalid for -1 (min)', () => {
      fixture.componentInstance.form.controls.scholarshipPercent.setValue(-1);
      expect(fixture.componentInstance.form.controls.scholarshipPercent.hasError('min')).toBe(true);
    });

    it('valid for 0', () => {
      fixture.componentInstance.form.controls.scholarshipPercent.setValue(0);
      expect(fixture.componentInstance.form.controls.scholarshipPercent.valid).toBe(true);
    });

    it('valid for 50', () => {
      fixture.componentInstance.form.controls.scholarshipPercent.setValue(50);
      expect(fixture.componentInstance.form.controls.scholarshipPercent.valid).toBe(true);
    });

    it('valid for 100', () => {
      fixture.componentInstance.form.controls.scholarshipPercent.setValue(100);
      expect(fixture.componentInstance.form.controls.scholarshipPercent.valid).toBe(true);
    });

    it('invalid for 101 (max)', () => {
      fixture.componentInstance.form.controls.scholarshipPercent.setValue(101);
      expect(fixture.componentInstance.form.controls.scholarshipPercent.hasError('max')).toBe(true);
    });

    it('invalid for 12.5 (pattern)', () => {
      fixture.componentInstance.form.controls.scholarshipPercent.setValue(12.5);
      expect(fixture.componentInstance.form.controls.scholarshipPercent.hasError('pattern')).toBe(true);
    });

    it('invalid for empty (required)', () => {
      fixture.componentInstance.form.controls.scholarshipPercent.setValue(null as unknown as number);
      expect(fixture.componentInstance.form.controls.scholarshipPercent.hasError('required')).toBe(true);
    });
  });

  describe('grade validators', () => {
    let fixture: ComponentFixture<EnrollmentEditComponent>;
    let http: HttpTestingController;

    beforeEach(() => {
      const harness = setup(admin);
      fixture = harness.fixture;
      http = harness.http;
      flushLoad(http, fixture);
    });

    it('invalid for -1 (min)', () => {
      fixture.componentInstance.form.controls.grade.setValue(-1);
      expect(fixture.componentInstance.form.controls.grade.hasError('min')).toBe(true);
    });

    it('invalid for 101 (max)', () => {
      fixture.componentInstance.form.controls.grade.setValue(101);
      expect(fixture.componentInstance.form.controls.grade.hasError('max')).toBe(true);
    });

    it('invalid for 1.5 (pattern)', () => {
      fixture.componentInstance.form.controls.grade.setValue(1.5);
      expect(fixture.componentInstance.form.controls.grade.hasError('pattern')).toBe(true);
    });

    it('invalid for null (required)', () => {
      fixture.componentInstance.form.controls.grade.setValue(null as unknown as number);
      expect(fixture.componentInstance.form.controls.grade.hasError('required')).toBe(true);
    });

    it('valid for 0, 50, 100', () => {
      for (const v of [0, 50, 100]) {
        fixture.componentInstance.form.controls.grade.setValue(v);
        expect(fixture.componentInstance.form.controls.grade.valid).toBe(true);
      }
    });

    it('Actualizar button disabled while grade invalid', () => {
      fixture.componentInstance.form.controls.grade.setValue(200);
      fixture.detectChanges();
      const btn = fixture.debugElement.query(By.css('button[color="primary"]'));
      expect(btn.nativeElement.disabled).toBe(true);
    });
  });

  describe('role gating', () => {
    it('teacher: studentId and courseId controls are disabled after load', () => {
      const { fixture, http } = setup(teacher);
      flushLoad(http, fixture);
      expect(fixture.componentInstance.form.controls.studentId.disabled).toBe(true);
      expect(fixture.componentInstance.form.controls.courseId.disabled).toBe(true);
      expect(fixture.componentInstance.form.controls.scholarshipPercent.disabled).toBe(false);
      expect(fixture.componentInstance.form.controls.grade.disabled).toBe(false);
    });

    it('admin: all controls are enabled after load', () => {
      const { fixture, http } = setup(admin);
      flushLoad(http, fixture);
      expect(fixture.componentInstance.form.controls.studentId.disabled).toBe(false);
      expect(fixture.componentInstance.form.controls.courseId.disabled).toBe(false);
      expect(fixture.componentInstance.form.controls.scholarshipPercent.disabled).toBe(false);
      expect(fixture.componentInstance.form.controls.grade.disabled).toBe(false);
    });

    it('teacher: inputs have readonly attribute', () => {
      const { fixture, http } = setup(teacher);
      flushLoad(http, fixture);
      fixture.detectChanges();
      const inputs = fixture.debugElement.queryAll(By.css('input[readonly]'));
      expect(inputs.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('submit', () => {
    it('calls enrollmentService.update with correct id and payload preserving id/active/grade/startDate', () => {
      const { fixture, http, snackOpen, dialogClose } = setup(admin);
      flushLoad(http, fixture);

      fixture.componentInstance.form.controls.scholarshipPercent.setValue(20);
      fixture.componentInstance.form.controls.grade.setValue(80);
      fixture.componentInstance.onSubmit();
      fixture.detectChanges();

      const req = http.expectOne(`${environment.apiBaseUrl}/api/enrollment/9`);
      expect(req.request.method).toBe('PUT');
      expect(req.request.body.id).toBe(9);
      expect(req.request.body.active).toBe(true);
      expect(req.request.body.grade).toBe(80);
      expect(req.request.body.startDate).toBe('2026-02-01T00:00:00Z');
      expect(req.request.body.scholarshipPercent).toBe(20);
      req.flush(baseEnrollment);

      fixture.detectChanges();
      expect(snackOpen).toHaveBeenCalledWith(SUCCESS_MESSAGE, 'Cerrar', expect.objectContaining({ duration: 3000 }));
      expect(dialogClose).toHaveBeenCalledWith(baseEnrollment);
    });

    it('on failure: opens error snackbar, saving resets, dialog stays open', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { fixture, http, snackOpen, dialogClose } = setup(admin);
      flushLoad(http, fixture);

      fixture.componentInstance.onSubmit();
      fixture.detectChanges();

      http.expectOne(`${environment.apiBaseUrl}/api/enrollment/9`).flush('err', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      expect(snackOpen).toHaveBeenCalledWith(ERROR_MESSAGE, 'Cerrar', expect.objectContaining({ panelClass: 'snackbar-error' }));
      expect(fixture.componentInstance.saving()).toBe(false);
      expect(dialogClose).not.toHaveBeenCalled();
      errorSpy.mockRestore();
    });

    it('shows VALIDATION_FAILED fieldErrors inline, without a snackbar, and keeps the form editable', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { fixture, http, snackOpen, dialogClose } = setup(admin);
      flushLoad(http, fixture);

      fixture.componentInstance.onSubmit();
      fixture.detectChanges();

      http.expectOne(`${environment.apiBaseUrl}/api/enrollment/9`).flush(
        {
          status: 400,
          error: 'Bad Request',
          message: 'Validation failed',
          code: 'VALIDATION_FAILED',
          fieldErrors: [{ field: 'grade', message: 'Server says no' }],
        },
        { status: 400, statusText: 'Bad Request' }
      );
      fixture.detectChanges();

      expect(snackOpen).not.toHaveBeenCalled();
      expect(fixture.componentInstance.form.controls.grade.getError('server')).toBe('Server says no');
      expect(fixture.nativeElement.textContent).toContain('Server says no');
      expect(fixture.componentInstance.saving()).toBe(false);
      expect(dialogClose).not.toHaveBeenCalled();
      errorSpy.mockRestore();
    });
  });

  describe('layout and copy', () => {
    it('labels the scholarship field "% de beca" and never "Porcentaje de beca"', () => {
      const { fixture, http } = setup(admin);
      flushLoad(http, fixture);
      const text = fixture.nativeElement.textContent as string;
      expect(text).toContain('% de beca');
      expect(text).not.toContain('Porcentaje de beca');
    });

    it('renders grade and scholarship in the same row, after Curso', () => {
      const { fixture, http } = setup(admin);
      flushLoad(http, fixture);
      const row = fixture.nativeElement.querySelector('.enrollment-edit__row') as HTMLElement;
      expect(row).toBeTruthy();
      const labels = Array.from(row.querySelectorAll('mat-label')).map((l) => l.textContent?.trim());
      expect(labels).toEqual(['Calificación', '% de beca']);
      const all = Array.from(fixture.nativeElement.querySelectorAll('mat-form-field mat-label')).map(
        (l) => (l as HTMLElement).textContent?.trim()
      );
      expect(all.indexOf('Curso')).toBeLessThan(all.indexOf('Calificación'));
    });
  });

  describe('payment mode dropdown', () => {
    const invalidMessage = 'La inscripción tiene un valor inválido para el tipo de pago.';

    it.each([
      ['SINGLE', 'Un pago'],
      ['MULTIPLE', 'Varios pagos'],
    ])('prefills %s as "%s" without an error', async (paymentMode, label) => {
      const { fixture, http } = setup(admin, { ...baseEnrollment, paymentMode });
      flushLoad(http, fixture);
      // mat-select resolves the selected option label after a microtask
      await fixture.whenStable();
      fixture.detectChanges();
      expect(fixture.componentInstance.form.getRawValue().paymentMode).toBe(paymentMode);
      const select = fixture.nativeElement.querySelector('[data-testid="payment-mode-select"]') as HTMLElement;
      expect(select.textContent).toContain(label);
      expect(fixture.nativeElement.textContent).not.toContain(invalidMessage);
    });

    it('offers exactly "Un pago" and "Varios pagos"', () => {
      const { fixture, http } = setup(admin, { ...baseEnrollment, paymentMode: 'SINGLE' });
      flushLoad(http, fixture);
      expect(fixture.componentInstance.paymentModeOptions).toEqual([
        { value: 'SINGLE', label: 'Un pago' },
        { value: 'MULTIPLE', label: 'Varios pagos' },
      ]);
    });

    it.each([[null], [''], ['WEEKLY']])(
      'invalid stored mode %j: selects "Un pago", shows the error and the toggle',
      (paymentMode) => {
        const { fixture, http } = setup(admin, { ...baseEnrollment, paymentMode });
        flushLoad(http, fixture);
        expect(fixture.componentInstance.form.getRawValue().paymentMode).toBe('SINGLE');
        const error = fixture.nativeElement.querySelector('[data-testid="payment-mode-error"]') as HTMLElement;
        expect(error.textContent).toContain(invalidMessage);
        expect(fixture.nativeElement.querySelector('[data-testid="paid-toggle"]')).toBeTruthy();
        expect(fixture.nativeElement.querySelector('[data-testid="paid-percent-slider"]')).toBeNull();
      }
    );

    it('invalid stored mode: saving sends paymentMode SINGLE', () => {
      const { fixture, http } = setup(admin, { ...baseEnrollment, paymentMode: 'WEEKLY' });
      flushLoad(http, fixture);
      fixture.componentInstance.onSubmit();
      const req = http.expectOne(`${environment.apiBaseUrl}/api/enrollment/9`);
      expect(req.request.body.paymentMode).toBe('SINGLE');
      req.flush(baseEnrollment);
    });

    it('invalid stored mode: cancelling closes without a PUT', () => {
      const { fixture, http, dialogClose } = setup(admin, { ...baseEnrollment, paymentMode: null });
      flushLoad(http, fixture);
      fixture.componentInstance.onCancel();
      expect(dialogClose).toHaveBeenCalledWith();
      http.expectNone(`${environment.apiBaseUrl}/api/enrollment/9`);
    });

    it('Actualizar stays enabled with an invalid stored mode', () => {
      const { fixture, http } = setup(admin, { ...baseEnrollment, paymentMode: 'WEEKLY' });
      flushLoad(http, fixture);
      const btn = fixture.debugElement.query(By.css('button[color="primary"]'));
      expect(btn.nativeElement.disabled).toBe(false);
    });
  });

  describe('paid toggle (single payment)', () => {
    const single = { ...baseEnrollment, paymentMode: 'SINGLE' };

    it.each<[Partial<EnrollmentDto>, boolean]>([
      [{ paid: true, paymentPercent: 0 }, true],
      [{ paid: false, paymentPercent: 0 }, false],
      [{ paid: null, paymentPercent: 0 }, false],
      [{ paid: false, paymentPercent: 100 }, true],
    ])('prefills %j as %s', (payment, expected) => {
      const { fixture, http } = setup(admin, { ...single, ...payment });
      flushLoad(http, fixture);
      expect(fixture.componentInstance.form.getRawValue().paidChoice).toBe(expected);
      const toggle = fixture.nativeElement.querySelector('[data-testid="paid-toggle"]') as HTMLElement;
      const checked = toggle.querySelector('mat-button-toggle.mat-button-toggle-checked') as HTMLElement;
      expect(checked.textContent?.trim()).toBe(expected ? 'Sí' : 'No');
    });

    it.each([true, false])('selecting paid=%s sends it and keeps the stored paymentPercent', (paid) => {
      const { fixture, http } = setup(admin, { ...single, paid: !paid, paymentPercent: 50 });
      flushLoad(http, fixture);
      fixture.componentInstance.form.controls.paidChoice.setValue(paid);
      fixture.componentInstance.onSubmit();
      const req = http.expectOne(`${environment.apiBaseUrl}/api/enrollment/9`);
      expect(req.request.body).toMatchObject({ paymentMode: 'SINGLE', paid, paymentPercent: 50 });
      req.flush(baseEnrollment);
    });

    it('legacy null paid saved untouched sends paid false', () => {
      const { fixture, http } = setup(admin, { ...single, paid: null, paymentPercent: 0 });
      flushLoad(http, fixture);
      fixture.componentInstance.onSubmit();
      const req = http.expectOne(`${environment.apiBaseUrl}/api/enrollment/9`);
      expect(req.request.body.paid).toBe(false);
      req.flush(baseEnrollment);
    });
  });

  describe('paid percentage slider (multiple payments)', () => {
    const multiple = { ...baseEnrollment, paymentMode: 'MULTIPLE', paid: false };

    it('is a 0-100 slider with step 25 and no toggle', () => {
      const { fixture, http } = setup(admin, { ...multiple, paymentPercent: 50 });
      flushLoad(http, fixture);
      const slider = fixture.debugElement.query(By.css('[data-testid="paid-percent-slider"]'));
      expect(slider).toBeTruthy();
      expect(slider.componentInstance.min).toBe(0);
      expect(slider.componentInstance.max).toBe(100);
      expect(slider.componentInstance.step).toBe(25);
      expect(fixture.nativeElement.querySelector('[data-testid="paid-toggle"]')).toBeNull();
    });

    it('labels every tick: 0%, 25%, 50%, 75%, 100% in an aria-hidden container', () => {
      const { fixture, http } = setup(admin, { ...multiple, paymentPercent: 50 });
      flushLoad(http, fixture);
      const labels = fixture.nativeElement.querySelector('[data-testid="paid-percent-tick-labels"]') as HTMLElement;
      expect(labels).toBeTruthy();
      expect(labels.getAttribute('aria-hidden')).toBe('true');
      expect(Array.from(labels.children).map((c) => c.textContent?.trim())).toEqual([
        '0%',
        '25%',
        '50%',
        '75%',
        '100%',
      ]);
    });

    it('renders the tick labels only while the slider is shown', () => {
      const { fixture, http } = setup(admin, { ...baseEnrollment, paymentMode: 'SINGLE' });
      flushLoad(http, fixture);
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('[data-testid="paid-percent-tick-labels"]')).toBeNull();
      fixture.componentInstance.form.controls.paymentMode.setValue('MULTIPLE');
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="paid-percent-tick-labels"]')).toBeTruthy();
    });

    it.each<[Partial<EnrollmentDto>, number]>([
      [{ paymentPercent: 50 }, 50],
      [{ paymentPercent: null }, 0],
      [{ paymentPercent: undefined }, 0],
      [{ paid: true, paymentPercent: 0 }, 100],
    ])('prefills %j as %s', (payment, expected) => {
      const { fixture, http } = setup(admin, { ...multiple, ...payment });
      flushLoad(http, fixture);
      expect(fixture.componentInstance.form.getRawValue().paidPercent).toBe(expected);
    });

    it('null percentage saved untouched sends 0 and paid false', () => {
      const { fixture, http } = setup(admin, { ...multiple, paymentPercent: null });
      flushLoad(http, fixture);
      fixture.componentInstance.onSubmit();
      const req = http.expectOne(`${environment.apiBaseUrl}/api/enrollment/9`);
      expect(req.request.body).toMatchObject({ paymentMode: 'MULTIPLE', paid: false, paymentPercent: 0 });
      req.flush(baseEnrollment);
    });

    it.each([0, 25, 50, 75])('%s%% sends paid false and that percentage', (percent) => {
      const { fixture, http } = setup(admin, { ...multiple, paymentPercent: 100, paid: true });
      flushLoad(http, fixture);
      fixture.componentInstance.form.controls.paidPercent.setValue(percent);
      fixture.componentInstance.onSubmit();
      const req = http.expectOne(`${environment.apiBaseUrl}/api/enrollment/9`);
      expect(req.request.body).toMatchObject({ paymentMode: 'MULTIPLE', paid: false, paymentPercent: percent });
      req.flush(baseEnrollment);
    });

    it('100% sends paid true', () => {
      const { fixture, http } = setup(admin, { ...multiple, paymentPercent: 50 });
      flushLoad(http, fixture);
      fixture.componentInstance.form.controls.paidPercent.setValue(100);
      fixture.componentInstance.onSubmit();
      const req = http.expectOne(`${environment.apiBaseUrl}/api/enrollment/9`);
      expect(req.request.body).toMatchObject({ paymentMode: 'MULTIPLE', paid: true, paymentPercent: 100 });
      req.flush(baseEnrollment);
    });

    it('formats the slider value as a percentage', () => {
      const { fixture, http } = setup(admin, multiple);
      flushLoad(http, fixture);
      expect(fixture.componentInstance.formatPercent(75)).toBe('75%');
    });
  });

  describe('switching the payment mode', () => {
    it('SINGLE paid with 0% switched to Varios pagos shows 100 and saves paid true', () => {
      const { fixture, http } = setup(admin, {
        ...baseEnrollment,
        paymentMode: 'SINGLE',
        paid: true,
        paymentPercent: 0,
      });
      flushLoad(http, fixture);
      fixture.componentInstance.form.controls.paymentMode.setValue('MULTIPLE');
      fixture.detectChanges();
      expect(fixture.componentInstance.form.getRawValue().paidPercent).toBe(100);
      fixture.componentInstance.onSubmit();
      const req = http.expectOne(`${environment.apiBaseUrl}/api/enrollment/9`);
      expect(req.request.body).toMatchObject({ paymentMode: 'MULTIPLE', paid: true, paymentPercent: 100 });
      req.flush(baseEnrollment);
    });

    it('MULTIPLE at 100% switched to Un pago shows Sí', () => {
      const { fixture, http } = setup(admin, {
        ...baseEnrollment,
        paymentMode: 'MULTIPLE',
        paid: false,
        paymentPercent: 100,
      });
      flushLoad(http, fixture);
      fixture.componentInstance.form.controls.paymentMode.setValue('SINGLE');
      fixture.detectChanges();
      expect(fixture.componentInstance.form.getRawValue().paidChoice).toBe(true);
    });

    it('swaps the toggle and the slider, never rendering both', () => {
      const { fixture, http } = setup(admin, { ...baseEnrollment, paymentMode: 'SINGLE' });
      flushLoad(http, fixture);
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('[data-testid="paid-toggle"]')).toBeTruthy();
      expect(el.querySelector('[data-testid="paid-percent-slider"]')).toBeNull();
      fixture.componentInstance.form.controls.paymentMode.setValue('MULTIPLE');
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="paid-toggle"]')).toBeNull();
      expect(el.querySelector('[data-testid="paid-percent-slider"]')).toBeTruthy();
      fixture.componentInstance.form.controls.paymentMode.setValue('SINGLE');
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="paid-toggle"]')).toBeTruthy();
      expect(el.querySelector('[data-testid="paid-percent-slider"]')).toBeNull();
    });
  });

  describe('payment controls for teachers', () => {
    const stored = { ...baseEnrollment, paymentMode: 'MULTIPLE', paid: false, paymentPercent: 50 };

    it('renders no payment control', () => {
      const { fixture, http } = setup(teacher, stored);
      flushLoad(http, fixture);
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('[data-testid="payment-mode-select"]')).toBeNull();
      expect(el.querySelector('[data-testid="paid-toggle"]')).toBeNull();
      expect(el.querySelector('[data-testid="paid-percent-slider"]')).toBeNull();
    });

    it('shows no invalid-mode error even when the stored mode is invalid', () => {
      const { fixture, http } = setup(teacher, { ...stored, paymentMode: 'WEEKLY' });
      flushLoad(http, fixture);
      expect(fixture.nativeElement.querySelector('[data-testid="payment-mode-error"]')).toBeNull();
    });

    it('keeps the payment controls disabled while grade and scholarship stay editable', () => {
      const { fixture, http } = setup(teacher, stored);
      flushLoad(http, fixture);
      const controls = fixture.componentInstance.form.controls;
      expect(controls.paymentMode.disabled).toBe(true);
      expect(controls.paidChoice.disabled).toBe(true);
      expect(controls.paidPercent.disabled).toBe(true);
      expect(controls.grade.enabled).toBe(true);
      expect(controls.scholarshipPercent.enabled).toBe(true);
    });

    it.each([
      [{ paymentMode: 'MULTIPLE', paid: false, paymentPercent: 50 }],
      [{ paymentMode: 'WEEKLY', paid: null, paymentPercent: null }],
      [{ paymentMode: null, paid: true, paymentPercent: 0 }],
    ])('payload keeps the stored payment values %j', (payment) => {
      const { fixture, http } = setup(teacher, { ...baseEnrollment, ...payment });
      flushLoad(http, fixture);
      fixture.componentInstance.form.controls.grade.setValue(80);
      fixture.componentInstance.onSubmit();
      const req = http.expectOne(`${environment.apiBaseUrl}/api/enrollment/9`);
      expect(req.request.body.grade).toBe(80);
      expect(req.request.body.paymentMode).toBe(payment.paymentMode);
      expect(req.request.body.paid).toBe(payment.paid);
      expect(req.request.body.paymentPercent).toBe(payment.paymentPercent);
      req.flush(baseEnrollment);
    });
  });

  describe('payment controls for admins', () => {
    it('are disabled while loading and enabled after load', () => {
      const { fixture, http } = setup(admin, { ...baseEnrollment, paymentMode: 'SINGLE' });
      const controls = fixture.componentInstance.form.controls;
      expect(controls.paymentMode.disabled).toBe(true);
      expect(controls.paidChoice.disabled).toBe(true);
      expect(controls.paidPercent.disabled).toBe(true);
      flushLoad(http, fixture);
      expect(controls.paymentMode.enabled).toBe(true);
      expect(controls.paidChoice.enabled).toBe(true);
      expect(controls.paidPercent.enabled).toBe(true);
    });

    it('payload preserves untouched fields and carries the stored payment values', () => {
      const stored = { ...baseEnrollment, paymentMode: 'SINGLE', paid: false, paymentPercent: 0 };
      const { fixture, http } = setup(admin, stored);
      flushLoad(http, fixture);
      fixture.componentInstance.form.controls.grade.setValue(80);
      fixture.componentInstance.onSubmit();
      const req = http.expectOne(`${environment.apiBaseUrl}/api/enrollment/9`);
      expect(req.request.body).toEqual({
        ...stored,
        student: { id: 42, username: '' },
        course: { ...baseEnrollment.course, id: 7 },
        grade: 80,
      });
      req.flush(baseEnrollment);
    });

    it('can change payment of an enrollment whose course belongs to a past cycle', () => {
      const pastCourse = { ...baseEnrollment.course!, id: 3, cycle: { id: 0, description: '2025-II', startDate: '', endDate: '' } };
      const { fixture, http } = setup(admin, {
        ...baseEnrollment,
        course: pastCourse,
        paymentMode: 'MULTIPLE',
        paid: false,
        paymentPercent: 25,
      });
      flushLoad(http, fixture);
      fixture.componentInstance.form.controls.paidPercent.setValue(75);
      fixture.componentInstance.onSubmit();
      const req = http.expectOne(`${environment.apiBaseUrl}/api/enrollment/9`);
      expect(req.request.body).toMatchObject({ paymentMode: 'MULTIPLE', paid: false, paymentPercent: 75 });
      expect(req.request.body.course.id).toBe(3);
      req.flush(baseEnrollment);
    });

    it('exposes accessible names on the toggle group and the slider', () => {
      const { fixture, http } = setup(admin, { ...baseEnrollment, paymentMode: 'SINGLE' });
      flushLoad(http, fixture);
      const el = fixture.nativeElement as HTMLElement;
      const group = el.querySelector('[data-testid="paid-toggle"]') as HTMLElement;
      const labelledBy = group.getAttribute('aria-labelledby');
      expect(group.getAttribute('aria-label') ?? el.querySelector(`#${labelledBy}`)?.textContent).toContain('Pagado');
      fixture.componentInstance.form.controls.paymentMode.setValue('MULTIPLE');
      fixture.detectChanges();
      const thumb = el.querySelector('[data-testid="paid-percent-slider"] input') as HTMLElement;
      expect(thumb.getAttribute('aria-label')).toBe('Porcentaje pagado');
    });
  });

  describe('cancel', () => {
    it('calls dialogRef.close() with no argument on Cancel click', () => {
      const { fixture, http, dialogClose } = setup(admin);
      flushLoad(http, fixture);
      fixture.componentInstance.onCancel();
      expect(dialogClose).toHaveBeenCalledWith();
    });
  });
});
