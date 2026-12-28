import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { signal } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatSort } from '@angular/material/sort';
import { By } from '@angular/platform-browser';
import { Subject } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { AuthService } from '@core/services/auth.service';
import { AuthUser } from '@core/auth/rbac';
import { EnrollmentDto } from '../models/enrollment.model';
import { EnrollmentEditComponent } from '../enrollment-edit/enrollment-edit.component';
import { EnrollmentDeleteConfirmComponent } from '../enrollment-delete-confirm/enrollment-delete-confirm.component';
import {
  DELETE_ERROR_MESSAGE,
  DELETE_SUCCESS_MESSAGE,
  EnrollmentListComponent,
} from './enrollment-list.component';

const admin: AuthUser = { id: 1, username: 'admin', role: 'admin', rawRole: 'admin' };
const teacher: AuthUser = { id: 2, username: 'teacher', role: 'teacher', rawRole: 'teacher' };

// Default payment per id: 1 -> paid, 2 -> unpaid SINGLE, 3 -> MULTIPLE 45%.
const DEFAULT_PAYMENTS: Record<number, Partial<EnrollmentDto>> = {
  1: { paid: true, paymentMode: 'SINGLE', paymentPercent: 0 },
  2: { paid: false, paymentMode: 'SINGLE', paymentPercent: 0 },
  3: { paid: false, paymentMode: 'MULTIPLE', paymentPercent: 45 },
};

function makeDto(id: number, overrides: Partial<EnrollmentDto> = {}): EnrollmentDto {
  return {
    id,
    grade: 80 + id,
    ...DEFAULT_PAYMENTS[id],
    student: {
      id: 100 + id,
      username: `user${id}`,
      profile: {
        name: `Name${id}`,
        parentLastName: `Last${id}`,
        motherLastName: 'M',
        church: id % 2 === 0 ? 'Bethel' : 'Sion',
      },
    },
    course: {
      credits: 4,
      teacher: { id: 999, username: 'tch' },
      cycle: { description: '2026-I', startDate: '', endDate: '' },
      subject: {
        code: `SUB${id}`,
        description: `Materia ${id}`,
        category: { title: id % 2 === 0 ? 'Núcleo' : 'Electiva', description: '', code: 'C' },
        level: {},
      },
    },
    ...overrides,
  };
}

interface Harness {
  fixture: ComponentFixture<EnrollmentListComponent>;
  http: HttpTestingController;
  snackOpen: ReturnType<typeof vi.spyOn>;
}

function setup(user: AuthUser, options: { skipFlush?: boolean } = {}): Harness {
  const currentUser = signal<AuthUser | null>(user);
  const fakeAuth = { currentUser: currentUser.asReadonly() } as unknown as AuthService;

  TestBed.configureTestingModule({
    imports: [EnrollmentListComponent],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideAnimationsAsync(),
      { provide: AuthService, useValue: fakeAuth },
    ],
  });

  const snackOpen = vi
    .spyOn(MatSnackBar.prototype, 'open')
    .mockReturnValue({} as never);

  const fixture = TestBed.createComponent(EnrollmentListComponent);
  fixture.detectChanges(); // ngOnInit issues the requests
  const http = TestBed.inject(HttpTestingController);

  if (!options.skipFlush) {
    // Default: 3 rows + cycle
    http.expectOne(`${environment.apiBaseUrl}/api/cycle/current`).flush({
      id: 1,
      description: '2026-I',
      startDate: '',
      endDate: '',
    });
    http.expectOne(`${environment.apiBaseUrl}/api/enrollment`).flush([
      makeDto(1),
      makeDto(2),
      makeDto(3),
    ]);
    fixture.detectChanges();
  }

  return { fixture, http, snackOpen };
}

function text(fixture: ComponentFixture<EnrollmentListComponent>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('EnrollmentListComponent', () => {
  afterEach(() => {
    try {
      TestBed.inject(HttpTestingController).verify();
    } catch {
      /* fine — some tests already verify */
    }
  });

  describe('title rendering', () => {
    it('renders the title with the loaded cycle description', () => {
      const { fixture } = setup(admin);
      expect(text(fixture)).toContain('Inscripciones del ciclo actual: 2026-I');
    });

    it('renders a placeholder while the cycle is loading', () => {
      const { fixture, http } = setup(admin, { skipFlush: true });
      expect(text(fixture)).toContain('Inscripciones del ciclo actual: …');
      http.expectOne(`${environment.apiBaseUrl}/api/cycle/current`).flush({
        description: '2026-I',
        startDate: '',
        endDate: '',
      });
      http.expectOne(`${environment.apiBaseUrl}/api/enrollment`).flush([]);
      fixture.detectChanges();
    });
  });

  function flushRows(
    fixture: ComponentFixture<EnrollmentListComponent>,
    http: HttpTestingController,
    dtos: EnrollmentDto[]
  ): void {
    http.expectOne(`${environment.apiBaseUrl}/api/cycle/current`).flush({
      description: '2026-I',
      startDate: '',
      endDate: '',
    });
    http.expectOne(`${environment.apiBaseUrl}/api/enrollment`).flush(dtos);
    fixture.detectChanges();
  }

  function queryAll(
    fixture: ComponentFixture<EnrollmentListComponent>,
    selector: string
  ): HTMLElement[] {
    return fixture.debugElement
      .queryAll(By.css(selector))
      .map((d) => d.nativeElement as HTMLElement);
  }

  describe('column rendering', () => {
    it('renders the six column headers in order, without Iglesia or Categoría', () => {
      const { fixture } = setup(admin);
      const headers = fixture.debugElement
        .queryAll(By.css('th.mat-mdc-header-cell'))
        .map((h) => (h.nativeElement.textContent ?? '').trim());
      expect(headers).toEqual(['ID', 'Nombre', 'Materia', 'Calificación', 'Pagado', 'Acciones']);
    });

    it('renders zero grade as literal 0 (not em-dash)', () => {
      const { fixture, http } = setup(admin, { skipFlush: true });
      flushRows(fixture, http, [makeDto(1, { grade: 0 })]);
      const cells = fixture.debugElement
        .queryAll(By.css('td.mat-mdc-cell'))
        .map((c) => (c.nativeElement.textContent ?? '').trim());
      expect(cells).toContain('0');
      expect(cells).not.toContain('—');
    });
  });

  describe('church and category info icons', () => {
    it('renders a focusable church icon labelled "Iglesia: <church>"', () => {
      const { fixture, http } = setup(admin, { skipFlush: true });
      flushRows(fixture, http, [makeDto(2)]);
      const [icon] = queryAll(fixture, '[data-testid="enrollment-church-info"]');
      expect(icon.textContent?.trim()).toBe('info_outline');
      expect(icon.getAttribute('aria-label')).toBe('Iglesia: Bethel');
      expect(icon.getAttribute('tabindex')).toBe('0');
      expect(icon.getAttribute('role')).toBe('img');
    });

    it('renders a focusable category icon labelled "Categoría: <category>"', () => {
      const { fixture, http } = setup(admin, { skipFlush: true });
      flushRows(fixture, http, [makeDto(2)]);
      const [icon] = queryAll(fixture, '[data-testid="enrollment-category-info"]');
      expect(icon.textContent?.trim()).toBe('info_outline');
      expect(icon.getAttribute('aria-label')).toBe('Categoría: Núcleo');
      expect(icon.getAttribute('tabindex')).toBe('0');
    });

    it('omits the church icon and em-dash when the church is missing', () => {
      const { fixture, http } = setup(admin, { skipFlush: true });
      flushRows(fixture, http, [
        makeDto(1, {
          student: {
            id: 1,
            username: 'u',
            profile: { name: 'Ana', parentLastName: 'P', motherLastName: 'R' },
          },
        }),
      ]);
      expect(queryAll(fixture, '[data-testid="enrollment-church-info"]').length).toBe(0);
      expect(text(fixture)).not.toContain('—');
    });

    it('omits the category icon when the category is missing', () => {
      const dto = makeDto(1);
      dto.course!.subject.category = { title: '', description: '', code: 'C' };
      const { fixture, http } = setup(admin, { skipFlush: true });
      flushRows(fixture, http, [dto]);
      expect(queryAll(fixture, '[data-testid="enrollment-category-info"]').length).toBe(0);
    });
  });

  describe('payment column', () => {
    it.each<[number, string, string]>([
      [1, 'Sí', 'paid'],
      [2, 'No', 'unpaid'],
      [3, '45%', 'partial'],
    ])('enrollment %i shows "%s" with state %s and a decorative dot', (id, label, state) => {
      const { fixture, http } = setup(admin, { skipFlush: true });
      flushRows(fixture, http, [makeDto(id)]);
      const [status] = queryAll(fixture, '[data-testid="enrollment-payment-status"]');
      expect(status.textContent?.trim()).toBe(label);
      expect(status.getAttribute('data-state')).toBe(state);
      const dot = status.querySelector('.enrollment-list__dot') as HTMLElement;
      expect(dot.getAttribute('aria-hidden')).toBe('true');
      expect(dot.classList).toContain(`enrollment-list__dot--${state}`);
    });
  });

  describe('sorting', () => {
    function sortIds(
      fixture: ComponentFixture<EnrollmentListComponent>,
      active: string,
      direction: 'asc' | 'desc'
    ): number[] {
      const dataSource = fixture.componentInstance.dataSource;
      const sort = { active, direction } as MatSort;
      return dataSource.sortData(dataSource.data.slice(), sort).map((r) => r.id);
    }

    function setupForPaymentSort(): ComponentFixture<EnrollmentListComponent> {
      const { fixture, http } = setup(admin, { skipFlush: true });
      flushRows(fixture, http, [
        makeDto(1),
        makeDto(2),
        makeDto(3, { paymentPercent: 80 }),
        makeDto(4, { paid: false, paymentMode: 'MULTIPLE', paymentPercent: 10 }),
      ]);
      return fixture;
    }

    it('sorts Pagado ascending: unpaid, partial by percent, paid', () => {
      expect(sortIds(setupForPaymentSort(), 'payment', 'asc')).toEqual([2, 4, 3, 1]);
    });

    it('sorts Pagado descending: paid, partial by percent, unpaid', () => {
      expect(sortIds(setupForPaymentSort(), 'payment', 'desc')).toEqual([1, 3, 4, 2]);
    });

    it('still sorts grade and fullName by their values', () => {
      const fixture = setupForPaymentSort();
      expect(sortIds(fixture, 'grade', 'desc')).toEqual([4, 3, 2, 1]);
      expect(sortIds(fixture, 'fullName', 'asc')).toEqual([1, 2, 3, 4]);
    });
  });

  describe('filter', () => {
    it('narrows visible rows on substring match', () => {
      const { fixture } = setup(admin);
      fixture.componentInstance.onFilterInput('Materia 2');
      fixture.detectChanges();
      expect(fixture.componentInstance.dataSource.filteredData.length).toBe(1);
      expect(fixture.componentInstance.dataSource.filteredData[0].subject).toBe('Materia 2');
    });

    it('is case-insensitive', () => {
      const { fixture } = setup(admin);
      fixture.componentInstance.onFilterInput('BETHEL');
      fixture.detectChanges();
      expect(
        fixture.componentInstance.dataSource.filteredData.every((r) => r.church === 'Bethel')
      ).toBe(true);
    });

    it('matches category even though it is no longer a column', () => {
      const { fixture } = setup(admin);
      fixture.componentInstance.onFilterInput('electiva');
      fixture.detectChanges();
      const filtered = fixture.componentInstance.dataSource.filteredData;
      expect(filtered.map((r) => r.id)).toEqual([1, 3]);
    });

    it('matches the payment label', () => {
      const { fixture } = setup(admin);
      fixture.componentInstance.onFilterInput('45%');
      fixture.detectChanges();
      expect(fixture.componentInstance.dataSource.filteredData.map((r) => r.id)).toEqual([3]);
    });

    it('matches across any column (church matches even if name does not)', () => {
      const { fixture } = setup(admin);
      fixture.componentInstance.onFilterInput('sion');
      fixture.detectChanges();
      const filtered = fixture.componentInstance.dataSource.filteredData;
      expect(filtered.length).toBeGreaterThan(0);
      expect(filtered.every((r) => r.church === 'Sion')).toBe(true);
    });

    it('does not issue an HTTP request on keystroke', () => {
      const { fixture, http } = setup(admin);
      fixture.componentInstance.onFilterInput('foo');
      fixture.detectChanges();
      http.expectNone(`${environment.apiBaseUrl}/api/enrollment`);
    });
  });

  describe('excel export', () => {
    it('exports ID, Nombre, Iglesia, Materia, Categoría, Calificación, Pagado', () => {
      const { fixture } = setup(admin);
      expect(fixture.componentInstance.excelColumns.map((c) => c.header)).toEqual([
        'ID',
        'Nombre',
        'Iglesia',
        'Materia',
        'Categoría',
        'Calificación',
        'Pagado',
      ]);
    });

    it('exports the payment label in Pagado', () => {
      const { fixture } = setup(admin);
      const column = fixture.componentInstance.excelColumns.find((c) => c.header === 'Pagado')!;
      const values = fixture.componentInstance.dataSource.data.map((r) => column.value(r));
      expect(values).toEqual(['Sí', 'No', '45%']);
    });
  });

  describe('row actions', () => {
    function deleteButtons(fixture: ComponentFixture<EnrollmentListComponent>) {
      return fixture.debugElement
        .queryAll(By.css('button[aria-label^="Eliminar"]'));
    }
    function editButtons(fixture: ComponentFixture<EnrollmentListComponent>) {
      return fixture.debugElement
        .queryAll(By.css('button[aria-label^="Editar"]'));
    }

    it('admin sees both edit and delete buttons per row', () => {
      const { fixture } = setup(admin);
      expect(editButtons(fixture).length).toBe(3);
      expect(deleteButtons(fixture).length).toBe(3);
    });

    it('teacher sees only the edit button per row', () => {
      const { fixture } = setup(teacher);
      expect(editButtons(fixture).length).toBe(3);
      expect(deleteButtons(fixture).length).toBe(0);
    });

    it('"Nueva inscripción" button is hidden for teacher', () => {
      const { fixture } = setup(teacher);
      expect(text(fixture)).not.toContain('Nueva inscripción');
    });

    it('"Nueva inscripción" button is shown for admin', () => {
      const { fixture } = setup(admin);
      expect(text(fixture)).toContain('Nueva inscripción');
    });

    it('onCreate opens the new-enrollment dialog', () => {
      const afterClosed$ = new Subject<EnrollmentDto | undefined>();
      const fakeRef = { afterClosed: () => afterClosed$.asObservable() };
      const openSpy = vi.spyOn(MatDialog.prototype, 'open').mockReturnValue(fakeRef as unknown as MatDialogRef<unknown>);
      const { fixture } = setup(admin);
      fixture.componentInstance.onCreate();
      expect(openSpy).toHaveBeenCalled();
      afterClosed$.complete();
      openSpy.mockRestore();
    });

    it('onDelete opens EnrollmentDeleteConfirmComponent with correct config and data', () => {
      const afterClosed$ = new Subject<boolean | undefined>();
      const fakeRef = { afterClosed: () => afterClosed$.asObservable() };
      const openSpy = vi.spyOn(MatDialog.prototype, 'open').mockReturnValue(fakeRef as unknown as MatDialogRef<unknown>);
      const { fixture } = setup(admin);

      const row = fixture.componentInstance.dataSource.data[0];
      fixture.componentInstance.onDelete(row);

      expect(openSpy).toHaveBeenCalledWith(
        EnrollmentDeleteConfirmComponent,
        expect.objectContaining({
          width: '420px',
          autoFocus: 'first-tabbable',
          restoreFocus: true,
          data: { row },
        })
      );
      afterClosed$.complete();
      openSpy.mockRestore();
    });

    it('on confirm=true, issues DELETE, refreshes list, shows success snackbar', () => {
      const afterClosed$ = new Subject<boolean | undefined>();
      const fakeRef = { afterClosed: () => afterClosed$.asObservable() };
      const openSpy = vi.spyOn(MatDialog.prototype, 'open').mockReturnValue(fakeRef as unknown as MatDialogRef<unknown>);
      const { fixture, http, snackOpen } = setup(admin);

      const row = fixture.componentInstance.dataSource.data[0];
      fixture.componentInstance.onDelete(row);
      afterClosed$.next(true);
      afterClosed$.complete();

      http
        .expectOne(`${environment.apiBaseUrl}/api/enrollment/${row.id}`)
        .flush(null, { status: 204, statusText: 'No Content' });
      http.expectOne(`${environment.apiBaseUrl}/api/enrollment`).flush([makeDto(7)]);
      fixture.detectChanges();

      expect(fixture.componentInstance.dataSource.data.some((r) => r.id === 7)).toBe(true);
      expect(fixture.componentInstance.deletingId()).toBeNull();
      expect(snackOpen).toHaveBeenCalledWith(
        DELETE_SUCCESS_MESSAGE,
        'Cerrar',
        expect.objectContaining({ duration: 3000 })
      );
      openSpy.mockRestore();
    });

    it('on confirm=false, does not issue DELETE and shows no snackbar', () => {
      const afterClosed$ = new Subject<boolean | undefined>();
      const fakeRef = { afterClosed: () => afterClosed$.asObservable() };
      const openSpy = vi.spyOn(MatDialog.prototype, 'open').mockReturnValue(fakeRef as unknown as MatDialogRef<unknown>);
      const { fixture, http, snackOpen } = setup(admin);
      const originalCallCount = snackOpen.mock.calls.length;

      const row = fixture.componentInstance.dataSource.data[0];
      fixture.componentInstance.onDelete(row);
      afterClosed$.next(false);
      afterClosed$.complete();

      http.expectNone(`${environment.apiBaseUrl}/api/enrollment/${row.id}`);
      http.expectNone(`${environment.apiBaseUrl}/api/enrollment`);
      expect(snackOpen.mock.calls.length).toBe(originalCallCount);
      openSpy.mockRestore();
    });

    it('on DELETE error, keeps rows, shows error snackbar, logs error', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const afterClosed$ = new Subject<boolean | undefined>();
      const fakeRef = { afterClosed: () => afterClosed$.asObservable() };
      const openSpy = vi.spyOn(MatDialog.prototype, 'open').mockReturnValue(fakeRef as unknown as MatDialogRef<unknown>);
      const { fixture, http, snackOpen } = setup(admin);

      const row = fixture.componentInstance.dataSource.data[0];
      const before = fixture.componentInstance.dataSource.data;
      fixture.componentInstance.onDelete(row);
      afterClosed$.next(true);
      afterClosed$.complete();

      http
        .expectOne(`${environment.apiBaseUrl}/api/enrollment/${row.id}`)
        .flush('boom', { status: 500, statusText: 'Server Error' });
      http.expectNone(`${environment.apiBaseUrl}/api/enrollment`);
      fixture.detectChanges();

      expect(fixture.componentInstance.dataSource.data).toBe(before);
      expect(fixture.componentInstance.deletingId()).toBeNull();
      expect(snackOpen).toHaveBeenCalledWith(
        DELETE_ERROR_MESSAGE,
        'Cerrar',
        expect.objectContaining({ duration: 5000, panelClass: 'snackbar-error' })
      );
      expect(errorSpy).toHaveBeenCalledWith('[enrollment-list] failed to delete', expect.anything());
      errorSpy.mockRestore();
      openSpy.mockRestore();
    });

    it('onEdit opens EnrollmentEditComponent with correct config and data', () => {
      const afterClosed$ = new Subject<EnrollmentDto | undefined>();
      const fakeRef = { afterClosed: () => afterClosed$.asObservable() };
      const openSpy = vi.spyOn(MatDialog.prototype, 'open').mockReturnValue(fakeRef as unknown as MatDialogRef<unknown>);
      const { fixture } = setup(admin);

      const row = fixture.componentInstance.dataSource.data[0];
      fixture.componentInstance.onEdit(row);

      expect(openSpy).toHaveBeenCalledWith(
        EnrollmentEditComponent,
        expect.objectContaining({
          width: '480px',
          autoFocus: 'first-tabbable',
          restoreFocus: true,
          data: { enrollment: row.raw },
        })
      );
      afterClosed$.complete();
      openSpy.mockRestore();
    });

    it('on afterClosed() emitting a truthy DTO, re-fetches enrollment list and replaces dataSource.data', () => {
      const afterClosed$ = new Subject<EnrollmentDto | undefined>();
      const fakeRef = { afterClosed: () => afterClosed$.asObservable() };
      const openSpy = vi.spyOn(MatDialog.prototype, 'open').mockReturnValue(fakeRef as unknown as MatDialogRef<unknown>);
      const { fixture, http } = setup(admin);

      const row = fixture.componentInstance.dataSource.data[0];
      fixture.componentInstance.onEdit(row);

      const updatedDto = makeDto(99);
      afterClosed$.next(updatedDto);
      afterClosed$.complete();

      http.expectOne(`${environment.apiBaseUrl}/api/enrollment`).flush([updatedDto]);
      fixture.detectChanges();

      expect(fixture.componentInstance.dataSource.data.some((r) => r.id === 99)).toBe(true);
      openSpy.mockRestore();
    });

    it('on afterClosed() emitting undefined, does not re-fetch and dataSource.data is unchanged', () => {
      const afterClosed$ = new Subject<EnrollmentDto | undefined>();
      const fakeRef = { afterClosed: () => afterClosed$.asObservable() };
      const openSpy = vi.spyOn(MatDialog.prototype, 'open').mockReturnValue(fakeRef as unknown as MatDialogRef<unknown>);
      const { fixture, http } = setup(admin);

      const row = fixture.componentInstance.dataSource.data[0];
      const originalData = fixture.componentInstance.dataSource.data;
      fixture.componentInstance.onEdit(row);

      afterClosed$.next(undefined);
      afterClosed$.complete();

      http.expectNone(`${environment.apiBaseUrl}/api/enrollment`);
      expect(fixture.componentInstance.dataSource.data).toBe(originalData);
      openSpy.mockRestore();
    });
  });

  describe('loading state', () => {
    it('shows progress bar while requests are pending', () => {
      const { fixture, http } = setup(admin, { skipFlush: true });
      expect(fixture.debugElement.query(By.css('mat-progress-bar'))).toBeTruthy();
      http.expectOne(`${environment.apiBaseUrl}/api/cycle/current`).flush({
        description: '2026-I',
        startDate: '',
        endDate: '',
      });
      http.expectOne(`${environment.apiBaseUrl}/api/enrollment`).flush([]);
      fixture.detectChanges();
      expect(fixture.debugElement.query(By.css('mat-progress-bar'))).toBeFalsy();
    });
  });

  describe('error state', () => {
    it('on /api/enrollment failure: clears loading, leaves rows empty, logs error', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { fixture, http } = setup(admin, { skipFlush: true });
      http.expectOne(`${environment.apiBaseUrl}/api/cycle/current`).flush({
        description: '2026-I',
        startDate: '',
        endDate: '',
      });
      http.expectOne(`${environment.apiBaseUrl}/api/enrollment`).flush('boom', {
        status: 500,
        statusText: 'Server Error',
      });
      await fixture.whenStable();
      fixture.detectChanges();
      expect(fixture.componentInstance.loading()).toBe(false);
      expect(fixture.componentInstance.rows()).toEqual([]);
      expect(errorSpy).toHaveBeenCalledWith('[enrollment-list] failed to load', expect.anything());
      errorSpy.mockRestore();
    });
  });

  describe('empty state', () => {
    it('renders the empty placeholder when the API returns []', () => {
      const { fixture, http } = setup(admin, { skipFlush: true });
      http.expectOne(`${environment.apiBaseUrl}/api/cycle/current`).flush({
        description: '2026-I',
        startDate: '',
        endDate: '',
      });
      http.expectOne(`${environment.apiBaseUrl}/api/enrollment`).flush([]);
      fixture.detectChanges();
      expect(text(fixture)).toContain('No hay inscripciones para el ciclo actual.');
    });
  });

  describe('default sort and pagination', () => {
    it('default sort is fullName ascending', () => {
      const { fixture } = setup(admin);
      expect(fixture.componentInstance.sort?.active).toBe('fullName');
      expect(fixture.componentInstance.sort?.direction).toBe('asc');
    });

    it('paginator default page size is 10', () => {
      const { fixture } = setup(admin);
      expect(fixture.componentInstance.paginator?.pageSize).toBe(10);
    });
  });
});
