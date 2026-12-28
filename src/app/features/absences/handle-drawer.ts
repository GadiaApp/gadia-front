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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import {
  AeBanner,
  AeButton,
  AeField,
  AeFooter,
  AeIcon,
  AeInput,
  AeLink,
  AeModal,
  AeRadioGroup,
  ChoiceOption,
} from '@gadia/aether-ui';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { listedName, nameOf } from '@shared/person-name';
import { counted, listed } from '@shared/texts';

import { fullDay, momentOf, writeMinute } from '../timetable/schedule';
import {
  Absence,
  Choice,
  classOf,
  decisionChanges,
  Handling,
  NO_CHANGE,
  Reason,
  spanOf,
} from './absence-texts';

/** One absence with its pupil, as it was when the drawer opened */
export type ToHandle = Absence & {
  pupil: {
    id: string;
    firstName: string;
    lastName: string;
    className: string | null;
  };
  handling: Handling;
  toCheck?: { startMinute: number; subject: { name: string } }[];
};

const LONGEST_COMMENT = 1000;

/** Named one by one, below this number */
const FEW = 6;

const UNCHANGED = { value: NO_CHANGE, label: 'Ne rien changer' } as const;

const FAMILY: ChoiceOption<Choice['familyState']>[] = [
  { value: 'none', label: 'Elle n’a rien dit' },
  { value: 'justified', label: 'Elle a donné une explication' },
  { value: 'asked', label: 'On lui demande un complément' },
];

const SCHOOL: ChoiceOption<Choice['schoolState']>[] = [
  { value: 'open', label: 'À traiter' },
  { value: 'accepted', label: 'Acceptée' },
  { value: 'refused', label: 'Refusée' },
];

/**
 * Says why pupils were away, and accepts it or not. The same decision goes on every absence, or
 * on none: somebody who has changed one of them meanwhile is never overwritten.
 */
@Component({
  selector: 'gadia-handle-drawer',
  imports: [
    AeBanner,
    AeButton,
    AeField,
    AeFooter,
    AeIcon,
    AeInput,
    AeLink,
    AeModal,
    AeRadioGroup,
    RouterLink,
  ],
  template: `
    <ae-modal
      width="480px"
      placement="side"
      [heading]="heading()"
      [description]="description()"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <form
        id="handling"
        class="flex flex-col gap-5"
        (submit)="$event.preventDefault(); save()"
      >
        @if (problem() || change.problem(); as text) {
          <ae-banner tone="danger">{{ text }}</ae-banner>
        }
        @if (alone(); as one) {
          @if (one.handling.isToReview) {
            <ae-banner tone="warning" heading="Cette absence a changé">
              Un appel a modifié ses heures après la dernière décision.
              Vérifiez-la, puis enregistrez.
            </ae-banner>
          }
          @if (one.toCheck?.length) {
            <p class="ae-ui flex gap-2">
              <ae-icon size="sm" weight="fill" name="warning" />
              <span
                >Personne n’a encore fait l’appel pour {{ unknownLessons() }}.
                Gadia ne sait pas si l’élève y était.</span
              >
            </p>
          }
          @if (withHistory()) {
            <a
              aeLink
              class="self-start"
              [routerLink]="['/absences/eleves', one.pupil.id]"
              >Voir toutes ses absences</a
            >
          }
        } @else {
          <p class="ae-ui">{{ names() }}</p>
        }
        <div class="flex flex-col gap-2">
          <p class="ae-label" aria-hidden="true">Famille</p>
          <ae-radio-group
            label="Famille"
            [options]="family()"
            [(value)]="familyState"
          />
        </div>
        <ae-field label="Motif" [help]="reasonHelp()">
          <select #why aeInput (change)="reasonId.set(why.value)">
            @if (!alone()) {
              <option [value]="unchanged" [selected]="reasonId() === unchanged">
                Ne rien changer
              </option>
            }
            <option value="" [selected]="reasonId() === ''">Aucun motif</option>
            @for (one of offered(); track one.id) {
              <option [value]="one.id" [selected]="one.id === reasonId()">
                {{ one.name }}
              </option>
            }
          </select>
        </ae-field>
        <div class="flex flex-col gap-2">
          <p class="ae-label" aria-hidden="true">Décision</p>
          <ae-radio-group
            label="Décision"
            [options]="school()"
            [(value)]="schoolState"
          />
          @if (isReasonMissing()) {
            <p role="alert" class="ae-error">
              Choisissez un motif pour accepter cette absence.
            </p>
          }
        </div>
        <ae-field
          label="Note, facultative"
          help="Seules la vie scolaire et la direction peuvent la lire."
        >
          <textarea
            #note
            aeInput
            rows="3"
            [maxLength]="longest"
            [value]="comment()"
            (input)="comment.set(note.value)"
          ></textarea>
        </ae-field>
      </form>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Fermer</button>
        <button
          aeButton
          type="submit"
          form="handling"
          variant="primary"
          [disabled]="!hasChange()"
          [loading]="change.sending()"
        >
          Enregistrer
        </button>
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HandleDrawer implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly whileShown = takeUntilDestroyed<{ reasons: Reason[] }>();
  protected readonly change = injectChange();
  protected readonly longest = LONGEST_COMMENT;
  protected readonly unchanged = NO_CHANGE;

  readonly absences = input.required<ToHandle[]>();

  /** Not from the page that already shows them all */
  readonly withHistory = input(true);
  readonly done = output<string>();
  readonly closed = output<void>();

  protected readonly alone = computed(() => {
    const absences = this.absences();
    return absences.length === 1 ? absences[0] : null;
  });
  protected readonly heading = computed(() => {
    const one = this.alone();
    return one
      ? nameOf(one.pupil)
      : `Traiter ${counted(this.absences().length, 'absence')}`;
  });
  protected readonly description = computed(() => {
    const one = this.alone();
    if (!one) return undefined;
    const span = spanOf(one, momentOf(new Date())).toLowerCase();
    return `${classOf(one.pupil)}, ${fullDay(one.date).toLowerCase()}, ${span}`;
  });
  protected readonly names = computed(() => {
    const names = this.absences().map(({ pupil }) => listedName(pupil));
    const others = names.length - FEW;
    return others > 0
      ? `${names.slice(0, FEW).join(', ')} et ${counted(others, 'autre')}.`
      : `${listed(names)}.`;
  });
  protected readonly unknownLessons = computed(() =>
    listed(
      (this.alone()?.toCheck ?? []).map(
        ({ subject, startMinute }) =>
          `${subject.name} à ${writeMinute(startMinute)}`,
      ),
    ),
  );

  protected readonly family = computed(() => this.withUnchanged(FAMILY));
  protected readonly school = computed(() => this.withUnchanged(SCHOOL));

  protected readonly familyState = linkedSignal<Choice['familyState'] | null>(
    () => this.alone()?.handling.familyState ?? NO_CHANGE,
  );
  protected readonly schoolState = linkedSignal<Choice['schoolState'] | null>(
    () => this.alone()?.handling.schoolState ?? NO_CHANGE,
  );
  protected readonly reasonId = linkedSignal(() => {
    const one = this.alone();
    return one ? (one.handling.reasonId ?? '') : NO_CHANGE;
  });
  protected readonly comment = linkedSignal(
    () => this.alone()?.handling.comment ?? '',
  );

  private readonly reasons = signal<Reason[]>([]);
  protected readonly problem = signal('');
  private readonly isTried = signal(false);

  /** A reason that is not offered any more stays on the absences that have it */
  protected readonly offered = computed(() =>
    this.reasons().filter(
      ({ id, isWithdrawn }) =>
        !isWithdrawn || id === this.alone()?.handling.reasonId,
    ),
  );
  protected readonly reasonHelp = computed(() => {
    const reason = this.reasons().find(({ id }) => id === this.reasonId());
    return reason && !reason.isValid
      ? 'Votre établissement ne considère pas ce motif comme valable.'
      : undefined;
  });

  private readonly decision = computed(() =>
    decisionChanges({
      reasonId: this.reasonId(),
      familyState: this.familyState() ?? NO_CHANGE,
      schoolState: this.schoolState() ?? NO_CHANGE,
      comment: this.alone() || this.comment().trim() ? this.comment() : null,
    }),
  );
  protected readonly hasChange = computed(
    () => Object.keys(this.decision()).length > 0,
  );
  private readonly isReasonNeeded = computed(
    () => this.schoolState() === 'accepted' && this.reasonId() === '',
  );
  protected readonly isReasonMissing = computed(
    () => this.isTried() && this.isReasonNeeded(),
  );

  ngOnInit() {
    this.api
      .call('absence_reasons.index')
      .pipe(this.whileShown)
      .subscribe({
        next: ({ reasons }) => this.reasons.set(reasons),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  private withUnchanged<Value>(options: ChoiceOption<Value>[]) {
    return this.alone()
      ? options
      : [UNCHANGED as unknown as ChoiceOption<Value>, ...options];
  }

  protected save() {
    this.isTried.set(true);
    if (!this.hasChange() || this.isReasonNeeded()) return;
    const absences = this.absences().map(({ id, handling }) => ({
      id,
      version: handling.version,
    }));
    const body = { absences, ...this.decision() };
    this.change.send(this.api.call('pupil_absences.decide', { body }), () =>
      this.done.emit(
        absences.length > 1
          ? `${absences.length} absences enregistrées.`
          : 'Absence enregistrée.',
      ),
    );
  }
}
