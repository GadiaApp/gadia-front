import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeCard,
  AeCell,
  AeCheckbox,
  AeCountBars,
  AeDataTable,
  AeSearchField,
  AeSegmentedControl,
  AeToaster,
  TableColumn,
} from '@gadia/aether-ui';

import { Abilities } from '@core/abilities';
import { ApiClient } from '@core/api-client';
import { BrowserPage } from '@core/browser-page';
import { injectChange } from '@shared/change';
import { listedName } from '@shared/person-name';
import { counted, plain } from '@shared/texts';

import { FormFrame } from './form-frame';
import { FormStore } from './form-store';
import {
  compareChoices,
  describeFormFailure,
  PaperForm,
  ServedPupil,
} from './form-texts';

const FIRST_ROWS = 40;

/**
 * What the pupils answered: how many for each answer, and who said what. The answers only become
 * wishes from the page of the wishes.
 */
@Component({
  selector: 'gadia-form-results',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeCard,
    AeCell,
    AeCheckbox,
    AeCountBars,
    AeDataTable,
    AeSearchField,
    AeSegmentedControl,
    FormFrame,
    RouterLink,
  ],
  providers: [FormStore],
  templateUrl: './form-results.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormResults {
  private readonly api = inject(ApiClient);
  private readonly page = inject(BrowserPage);
  private readonly toaster = inject(AeToaster);
  private readonly canSeeWishes = inject(Abilities).can('pupil.enrol');
  protected readonly store = inject(FormStore);
  protected readonly change = injectChange();
  protected readonly counted = counted;
  protected readonly listedName = listedName;
  protected readonly columns: TableColumn[] = [
    { key: 'name', label: 'Élève', width: '28%' },
    { key: 'class', label: 'Classe', width: '14%' },
    { key: 'answer', label: 'Réponse' },
    { key: 'origin', label: 'D’où elle vient', width: '20%' },
    { key: 'edit', label: '', width: '110px' },
  ];
  protected readonly views = [
    { value: 'answers' as const, label: 'Par réponse' },
    { value: 'pupils' as const, label: 'Par élève' },
  ];
  protected readonly orders = [
    { value: 'sheet' as const, label: 'Ordre de la feuille' },
    { value: 'count' as const, label: 'Du plus au moins choisi' },
  ];

  readonly id = input.required<string>();

  protected readonly view = signal<'answers' | 'pupils' | null>('answers');
  protected readonly order = signal<'sheet' | 'count' | null>('sheet');
  protected readonly search = signal<string | null>('');
  protected readonly isDecidedOnly = signal(false);
  protected readonly isWhole = signal(false);

  private readonly readable = computed(() =>
    this.store.answered().filter(({ sheet }) => sheet.answerIds),
  );
  protected readonly readableCount = computed(() => this.readable().length);
  protected readonly ownCount = computed(
    () => this.store.answered().length - this.readableCount(),
  );
  protected readonly bars = computed(() => {
    const bars = (this.store.form()?.options ?? []).map(({ id, label }) => ({
      label,
      count: this.readable().filter(({ sheet }) =>
        sheet.answerIds?.includes(id),
      ).length,
    }));
    return this.order() === 'count'
      ? bars.sort((a, b) => b.count - a.count)
      : bars;
  });
  protected readonly found = computed(() => {
    const text = plain((this.search() ?? '').trim());
    return this.readable().filter(
      (pupil) =>
        (!text || plain(listedName(pupil)).includes(text)) &&
        (!this.isDecidedOnly() || pupil.sheet.isDecided),
    );
  });
  protected readonly rows = computed(() =>
    this.isWhole() ? this.found() : this.found().slice(0, FIRST_ROWS),
  );

  protected readonly left = computed(() => {
    const [waiting, missing] = [
      this.store.waiting().length,
      this.store.missing().length,
    ];
    return [
      waiting && `${counted(waiting, 'feuille est', 'feuilles sont')} à relire`,
      missing && counted(missing, 'n’est pas revenue', 'ne sont pas revenues'),
    ]
      .filter(Boolean)
      .join(', ');
  });
  protected readonly newWishes = computed(() => {
    const form = this.store.form();
    if (!form || !this.canSeeWishes) return 0;
    const { fresh, different } = compareChoices(form);
    return fresh.length + different.length;
  });
  protected readonly canClose = computed(
    () =>
      !this.store.form()?.closedAt &&
      !this.store.isReading() &&
      !this.store.waiting().length,
  );

  constructor() {
    effect(() => this.store.id.set(this.id()));
  }

  protected answerOf({ sheet }: ServedPupil) {
    const names = (this.store.form()?.options ?? [])
      .filter(({ id }) => sheet.answerIds?.includes(id))
      .map(({ label }) => label);
    return names.join(', ') || 'Aucune case';
  }

  protected close({ id, title }: PaperForm) {
    const isSure = this.page.ask(
      `Clore « ${title} » ? Il ne recevra plus de feuilles, et ses réponses ne changeront plus. C’est définitif.`,
    );
    if (!isSure) return;
    this.change.send(
      this.api.call('form_scans.close', { params: { id } }),
      () => {
        this.toaster.show('Questionnaire clos.', { tone: 'success' });
        this.store.reload();
      },
      describeFormFailure,
    );
  }
}
