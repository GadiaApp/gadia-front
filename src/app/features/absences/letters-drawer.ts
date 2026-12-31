import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AeBanner,
  AeButton,
  AeField,
  AeFooter,
  AeInput,
  AeModal,
  AeSkeletonRows,
} from '@gadia/aether-ui';
import { AeRecipientsSummary } from '@gadia/aether-ui/attendance';
import { Subscription } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { LetterKind, LetterTemplate } from '@shared/letters';
import { listedName, nameOf } from '@shared/person-name';
import { counted, listed, ofName } from '@shared/texts';

import { readTime } from '../hours/week-plan';
import type { ToHandle } from './handle-drawer';

type Preview = Response<'letters.preview'>;
type Letter = Preview['letters'][number];

/** Who the letters are about, and why */
export interface LetterTopic {
  pupils: ToHandle['pupil'][];
  absences: Pick<ToHandle, 'id' | 'handling'>[];

  /** "2027-03", when a pupil has missed too many half-days */
  month?: string;

  /** Punishment or sanction that the letter tells */
  measureId?: string;
}

const MISSING: Record<NonNullable<Letter['missingAddress']>, string> = {
  hidden: 'adresse confidentielle, à écrire à la main',
  unknown: 'adresse inconnue, à écrire à la main',
};

/**
 * Chooses a text, shows who will have it, then makes the letters to print. Nothing leaves the
 * school by itself.
 */
@Component({
  selector: 'gadia-letters-drawer',
  imports: [
    AeBanner,
    AeButton,
    AeField,
    AeFooter,
    AeInput,
    AeModal,
    AeRecipientsSummary,
    AeSkeletonRows,
  ],
  template: `
    <ae-modal
      width="560px"
      placement="side"
      heading="Faire un courrier"
      [description]="description()"
      [open]="true"
      (openChange)="$event || close()"
    >
      <div class="flex flex-col gap-5">
        @if (change.problem() || problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        @if (batchId(); as id) {
          <ae-banner tone="success" [heading]="ready()">
            Imprimez-les, puis mettez-les sous enveloppe. Ils restent dans la
            page de chaque élève.
          </ae-banner>
          <a
            aeButton
            variant="primary"
            icon="download-simple"
            class="self-start"
            download
            [href]="'/api/letter-batches/' + id + '/file'"
            >Télécharger le PDF</a
          >
        } @else if (templates(); as list) {
          @if (list.length) {
            <ae-field label="Modèle">
              <select #model aeInput (change)="choose(model.value)">
                @for (one of list; track one.id) {
                  <option [value]="one.id" [selected]="one.id === chosen()?.id">
                    {{ one.name }}
                  </option>
                }
              </select>
            </ae-field>
          } @else {
            <ae-banner tone="warning" heading="Aucun modèle pour ce courrier">
              La direction peut en ajouter un dans les réglages.
            </ae-banner>
          }
          @if (chosen()?.kind === 'summons') {
            <div class="grid gap-4 sm:grid-cols-2">
              <ae-field label="Jour du rendez-vous">
                <input
                  #on
                  aeInput
                  required
                  type="date"
                  [value]="day()"
                  (input)="day.set(on.value); reset()"
                />
              </ae-field>
              <ae-field label="Heure">
                <input
                  #hour
                  aeInput
                  required
                  type="time"
                  [value]="time()"
                  (input)="time.set(hour.value); reset()"
                />
              </ae-field>
            </div>
            <ae-field label="Lieu">
              <input
                #where
                aeInput
                required
                autocomplete="off"
                maxlength="150"
                [value]="place()"
                (input)="place.set(where.value); reset()"
              />
            </ae-field>
          }
          @if (preview(); as known) {
            <ae-recipients-summary noun="foyer" [people]="people()" />
            @if (known.withoutRecipient.length) {
              <ae-banner tone="warning" heading="Personne à qui écrire">
                Aucun responsable n’a d’accès complet pour {{ unreachable() }}.
              </ae-banner>
            }
            @if (known.letters[0]; as letter) {
              <section class="flex flex-col gap-2" aria-labelledby="sample">
                <h3 id="sample" class="ae-subheading">
                  Exemple, pour {{ nameOf(letter.pupil) }}
                </h3>
                <div class="ae-card flex flex-col gap-3 p-4">
                  <p class="ae-ui ae-strong">{{ letter.subject }}</p>
                  @for (block of letter.blocks; track $index) {
                    @if (itemsOf(block); as items) {
                      <ul class="ae-ui list-disc pl-5">
                        @for (item of items; track $index) {
                          <li>{{ item }}</li>
                        }
                      </ul>
                    } @else {
                      <p class="ae-ui whitespace-pre-line break-words">
                        {{ textOf(block) }}
                      </p>
                    }
                  }
                </div>
              </section>
            }
          } @else if (isReading()) {
            <ae-skeleton-rows [rows]="3" />
          }
        } @else if (!problem()) {
          <ae-skeleton-rows [rows]="3" />
        }
      </div>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="close()">Fermer</button>
        @if (!batchId()) {
          @if (preview()) {
            <button
              aeButton
              variant="primary"
              [disabled]="!people().length"
              [loading]="change.sending()"
              (click)="make()"
            >
              {{
                people().length > 1
                  ? 'Faire les courriers'
                  : 'Faire le courrier'
              }}
            </button>
          } @else {
            <button
              aeButton
              variant="primary"
              [disabled]="!request()"
              [loading]="isReading()"
              (click)="read()"
            >
              Voir l’aperçu
            </button>
          }
        }
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LettersDrawer implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly whileShown = takeUntilDestroyed<Preview>();
  protected readonly change = injectChange();
  protected readonly nameOf = nameOf;

  readonly topic = input.required<LetterTopic>();

  /** Letters were made: what the page shows has changed */
  readonly done = output<string>();
  readonly closed = output<void>();

  /** Null until the first answer */
  protected readonly templates = signal<LetterTemplate[] | null>(null);
  protected readonly chosen = signal<LetterTemplate | undefined>(undefined);
  protected readonly day = signal('');
  protected readonly time = signal('');
  protected readonly place = signal('');
  protected readonly preview = signal<Preview | null>(null);
  protected readonly isReading = signal(false);
  protected readonly problem = signal('');
  protected readonly batchId = signal('');
  private pending = Subscription.EMPTY;

  protected readonly description = computed(() => {
    const { pupils } = this.topic();
    return pupils.length === 1
      ? `Pour les responsables ${ofName(nameOf(pupils[0]))}`
      : `Pour les responsables de ${pupils.length} élèves`;
  });

  /** Undefined while something is missing */
  protected readonly request = computed(() => {
    const chosen = this.chosen();
    if (!chosen) return undefined;
    const { pupils, absences, month, measureId } = this.topic();
    const pupilIds = pupils.map(({ id }) => id);
    const templateId = chosen.id;
    if (chosen.kind === 'absences')
      return {
        templateId,
        absences: absences.map(({ id, handling }) => ({
          id,
          version: handling.version,
        })),
      };
    if (chosen.kind === 'threshold') return { templateId, pupilIds, month };
    if (chosen.kind === 'measure') return { templateId, measureId };
    const [day, minute, place] = [
      this.day(),
      readTime(this.time()),
      this.place().trim(),
    ];
    if (!day || minute === null || !place) return undefined;
    return { templateId, pupilIds, meeting: { day, minute, place } };
  });

  protected readonly people = computed(() =>
    (this.preview()?.letters ?? []).map(
      ({ pupil, recipients, missingAddress }) => ({
        id: [pupil, ...recipients].map(({ id }) => id).join(),
        name: listed(recipients.map(({ name }) => name)),
        detail:
          `Pour ${nameOf(pupil)}` +
          (missingAddress ? `, ${MISSING[missingAddress]}` : ''),
      }),
    ),
  );
  protected readonly unreachable = computed(() =>
    listed((this.preview()?.withoutRecipient ?? []).map(listedName)),
  );
  protected readonly ready = computed(() =>
    counted(this.people().length, 'courrier prêt', 'courriers prêts'),
  );

  ngOnInit() {
    this.api.call('letter_templates.index').subscribe({
      next: ({ templates }) => {
        const possible = this.possibleKinds();
        const known = templates
          .filter(({ kind }) => possible.includes(kind))
          .sort(
            (one, other) =>
              possible.indexOf(one.kind) - possible.indexOf(other.kind),
          );
        this.templates.set(known);
        if (known[0]) this.choose(known[0].id);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  private possibleKinds(): LetterKind[] {
    const { absences, month, measureId } = this.topic();
    return [
      ...(measureId ? (['measure'] as const) : []),
      ...(month ? (['threshold'] as const) : []),
      ...(absences.length ? (['absences'] as const) : []),
      'summons',
    ];
  }

  protected choose(id: string) {
    this.chosen.set(this.templates()?.find((one) => one.id === id));
    this.reset();
    if (this.request()) this.read();
  }

  /** What was shown is not what would be written any more */
  protected reset() {
    this.pending.unsubscribe();
    this.isReading.set(false);
    this.preview.set(null);
  }

  protected read() {
    const body = this.request();
    if (!body) return;
    this.reset();
    this.problem.set('');
    this.isReading.set(true);
    this.pending = this.api
      .call('letters.preview', { body })
      .pipe(this.whileShown)
      .subscribe({
        next: (preview) => {
          this.isReading.set(false);
          this.preview.set(preview);
        },
        error: (failure: ApiFailure) => {
          this.isReading.set(false);
          this.problem.set(describeFailure(failure));
        },
      });
  }

  protected make() {
    const request = this.request();
    if (!request) return;
    const recipients = [
      ...new Set(
        (this.preview()?.letters ?? []).flatMap((letter) =>
          letter.recipients.map(({ id }) => id),
        ),
      ),
    ];
    this.change.send(
      this.api.call('letters.create', { body: { ...request, recipients } }),
      ({ batchId }) => this.batchId.set(batchId),
      (failure) => {
        if (failure.code === 'E_RECIPIENTS_CHANGED') this.read();
        return describeFailure(failure);
      },
    );
  }

  protected close() {
    if (this.batchId()) this.done.emit(`${this.ready()}.`);
    else this.closed.emit();
  }

  protected itemsOf(block: Letter['blocks'][number]) {
    return 'items' in block ? block.items : null;
  }

  protected textOf(block: Letter['blocks'][number]) {
    return 'text' in block ? block.text : '';
  }
}
