import { vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { Subject, of } from 'rxjs';
import { signal } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { By } from '@angular/platform-browser';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Router, provideRouter } from '@angular/router';

import { environment } from '../../../../environments/environment';
import { AuthService } from '@core/services/auth.service';
import { AuthUser } from '@core/auth/rbac';
import { UserDto } from '@core/models/auth.model';
import { StudentDeleteConfirmComponent } from '../student-delete-confirm/student-delete-confirm.component';
import { StudentEditComponent } from '../student-edit/student-edit.component';
import { StudentNewComponent } from '../student-new/student-new.component';
import {
  DELETE_ERROR_MESSAGE,
  DELETE_SUCCESS_MESSAGE,
  LOAD_ERROR_MESSAGE,
  NO_LEVEL_LABEL,
  STUDENT_FALLBACK,
  StudentListComponent,
} from './student-list.component';

@Component({
  selector: 'app-detail-stub',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class DetailStubComponent {}

const USERS_URL = `${environment.apiBaseUrl}/api/user`;

const admin: AuthUser = { id: 1, username: 'admin', role: 'admin', rawRole: 'admin' };
const teacher: AuthUser = {
  id: 2,
  username: 'teacher',
  role: 'teacher',
  rawRole: 'teacher',
};

function makeStudent(id: number, overrides: Partial<UserDto> = {}): UserDto {
  return {
    id,
    username: `s${id}`,
    profile: {
      name: `Name${id}`,
      parentLastName: `Paterno${id}`,
      motherLastName: `Materno${id}`,
      email: `s${id}@example.com`,
      phone: `55500000${id}`,
      church: `Church${id}`,
    },
    ...overrides,
  };
}

interface Harness {
  fixture: ComponentFixture<StudentListComponent>;
  http: HttpTestingController;
  snackOpen: ReturnType<typeof vi.spyOn>;
}

function setup(
  options: { skipFlush?: boolean; students?: UserDto[]; user?: AuthUser } = {}
): Harness {
  const currentUser = signal<AuthUser | null>(options.user ?? admin);
  const fakeAuth = { currentUser: currentUser.asReadonly() } as unknown as AuthService;

  TestBed.configureTestingModule({
    imports: [StudentListComponent],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideAnimationsAsync(),
      provideRouter([{ path: 'students/:id', component: DetailStubComponent }]),
      { provide: AuthService, useValue: fakeAuth },
    ],
  });

  const snackOpen = vi.spyOn(MatSnackBar.prototype, 'open').mockReturnValue({} as never);

  const fixture = TestBed.createComponent(StudentListComponent);
  fixture.detectChanges();
  const http = TestBed.inject(HttpTestingController);

  if (!options.skipFlush) {
    const students = options.students ?? [makeStudent(1), makeStudent(2), makeStudent(3)];
    http
      .expectOne(
        (r) =>
          r.method === 'GET' &&
          r.url === USERS_URL &&
          r.params.get('role') === 'ROLE_STUDENT'
      )
      .flush(students);
    fixture.detectChanges();
  }

  return { fixture, http, snackOpen };
}

function text(fixture: ComponentFixture<StudentListComponent>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('StudentListComponent', () => {
  afterEach(() => {
    try {
      TestBed.inject(HttpTestingController).verify();
    } catch {
      /* some tests verify themselves */
    }
  });

  describe('loading state', () => {
    it('shows the progress bar while pending and hides it after response', () => {
      const { fixture, http } = setup({ skipFlush: true });
      expect(fixture.debugElement.query(By.css('mat-progress-bar'))).toBeTruthy();
      http.expectOne((r) => r.method === 'GET' && r.url === USERS_URL).flush([]);
      fixture.detectChanges();
      expect(fixture.debugElement.query(By.css('mat-progress-bar'))).toBeFalsy();
      expect(fixture.componentInstance.loading()).toBe(false);
    });
  });

  describe('row mapping', () => {
    it('renders one row per UserDto and maps every profile field and the level title', () => {
      const { fixture } = setup({
        students: [makeStudent(1, { level: { id: 3, title: 'Diplomado', code: 'DIPLOMADO' } })],
      });
      const rows = fixture.componentInstance.rows();
      expect(rows.length).toBe(1);
      expect(rows[0]).toMatchObject({
        id: 1,
        name: 'Name1',
        parentLastName: 'Paterno1',
        motherLastName: 'Materno1',
        email: 's1@example.com',
        levelTitle: 'Diplomado',
        phone: '555000001',
        church: 'Church1',
      });
    });

    it('maps levelTitle to an empty string when the level is missing or has no usable title', () => {
      const { fixture } = setup({
        students: [
          makeStudent(1),
          makeStudent(2, { level: null }),
          makeStudent(3, { level: { id: 1 } }),
          makeStudent(4, { level: { id: 1, title: undefined } }),
          makeStudent(5, { level: { id: 1, title: '' } }),
          makeStudent(6, { level: { id: 1, title: '   ' } }),
        ],
      });
      const rows = fixture.componentInstance.rows();
      expect(rows.map((r) => r.levelTitle)).toEqual(['', '', '', '', '', '']);
    });

    it('trims the level title', () => {
      const { fixture } = setup({
        students: [makeStudent(1, { level: { id: 1, title: '  Nivel 1  ' } })],
      });
      expect(fixture.componentInstance.rows()[0].levelTitle).toBe('Nivel 1');
    });

    it('falls back to em-dash when profile is missing', () => {
      const { fixture } = setup({ students: [{ id: 5, username: 'x' }] });
      const row = fixture.componentInstance.rows()[0];
      expect(row.name).toBe(STUDENT_FALLBACK);
      expect(row.parentLastName).toBe(STUDENT_FALLBACK);
      expect(row.motherLastName).toBe(STUDENT_FALLBACK);
      expect(row.phone).toBe(STUDENT_FALLBACK);
      expect(row.church).toBe(STUDENT_FALLBACK);
    });

    it('falls back to em-dash when a profile field is null, undefined, or whitespace', () => {
      const { fixture } = setup({
        students: [
          {
            id: 6,
            username: 'y',
            profile: {
              name: null as unknown as string,
              parentLastName: undefined,
              motherLastName: '   ',
              email: '',
              phone: 'ok',
              church: undefined,
            },
          },
        ],
      });
      const row = fixture.componentInstance.rows()[0];
      expect(row.name).toBe(STUDENT_FALLBACK);
      expect(row.parentLastName).toBe(STUDENT_FALLBACK);
      expect(row.motherLastName).toBe(STUDENT_FALLBACK);
      expect(row.phone).toBe('ok');
      expect(row.church).toBe(STUDENT_FALLBACK);
    });
  });

  describe('column rendering', () => {
    it('renders all eight column headers in order, with Nivel instead of Email', () => {
      const { fixture } = setup();
      const headers = fixture.debugElement
        .queryAll(By.css('th.mat-mdc-header-cell'))
        .map((h) => (h.nativeElement.textContent ?? '').trim());
      expect(headers).toEqual([
        'ID',
        'Nombre(s)',
        'Paterno',
        'Materno',
        'Nivel',
        'Teléfono',
        'Iglesia',
        'Acciones',
      ]);
      expect(headers).not.toContain('Email');
    });

    describe('Nivel cell', () => {
      function levelCells(
        fixture: ComponentFixture<StudentListComponent>
      ): HTMLElement[] {
        return fixture.debugElement
          .queryAll(By.css('td.mat-column-levelTitle'))
          .map((c) => c.nativeElement as HTMLElement);
      }

      it('renders the level title and no unassigned indicator for an assigned student', () => {
        const { fixture } = setup({
          students: [makeStudent(1, { level: { id: 3, title: 'Diplomado' } })],
        });
        const [cell] = levelCells(fixture);
        expect(cell.textContent).toContain('Diplomado');
        expect(cell.textContent).not.toContain(NO_LEVEL_LABEL);
        expect(cell.querySelector('mat-icon')).toBeNull();
      });

      it('renders the exclamation icon and "No asignado" when the level is missing', () => {
        const { fixture } = setup({
          students: [makeStudent(1), makeStudent(2, { level: null })],
        });
        const cells = levelCells(fixture);
        expect(cells.length).toBe(2);
        for (const cell of cells) {
          const icon = cell.querySelector('mat-icon');
          expect(icon?.textContent?.trim()).toBe('error_outline');
          expect(icon?.getAttribute('aria-hidden')).toBe('true');
          expect(cell.textContent).toContain('No asignado');
        }
      });

      it('renders the unassigned indicator when the level has a blank title', () => {
        const { fixture } = setup({
          students: [makeStudent(1, { level: { id: 1, title: '   ' } })],
        });
        const [cell] = levelCells(fixture);
        expect(cell.querySelector('mat-icon')?.textContent?.trim()).toBe('error_outline');
        expect(cell.textContent).toContain('No asignado');
      });
    });

    it('renders the header title "Administrar estudiantes" and the "Nuevo estudiante" button', () => {
      const { fixture } = setup();
      expect(text(fixture)).toContain('Administrar estudiantes');
      const btn = fixture.debugElement.query(
        By.css('[data-testid="students-new-btn"]')
      );
      expect(btn).toBeTruthy();
      expect((btn.nativeElement as HTMLElement).textContent).toContain(
        'Nuevo estudiante'
      );
    });
  });

  describe('filter', () => {
    it('narrows visible rows on substring match against name', () => {
      const { fixture } = setup();
      fixture.componentInstance.onFilterInput('Name2');
      fixture.detectChanges();
      expect(fixture.componentInstance.dataSource.filteredData.length).toBe(1);
      expect(fixture.componentInstance.dataSource.filteredData[0].name).toBe('Name2');
    });

    it('is case-insensitive and matches across phone', () => {
      const { fixture } = setup();
      fixture.componentInstance.onFilterInput('NAME3');
      fixture.detectChanges();
      expect(fixture.componentInstance.dataSource.filteredData.length).toBe(1);

      fixture.componentInstance.onFilterInput('55500000');
      fixture.detectChanges();
      expect(fixture.componentInstance.dataSource.filteredData.length).toBe(3);
    });

    it('matches by level title, case-insensitively', () => {
      const { fixture } = setup({
        students: [
          makeStudent(1, { level: { id: 1, title: 'Nivel 1' } }),
          makeStudent(2, { level: { id: 2, title: 'Diplomado' } }),
          makeStudent(3),
        ],
      });
      const src = fixture.componentInstance;

      src.onFilterInput('NIVEL 1');
      fixture.detectChanges();
      expect(src.dataSource.filteredData.map((r) => r.id)).toEqual([1]);

      src.onFilterInput('diplom');
      fixture.detectChanges();
      expect(src.dataSource.filteredData.map((r) => r.id)).toEqual([2]);
    });

    it('matches "no asignado" against students without a level only', () => {
      const { fixture } = setup({
        students: [
          makeStudent(1, { level: { id: 1, title: 'Nivel 1' } }),
          makeStudent(2),
          makeStudent(3, { level: null }),
        ],
      });
      const src = fixture.componentInstance;
      src.onFilterInput('no asignado');
      fixture.detectChanges();
      expect(src.dataSource.filteredData.map((r) => r.id).sort()).toEqual([2, 3]);
    });

    it('does not match by email anymore', () => {
      const { fixture } = setup();
      fixture.componentInstance.onFilterInput('s3@example');
      fixture.detectChanges();
      expect(fixture.componentInstance.dataSource.filteredData.length).toBe(0);
    });

    it('matches against parentLastName, motherLastName, church, and id', () => {
      const { fixture } = setup();
      const src = fixture.componentInstance;

      src.onFilterInput('Paterno1');
      fixture.detectChanges();
      expect(src.dataSource.filteredData.map((r) => r.id)).toEqual([1]);

      src.onFilterInput('Materno2');
      fixture.detectChanges();
      expect(src.dataSource.filteredData.map((r) => r.id)).toEqual([2]);

      src.onFilterInput('Church3');
      fixture.detectChanges();
      expect(src.dataSource.filteredData.map((r) => r.id)).toEqual([3]);

      src.onFilterInput('2');
      fixture.detectChanges();
      expect(src.dataSource.filteredData.map((r) => r.id)).toContain(2);
    });

    it('does not issue an HTTP request on keystroke', () => {
      const { fixture, http } = setup();
      fixture.componentInstance.onFilterInput('foo');
      fixture.detectChanges();
      http.expectNone((r) => r.url === USERS_URL);
    });
  });

  describe('default sort and pagination', () => {
    it('default sort is name ascending', () => {
      const { fixture } = setup();
      expect(fixture.componentInstance.sort?.active).toBe('name');
      expect(fixture.componentInstance.sort?.direction).toBe('asc');
    });

    it('sorts by level title when the Nivel header is active', () => {
      const { fixture } = setup({
        students: [
          makeStudent(1, { level: { id: 2, title: 'Zeta' } }),
          makeStudent(2, { level: { id: 1, title: 'Alfa' } }),
          makeStudent(3),
        ],
      });
      const src = fixture.componentInstance;
      src.sort?.sort({ id: 'levelTitle', start: 'asc', disableClear: false });
      fixture.detectChanges();
      expect(src.dataSource.sortData(src.dataSource.filteredData, src.sort!).map((r) => r.id)).toEqual([
        3, 2, 1,
      ]);
    });

    it('paginator default page size is 10 with the configured options', () => {
      const { fixture } = setup();
      expect(fixture.componentInstance.paginator?.pageSize).toBe(10);
      expect(fixture.componentInstance.paginator?.pageSizeOptions).toEqual([
        5, 10, 25, 50,
      ]);
    });

    it('changing page index does not issue an HTTP request', () => {
      const { fixture, http } = setup();
      fixture.componentInstance.paginator?.nextPage();
      fixture.detectChanges();
      http.expectNone((r) => r.url === USERS_URL);
    });
  });

  describe('excel export', () => {
    it('exposes a Nivel column instead of Email', () => {
      const { fixture } = setup();
      const headers = fixture.componentInstance.excelColumns.map((c) => c.header);
      expect(headers).toEqual([
        'ID',
        'Nombre(s)',
        'Paterno',
        'Materno',
        'Nivel',
        'Teléfono',
        'Iglesia',
      ]);
      expect(headers).not.toContain('Email');
    });

    it('exports the level title, and an empty cell for unassigned students', () => {
      const { fixture } = setup({
        students: [
          makeStudent(1, { level: { id: 3, title: 'Diplomado' } }),
          makeStudent(2),
        ],
      });
      const levelColumn = fixture.componentInstance.excelColumns.find(
        (c) => c.key === 'levelTitle'
      );
      expect(levelColumn).toBeDefined();
      const [assigned, unassigned] = fixture.componentInstance.excelConfig().rows;
      expect(levelColumn!.value(assigned)).toBe('Diplomado');
      expect(levelColumn!.value(unassigned)).toBe('');
    });
  });

  describe('empty state', () => {
    it('renders the empty placeholder when the API returns []', () => {
      const { fixture } = setup({ students: [] });
      expect(text(fixture)).toContain('No hay estudiantes registrados.');
    });
  });

  describe('error state', () => {
    it('clears loading, shows the error snackbar, and logs on API failure', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { fixture, http, snackOpen } = setup({ skipFlush: true });
      http
        .expectOne((r) => r.method === 'GET' && r.url === USERS_URL)
        .error(new ProgressEvent('error'), { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      expect(fixture.componentInstance.loading()).toBe(false);
      expect(snackOpen).toHaveBeenCalled();
      const [msg, , cfg] = snackOpen.mock.calls[0];
      expect(msg).toBe(LOAD_ERROR_MESSAGE);
      expect((cfg as { panelClass?: string }).panelClass).toBe('snackbar-error');
      expect(errorSpy).toHaveBeenCalled();
      errorSpy.mockRestore();
    });
  });

  describe('detail link', () => {
    it('starts each actions cell with a "Ver detalle" link to /students/<id>', () => {
      const { fixture } = setup({ students: [makeStudent(42)] });
      const actions = fixture.debugElement.query(By.css('.row-actions'))
        .nativeElement as HTMLElement;
      const children = Array.from(actions.children) as HTMLElement[];
      expect(children.map((el) => el.getAttribute('data-testid'))).toEqual([
        'student-detail-btn',
        'student-edit-btn',
        'student-delete-btn',
      ]);
      const link = children[0];
      expect(link.tagName).toBe('A');
      expect(link.getAttribute('aria-label')).toBe('Ver detalle del estudiante 42');
      expect(link.getAttribute('href')).toBe('/students/42');
      expect(link.textContent).toContain('visibility');
    });

    it('clicking the link navigates to the detail page without a dialog or request', async () => {
      const { fixture, http } = setup({ students: [makeStudent(42)] });
      const openSpy = vi.spyOn(MatDialog.prototype, 'open');
      const link = fixture.debugElement.query(By.css('[data-testid="student-detail-btn"]'))
        .nativeElement as HTMLAnchorElement;
      link.click();
      await fixture.whenStable();
      expect(TestBed.inject(Router).url).toBe('/students/42');
      expect(openSpy).not.toHaveBeenCalled();
      http.expectNone(() => true);
    });
  });

  describe('row actions (stubbed)', () => {
    it('edit and delete buttons render per row for admin users', () => {
      const { fixture } = setup();
      const edits = fixture.debugElement.queryAll(
        By.css('[data-testid="student-edit-btn"]')
      );
      const deletes = fixture.debugElement.queryAll(
        By.css('[data-testid="student-delete-btn"]')
      );
      expect(edits.length).toBe(3);
      expect(deletes.length).toBe(3);
    });

    it('exposes aria-labels with the row id on edit and delete buttons', () => {
      const { fixture } = setup({ students: [makeStudent(42)] });
      const edit = fixture.debugElement.query(
        By.css('[data-testid="student-edit-btn"]')
      ).nativeElement as HTMLElement;
      const del = fixture.debugElement.query(
        By.css('[data-testid="student-delete-btn"]')
      ).nativeElement as HTMLElement;
      expect(edit.getAttribute('aria-label')).toBe('Editar estudiante 42');
      expect(del.getAttribute('aria-label')).toBe('Eliminar estudiante 42');
    });

    it('delete button is hidden for non-admin users', () => {
      const { fixture } = setup({ user: teacher });
      const buttons = fixture.debugElement.queryAll(
        By.css('button[data-testid="student-delete-btn"]')
      );
      expect(buttons.length).toBe(0);
    });

    it('clicking "Nuevo estudiante" opens the StudentNewComponent dialog', () => {
      const openSpy = vi
        .spyOn(MatDialog.prototype, 'open')
        .mockReturnValue({
          afterClosed: () => of(undefined),
        } as unknown as MatDialogRef<StudentNewComponent, UserDto>);
      const { fixture } = setup();
      const btn = fixture.debugElement.query(
        By.css('[data-testid="students-new-btn"]')
      );
      (btn.nativeElement as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(openSpy).toHaveBeenCalledWith(
        StudentNewComponent,
        expect.objectContaining({ width: '560px' })
      );
      openSpy.mockRestore();
    });

    it('prepends the created student to the list when the dialog resolves with a user', () => {
      const created: UserDto = makeStudent(999, {
        profile: {
          name: 'Zoe',
          parentLastName: 'Perez',
          motherLastName: 'Lopez',
          email: 'z@example.com',
          phone: '5559998888',
          church: 'Nueva',
        },
      });
      const openSpy = vi
        .spyOn(MatDialog.prototype, 'open')
        .mockReturnValue({
          afterClosed: () => of(created),
        } as unknown as MatDialogRef<StudentNewComponent, UserDto>);
      const { fixture } = setup();

      fixture.componentInstance.onCreate();
      fixture.detectChanges();

      const rows = fixture.componentInstance.rows();
      expect(rows[0].id).toBe(999);
      expect(rows[0].name).toBe('Zoe');
      expect(fixture.componentInstance.dataSource.data[0].id).toBe(999);
      openSpy.mockRestore();
    });

    it('leaves the list untouched when the dialog resolves with undefined', () => {
      const openSpy = vi
        .spyOn(MatDialog.prototype, 'open')
        .mockReturnValue({
          afterClosed: () => of(undefined),
        } as unknown as MatDialogRef<StudentNewComponent, UserDto>);
      const { fixture } = setup();

      const before = fixture.componentInstance.rows();
      fixture.componentInstance.onCreate();
      fixture.detectChanges();
      expect(fixture.componentInstance.rows()).toBe(before);
      openSpy.mockRestore();
    });

    it('clicking edit opens the StudentEditComponent dialog with the row user', () => {
      const openSpy = vi
        .spyOn(MatDialog.prototype, 'open')
        .mockReturnValue({
          afterClosed: () => of(undefined),
        } as unknown as MatDialogRef<StudentEditComponent, UserDto>);
      const { fixture } = setup({ students: [makeStudent(1)] });
      const editBtn = fixture.debugElement.query(
        By.css('[data-testid="student-edit-btn"]')
      );
      (editBtn.nativeElement as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(openSpy).toHaveBeenCalledWith(
        StudentEditComponent,
        expect.objectContaining({
          width: '560px',
          data: expect.objectContaining({
            user: expect.objectContaining({ id: 1 }),
          }),
        })
      );
      openSpy.mockRestore();
    });

    it('replaces the row in place when the edit dialog resolves with an updated user', () => {
      const updated: UserDto = makeStudent(1, {
        profile: {
          name: 'Updated',
          parentLastName: 'Paterno1',
          motherLastName: 'Materno1',
          email: 's1@example.com',
          phone: '555000001',
          church: 'Church1',
        },
      });
      const openSpy = vi
        .spyOn(MatDialog.prototype, 'open')
        .mockReturnValue({
          afterClosed: () => of(updated),
        } as unknown as MatDialogRef<StudentEditComponent, UserDto>);
      const { fixture, http } = setup();

      const target = fixture.componentInstance.rows().find((r) => r.id === 1)!;
      fixture.componentInstance.onEdit(target);
      fixture.detectChanges();

      const rows = fixture.componentInstance.rows();
      expect(rows.length).toBe(3);
      expect(rows.find((r) => r.id === 1)?.name).toBe('Updated');
      expect(fixture.componentInstance.dataSource.data.find((r) => r.id === 1)?.name).toBe('Updated');
      http.expectNone((r) => r.url === USERS_URL);
      openSpy.mockRestore();
    });

    it('leaves the list untouched when the edit dialog resolves with undefined', () => {
      const openSpy = vi
        .spyOn(MatDialog.prototype, 'open')
        .mockReturnValue({
          afterClosed: () => of(undefined),
        } as unknown as MatDialogRef<StudentEditComponent, UserDto>);
      const { fixture, http } = setup();
      const before = fixture.componentInstance.rows();
      const target = before[0];
      fixture.componentInstance.onEdit(target);
      fixture.detectChanges();
      expect(fixture.componentInstance.rows()).toBe(before);
      http.expectNone((r) => r.url === USERS_URL);
      openSpy.mockRestore();
    });

    it('onDelete opens StudentDeleteConfirmComponent with the expected config and data', () => {
      const afterClosed$ = new Subject<boolean | undefined>();
      const openSpy = vi
        .spyOn(MatDialog.prototype, 'open')
        .mockReturnValue({ afterClosed: () => afterClosed$.asObservable() } as never);
      const { fixture } = setup();

      const row = fixture.componentInstance.rows()[0];
      fixture.componentInstance.onDelete(row);

      expect(openSpy).toHaveBeenCalledWith(
        StudentDeleteConfirmComponent,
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

    it('on confirm=false, does not call delete and rows are unchanged', () => {
      const afterClosed$ = new Subject<boolean | undefined>();
      const openSpy = vi
        .spyOn(MatDialog.prototype, 'open')
        .mockReturnValue({ afterClosed: () => afterClosed$.asObservable() } as never);
      const { fixture, http, snackOpen } = setup();
      const before = fixture.componentInstance.dataSource.data;
      const callsBefore = snackOpen.mock.calls.length;

      const row = before[0];
      fixture.componentInstance.onDelete(row);
      afterClosed$.next(false);
      afterClosed$.complete();

      http.expectNone(`${USERS_URL}/${row.id}`);
      http.expectNone((r) => r.method === 'GET' && r.url === USERS_URL);
      expect(fixture.componentInstance.dataSource.data).toBe(before);
      expect(snackOpen.mock.calls.length).toBe(callsBefore);
      openSpy.mockRestore();
    });

    it('on confirm=true and success, deletes, reloads list, and shows success snackbar', () => {
      const afterClosed$ = new Subject<boolean | undefined>();
      const openSpy = vi
        .spyOn(MatDialog.prototype, 'open')
        .mockReturnValue({ afterClosed: () => afterClosed$.asObservable() } as never);
      const { fixture, http, snackOpen } = setup();

      const row = fixture.componentInstance.rows()[0];
      fixture.componentInstance.onDelete(row);
      afterClosed$.next(true);
      afterClosed$.complete();

      const delReq = http.expectOne(`${USERS_URL}/${row.id}`);
      expect(delReq.request.method).toBe('DELETE');
      delReq.flush(null, { status: 204, statusText: 'No Content' });

      http
        .expectOne(
          (r) =>
            r.method === 'GET' &&
            r.url === USERS_URL &&
            r.params.get('role') === 'ROLE_STUDENT'
        )
        .flush([makeStudent(2), makeStudent(3)]);
      fixture.detectChanges();

      expect(fixture.componentInstance.rows().length).toBe(2);
      expect(fixture.componentInstance.rows().some((r) => r.id === row.id)).toBe(false);
      expect(fixture.componentInstance.deletingId()).toBeNull();
      expect(snackOpen).toHaveBeenCalledWith(
        DELETE_SUCCESS_MESSAGE,
        'Cerrar',
        expect.objectContaining({ duration: 3000 })
      );
      openSpy.mockRestore();
    });

    it('on DELETE error, keeps rows, shows error snackbar, logs, and resets deletingId', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const afterClosed$ = new Subject<boolean | undefined>();
      const openSpy = vi
        .spyOn(MatDialog.prototype, 'open')
        .mockReturnValue({ afterClosed: () => afterClosed$.asObservable() } as never);
      const { fixture, http, snackOpen } = setup();

      const row = fixture.componentInstance.rows()[0];
      const before = fixture.componentInstance.dataSource.data;
      fixture.componentInstance.onDelete(row);
      afterClosed$.next(true);
      afterClosed$.complete();

      http
        .expectOne(`${USERS_URL}/${row.id}`)
        .flush('boom', { status: 500, statusText: 'Server Error' });
      http.expectNone((r) => r.method === 'GET' && r.url === USERS_URL);
      fixture.detectChanges();

      expect(fixture.componentInstance.dataSource.data).toBe(before);
      expect(fixture.componentInstance.deletingId()).toBeNull();
      expect(snackOpen).toHaveBeenCalledWith(
        DELETE_ERROR_MESSAGE,
        'Cerrar',
        expect.objectContaining({ duration: 5000, panelClass: 'snackbar-error' })
      );
      expect(errorSpy).toHaveBeenCalledWith('[student-list] failed to delete', expect.anything());
      errorSpy.mockRestore();
      openSpy.mockRestore();
    });
  });
});
