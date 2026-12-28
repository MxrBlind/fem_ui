import { EnrollmentDto } from '../models/enrollment.model';
import {
  buildPaymentFields,
  initialPaid,
  initialPercent,
  resolveStoredMode,
} from './enrollment-payment';

describe('enrollment-payment', () => {
  describe('resolveStoredMode', () => {
    it.each([
      ['SINGLE', 'SINGLE'],
      ['MULTIPLE', 'MULTIPLE'],
    ])('keeps the valid mode %s', (stored, expected) => {
      expect(resolveStoredMode({ paymentMode: stored })).toEqual({ mode: expected, invalid: false });
    });

    it.each([[null], [undefined], [''], ['WEEKLY'], ['single']])(
      'falls back to SINGLE and flags %j as invalid',
      (stored) => {
        expect(resolveStoredMode({ paymentMode: stored })).toEqual({ mode: 'SINGLE', invalid: true });
      },
    );
  });

  describe('initialPaid', () => {
    it.each<[Partial<EnrollmentDto>, boolean]>([
      [{ paid: true, paymentPercent: 0 }, true],
      [{ paid: false, paymentPercent: 100 }, true],
      [{ paid: null, paymentPercent: 100 }, true],
      [{ paid: false, paymentPercent: 50 }, false],
      [{ paid: null, paymentPercent: null }, false],
      [{}, false],
    ])('%j gives %s', (enrollment, expected) => {
      expect(initialPaid(enrollment)).toBe(expected);
    });
  });

  describe('initialPercent', () => {
    it.each<[Partial<EnrollmentDto>, number]>([
      [{ paid: true, paymentPercent: 0 }, 100],
      [{ paid: true, paymentPercent: null }, 100],
      [{ paid: false, paymentPercent: 50 }, 50],
      [{ paid: null, paymentPercent: 25 }, 25],
      [{ paid: false, paymentPercent: null }, 0],
      [{}, 0],
    ])('%j gives %s', (enrollment, expected) => {
      expect(initialPercent(enrollment)).toBe(expected);
    });
  });

  describe('buildPaymentFields', () => {
    const stored: EnrollmentDto = { paymentMode: 'MULTIPLE', paid: false, paymentPercent: 50 };

    it.each([true, false])('SINGLE sends paid %s from the toggle and keeps the stored percent', (paid) => {
      expect(buildPaymentFields(stored, { mode: 'SINGLE', paid, percent: 75 })).toEqual({
        paymentMode: 'SINGLE',
        paid,
        paymentPercent: 50,
      });
    });

    it('SINGLE keeps a null stored percent as null', () => {
      expect(
        buildPaymentFields({ paymentPercent: null }, { mode: 'SINGLE', paid: true, percent: 0 }),
      ).toEqual({ paymentMode: 'SINGLE', paid: true, paymentPercent: null });
    });

    it.each([0, 25, 50, 75])('MULTIPLE with %s%% sends paid false', (percent) => {
      expect(buildPaymentFields(stored, { mode: 'MULTIPLE', paid: true, percent })).toEqual({
        paymentMode: 'MULTIPLE',
        paid: false,
        paymentPercent: percent,
      });
    });

    it('MULTIPLE with 100% sends paid true', () => {
      expect(buildPaymentFields(stored, { mode: 'MULTIPLE', paid: false, percent: 100 })).toEqual({
        paymentMode: 'MULTIPLE',
        paid: true,
        paymentPercent: 100,
      });
    });
  });
});
