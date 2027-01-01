import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeCodeInput,
  AeField,
  AeFooter,
  AeModal,
  AePictureRegion,
} from '@gadia/aether-ui';

import { ApiClient } from '@core/api-client';
import { injectChange } from '@shared/change';

import { describeFormFailure, ScannedPage } from './form-texts';

const LENGTH = 8;

/** These letters are never printed: somebody who types them has seen a digit */
const asPrinted = (code: string) =>
  code.toUpperCase().replaceAll('O', '0').replaceAll(/[IL]/g, '1');

/**
 * Gives a page that could not be read to its sheet, by the number that a person reads on it. The
 * whole page is shown: it can be upside down.
 */
@Component({
  selector: 'gadia-attach-page',
  imports: [
    AeBanner,
    AeButton,
    AeCodeInput,
    AeField,
    AeFooter,
    AeModal,
    AePictureRegion,
  ],
  template: `
    <ae-modal
      width="640px"
      placement="side"
      [heading]="'Rattacher la page ' + page().position"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <form
        id="attach"
        class="flex flex-col gap-5"
        (submit)="$event.preventDefault(); save()"
      >
        @if (change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        <ae-field
          label="Numéro de la feuille"
          help="Il est en bas de la feuille : huit lettres et chiffres."
        >
          <ae-code-input kind="letters" [length]="length" [(value)]="code" />
        </ae-field>
        <p class="ae-ui ae-muted">
          La feuille sera ensuite à relire : vous recopierez ses cases.
        </p>
        <ae-picture-region
          missing="L’image de cette page ne s’affiche pas."
          [src]="'/api/form-pages/' + page().id + '/picture'"
          [alt]="'La page ' + page().position + ' du scan'"
        />
      </form>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Annuler</button>
        <button
          aeButton
          type="submit"
          form="attach"
          variant="primary"
          [disabled]="code().length !== length"
          [loading]="change.sending()"
        >
          Rattacher
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AttachPage {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();
  protected readonly length = LENGTH;

  readonly page = input.required<ScannedPage>();
  readonly done = output<void>();
  readonly closed = output<void>();

  protected readonly code = signal('');

  protected save() {
    if (this.code().length !== LENGTH) return;
    const call = this.api.call('form_scans.attach', {
      params: { id: this.page().id },
      body: { short: asPrinted(this.code()) },
    });
    this.change.send(
      call,
      () => this.done.emit(),
      (failure) =>
        describeFormFailure(
          failure.code === 'VALIDATION_ERROR'
            ? { ...failure, code: 'E_SHEET_NOT_FOUND' }
            : failure,
        ),
    );
  }
}
