import { AbstractControl, ValidationErrors } from '@angular/forms';

import { isTimeRangeValid } from '@core/services/course-schedule';

/**
 * Flags the end time when it is earlier than the start time; empty or unreadable times are ignored.
 *
 * Attach it to the end-time control only: it reads the sibling `timeStart` control through
 * `control.parent`, so on any other control it finds no start time and never reports an error.
 */
export function timeRange(control: AbstractControl<string>): ValidationErrors | null {
  const start = (control.parent?.get('timeStart')?.value as string | undefined) ?? '';
  return isTimeRangeValid(start, control.value) ? null : { timeRange: true };
}
