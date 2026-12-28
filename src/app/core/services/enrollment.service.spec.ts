import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { environment } from '../../../environments/environment';
import {
  CreateEnrollmentRequest,
  EnrollmentDto,
  SelfEnrollmentRequest,
  SelfEnrollmentResult,
} from '../../features/enrollments/models/enrollment.model';
import { EnrollmentService, toPaymentView, toRow } from './enrollment.service';

function buildDto(overrides: Partial<EnrollmentDto> = {}): EnrollmentDto {
  return {
    id: 1,
    grade: 85,
    student: {
      id: 10,
      username: 'apr',
      profile: {
        name: 'Ana',
        parentLastName: 'Pérez',
        motherLastName: 'Ruiz',
        church: 'Bethel',
      },
    },
    course: {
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
    ...overrides,
  };
}

describe('EnrollmentService', () => {
  let service: EnrollmentService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(EnrollmentService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('listAll() issues GET /api/enrollment and returns the DTO array unchanged', async () => {
    const dtos = [buildDto()];
    const promise = firstValueFrom(service.listAll());
    const req = http.expectOne(`${environment.apiBaseUrl}/api/enrollment`);
    expect(req.request.method).toBe('GET');
    req.flush(dtos);
    await expect(promise).resolves.toEqual(dtos);
  });

  it('surfaces errors via the observable error channel', async () => {
    const promise = firstValueFrom(service.listAll());
    http
      .expectOne(`${environment.apiBaseUrl}/api/enrollment`)
      .flush('boom', { status: 500, statusText: 'Server Error' });
    await expect(promise).rejects.toBeInstanceOf(HttpErrorResponse);
  });

  describe('create()', () => {
    const payload: CreateEnrollmentRequest = {
      student: { id: 42 },
      course: { id: 7 },
      scholarshipPercent: 25,
      paymentMode: 'SINGLE',
      active: true,
    };

    it('issues POST /api/enrollment with the payload and returns the created DTO', async () => {
      const created = buildDto({ id: 99, scholarshipPercent: 25 });
      const promise = firstValueFrom(service.create(payload));
      const req = http.expectOne(`${environment.apiBaseUrl}/api/enrollment`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(payload);
      req.flush(created, { status: 201, statusText: 'Created' });
      await expect(promise).resolves.toEqual(created);
    });

    it('surfaces errors via the observable error channel', async () => {
      const promise = firstValueFrom(service.create(payload));
      http
        .expectOne(`${environment.apiBaseUrl}/api/enrollment`)
        .flush('boom', { status: 500, statusText: 'Server Error' });
      await expect(promise).rejects.toBeInstanceOf(HttpErrorResponse);
    });
  });

  describe('listMyByCycle()', () => {
    it('issues GET /api/enrollment/cycle/{cycleId} and returns the DTO array unchanged', async () => {
      const dtos = [buildDto({ id: 5 })];
      const promise = firstValueFrom(service.listMyByCycle(12));
      const req = http.expectOne(`${environment.apiBaseUrl}/api/enrollment/cycle/12`);
      expect(req.request.method).toBe('GET');
      req.flush(dtos);
      await expect(promise).resolves.toEqual(dtos);
    });

    it('surfaces errors via the observable error channel', async () => {
      const promise = firstValueFrom(service.listMyByCycle(12));
      http
        .expectOne(`${environment.apiBaseUrl}/api/enrollment/cycle/12`)
        .flush('boom', { status: 500, statusText: 'Server Error' });
      await expect(promise).rejects.toBeInstanceOf(HttpErrorResponse);
    });
  });

  describe('listByStudent()', () => {
    it('issues GET /api/enrollment/student/{studentId} and keeps the backend order', async () => {
      const dtos = [buildDto({ id: 9 }), buildDto({ id: 3 })];
      const promise = firstValueFrom(service.listByStudent(42));
      const req = http.expectOne(`${environment.apiBaseUrl}/api/enrollment/student/42`);
      expect(req.request.method).toBe('GET');
      req.flush(dtos);
      await expect(promise).resolves.toEqual(dtos);
    });

    it('surfaces errors via the observable error channel', async () => {
      const promise = firstValueFrom(service.listByStudent(42));
      http
        .expectOne(`${environment.apiBaseUrl}/api/enrollment/student/42`)
        .flush('boom', { status: 500, statusText: 'Server Error' });
      await expect(promise).rejects.toBeInstanceOf(HttpErrorResponse);
    });
  });

  describe('selfEnroll()', () => {
    const payload: SelfEnrollmentRequest = {
      cycleId: 12,
      studentId: 345,
      courseIds: [101, 102],
      paymentMode: 'MULTIPLE',
    };

    it('issues POST /api/enrollment/self with the payload and returns the result', async () => {
      const result: SelfEnrollmentResult = { created: [buildDto({ id: 7 })], skippedCourseIds: [] };
      const promise = firstValueFrom(service.selfEnroll(payload));
      const req = http.expectOne(`${environment.apiBaseUrl}/api/enrollment/self`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(payload);
      req.flush(result);
      await expect(promise).resolves.toEqual(result);
    });

    it('surfaces errors via the observable error channel', async () => {
      const promise = firstValueFrom(service.selfEnroll(payload));
      http
        .expectOne(`${environment.apiBaseUrl}/api/enrollment/self`)
        .flush('Conflict', { status: 409, statusText: 'Conflict' });
      await expect(promise).rejects.toBeInstanceOf(HttpErrorResponse);
    });
  });

  describe('delete()', () => {
    it('issues DELETE /api/enrollment/{id} with no request body and completes on 204', async () => {
      const promise = firstValueFrom(service.delete(42), { defaultValue: undefined });
      const req = http.expectOne(`${environment.apiBaseUrl}/api/enrollment/42`);
      expect(req.request.method).toBe('DELETE');
      expect(req.request.body).toBeNull();
      req.flush(null, { status: 204, statusText: 'No Content' });
      await expect(promise).resolves.toBeNull();
    });

    it('surfaces errors via the observable error channel', async () => {
      const promise = firstValueFrom(service.delete(42));
      http
        .expectOne(`${environment.apiBaseUrl}/api/enrollment/42`)
        .flush('boom', { status: 500, statusText: 'Server Error' });
      await expect(promise).rejects.toBeInstanceOf(HttpErrorResponse);
    });
  });

  describe('toRow mapper', () => {
    it('derives fullName from profile name + parentLastName + motherLastName', () => {
      expect(toRow(buildDto()).fullName).toBe('Ana Pérez Ruiz');
    });

    it('falls back to username when profile name parts are empty', () => {
      const row = toRow(
        buildDto({
          student: {
            id: 10,
            username: 'apr',
            profile: { name: '', parentLastName: '', motherLastName: '' },
          },
        })
      );
      expect(row.fullName).toBe('apr');
    });

    it('projects all nested paths into flat fields', () => {
      const row = toRow(buildDto());
      expect(row.id).toBe(1);
      expect(row.church).toBe('Bethel');
      expect(row.subject).toBe('Matemáticas I');
      expect(row.category).toBe('Núcleo');
      expect(row.grade).toBe(85);
    });

    it('returns empty string for missing church', () => {
      const row = toRow(
        buildDto({
          student: {
            id: 10,
            username: 'apr',
            profile: { name: 'Ana', parentLastName: 'Pérez' },
          },
        })
      );
      expect(row.church).toBe('');
    });

    it('preserves raw DTO reference unmodified', () => {
      const dto = buildDto();
      const row = toRow(dto);
      expect(row.raw).toBe(dto);
    });

    it('returns zero grade as numeric 0 (not em-dash)', () => {
      expect(toRow(buildDto({ grade: 0 })).grade).toBe(0);
    });

    it('populates the payment view', () => {
      const row = toRow(buildDto({ paid: false, paymentMode: 'MULTIPLE', paymentPercent: 45 }));
      expect(row.payment).toEqual({ label: '45%', state: 'partial', sortKey: 45 });
    });
  });

  describe('toPaymentView', () => {
    it.each<[string, Partial<EnrollmentDto>, string, string, number]>([
      ['paid + SINGLE', { paid: true, paymentMode: 'SINGLE' }, 'Sí', 'paid', 101],
      ['paid + MULTIPLE', { paid: true, paymentMode: 'MULTIPLE', paymentPercent: 30 }, 'Sí', 'paid', 101],
      ['paid + absent mode', { paid: true }, 'Sí', 'paid', 101],
      ['unpaid + SINGLE', { paid: false, paymentMode: 'SINGLE' }, 'No', 'unpaid', -1],
      ['unpaid + MULTIPLE 0', { paid: false, paymentMode: 'MULTIPLE', paymentPercent: 0 }, '0%', 'partial', 0],
      ['unpaid + MULTIPLE 45', { paid: false, paymentMode: 'MULTIPLE', paymentPercent: 45 }, '45%', 'partial', 45],
      ['unpaid + MULTIPLE 100', { paid: false, paymentMode: 'MULTIPLE', paymentPercent: 100 }, '100%', 'partial', 100],
      ['MULTIPLE + null percent', { paid: false, paymentMode: 'MULTIPLE', paymentPercent: null }, '0%', 'partial', 0],
      ['MULTIPLE + absent percent', { paid: false, paymentMode: 'MULTIPLE' }, '0%', 'partial', 0],
      ['null paid + SINGLE', { paid: null, paymentMode: 'SINGLE' }, 'No', 'unpaid', -1],
      ['unpaid + absent mode', { paid: false }, 'No', 'unpaid', -1],
      ['unpaid + null mode', { paid: false, paymentMode: null }, 'No', 'unpaid', -1],
      ['unpaid + unknown mode', { paid: false, paymentMode: 'OTHER' }, 'No', 'unpaid', -1],
    ])('%s → %s', (_case, overrides, label, state, sortKey) => {
      expect(toPaymentView(buildDto(overrides))).toEqual({ label, state, sortKey });
    });
  });
});
