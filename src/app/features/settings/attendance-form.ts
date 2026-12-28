import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  AeActions,
  AeBadge,
  AeBanner,
  AeButton,
  AeCheckbox,
  AeField,
  AeInput,
  AeLine,
  AeLines,
  AeLineText,
  AePageSection,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';
import { forkJoin } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';

import { readTime, writeTime } from '../hours/week-plan';
import { ReasonDrawer } from './reason-drawer';

type Reason = Response<'absence_reasons.index'>['reasons'][number];

type Settings = Response<'attendance.settings'>;

/** The fields as they are typed */
type Typed = Record<
  | 'rollCallDelay'
  | 'reminderDays'
  | 'halfDayCut'
  | 'firstThreshold'
  | 'secondThreshold',
  string
> &
  Pick<Settings, 'countsPartHalfDays'>;

const writeSettings = (settings: Settings): Typed => ({
  rollCallDelay: String(settings.rollCallDelay),
  reminderDays: String(settings.reminderDays),
  halfDayCut: writeTime(settings.halfDayCut),
  firstThreshold: String(settings.firstThreshold),
  secondThreshold: String(settings.secondThreshold),
  countsPartHalfDays: settings.countsPartHalfDays,
});

/** Null while something is missing or makes no sense */
export function readSettings(typed: Typed): Settings | null {
  const halfDayCut = readTime(typed.halfDayCut);
  const [rollCallDelay, reminderDays, firstThreshold, secondThreshold] = [
    Number(typed.rollCallDelay),
    Number(typed.reminderDays),
    Number(typed.firstThreshold),
    Number(typed.secondThreshold),
  ];
  const isWithin = (value: number, least: number, most: number) =>
    Number.isInteger(value) && least <= value && value <= most;
  const isRight =
    halfDayCut !== null &&
    isWithin(halfDayCut, 660, 900) &&
    isWithin(rollCallDelay, 1, 60) &&
    isWithin(reminderDays, 1, 60) &&
    isWithin(firstThreshold, 1, 60) &&
    isWithin(secondThreshold, firstThreshold + 1, 62);
  return isRight
    ? {
        rollCallDelay,
        reminderDays,
        halfDayCut,
        firstThreshold,
        secondThreshold,
        countsPartHalfDays: typed.countsPartHalfDays,
      }
    : null;
}

/**
 * How the school follows the roll calls and the half-days that are missed, and the reasons that it
 * gives to the absences.
 */
@Component({
  selector: 'gadia-attendance-form',
  imports: [
    AeActions,
    AeBadge,
    AeBanner,
    AeButton,
    AeCheckbox,
    AeField,
    AeInput,
    AeLine,
    AeLines,
    AeLineText,
    AePageSection,
    AeSkeletonRows,
    ReasonDrawer,
  ],
  template: `
    <ae-page-section
      heading="Appel et absences"
      detail="Ce que la vie scolaire voit et peut choisir."
    >
      @if (problem() || change.problem(); as text) {
        <ae-banner tone="danger">
          {{ text }}
          @if (!reasons()) {
            <button aeActions aeButton size="sm" (click)="load()">
              Réessayer
            </button>
          }
        </ae-banner>
      }
      @if (reasons(); as list) {
        <form
          class="flex flex-col items-start gap-5"
          (submit)="$event.preventDefault(); save()"
        >
          <div class="grid w-full gap-4 sm:grid-cols-2">
            <ae-field
              label="Signaler un appel qui manque après, en minutes"
              help="À partir du début du cours, de 1 à 60."
            >
              <input
                #delay
                aeInput
                required
                type="number"
                min="1"
                max="60"
                [value]="typed().rollCallDelay"
                (input)="type({ rollCallDelay: delay.value })"
              />
            </ae-field>
            <ae-field
              label="L’après-midi commence à"
              help="Un cours compte dans la demi-journée où il commence."
            >
              <input
                #cut
                aeInput
                required
                type="time"
                min="11:00"
                max="15:00"
                [value]="typed().halfDayCut"
                (input)="type({ halfDayCut: cut.value })"
              />
            </ae-field>
            <ae-field
              label="Proposer une relance après, en jours"
              help="Quand une famille prévenue n’a pas répondu."
            >
              <input
                #remind
                aeInput
                required
                type="number"
                min="1"
                max="60"
                [value]="typed().reminderDays"
                (input)="type({ reminderDays: remind.value })"
              />
            </ae-field>
            <ae-field
              label="Suivre un élève à partir de"
              help="Demi-journées sans motif valable dans le mois."
            >
              <input
                #first
                aeInput
                required
                type="number"
                min="1"
                max="60"
                [value]="typed().firstThreshold"
                (input)="type({ firstThreshold: first.value })"
              />
            </ae-field>
            <ae-field
              label="Le signaler de nouveau à partir de"
              help="Plus que le premier seuil."
            >
              <input
                #second
                aeInput
                required
                type="number"
                min="2"
                max="62"
                [value]="typed().secondThreshold"
                (input)="type({ secondThreshold: second.value })"
              />
            </ae-field>
          </div>
          <ae-checkbox
            label="Compter aussi les demi-journées manquées en partie"
            hint="Sinon, seules celles manquées en entier comptent dans les seuils."
            [value]="typed().countsPartHalfDays"
            (valueChange)="type({ countsPartHalfDays: !!$event })"
          />
          <p class="ae-small ae-muted">
            Gadia montre ces élèves à la vie scolaire. Il ne signale rien tout
            seul à l’académie.
          </p>
          <button
            aeButton
            type="submit"
            [disabled]="!settings()"
            [loading]="change.sending()"
          >
            Enregistrer ces réglages
          </button>
        </form>
        <h3 class="ae-subheading">Motifs d’absence</h3>
        <ul aeLines aria-label="Motifs d’absence">
          @for (one of list; track one.id) {
            <li aeLine>
              <div aeLineText>
                <p class="ae-body ae-strong">{{ one.name }}</p>
                <span class="flex flex-wrap gap-2">
                  @if (one.isWithdrawn) {
                    <ae-badge>Plus proposé</ae-badge>
                  }
                  <ae-badge [tone]="one.isValid ? 'success' : 'warning'">{{
                    one.isValid ? 'Valable' : 'Non valable'
                  }}</ae-badge>
                  @if (!one.isCounted) {
                    <ae-badge>Ne compte pas</ae-badge>
                  }
                  @if (one.isHealth) {
                    <ae-badge>Santé</ae-badge>
                  }
                  @if (!one.isShownToFamily) {
                    <ae-badge>Caché aux familles</ae-badge>
                  }
                </span>
              </div>
              <div
                role="group"
                class="flex flex-wrap gap-2"
                [attr.aria-label]="one.name"
              >
                @if (one.isWithdrawn) {
                  <button
                    aeButton
                    size="sm"
                    [disabled]="change.sending()"
                    (click)="offerAgain(one)"
                  >
                    Proposer de nouveau
                  </button>
                } @else {
                  <button aeButton size="sm" (click)="edited.set(one)">
                    Modifier
                  </button>
                  <button
                    aeButton
                    size="sm"
                    variant="quiet"
                    [disabled]="change.sending()"
                    (click)="remove(one)"
                  >
                    Retirer
                  </button>
                }
              </div>
            </li>
          }
        </ul>
        <p class="ae-small ae-muted">
          Un motif retiré reste sur les absences qui l’ont déjà.
        </p>
        <button
          aeButton
          icon="plus"
          class="self-start"
          (click)="isAdding.set(true)"
        >
          Ajouter un motif
        </button>
      } @else if (!problem()) {
        <ae-skeleton-rows [rows]="3" />
      }
    </ae-page-section>
    @if (isAdding() || edited()) {
      <gadia-reason-drawer
        [reason]="edited()"
        (done)="finish($event)"
        (closed)="close()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AttendanceForm {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  protected readonly change = injectChange();

  /** Null until the first answer */
  private readonly known = signal<Reason[] | null>(null);
  protected readonly reasons = computed(() => {
    const known = this.known();
    return (
      known &&
      [...known].sort(
        (one, other) =>
          Number(one.isWithdrawn) - Number(other.isWithdrawn) ||
          one.name.localeCompare(other.name, 'fr'),
      )
    );
  });
  protected readonly typed = signal<Typed>({
    rollCallDelay: '',
    reminderDays: '',
    halfDayCut: '',
    firstThreshold: '',
    secondThreshold: '',
    countsPartHalfDays: false,
  });
  protected readonly settings = computed(() => readSettings(this.typed()));
  protected readonly problem = signal('');
  protected readonly isAdding = signal(false);
  protected readonly edited = signal<Reason | undefined>(undefined);

  constructor() {
    this.load();
  }

  protected load() {
    forkJoin({
      settings: this.api.call('attendance.settings'),
      list: this.api.call('absence_reasons.index'),
    }).subscribe({
      next: ({ settings, list }) => {
        this.problem.set('');
        this.typed.set(writeSettings(settings));
        this.known.set(list.reasons);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  protected type(values: Partial<Typed>) {
    this.typed.update((typed) => ({ ...typed, ...values }));
  }

  protected save() {
    const body = this.settings();
    if (!body) return;
    this.change.send(this.api.call('attendance.configure', { body }), () =>
      this.toaster.show('Réglages enregistrés.', { tone: 'success' }),
    );
  }

  protected offerAgain({ id }: Reason) {
    const sent = { params: { id }, body: { isWithdrawn: false } };
    this.change.send(this.api.call('absence_reasons.update', sent), () =>
      this.finish('Motif proposé de nouveau.'),
    );
  }

  protected remove({ id }: Reason) {
    this.change.send(
      this.api.call('absence_reasons.remove', { params: { id } }),
      () => this.finish('Motif retiré.'),
    );
  }

  protected close() {
    this.isAdding.set(false);
    this.edited.set(undefined);
  }

  protected finish(text: string) {
    this.close();
    this.toaster.show(text, { tone: 'success' });
    this.load();
  }
}
