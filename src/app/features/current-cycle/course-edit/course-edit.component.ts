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
  AbstractControl,
  FormBuilder,
  FormControl,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

import { UserDto } from '@core/models/auth.model';
import { CourseService } from '@core/services/course.service';
import {
  WEEKDAY_OPTIONS,
  isTimeRangeValid,
  toApiTime,
  toTimeInputValue,
} from '@core/services/course-schedule';
import { CycleService } from '@core/services/cycle.service';
import { SubjectService } from '@core/services/subject.service';
import { UserService } from '@core/services/user.service';
import { CycleDto } from '@features/enrollments/models/cycle.model';
import {
  CourseDto,
  DayOfWeek,
  SubjectDto,
} from '@features/enrollments/models/enrollment.model';
import { showSaveError } from '@core/errors/field-errors';

export const SUCCESS_MESSAGE = 'Curso actualizado exitosamente';
export const ERROR_MESSAGE = 'Error al actualizar este registro';
export const LOAD_ERROR_MESSAGE = 'No se pudieron cargar los datos del formulario';
export const TIME_RANGE_MESSAGE = 'La hora de inicio no puede ser posterior a la hora de fin.';
export const MEETING_ROOM_MAX_LENGTH = 200;

interface LoadResult {
  subjects: SubjectDto[];
  teachers: UserDto[];
  cycle: CycleDto;
}

/** Flags the end time when it is earlier than the start time; empty or unreadable times are ignored. */
function timeRangeValidator(control: AbstractControl): ValidationErrors | null {
  const start = (control.parent?.get('timeStart')?.value as string | undefined) ?? '';
  return isTimeRangeValid(start, control.value as string) ? null : { timeRange: true };
}

@Component({
  selector: 'app-course-edit',
  standalone: true,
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
  templateUrl: './course-edit.component.html',
  styleUrl: './course-edit.component.scss',
})
export class CourseEditComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly subjectService = inject(SubjectService);
  private readonly userService = inject(UserService);
  private readonly cycleService = inject(CycleService);
  private readonly courseService = inject(CourseService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogRef = inject(MatDialogRef<CourseEditComponent, CourseDto>);
  private readonly data = inject<CourseDto>(MAT_DIALOG_DATA);

  readonly loading = signal(true);
  readonly loadFailed = signal(false);
  readonly saving = signal(false);

  readonly subjects = signal<SubjectDto[]>([]);
  readonly teachers = signal<UserDto[]>([]);
  readonly currentCycle = signal<CycleDto | null>(null);

  readonly weekdayOptions = WEEKDAY_OPTIONS;
  readonly meetingRoomMaxLength = MEETING_ROOM_MAX_LENGTH;
  readonly timeRangeMessage = TIME_RANGE_MESSAGE;
  readonly timeRangeErrorId = 'course-edit-time-range-error';

  /** Shows the end-time error while the user types, not only after the field loses focus. */
  readonly timeEndErrorMatcher: ErrorStateMatcher = {
    isErrorState: (control) => !!control && control.invalid && (control.touched || control.dirty),
  };

  readonly subjectSearch = signal('');
  readonly teacherSearch = signal('');

  readonly filteredSubjects = computed(() => {
    const q = this.subjectSearch().trim().toLowerCase();
    const list = this.subjects();
    if (!q) return list;
    return list.filter((s) => this.displaySubject(s).toLowerCase().includes(q));
  });

  readonly filteredTeachers = computed(() => {
    const q = this.teacherSearch().trim().toLowerCase();
    const list = this.teachers();
    if (!q) return list;
    return list.filter((u) => this.displayTeacher(u).toLowerCase().includes(q));
  });

  readonly form = this.fb.nonNullable.group({
    subjectId: new FormControl<number | null>(null, { validators: [Validators.required] }),
    teacherId: new FormControl<number | null>(null, { validators: [Validators.required] }),
    credits: new FormControl<number>(0, {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.min(1),
        Validators.max(100),
        Validators.pattern(/^\d+$/),
      ],
    }),
    dayOfWeek: new FormControl<DayOfWeek | null>(null),
    timeStart: new FormControl('', { nonNullable: true }),
    timeEnd: new FormControl('', { nonNullable: true, validators: [timeRangeValidator] }),
    meetingRoom: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(MEETING_ROOM_MAX_LENGTH)],
    }),
  });

  constructor() {
    // The end-time error depends on the start time, so it is re-evaluated when the start changes.
    this.form.controls.timeStart.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      const timeEnd = this.form.controls.timeEnd;
      timeEnd.updateValueAndValidity();
      if (timeEnd.hasError('timeRange')) timeEnd.markAsTouched();
    });
  }

  ngOnInit(): void {
    this.form.disable();
    forkJoin({
      subjects: this.subjectService.list(),
      teachers: this.userService.listByRole('ROLE_TEACHER'),
      cycle: this.cycleService.getCurrent(),
    })
      .pipe(
        catchError((err: unknown) => {
          console.error('[course-edit] failed to load form data', err);
          this.loadFailed.set(true);
          this.snackBar.open(LOAD_ERROR_MESSAGE, 'Cerrar', {
            duration: 3000,
            panelClass: 'snackbar-error',
          });
          return of(null);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result: LoadResult | null) => {
        this.loading.set(false);
        if (!result) return;
        this.subjects.set(result.subjects);
        this.teachers.set(result.teachers);
        this.currentCycle.set(result.cycle);
        this.prefillFromData();
        this.form.enable();
      });
  }

  private prefillFromData(): void {
    const subjectId = this.data.subject?.id ?? null;
    const teacherId = this.data.teacher?.id ?? null;
    this.form.controls.subjectId.setValue(subjectId);
    this.form.controls.teacherId.setValue(teacherId);
    this.form.controls.credits.setValue(this.data.credits ?? 0);
    this.form.controls.dayOfWeek.setValue(
      WEEKDAY_OPTIONS.find((option) => option.value === this.data.dayOfWeek)?.value ?? null
    );
    this.form.controls.timeStart.setValue(toTimeInputValue(this.data.timeStart));
    this.form.controls.timeEnd.setValue(toTimeInputValue(this.data.timeEnd));
    this.form.controls.meetingRoom.setValue(this.data.meetingRoom ?? '');

    if (subjectId != null) {
      const s = this.subjects().find((x) => x.id === subjectId);
      this.subjectSearch.set(s ? this.displaySubject(s) : this.displaySubject(this.data.subject));
    }
    if (teacherId != null) {
      const u = this.teachers().find((x) => x.id === teacherId);
      this.teacherSearch.set(u ? this.displayTeacher(u) : this.displayTeacher(this.data.teacher));
    }
  }

  displaySubject(subject: SubjectDto | null | undefined): string {
    if (!subject) return '';
    const desc = subject.description ?? '';
    const code = subject.code ?? '';
    return code ? `${desc} — ${code}` : desc;
  }

  displayTeacher(user: UserDto | null | undefined): string {
    if (!user) return '';
    const profile = user.profile;
    const first = (profile?.name ?? '').trim();
    const last = (profile?.parentLastName ?? '').trim();
    const label = [first, last].filter((p) => p.length > 0).join(' ');
    return label.length > 0 ? label : user.username;
  }

  displaySubjectById = (id: number | null): string => {
    if (id == null) return '';
    const s = this.subjects().find((x) => x.id === id);
    if (s) return this.displaySubject(s);
    return this.data.subject?.id === id ? this.displaySubject(this.data.subject) : '';
  };

  displayTeacherById = (id: number | null): string => {
    if (id == null) return '';
    const u = this.teachers().find((x) => x.id === id);
    if (u) return this.displayTeacher(u);
    return this.data.teacher?.id === id ? this.displayTeacher(this.data.teacher) : '';
  };

  onSubjectInput(value: string): void {
    this.subjectSearch.set(value);
    if (this.form.controls.subjectId.value != null) {
      const selected = this.subjects().find(
        (s) => s.id === this.form.controls.subjectId.value
      );
      if (!selected || this.displaySubject(selected) !== value) {
        this.form.controls.subjectId.setValue(null);
      }
    }
  }

  onTeacherInput(value: string): void {
    this.teacherSearch.set(value);
    if (this.form.controls.teacherId.value != null) {
      const selected = this.teachers().find(
        (u) => u.id === this.form.controls.teacherId.value
      );
      if (!selected || this.displayTeacher(selected) !== value) {
        this.form.controls.teacherId.setValue(null);
      }
    }
  }

  onSubjectSelected(subject: SubjectDto): void {
    if (subject.id == null) return;
    this.form.controls.subjectId.setValue(subject.id);
    this.subjectSearch.set(this.displaySubject(subject));
  }

  onTeacherSelected(user: UserDto): void {
    if (user.id == null) return;
    this.form.controls.teacherId.setValue(user.id);
    this.teacherSearch.set(this.displayTeacher(user));
  }

  onSubmit(): void {
    if (this.form.invalid || this.saving() || this.loadFailed()) return;

    const courseId = this.data.id;
    const { subjectId, teacherId, credits, dayOfWeek, timeStart, timeEnd, meetingRoom } =
      this.form.getRawValue();
    const cycle = this.currentCycle();
    if (courseId == null || subjectId == null || teacherId == null || cycle == null) return;

    const selectedSubject =
      this.subjects().find((s) => s.id === subjectId) ?? this.data.subject;
    const selectedTeacher =
      this.teachers().find((u) => u.id === teacherId) ?? this.data.teacher;

    const payload: CourseDto = {
      ...this.data,
      id: courseId,
      subject: selectedSubject,
      teacher: selectedTeacher,
      cycle,
      credits,
      dayOfWeek,
      timeStart: this.resolveTime(timeStart, this.data.timeStart),
      timeEnd: this.resolveTime(timeEnd, this.data.timeEnd),
      meetingRoom: meetingRoom.trim() || null,
    };

    this.saving.set(true);
    this.form.disable();

    this.courseService
      .update(courseId, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (dto) => {
          this.snackBar.open(SUCCESS_MESSAGE, 'Cerrar', { duration: 3000 });
          this.dialogRef.close(dto);
        },
        error: (err: unknown) => {
          console.error('[course-edit] failed to update course', err);
          this.saving.set(false);
          this.form.enable();
          showSaveError(this.form, err, ERROR_MESSAGE, this.snackBar);
        },
      });
  }

  /**
   * The time input only holds hours and minutes, so a time the user did not change is sent exactly
   * as it came (keeping any stored seconds); a changed or cleared one is converted or sent as null.
   */
  private resolveTime(inputValue: string, original: string | null | undefined): string | null {
    return inputValue === toTimeInputValue(original) ? (original ?? null) : toApiTime(inputValue);
  }

  onCancel(): void {
    this.dialogRef.close();
  }
}
