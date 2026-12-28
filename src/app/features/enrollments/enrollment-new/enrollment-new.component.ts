import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormBuilder,
  FormControl,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { forkJoin, of } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';

import { UserDto } from '@core/models/auth.model';
import { CourseService } from '@core/services/course.service';
import { CycleService } from '@core/services/cycle.service';
import { EnrollmentService } from '@core/services/enrollment.service';
import { UserService } from '@core/services/user.service';
import { CycleDto } from '../models/cycle.model';
import {
  CourseDto,
  CreateEnrollmentRequest,
  EnrollmentDto,
  PAYMENT_MODE_OPTIONS,
  PaymentMode,
} from '../models/enrollment.model';
import { showSaveError } from '@core/errors/field-errors';

export const SUCCESS_MESSAGE = 'Registro creado exitosamente';
export const ERROR_MESSAGE = 'Error al crear este registro';
export const LOAD_ERROR_MESSAGE = 'No se pudieron cargar los datos del formulario';

interface LoadResult {
  students: UserDto[];
  cycle: CycleDto;
  courses: CourseDto[];
}

@Component({
  selector: 'app-enrollment-new',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatSnackBarModule,
  ],
  templateUrl: './enrollment-new.component.html',
  styleUrl: './enrollment-new.component.scss',
})
export class EnrollmentNewComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly userService = inject(UserService);
  private readonly courseService = inject(CourseService);
  private readonly cycleService = inject(CycleService);
  private readonly enrollmentService = inject(EnrollmentService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogRef = inject(MatDialogRef<EnrollmentNewComponent, EnrollmentDto>);

  readonly loading = signal(true);
  readonly loadFailed = signal(false);
  readonly saving = signal(false);

  readonly students = signal<UserDto[]>([]);
  readonly courses = signal<CourseDto[]>([]);
  readonly currentCycle = signal<CycleDto | null>(null);

  readonly studentSearch = signal('');
  readonly courseSearch = signal('');

  readonly filteredStudents = computed(() => {
    const q = this.studentSearch().trim().toLowerCase();
    const list = this.students();
    if (!q) return list;
    return list.filter((u) => this.displayStudent(u).toLowerCase().includes(q));
  });

  readonly filteredCourses = computed(() => {
    const q = this.courseSearch().trim().toLowerCase();
    const list = this.courses();
    if (!q) return list;
    return list.filter((c) => this.displayCourse(c).toLowerCase().includes(q));
  });

  readonly paymentModeOptions = PAYMENT_MODE_OPTIONS;

  readonly form = this.fb.nonNullable.group({
    studentId: new FormControl<number | null>(null, { validators: [Validators.required] }),
    courseId: new FormControl<number | null>(null, { validators: [Validators.required] }),
    scholarshipPercent: new FormControl<number>(0, {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.min(0),
        Validators.max(100),
        Validators.pattern(/^\d+$/),
      ],
    }),
    // Never null: the backend rejects a blank or unknown mode, and SINGLE is its own default.
    paymentMode: new FormControl<PaymentMode>('SINGLE', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  ngOnInit(): void {
    this.form.disable();
    forkJoin({
      students: this.userService.listByRole('ROLE_STUDENT'),
      cycle: this.cycleService.getCurrent(),
    })
      .pipe(
        switchMap(({ students, cycle }) => {
          if (cycle.id == null) {
            return of({ students, cycle, courses: [] as CourseDto[] } satisfies LoadResult);
          }
          return this.courseService
            .listByCycle(cycle.id)
            .pipe(
              switchMap((courses) => of({ students, cycle, courses } satisfies LoadResult))
            );
        }),
        catchError((err: unknown) => {
          console.error('[enrollment-new] failed to load form data', err);
          this.loadFailed.set(true);
          this.snackBar.open(LOAD_ERROR_MESSAGE, 'Cerrar', {
            duration: 3000,
            panelClass: 'snackbar-error',
          });
          return of(null);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result) => {
        this.loading.set(false);
        if (!result) return;
        this.students.set(result.students);
        this.currentCycle.set(result.cycle);
        this.courses.set(result.courses);
        this.form.enable();
      });
  }

  displayStudent(user: UserDto | null | undefined): string {
    if (!user) return '';
    const profile = user.profile;
    const first = (profile?.name ?? '').trim();
    const last = (profile?.parentLastName ?? '').trim();
    const label = [first, last].filter((p) => p.length > 0).join(' ');
    return label.length > 0 ? label : user.username;
  }

  displayCourse(course: CourseDto | null | undefined): string {
    if (!course) return '';
    const desc = course.subject?.description ?? '';
    const code = course.subject?.code ?? '';
    return code ? `${desc} — ${code}` : desc;
  }

  displayStudentById = (id: number | null): string => {
    if (id == null) return '';
    const user = this.students().find((u) => u.id === id);
    return user ? this.displayStudent(user) : '';
  };

  displayCourseById = (id: number | null): string => {
    if (id == null) return '';
    const course = this.courses().find((c) => c.id === id);
    return course ? this.displayCourse(course) : '';
  };

  onStudentInput(value: string): void {
    this.studentSearch.set(value);
    // If the user edits the text after selection, clear the stored id until
    // an option is re-selected so the form does not silently keep a stale id.
    if (this.form.controls.studentId.value != null) {
      const selected = this.students().find(
        (u) => u.id === this.form.controls.studentId.value
      );
      if (!selected || this.displayStudent(selected) !== value) {
        this.form.controls.studentId.setValue(null);
      }
    }
  }

  onCourseInput(value: string): void {
    this.courseSearch.set(value);
    if (this.form.controls.courseId.value != null) {
      const selected = this.courses().find(
        (c) => c.id === this.form.controls.courseId.value
      );
      if (!selected || this.displayCourse(selected) !== value) {
        this.form.controls.courseId.setValue(null);
      }
    }
  }

  onStudentSelected(user: UserDto): void {
    if (user.id == null) return;
    this.form.controls.studentId.setValue(user.id);
    this.studentSearch.set(this.displayStudent(user));
  }

  onCourseSelected(course: CourseDto): void {
    if (course.id == null) return;
    this.form.controls.courseId.setValue(course.id);
    this.courseSearch.set(this.displayCourse(course));
  }

  onSubmit(): void {
    if (this.form.invalid || this.saving() || this.loadFailed()) return;

    const { studentId, courseId, scholarshipPercent, paymentMode } = this.form.getRawValue();
    if (studentId == null || courseId == null) return;

    // paid and paymentPercent are not sent: the API defaults them to false and 0.
    const payload: CreateEnrollmentRequest = {
      student: { id: studentId },
      course: { id: courseId },
      scholarshipPercent,
      paymentMode,
      active: true,
    };

    this.saving.set(true);
    this.form.disable();

    this.enrollmentService
      .create(payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (dto) => {
          this.snackBar.open(SUCCESS_MESSAGE, 'Cerrar', { duration: 3000 });
          this.dialogRef.close(dto);
        },
        error: (err: unknown) => {
          console.error('[enrollment-new] failed to create enrollment', err);
          this.saving.set(false);
          this.form.enable();
          showSaveError(this.form, err, ERROR_MESSAGE, this.snackBar);
        },
      });
  }

  onCancel(): void {
    this.dialogRef.close();
  }
}
