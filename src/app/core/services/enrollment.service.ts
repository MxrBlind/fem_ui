import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { environment } from '@env/environment';
import {
  CreateEnrollmentRequest,
  EnrollmentDto,
  EnrollmentPaymentView,
  EnrollmentRow,
  SelfEnrollmentRequest,
  SelfEnrollmentResult,
} from '@features/enrollments/models/enrollment.model';

@Injectable({ providedIn: 'root' })
export class EnrollmentService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/api/enrollment`;

  listAll(): Observable<EnrollmentDto[]> {
    return this.http.get<EnrollmentDto[]>(this.baseUrl);
  }

  listAllAsRows(): Observable<EnrollmentRow[]> {
    return this.listAll().pipe(map((dtos) => dtos.map(toRow)));
  }

  create(payload: CreateEnrollmentRequest): Observable<EnrollmentDto> {
    return this.http.post<EnrollmentDto>(this.baseUrl, payload);
  }

  // The backend scopes this endpoint to the authenticated caller's enrollments.
  listMyByCycle(cycleId: number): Observable<EnrollmentDto[]> {
    return this.http.get<EnrollmentDto[]>(`${this.baseUrl}/cycle/${cycleId}`);
  }

  // ADMIN only. Every enrollment of the user across all cycles, newest cycle first.
  listByStudent(studentId: number): Observable<EnrollmentDto[]> {
    return this.http.get<EnrollmentDto[]>(`${this.baseUrl}/student/${studentId}`);
  }

  selfEnroll(payload: SelfEnrollmentRequest): Observable<SelfEnrollmentResult> {
    return this.http.post<SelfEnrollmentResult>(`${this.baseUrl}/self`, payload);
  }

  update(id: number, payload: EnrollmentDto): Observable<EnrollmentDto> {
    return this.http.put<EnrollmentDto>(`${this.baseUrl}/${id}`, payload);
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}

export function toRow(dto: EnrollmentDto): EnrollmentRow {
  return {
    id: dto.id ?? 0,
    fullName: deriveFullName(dto),
    church: dto.student?.profile?.church ?? '',
    subject: dto.course?.subject?.description ?? '',
    category: dto.course?.subject?.category?.title ?? '',
    grade: dto.grade ?? 0,
    payment: toPaymentView(dto),
    raw: dto,
  };
}

const PAID_SORT_KEY = 101;
const UNPAID_SORT_KEY = -1;

// `paid: null` (legacy rows) counts as unpaid; any mode other than MULTIPLE counts as SINGLE.
export function toPaymentView(dto: EnrollmentDto): EnrollmentPaymentView {
  if (dto.paid === true) {
    return { label: 'Sí', state: 'paid', sortKey: PAID_SORT_KEY };
  }
  if (dto.paymentMode === 'MULTIPLE') {
    const percent = dto.paymentPercent ?? 0;
    return { label: `${percent}%`, state: 'partial', sortKey: percent };
  }
  return { label: 'No', state: 'unpaid', sortKey: UNPAID_SORT_KEY };
}

function deriveFullName(dto: EnrollmentDto): string {
  const profile = dto.student?.profile;
  const parts = [profile?.name, profile?.parentLastName, profile?.motherLastName]
    .map((p) => (p ?? '').trim())
    .filter((p) => p.length > 0);
  if (parts.length > 0) return parts.join(' ');
  return dto.student?.username ?? '';
}
