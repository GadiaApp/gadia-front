import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeField,
  AeFooter,
  AeInput,
  AeModal,
  AeRadioGroup,
  ChoiceOption,
} from '@gadia/aether-ui';

import { ApiClient } from '@core/api-client';
import { BrowserPage } from '@core/browser-page';
import { injectChange } from '@shared/change';
import { today, yearAfter } from '@shared/dates';

type List = 'exports.absences' | 'exports.half_days';

const LISTS: ChoiceOption<List>[] = [
  {
    value: 'exports.absences',
    label: 'Les absences',
    hint: 'Une ligne par absence, avec ses heures et son motif.',
  },
  {
    value: 'exports.half_days',
    label: 'Les demi-journées manquées',
    hint: 'Une ligne par élève et par mois.',
  },
];

/**
 * Saves the absences of a period for a spreadsheet
 */
@Component({
  selector: 'gadia-absence-export',
  imports: [
    AeBanner,
    AeButton,
    AeField,
    AeFooter,
    AeInput,
    AeModal,
    AeRadioGroup,
  ],
  template: `
    <ae-modal
      heading="Exporter vers un tableur"
      description="Le fichier s’ouvre avec Excel ou LibreOffice."
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <form
        id="absence-export"
        class="flex flex-col gap-5"
        (submit)="$event.preventDefault(); save()"
      >
        @if (change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        <ae-radio-group label="Contenu" [options]="lists" [(value)]="list" />
        <div class="grid gap-4 sm:grid-cols-2">
          <ae-field label="Du">
            <input
              #start
              aeInput
              required
              type="date"
              [value]="from()"
              (input)="from.set(start.value)"
            />
          </ae-field>
          <ae-field label="Au, inclus">
            <input
              #end
              aeInput
              required
              type="date"
              [min]="from()"
              [max]="latest()"
              [value]="to()"
              (input)="to.set(end.value)"
            />
          </ae-field>
        </div>
        <ae-banner tone="warning" heading="Données personnelles">
          Supprimez le fichier dès que vous n’en avez plus besoin. Un motif de
          santé y est seulement noté « Santé ».
        </ae-banner>
        <p class="ae-small ae-muted">
          L’export est noté dans le journal, avec le nombre de lignes.
        </p>
      </form>
      <ng-container aeFooter>
        <button aeButton (click)="closed.emit()">Annuler</button>
        <button
          aeButton
          variant="primary"
          type="submit"
          form="absence-export"
          [disabled]="!isReady()"
          [loading]="change.sending()"
        >
          Télécharger
        </button>
      </ng-container>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AbsenceExport {
  private readonly api = inject(ApiClient);
  private readonly page = inject(BrowserPage);
  protected readonly change = injectChange();
  protected readonly lists = LISTS;

  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly list = signal<List | null>('exports.absences');
  protected readonly from = signal(`${today().slice(0, 7)}-01`);
  protected readonly to = signal(today());
  protected readonly latest = computed(() => yearAfter(this.from()));
  protected readonly isReady = computed(
    () =>
      this.list() !== null &&
      this.from() !== '' &&
      this.from() <= this.to() &&
      this.to() <= this.latest(),
  );

  protected save() {
    const list = this.list();
    if (!list || !this.isReady()) return;
    const query = { from: this.from(), to: this.to() };
    this.change.send(
      this.api.call(list, { query }),
      ({ fileName, content }) => {
        this.page.save(fileName, content);
        this.done.emit(`Fichier « ${fileName} » enregistré.`);
      },
    );
  }
}
