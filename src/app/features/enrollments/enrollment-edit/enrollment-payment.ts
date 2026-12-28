import { EnrollmentDto, PaymentMode } from '../models/enrollment.model';

export interface StoredPaymentMode {
  mode: PaymentMode;
  /** `true` when the stored value is neither `SINGLE` nor `MULTIPLE` (`mode` falls back to `SINGLE`). */
  invalid: boolean;
}

export interface PaymentFormValues {
  mode: PaymentMode;
  /** Value of the "Pagado" toggle (used for `SINGLE`). */
  paid: boolean;
  /** Value of the "Porcentaje pagado" slider (used for `MULTIPLE`). */
  percent: number;
}

export type PaymentFields = Pick<EnrollmentDto, 'paymentMode' | 'paid' | 'paymentPercent'>;

export const FULL_PAYMENT_PERCENT = 100;

export const PAYMENT_PERCENT_MIN = 0;
export const PAYMENT_PERCENT_STEP = 25;
/** Values the "Porcentaje pagado" slider can take; also the tick labels shown under it. */
export const PAYMENT_PERCENT_STEPS: readonly number[] = Array.from(
  { length: (FULL_PAYMENT_PERCENT - PAYMENT_PERCENT_MIN) / PAYMENT_PERCENT_STEP + 1 },
  (_, index) => PAYMENT_PERCENT_MIN + index * PAYMENT_PERCENT_STEP,
);

export function resolveStoredMode(enrollment: Pick<EnrollmentDto, 'paymentMode'>): StoredPaymentMode {
  const stored = enrollment.paymentMode;
  if (stored === 'SINGLE' || stored === 'MULTIPLE') {
    return { mode: stored, invalid: false };
  }
  return { mode: 'SINGLE', invalid: true };
}

export function initialPaid(enrollment: Pick<EnrollmentDto, 'paid' | 'paymentPercent'>): boolean {
  return enrollment.paid === true || enrollment.paymentPercent === FULL_PAYMENT_PERCENT;
}

export function initialPercent(enrollment: Pick<EnrollmentDto, 'paid' | 'paymentPercent'>): number {
  return enrollment.paid === true ? FULL_PAYMENT_PERCENT : (enrollment.paymentPercent ?? 0);
}

export function buildPaymentFields(
  enrollment: Pick<EnrollmentDto, 'paymentPercent'>,
  values: PaymentFormValues,
): PaymentFields {
  if (values.mode === 'MULTIPLE') {
    return {
      paymentMode: 'MULTIPLE',
      paid: values.percent === FULL_PAYMENT_PERCENT,
      paymentPercent: values.percent,
    };
  }
  return {
    paymentMode: 'SINGLE',
    paid: values.paid,
    paymentPercent: enrollment.paymentPercent,
  };
}
