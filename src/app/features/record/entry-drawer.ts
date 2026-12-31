import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  OnInit,
  output,
  signal,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeCheckbox,
  AeField,
  AeFooter,
  AeInput,
  AeModal,
  AeRadioGroup,
  AeSegmentedControl,
  ChoiceOption,
} from '@gadia/aether-ui';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { nameOf } from '@shared/person-name';
import { counted } from '@shared/texts';

import { PupilChooser } from './pupil-chooser';
import {
  Entry,
  ENTRY_NAMES,
  Publication,
  PUBLICATIONS,
  Pupil,
} from './record-texts';

type Group = Response<'pupil_record.groups'>['groups'][number];
type To = 'pupil' | 'group';

const KINDS: ChoiceOption<Entry['kind']>[] = [
  { value: 'remark', label: ENTRY_NAMES.remark, icon: 'warning-circle' },
  { value: 'praise', label: ENTRY_NAMES.praise, icon: 'star' },
  { value: 'news', label: ENTRY_NAMES.news, icon: 'info' },
];

const RECIPIENTS: ChoiceOption<To>[] = [
  { value: 'pupil', label: 'Un élève' },
  { value: 'group', label: 'Une classe' },
];

/**
 * Writes a word to the family of a pupil, or to those of a whole class
 */
@Component({
  selector: 'gadia-entry-drawer',
  imports: [
    AeBanner,
    AeButton,
    AeCheckbox,
    AeField,
    AeFooter,
    AeInput,
    AeModal,
    AeRadioGroup,
    AeSegmentedControl,
    PupilChooser,
  ],
  template: `
    <ae-modal
      width="480px"
      placement="side"
      [heading]="entry() ? 'Corriger ce mot' : 'Écrire dans le carnet'"
      [description]="
        entry()?.isShown
          ? 'La famille l’a déjà. S’il change, elle devra le relire.'
          : 'La famille et l’élève le liront dans Gadia.'
      "
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <form
        id="entry"
        class="flex flex-col gap-5"
        (submit)="$event.preventDefault(); save()"
      >
        @if (problem() || change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        @if (!entry() && !pupil()) {
          <ae-segmented-control
            label="À qui"
            [options]="recipients"
            [(value)]="to"
          />
        }
        @if (to() === 'pupil') {
          <gadia-pupil-chooser
            [(pupil)]="chosen"
            [fixed]="!!entry() || !!pupil()"
          />
        } @else {
          <ae-field label="Classe ou groupe" [help]="sizeText()">
            <select #group aeInput required (change)="pick(group.value)">
              <option value="" [selected]="!groupId()">Choisissez</option>
              @for (one of groups(); track one.id) {
                <option [value]="one.id" [selected]="one.id === groupId()">
                  {{ one.name }}
                </option>
              }
            </select>
          </ae-field>
        }
        <div class="flex flex-col gap-2">
          <p class="ae-label" aria-hidden="true">Type de mot</p>
          <ae-radio-group
            label="Type de mot"
            [options]="kinds"
            [(value)]="kind"
          />
        </div>
        <ae-field label="Message" help="Ne nommez aucun autre élève.">
          <textarea
            #message
            aeInput
            required
            rows="5"
            maxlength="1000"
            [value]="text()"
            (input)="text.set(message.value)"
          ></textarea>
        </ae-field>
        <ae-checkbox
          label="Demander une signature"
          hint="Un responsable confirme qu’il l’a lu, et reçoit un e-mail qui ne dit pas de quoi il s’agit."
          [(value)]="needsSignature"
        />
        @if (canPublish()) {
          <div class="flex flex-col gap-2">
            <p class="ae-label" aria-hidden="true">La famille le lira</p>
            <ae-radio-group
              label="La famille le lira"
              [options]="publications"
              [(value)]="publication"
            />
          </div>
        }
      </form>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Fermer</button>
        <button
          aeButton
          type="submit"
          form="entry"
          variant="primary"
          [disabled]="!pupilIds().length || !text().trim()"
          [loading]="change.sending()"
        >
          Enregistrer
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EntryDrawer implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly abilities = inject(Abilities);
  protected readonly change = injectChange();
  protected readonly kinds = KINDS;
  protected readonly recipients = RECIPIENTS;
  protected readonly publications = PUBLICATIONS;

  /** The one to correct. Missing for a new one. */
  readonly entry = input<Entry>();
  readonly pupil = input<Pupil | null>(null);
  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly to = signal<To | null>('pupil');
  protected readonly chosen = linkedSignal<Pupil | null>(
    () => this.entry()?.pupil ?? this.pupil(),
  );
  protected readonly groups = signal<Group[]>([]);
  protected readonly groupId = signal('');
  private readonly members = signal<Pupil[]>([]);
  protected readonly kind = linkedSignal<Entry['kind'] | null>(
    () => this.entry()?.kind ?? 'remark',
  );
  protected readonly text = linkedSignal(() => this.entry()?.text ?? '');
  protected readonly needsSignature = linkedSignal(
    () => this.entry()?.needsSignature ?? true,
  );
  protected readonly publication = signal<Publication | null>('usual');
  protected readonly problem = signal('');

  protected readonly pupilIds = computed(() => {
    const chosen = this.chosen();
    if (this.to() === 'group') return this.members().map(({ id }) => id);
    return chosen ? [chosen.id] : [];
  });
  protected readonly sizeText = computed(() =>
    this.groupId() && this.members().length
      ? `${counted(this.members().length, 'élève')} : chaque famille le recevra.`
      : undefined,
  );
  protected readonly canPublish = computed(
    () => !this.entry() && this.abilities.can('record.handle'),
  );

  ngOnInit() {
    if (this.entry() || this.pupil()) return;
    this.api.call('pupil_record.groups').subscribe({
      next: ({ groups }) => this.groups.set(groups),
      error: (failure: ApiFailure) => this.fail(failure),
    });
  }

  protected pick(id: string) {
    this.groupId.set(id);
    this.members.set([]);
    if (!id) return;
    this.api.call('pupil_record.group_pupils', { params: { id } }).subscribe({
      next: ({ pupils }) => {
        if (this.groupId() === id) this.members.set(pupils);
      },
      error: (failure: ApiFailure) => this.fail(failure),
    });
  }

  private fail(failure: ApiFailure) {
    this.problem.set(describeFailure(failure));
  }

  protected save() {
    const pupilIds = this.pupilIds();
    const said = {
      kind: this.kind()!,
      text: this.text().trim(),
      needsSignature: this.needsSignature(),
    };
    if (!pupilIds.length || !said.text) return;
    const entry = this.entry();
    if (entry) {
      const sent = {
        params: { id: entry.id },
        body: { ...said, version: entry.version },
      };
      this.change.send(this.api.call('notebook.update', sent), () =>
        this.done.emit('Mot corrigé.'),
      );
      return;
    }
    const publication = this.canPublish() ? this.publication()! : 'usual';
    const chosen = this.chosen();
    this.change.send(
      this.api.call('notebook.write', {
        body: { pupilIds, ...said, publication },
      }),
      () =>
        this.done.emit(
          this.to() === 'group' || !chosen
            ? `Mot écrit à ${counted(pupilIds.length, 'famille')}.`
            : `Mot écrit pour ${nameOf(chosen)}.`,
        ),
    );
  }
}
