import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeField,
  AeFooter,
  AeInput,
  AeModal,
} from '@gadia/aether-ui';

import { ApiClient } from '@core/api-client';
import { injectChange } from '@shared/change';
import {
  LETTER_KINDS,
  LetterKind,
  LetterTemplate,
  LetterVariables,
  unknownWords,
} from '@shared/letters';
import { listed } from '@shared/texts';

const KINDS = Object.entries(LETTER_KINDS) as [LetterKind, string][];

const braced = (names: readonly string[]) =>
  listed(names.map((name) => `{${name}}`));

/**
 * Adds or changes a text of the letters
 */
@Component({
  selector: 'gadia-template-drawer',
  imports: [AeBanner, AeButton, AeField, AeFooter, AeInput, AeModal],
  template: `
    <ae-modal
      width="560px"
      placement="side"
      [heading]="template() ? 'Modifier un modèle' : 'Ajouter un modèle'"
      description="Les courriers déjà faits gardent leur texte."
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <form
        id="template"
        class="flex flex-col gap-5"
        (submit)="$event.preventDefault(); save()"
      >
        @if (change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        <ae-field label="Sujet du courrier">
          <select #kinds aeInput (change)="chooseKind(kinds.value)">
            @for (one of kindNames; track one[0]) {
              <option [value]="one[0]" [selected]="one[0] === kind()">
                {{ one[1] }}
              </option>
            }
          </select>
        </ae-field>
        <ae-field label="Nom du modèle" help="Les familles ne le voient pas.">
          <input
            #called
            aeInput
            required
            autocomplete="off"
            maxlength="100"
            [value]="name()"
            (input)="name.set(called.value)"
          />
        </ae-field>
        <ae-field label="Objet">
          <input
            #about
            aeInput
            required
            autocomplete="off"
            maxlength="150"
            [value]="subject()"
            (input)="subject.set(about.value)"
          />
        </ae-field>
        <ae-banner tone="info" heading="Mots remplacés par Gadia">
          {{ words() }}. Écrivez-les avec les accolades. Un courrier ne donne
          jamais le motif d’une absence.
        </ae-banner>
        @if (unknown().length) {
          <ae-banner tone="warning" heading="Mots inconnus">
            Gadia ne sait pas remplacer {{ wrong() }} dans ce courrier.
          </ae-banner>
        }
        <ae-field
          label="Texte"
          help="Laissez une ligne vide entre deux paragraphes."
        >
          <textarea
            #text
            aeInput
            required
            rows="10"
            maxlength="5000"
            [value]="body()"
            (input)="body.set(text.value)"
          ></textarea>
        </ae-field>
      </form>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Fermer</button>
        <button
          aeButton
          type="submit"
          form="template"
          variant="primary"
          [disabled]="!isReady()"
          [loading]="change.sending()"
        >
          Enregistrer
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateDrawer {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();
  protected readonly kindNames = KINDS;

  /** The one to change. Missing for a new one. */
  readonly template = input<LetterTemplate>();
  readonly variables = input.required<LetterVariables>();
  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly kind = linkedSignal<LetterKind>(
    () => this.template()?.kind ?? 'absences',
  );
  protected readonly name = linkedSignal(() => this.template()?.name ?? '');
  protected readonly subject = linkedSignal(
    () => this.template()?.subject ?? '',
  );
  protected readonly body = linkedSignal(() => this.template()?.body ?? '');

  protected readonly words = computed(() =>
    braced(this.variables()[this.kind()]),
  );
  protected readonly unknown = computed(() =>
    unknownWords(
      `${this.subject()} ${this.body()}`,
      this.kind(),
      this.variables(),
    ),
  );
  protected readonly wrong = computed(() => braced(this.unknown()));
  protected readonly isReady = computed(
    () =>
      [this.name(), this.subject(), this.body()].every((one) => one.trim()) &&
      this.unknown().length === 0,
  );

  protected chooseKind(kind: string) {
    this.kind.set(kind as LetterKind);
  }

  protected save() {
    if (!this.isReady()) return;
    const body = {
      kind: this.kind(),
      name: this.name(),
      subject: this.subject(),
      body: this.body(),
    };
    const id = this.template()?.id;
    if (id)
      this.change.send(
        this.api.call('letter_templates.update', { params: { id }, body }),
        () => this.done.emit('Modèle modifié.'),
      );
    else
      this.change.send(this.api.call('letter_templates.create', { body }), () =>
        this.done.emit('Modèle ajouté.'),
      );
  }
}
