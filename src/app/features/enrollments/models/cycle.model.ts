import { UserDto } from '@core/models/auth.model';

export interface CycleDto {
  id?: number;
  description: string;
  startDate: string;
  endDate: string;
  principal?: UserDto;
  current?: boolean;
  openForEnrollment?: boolean;
  active?: boolean;
  undergradCost?: number;
  postgradCost?: number;
  enrollmentCost?: number;
}

export interface CreateCycleRequest {
  description: string;
  startDate: string;
  endDate: string;
  current: boolean;
  principal: { id: number };
  undergradCost: number;
  postgradCost: number;
  enrollmentCost: number;
}

export interface UpdateCycleRequest {
  description: string;
  startDate: string;
  endDate: string;
  principal: { id: number };
  current: boolean;
  openForEnrollment: boolean;
  undergradCost: number;
  postgradCost: number;
  enrollmentCost: number;
}
