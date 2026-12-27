import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeCheckbox,
  AeField,
  AeInput,
  AeToaster,
} from '@gadia/aether-ui';

import { readTime, writeTime } from '../hours/week-plan';
import { DEGREES } from './rule-texts';
import { RulesStore } from './rules-store';

const USUAL_LUNCH = { from: '11:30', to: '14:00', free: '45' };
const LONGEST_TRAVEL = 240;

interface Lunch {
  isAsked: boolean;
  from: string;
  to: string;
  free: string;
  degree: string;
}

const isSame = (one: unknown, other: unknown) =>
  JSON.stringify(one) === JSON.stringify(other);

const readMinutes = (text: string, most: number) => {
  const value = Number(text);
  return text.trim() && Number.isInteger(value) && value > 0 && value <= most
    ? value
    : null;
};

/**
 * The time for the meal, and the time to go from one site to another.
 */
@Component({
  selector: 'gadia-places-form',
  imports: [AeBanner, AeButton, AeCheckbox, AeField, AeInput],
  templateUrl: './places-form.html',
  host: { class: 'flex flex-col gap-4' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlacesForm {
  private readonly store = inject(RulesStore);
  private readonly toaster = inject(AeToaster);
  protected readonly degrees = DEGREES;

  readonly canChange = input(true);

  protected readonly problem = signal('');
  protected readonly sending = signal(false);

  private readonly origin = computed(
    () => ({ lunch: this.readLunch(), travels: this.readTravels() }),
    { equal: isSame },
  );
  protected readonly lunch = linkedSignal(() => this.origin().lunch);

  /** The minutes of each pair of sites, empty without any */
  protected readonly travels = linkedSignal(() => this.origin().travels);
  readonly isChanged = computed(
    () =>
      !isSame({ lunch: this.lunch(), travels: this.travels() }, this.origin()),
  );

  protected readonly missing = computed(() => {
    const { isAsked, from, to, free } = this.lunch();
    if (isAsked) {
      const [start, end] = [readTime(from), readTime(to)];
      if (start === null || end === null || end <= start)
        return 'À corriger : les heures du repas.';
      if (readMinutes(free, end - start) === null)
        return 'À corriger : le temps libre doit tenir entre ces deux heures.';
    }
    const isWrong = this.travels().some(
      ({ minutes }) =>
        minutes.trim() && readMinutes(minutes, LONGEST_TRAVEL) === null,
    );
    return isWrong ? 'À corriger : la durée d’un trajet.' : '';
  });

  protected writeLunch(change: Partial<Lunch>) {
    this.lunch.update((lunch) => ({ ...lunch, ...change }));
  }

  protected writeTravel(key: string, minutes: string) {
    this.travels.update((travels) =>
      travels.map((one) => (one.key === key ? { ...one, minutes } : one)),
    );
  }

  protected reset() {
    this.lunch.set(this.origin().lunch);
    this.travels.set(this.origin().travels);
    this.problem.set('');
  }

  protected save() {
    const { isAsked, from, to, free, degree } = this.lunch();
    const lunch = isAsked
      ? {
          startMinute: readTime(from)!,
          endMinute: readTime(to)!,
          freeMinutes: Number(free),
          isRequired: degree === 'required',
        }
      : null;
    const travels = this.travels()
      .filter(({ minutes }) => minutes.trim())
      .map(({ siteId, otherSiteId, minutes }) => ({
        siteId,
        otherSiteId,
        minutes: Number(minutes),
      }));
    this.problem.set('');
    this.sending.set(true);
    this.store.sendPlaces(
      { lunch, travels },
      {
        done: () => {
          this.sending.set(false);
          this.toaster.show('Repas et trajets enregistrés.', {
            tone: 'success',
          });
        },
        fail: (text) => {
          this.sending.set(false);
          this.problem.set(text);
        },
      },
    );
  }

  private readLunch(): Lunch {
    const lunch = this.store.rules()?.lunch;
    if (!lunch) return { isAsked: false, ...USUAL_LUNCH, degree: 'required' };
    return {
      isAsked: true,
      from: writeTime(lunch.startMinute),
      to: writeTime(lunch.endMinute),
      free: String(lunch.freeMinutes),
      degree: lunch.isRequired ? 'required' : 'wished',
    };
  }

  private readTravels() {
    const known = this.store.rules()?.travels ?? [];
    const sites = this.store.sites();
    return sites.flatMap((site, index) =>
      sites.slice(index + 1).map((other) => {
        const own = known.find(({ siteId, otherSiteId }) =>
          [siteId, otherSiteId].every(
            (id) => id === site.id || id === other.id,
          ),
        );
        return {
          key: `${site.id} ${other.id}`,
          siteId: site.id,
          otherSiteId: other.id,
          label: `${site.name} et ${other.name}`,
          minutes: own ? String(own.minutes) : '',
        };
      }),
    );
  }
}
