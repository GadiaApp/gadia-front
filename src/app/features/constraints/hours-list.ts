import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  signal,
} from '@angular/core';
import {
  AeBadge,
  AeButton,
  AeField,
  AeIconButton,
  AeInput,
  AeLine,
  AeLines,
  AeLineText,
} from '@gadia/aether-ui';

import { DAY_NAMES } from '../timetable/schedule';
import { readTime } from '../hours/week-plan';
import { HoursRule, isSameRule, withRule } from './hours-plan';
import { DEGREES, sayHours, WEEKS } from './rule-texts';

/**
 * The same hours as the grid, one line each, with those that are not on a lesson. A line can be
 * added for any hour.
 */
@Component({
  selector: 'gadia-hours-list',
  imports: [
    AeBadge,
    AeButton,
    AeField,
    AeIconButton,
    AeInput,
    AeLine,
    AeLines,
    AeLineText,
  ],
  templateUrl: './hours-list.html',
  host: { class: 'flex flex-col gap-4' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HoursList {
  protected readonly dayNames = DAY_NAMES;
  protected readonly degrees = DEGREES;
  protected readonly weekChoices = WEEKS;
  protected readonly sayHours = sayHours;

  readonly rules = model.required<HoursRule[]>();
  readonly usesWeeks = input(false);
  readonly canChange = input(true);

  protected readonly problem = signal('');
  protected readonly chosenWeeks = signal('all');
  protected readonly lines = computed(() =>
    this.rules().map((rule) => ({
      rule,
      text: sayHours(rule),
      weeks:
        rule.weeks === 'all'
          ? ''
          : WEEKS.find(({ value }) => value === rule.weeks)!.label,
    })),
  );

  protected remove(rule: HoursRule) {
    this.rules.set(this.rules().filter((one) => !isSameRule(one, rule)));
  }

  protected add(weekday: string, from: string, to: string, degree: string) {
    const [startMinute, endMinute] = [readTime(from), readTime(to)];
    if (startMinute === null || endMinute === null || endMinute <= startMinute)
      return this.problem.set('Donnez un début, et une fin après ce début.');
    this.problem.set('');
    this.rules.set(
      withRule(this.rules(), {
        weekday: Number(weekday),
        startMinute,
        endMinute,
        weeks: this.chosenWeeks() as HoursRule['weeks'],
        isRequired: degree === 'required',
      }),
    );
  }
}
