import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeCard,
  AeCheckbox,
  AeFooter,
  AeIcon,
  AeLine,
  AeLines,
  AeLineText,
  AeModal,
  AeSearchField,
} from '@gadia/aether-ui';

import { ApiClient } from '@core/api-client';
import { injectChange } from '@shared/change';
import { formatMoment } from '@shared/dates';
import { listedName } from '@shared/person-name';
import { counted, plain } from '@shared/texts';

import { FormFrame } from './form-frame';
import { FormStore } from './form-store';
import { describeFormFailure, FormPupil, groupByClass } from './form-texts';

const MOST_FOUND = 6;

/** How many sheets in large letters the API takes at once */
const MOST_LARGE = 200;

/**
 * Gives a sheet to the pupils of some classes, then the files to print. A lost sheet is printed again
 * with the same number.
 */
@Component({
  selector: 'gadia-form-print',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeCard,
    AeCheckbox,
    AeFooter,
    AeIcon,
    AeLine,
    AeLines,
    AeLineText,
    AeModal,
    AeSearchField,
    FormFrame,
    RouterLink,
  ],
  providers: [FormStore],
  templateUrl: './form-print.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormPrint {
  private readonly api = inject(ApiClient);
  protected readonly store = inject(FormStore);
  protected readonly change = injectChange();
  protected readonly counted = counted;
  protected readonly listedName = listedName;
  protected readonly formatMoment = formatMoment;
  protected readonly advice = [
    'Enlevez les agrafes et les trombones.',
    'Choisissez 200 ou 300 points par pouce.',
    'Noir et blanc, ou gris. Pas de couleur.',
    'Choisissez le format PDF, en un seul fichier.',
    'Gardez la taille réelle. Ne cochez pas « ajuster à la page ».',
  ];

  readonly id = input.required<string>();

  /** Those whose pupils go up to the level of the form, or are already in it */
  private readonly classes = computed(() => {
    const form = this.store.form();
    if (!form) return [];
    const expected = new Set(this.store.expected().map(({ id }) => id));
    return groupByClass(form.pupils).filter(
      ({ levelId, pupils }) =>
        levelId === form.levelId || pupils.some(({ id }) => expected.has(id)),
    );
  });

  /** A class whose pupils all have their sheet has nothing more to receive */
  protected readonly offered = computed(() =>
    this.classes()
      .map((one) => ({
        ...one,
        pupils: one.pupils.filter(({ sheet }) => !sheet),
      }))
      .filter(({ pupils }) => pupils.length),
  );
  protected readonly printed = computed(() =>
    groupByClass(this.store.served()),
  );
  protected readonly withoutClass = computed(() =>
    this.store.served().filter((pupil) => !pupil.class),
  );

  /** At first, every class of the level just below */
  protected readonly chosenIds = linkedSignal(() => {
    const form = this.store.form();
    if (!form || form.printedAt) return [];
    return this.offered()
      .filter(({ levelId }) => levelId !== form.levelId)
      .map(({ id }) => id);
  });
  private readonly receivers = computed(() =>
    this.offered()
      .filter(({ id }) => this.chosenIds().includes(id))
      .flatMap(({ pupils }) => pupils),
  );
  protected readonly count = computed(() => this.receivers().length);

  private readonly largeIds = signal<string[]>([]);
  protected readonly large = computed(() =>
    this.receivers().filter(({ id }) => this.largeIds().includes(id)),
  );
  protected readonly largeSearch = signal<string | null>('');
  protected readonly largeFound = computed(() =>
    this.find(
      this.receivers().filter(({ id }) => !this.largeIds().includes(id)),
      this.largeSearch(),
    ),
  );
  protected readonly canAddLarge = computed(
    () => this.large().length < MOST_LARGE,
  );

  protected readonly lostSearch = signal<string | null>('');
  protected readonly lostFound = computed(() =>
    this.find(this.store.served(), this.lostSearch()),
  );

  protected readonly isAsking = signal(false);

  constructor() {
    effect(() => this.store.id.set(this.id()));
  }

  protected choose(id: string, isChosen: boolean) {
    this.chosenIds.update((ids) =>
      isChosen ? [...ids, id] : ids.filter((one) => one !== id),
    );
  }

  protected addLarge({ id }: FormPupil) {
    this.largeIds.update((ids) => [...ids, id]);
    this.largeSearch.set('');
  }

  protected removeLarge({ id }: FormPupil) {
    this.largeIds.update((ids) => ids.filter((one) => one !== id));
  }

  protected make() {
    const form = this.store.form();
    if (!form) return;
    const call = this.api.call('forms.make_sheets', {
      params: { id: form.id },
      body: {
        version: form.version,
        classIds: this.chosenIds(),
        largePupilIds: this.large().map(({ id }) => id),
      },
    });
    this.change.send(
      call,
      () => {
        this.isAsking.set(false);
        this.largeIds.set([]);
        this.store.reload();
      },
      (failure) => {
        if (failure.code === 'E_CHANGED_MEANWHILE') {
          this.isAsking.set(false);
          this.store.reload();
          return 'Ce questionnaire a changé entre-temps. Vérifiez vos choix, puis recommencez.';
        }
        return describeFormFailure(failure);
      },
    );
  }

  private find<Pupil extends FormPupil>(pupils: Pupil[], typed: string | null) {
    const text = plain((typed ?? '').trim());
    if (text.length < 2) return [];
    return pupils
      .filter((pupil) => plain(listedName(pupil)).includes(text))
      .slice(0, MOST_FOUND);
  }
}
