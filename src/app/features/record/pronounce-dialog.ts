import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeFooter,
  AeModal,
  AeRadioGroup,
  ChoiceOption,
} from '@gadia/aether-ui';

import { ApiClient } from '@core/api-client';
import { injectChange } from '@shared/change';
import { nameOf } from '@shared/person-name';

import {
  Measure,
  MEASURE_NAMES,
  Publication,
  PUBLICATIONS,
  whenOf,
} from './record-texts';

type Decider = NonNullable<Measure['decidedBy']>;

const DECIDERS: ChoiceOption<Decider>[] = [
  { value: 'head', label: 'Le chef d’établissement' },
  { value: 'board', label: 'Le conseil de discipline' },
];

/**
 * The management decides a sanction that was prepared, and chooses when the family reads it
 */
@Component({
  selector: 'gadia-pronounce-dialog',
  imports: [AeBanner, AeButton, AeFooter, AeModal, AeRadioGroup],
  template: `
    <ae-modal
      width="480px"
      placement="side"
      heading="Décider cette sanction"
      [description]="names[measure().type] + ' pour ' + nameOf(measure().pupil)"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <div class="flex flex-col gap-5">
        @if (change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        @if (!canDecide()) {
          <ae-banner
            tone="warning"
            heading="L’élève n’a pas encore été entendu"
          >
            Notez le jour où l’élève s’est expliqué avec « Modifier », puis
            décidez.
          </ae-banner>
        }
        <p class="ae-body whitespace-pre-line break-words">
          {{ measure().reason }}
        </p>
        @if (whenOf(measure()); as when) {
          <p class="ae-ui ae-muted">{{ when }}</p>
        }
        <div class="flex flex-col gap-2">
          <p class="ae-label" aria-hidden="true">Décidée par</p>
          @if (isForBoard()) {
            <p class="ae-ui">
              Le conseil de discipline : lui seul peut exclure définitivement.
            </p>
          } @else {
            <ae-radio-group
              label="Décidée par"
              [options]="deciders"
              [(value)]="decidedBy"
            />
          }
        </div>
        <div class="flex flex-col gap-2">
          <p class="ae-label" aria-hidden="true">La famille le lira</p>
          <ae-radio-group
            label="La famille le lira"
            [options]="publications"
            [(value)]="publication"
          />
        </div>
      </div>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Fermer</button>
        <button
          aeButton
          variant="primary"
          [disabled]="!canDecide()"
          [loading]="change.sending()"
          (click)="save()"
        >
          Décider cette sanction
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PronounceDialog {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();
  protected readonly names = MEASURE_NAMES;
  protected readonly nameOf = nameOf;
  protected readonly whenOf = whenOf;
  protected readonly deciders = DECIDERS;
  protected readonly publications = PUBLICATIONS;

  readonly measure = input.required<Measure>();
  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly isForBoard = () => this.measure().type === 'expulsion';
  protected readonly canDecide = () =>
    this.measure().type === 'access_ban' || !!this.measure().heardOn;
  protected readonly decidedBy = linkedSignal<Decider | null>(() =>
    this.isForBoard() ? 'board' : 'head',
  );
  protected readonly publication = signal<Publication | null>('usual');

  protected save() {
    const { id, version, pupil } = this.measure();
    const sent = {
      params: { id },
      body: {
        version,
        decidedBy: this.decidedBy()!,
        publication: this.publication()!,
      },
    };
    this.change.send(this.api.call('measures.pronounce', sent), () =>
      this.done.emit(`Sanction décidée pour ${nameOf(pupil)}.`),
    );
  }
}
