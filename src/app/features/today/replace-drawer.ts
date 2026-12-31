import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeEmptyState,
  AeFooter,
  AeModal,
  AeRadioGroup,
  AeSegmentedControl,
  AeSkeletonRows,
  ChoiceOption,
} from '@gadia/aether-ui';
import { AeNotifyBlock } from '@gadia/aether-ui/timetable';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { nameOf } from '@shared/person-name';

import { writeMinute } from '../timetable/schedule';
import {
  absentOf,
  DayLesson,
  peopleOf,
  placeOf,
  sortSubstitutes,
  titleOf,
  tooLate,
} from './day-texts';
import { Offer, OfferForm } from './offer-form';

type Substitute = Response<'days.substitutes'>['teachers'][number];

/**
 * Gives a lesson to a teacher who is free. The API says who is, and the person chooses.
 */
@Component({
  selector: 'gadia-replace-drawer',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeEmptyState,
    AeFooter,
    AeModal,
    AeNotifyBlock,
    AeRadioGroup,
    AeSegmentedControl,
    AeSkeletonRows,
    OfferForm,
  ],
  template: `
    <ae-modal
      width="520px"
      placement="side"
      heading="Remplacer"
      [description]="description()"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <div class="flex flex-col gap-4">
        @if (problem() || change.problem(); as text) {
          <ae-banner tone="danger">
            {{ text }}
            <button aeActions aeButton size="sm" (click)="retry()">
              Réessayer
            </button>
          </ae-banner>
        }
        @if (isOfferable() && teachers()?.length) {
          <ae-segmented-control
            label="Façon de remplacer"
            [options]="ways"
            [(value)]="way"
          />
        }
        @if (way() === 'offer' && teachers()?.length) {
          <gadia-offer-form
            [lesson]="lesson()"
            [groups]="groups()"
            [offer]="offer()"
            (done)="done.emit($event)"
          />
        } @else if (teachers(); as free) {
          @for (group of groups(); track group.label) {
            <section class="flex flex-col gap-2">
              <h3 class="ae-ui ae-strong">{{ group.label }}</h3>
              <ae-radio-group
                [label]="group.label"
                [options]="group.options"
                [(value)]="chosenId"
              />
            </section>
          } @empty {
            <ae-empty-state
              icon="users-three"
              [heading]="'Personne n’est libre à ' + hour()"
            >
              Vous pouvez annuler le cours, ou le déplacer.
              <ng-container aeActions>
                <button aeButton (click)="switched.emit('cancel')">
                  Annuler le cours
                </button>
                <button aeButton (click)="switched.emit('other')">
                  Déplacer le cours
                </button>
              </ng-container>
            </ae-empty-state>
          }
          @if (free.length) {
            <ae-notify-block
              [people]="people()"
              [seenAt]="seenAt()"
              [(urgent)]="isUrgent"
            />
            @if (isLate()) {
              <ae-banner tone="warning">
                Les familles verront ce changement après le début du cours.
              </ae-banner>
            }
          }
        } @else if (!problem()) {
          <ae-skeleton-rows />
        }
      </div>
      <div aeFooter class="flex flex-wrap justify-end gap-2">
        <button aeButton (click)="closed.emit()">Fermer</button>
        @if (teachers()?.length && way() === 'give') {
          <button
            aeButton
            variant="primary"
            [disabled]="!chosen()"
            [loading]="change.sending()"
            (click)="save()"
          >
            {{
              chosen()
                ? 'Faire remplacer par ' + nameOf(chosen()!)
                : 'Choisissez un professeur'
            }}
          </button>
        }
        @if (offerForm(); as form) {
          <button
            aeButton
            variant="primary"
            [disabled]="!form.chosen().length"
            [loading]="form.change.sending()"
            (click)="form.send()"
          >
            {{ form.action() }}
          </button>
        }
      </div>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReplaceDrawer implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly whileShown =
    takeUntilDestroyed<Response<'days.substitutes'>>();
  protected readonly change = injectChange();
  protected readonly nameOf = nameOf;

  readonly lesson = input.required<DayLesson>();
  readonly shownAt = input<string | null>(null);

  /** The school lets teachers choose for themselves */
  readonly isOfferable = input(false);
  readonly offer = input<Offer>();
  readonly seenAt = input<string>();
  readonly done = output<string>();
  readonly switched = output<'cancel' | 'other'>();

  /** The lesson may have changed since the page was read */
  readonly retried = output<void>();
  readonly closed = output<void>();

  /** Null until the first answer */
  protected readonly teachers = signal<Substitute[] | null>(null);
  protected readonly problem = signal('');
  protected readonly chosenId = signal<string | null>(null);
  protected readonly isUrgent = signal(false);
  protected readonly ways: ChoiceOption<'give' | 'offer'>[] = [
    { value: 'give', label: 'Donner à un professeur' },
    { value: 'offer', label: 'Proposer à plusieurs' },
  ];
  protected readonly offerForm = viewChild(OfferForm);
  protected readonly way = signal<'give' | 'offer' | null>('give');

  protected readonly description = computed(
    () => `${titleOf(this.lesson())}. ${placeOf(this.lesson())}`,
  );
  protected readonly hour = computed(() =>
    writeMinute(this.lesson().startMinute),
  );
  protected readonly groups = computed(() =>
    sortSubstitutes(this.teachers() ?? [], this.lesson()),
  );
  protected readonly chosen = computed(() =>
    this.teachers()?.find(({ id }) => id === this.chosenId()),
  );
  protected readonly people = computed(() => {
    const chosen = this.chosen();
    const pupils = peopleOf([this.lesson()]);
    return chosen ? `${pupils}, et ${nameOf(chosen)}` : pupils;
  });
  protected readonly isLate = computed(
    () => !this.isUrgent() && tooLate(this.lesson(), this.shownAt()),
  );

  ngOnInit() {
    this.load();
  }

  protected retry() {
    this.retried.emit();
    this.load();
  }

  private load() {
    this.problem.set('');
    this.change.problem.set('');
    const params = { id: this.lesson().id };
    this.api
      .call('days.substitutes', { params })
      .pipe(this.whileShown)
      .subscribe({
        next: ({ teachers }) => this.teachers.set(teachers),
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  protected save() {
    const { id, version } = this.lesson();
    const name = nameOf(this.chosen()!);
    const body = {
      version,
      teacherId: this.chosenId()!,
      absentId: absentOf(this.lesson()),
      isUrgent: this.isUrgent(),
    };
    this.change.send(
      this.api.call('day_changes.substitute', { params: { id }, body }),
      () => this.done.emit(`remplacé par ${name}`),
    );
  }
}
