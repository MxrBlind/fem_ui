import { FormControl, FormGroup } from '@angular/forms';

import { timeRange } from './time-range.validator';

function buildGroup(start: string, end: string): FormGroup<{
  timeStart: FormControl<string>;
  timeEnd: FormControl<string>;
}> {
  const group = new FormGroup({
    timeStart: new FormControl(start, { nonNullable: true }),
    timeEnd: new FormControl(end, { nonNullable: true, validators: [timeRange] }),
  });
  // The validator first runs before the control has a parent, so revalidate once it is in the group.
  group.controls.timeEnd.updateValueAndValidity();
  return group;
}

describe('timeRange', () => {
  it('flags the end time when the start time is later', () => {
    const group = buildGroup('10:00', '09:00');

    expect(group.controls.timeEnd.errors).toEqual({ timeRange: true });
  });

  it.each([
    ['earlier start', '09:00', '10:00'],
    ['equal times', '09:00', '09:00'],
    ['empty start', '', '09:00'],
    ['empty end', '10:00', ''],
    ['both empty', '', ''],
    ['unreadable start', '25:00', '09:00'],
    ['unreadable end', '10:00', 'abc'],
  ])('accepts %s', (_label, start, end) => {
    const group = buildGroup(start, end);

    expect(group.controls.timeEnd.errors).toBeNull();
  });

  it('accepts a control that has no parent group', () => {
    const control = new FormControl('09:00', { nonNullable: true });

    expect(timeRange(control)).toBeNull();
  });

  it('is re-evaluated when the sibling start time changes and the end time is revalidated', () => {
    const group = buildGroup('08:00', '09:00');
    expect(group.controls.timeEnd.errors).toBeNull();

    group.controls.timeStart.setValue('11:00');
    group.controls.timeEnd.updateValueAndValidity();
    expect(group.controls.timeEnd.errors).toEqual({ timeRange: true });

    group.controls.timeStart.setValue('08:30');
    group.controls.timeEnd.updateValueAndValidity();
    expect(group.controls.timeEnd.errors).toBeNull();
  });
});
