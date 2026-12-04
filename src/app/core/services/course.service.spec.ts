import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { environment } from '../../../environments/environment';
import {
  CourseDto,
  CreateCourseRequest,
} from '../../features/enrollments/models/enrollment.model';
import { CourseService, toRow } from './course.service';

describe('CourseService', () => {
  let service: CourseService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(CourseService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('listByCycle() issues GET /api/course/cycle/{id} and returns the DTO array', async () => {
    const courses: CourseDto[] = [
      {
        credits: 4,
        teacher: { id: 99, username: 'tch' },
        cycle: { description: '2026-I', startDate: '', endDate: '' },
        subject: {
          code: 'MAT101',
          description: 'Matemáticas I',
          category: { title: 'Núcleo', description: '', code: 'NUC' },
          level: {},
        },
      },
    ];
    const promise = firstValueFrom(service.listByCycle(7));
    const req = http.expectOne(`${environment.apiBaseUrl}/api/course/cycle/7`);
    expect(req.request.method).toBe('GET');
    req.flush(courses);
    await expect(promise).resolves.toEqual(courses);
  });

  it('surfaces errors via the observable error channel', async () => {
    const promise = firstValueFrom(service.listByCycle(7));
    http
      .expectOne(`${environment.apiBaseUrl}/api/course/cycle/7`)
      .flush('boom', { status: 500, statusText: 'Server Error' });
    await expect(promise).rejects.toBeInstanceOf(HttpErrorResponse);
  });

  describe('listByTeacher()', () => {
    const makeCourse = (id: number, cycle: string): CourseDto => ({
      id,
      credits: 2,
      teacher: { id: 7, username: 'tch' },
      cycle: { description: cycle, startDate: '', endDate: '' },
      subject: {
        code: `S${id}`,
        description: `Subject ${id}`,
        category: { title: 'Núcleo', description: 'Núcleo', code: 'NUC' },
        level: {},
      },
    });

    it('issues GET /api/course/teacher/{id} and returns the DTO array in the same order', async () => {
      const courses = [makeCourse(3, '2026-B'), makeCourse(1, '2026-A')];
      const promise = firstValueFrom(service.listByTeacher(7));
      const req = http.expectOne(`${environment.apiBaseUrl}/api/course/teacher/7`);
      expect(req.request.method).toBe('GET');
      req.flush(courses);
      await expect(promise).resolves.toEqual(courses);
    });

    it('propagates a 404 through the error channel', async () => {
      const promise = firstValueFrom(service.listByTeacher(999));
      http
        .expectOne(`${environment.apiBaseUrl}/api/course/teacher/999`)
        .flush(null, { status: 404, statusText: 'Not Found' });
      await expect(promise).rejects.toMatchObject({ status: 404 });
    });
  });

  describe('create()', () => {
    const payload: CreateCourseRequest = {
      subject: { id: 12 },
      teacher: { id: 34 },
      cycle: { id: 56 },
      credits: 3,
      dayOfWeek: 'MONDAY',
      timeStart: '18:30:00',
      timeEnd: '20:00:00',
      meetingRoom: 'Aula 2',
    };

    it('POSTs the payload without a schedule with four explicit nulls', async () => {
      const withoutSchedule: CreateCourseRequest = {
        ...payload,
        dayOfWeek: null,
        timeStart: null,
        timeEnd: null,
        meetingRoom: null,
      };
      const promise = firstValueFrom(service.create(withoutSchedule));
      const req = http.expectOne(`${environment.apiBaseUrl}/api/course`);
      expect(req.request.body).toEqual({
        subject: { id: 12 },
        teacher: { id: 34 },
        cycle: { id: 56 },
        credits: 3,
        dayOfWeek: null,
        timeStart: null,
        timeEnd: null,
        meetingRoom: null,
      });
      req.flush({}, { status: 201, statusText: 'Created' });
      await promise;
    });

    it('POSTs the exact payload to /api/course and returns the created course', async () => {
      const created: CourseDto = {
        id: 900,
        credits: 3,
        teacher: { id: 34, username: 'tch' },
        cycle: { id: 56, description: '2026-I', startDate: '', endDate: '' },
        subject: {
          id: 12,
          code: 'MAT101',
          description: 'Matemáticas I',
          category: { title: 'Núcleo', description: '', code: 'NUC' },
          level: {},
        },
      };
      const promise = firstValueFrom(service.create(payload));
      const req = http.expectOne(`${environment.apiBaseUrl}/api/course`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(payload);
      req.flush(created, { status: 201, statusText: 'Created' });
      await expect(promise).resolves.toEqual(created);
    });

    it('propagates HTTP errors from POST /api/course', async () => {
      const promise = firstValueFrom(service.create(payload));
      http
        .expectOne(`${environment.apiBaseUrl}/api/course`)
        .flush('boom', { status: 500, statusText: 'Server Error' });
      await expect(promise).rejects.toBeInstanceOf(HttpErrorResponse);
    });
  });

  describe('toRow() schedule', () => {
    const baseCourse: CourseDto = {
      id: 5,
      credits: 4,
      teacher: { id: 99, username: 'tch' },
      cycle: { id: 1, description: '2026-I', startDate: '', endDate: '' },
      subject: {
        code: 'MAT101',
        description: 'Matemáticas I',
        category: { title: 'Núcleo', description: '', code: 'NUC' },
        level: { title: 'Básico' },
      },
    };

    it('fills schedule from dayOfWeek and timeStart', () => {
      const row = toRow({ ...baseCourse, dayOfWeek: 'TUESDAY', timeStart: '20:00:00' });

      expect(row.schedule).toEqual({
        label: 'Martes, 8:00 P.M.',
        state: 'complete',
        sortKey: 2641,
      });
    });

    it('maps a course without schedule fields to the missing state', () => {
      const row = toRow(baseCourse);

      expect(row.schedule).toEqual({ label: '', state: 'missing', sortKey: 11527 });
    });

    it('maps null schedule fields to the missing state', () => {
      const row = toRow({ ...baseCourse, dayOfWeek: null, timeStart: null });

      expect(row.schedule.state).toBe('missing');
    });

    it('keeps the course untouched in raw', () => {
      const course: CourseDto = { ...baseCourse, dayOfWeek: 'FRIDAY', timeStart: '09:05:00' };

      const row = toRow(course);

      expect(row.raw).toBe(course);
      expect(row.raw.dayOfWeek).toBe('FRIDAY');
      expect(row.raw.timeStart).toBe('09:05:00');
    });
  });

  describe('listByCycleAsRows()', () => {
    it('issues a single GET /api/course/cycle/{id} and maps every course with its schedule', async () => {
      const courses: CourseDto[] = [
        {
          id: 1,
          credits: 4,
          teacher: { id: 99, username: 'tch' },
          cycle: { id: 7, description: '2026-I', startDate: '', endDate: '' },
          subject: {
            code: 'MAT101',
            description: 'Matemáticas I',
            category: { title: 'Núcleo', description: '', code: 'NUC' },
            level: { title: 'Básico' },
          },
          dayOfWeek: 'MONDAY',
          timeStart: '18:00:00',
        },
      ];

      const promise = firstValueFrom(service.listByCycleAsRows(7));
      const req = http.expectOne(`${environment.apiBaseUrl}/api/course/cycle/7`);
      expect(req.request.method).toBe('GET');
      req.flush(courses);

      const rows = await promise;
      expect(rows).toHaveLength(1);
      expect(rows[0].schedule.label).toBe('Lunes, 6:00 P.M.');
    });
  });

  describe('delete()', () => {
    it('DELETEs /api/course/{id} and completes on 204', async () => {
      const promise = firstValueFrom(service.delete(42));
      const req = http.expectOne(`${environment.apiBaseUrl}/api/course/42`);
      expect(req.request.method).toBe('DELETE');
      req.flush(null, { status: 204, statusText: 'No Content' });
      await expect(promise).resolves.toBeNull();
    });

    it('propagates HTTP errors from DELETE /api/course/{id}', async () => {
      const promise = firstValueFrom(service.delete(42));
      http
        .expectOne(`${environment.apiBaseUrl}/api/course/42`)
        .flush('boom', { status: 500, statusText: 'Server Error' });
      await expect(promise).rejects.toBeInstanceOf(HttpErrorResponse);
    });
  });
});
