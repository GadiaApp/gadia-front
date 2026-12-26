import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeCheckbox,
  AeFooter,
  AeModal,
  AeToaster,
} from '@gadia/aether-ui';
import { Observable } from 'rxjs';

import { Abilities, Action } from '@core/abilities';
import { ApiFailure } from '@core/api-client';
import { BrowserPage } from '@core/browser-page';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';

/** A list as the API writes it for a spreadsheet */
export interface ExportedList {
  fileName: string;
  content: string;
}

/** Columns that are not on the page, and that the person has to ask for */
export type ExtraColumn = 'contacts' | 'guardians' | 'nationalNumber';
export type ExtraColumns = Partial<Record<ExtraColumn, 1>>;

const EXTRAS: Record<ExtraColumn, { label: string; rights: Action[] }> = {
  contacts: {
    label: 'Téléphone, e-mail et adresse',
    rights: ['pupil.record', 'pupil.guardians'],
  },
  guardians: {
    label: 'Responsables et leurs coordonnées',
    rights: ['pupil.guardians'],
  },
  nationalNumber: { label: 'INE des élèves', rights: ['pupil.record'] },
};

/**
 * The button that saves a list for a spreadsheet, on every page that has one. A list with columns
 * to ask for opens a window first.
 */
@Component({
  selector: 'gadia-list-export',
  imports: [AeBanner, AeButton, AeCheckbox, AeFooter, AeModal],
  template: `
    <button
      aeButton
      icon="download-simple"
      [loading]="!offered().length && change.sending()"
      (click)="offered().length ? open() : save()"
    >
      Exporter
    </button>
    @if (isOpen()) {
      <ae-modal
        heading="Exporter vers un tableur"
        description="Le fichier s’ouvre avec Excel ou LibreOffice."
        [open]="true"
        (openChange)="$event || isOpen.set(false)"
      >
        <form
          id="export"
          class="flex flex-col gap-4"
          novalidate
          (submit)="$event.preventDefault(); save()"
        >
          @if (change.problem()) {
            <ae-banner tone="danger">{{ change.problem() }}</ae-banner>
          }
          <p class="ae-ui">
            Le fichier reprend les colonnes de la page, pour
            {{ scope() }}.
          </p>
          <fieldset class="flex flex-col gap-2.5">
            <legend class="ae-ui ae-strong mb-2">Ajouter aussi</legend>
            @for (extra of offered(); track extra) {
              <ae-checkbox
                [label]="extras[extra].label"
                [value]="chosen().includes(extra)"
                (valueChange)="choose(extra, !!$event)"
              />
            }
          </fieldset>
          @if (chosen().length) {
            <ae-banner tone="warning" heading="Données personnelles">
              Supprimez le fichier dès que vous n’en avez plus besoin. Les
              adresses confidentielles n’y sont jamais écrites.
            </ae-banner>
          }
          <p class="ae-small ae-muted">
            L’export est noté dans le journal, avec le nombre de lignes.
          </p>
        </form>
        <ng-container aeFooter>
          <button aeButton (click)="isOpen.set(false)">Annuler</button>
          <button
            aeButton
            variant="primary"
            type="submit"
            form="export"
            [loading]="change.sending()"
          >
            Télécharger
          </button>
        </ng-container>
      </ae-modal>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ListExport {
  private readonly abilities = inject(Abilities);
  private readonly page = inject(BrowserPage);
  private readonly toaster = inject(AeToaster);

  /** Asks the API for the list, with the chosen columns */
  readonly read =
    input.required<(extras: ExtraColumns) => Observable<ExportedList>>();
  readonly columns = input<ExtraColumn[]>([]);

  /** Which lines the file has, to end the sentence */
  readonly scope = input('');

  protected readonly extras = EXTRAS;
  protected readonly change = injectChange();
  protected readonly isOpen = signal(false);
  protected readonly chosen = signal<ExtraColumn[]>([]);
  protected readonly offered = computed(() =>
    this.columns().filter((column) =>
      EXTRAS[column].rights.some((right) => this.abilities.can(right)),
    ),
  );

  /** Personal columns are asked for each time, never remembered */
  protected open() {
    this.chosen.set([]);
    this.change.problem.set('');
    this.isOpen.set(true);
  }

  protected choose(column: ExtraColumn, isChosen: boolean) {
    const others = this.chosen().filter((one) => one !== column);
    this.chosen.set(isChosen ? [...others, column] : others);
  }

  /** Without a window, the page has no place to say why it failed */
  private explain(failure: ApiFailure) {
    const text = describeFailure(failure);
    if (!this.isOpen()) this.toaster.show(text, { tone: 'danger' });
    return text;
  }

  protected save() {
    const extras = Object.fromEntries(
      this.chosen().map((column) => [column, 1]),
    ) as ExtraColumns;
    this.change.send(
      this.read()(extras),
      ({ fileName, content }) => {
        this.page.save(fileName, content);
        this.isOpen.set(false);
        this.toaster.show(`Fichier « ${fileName} » enregistré.`);
      },
      (failure) => this.explain(failure),
    );
  }
}
