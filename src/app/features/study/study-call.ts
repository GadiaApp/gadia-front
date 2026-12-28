import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeBreadcrumbs,
  AeButton,
  AeEmptyState,
  AeLine,
  AeLines,
  AeLineText,
  AeSegmentedControl,
  AeSkeletonRows,
  AeToaster,
  ChoiceOption,
} from '@gadia/aether-ui';
import { AeSummaryBar } from '@gadia/aether-ui/attendance';
import { Subscription } from 'rxjs';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { UnsavedWork } from '@core/unsaved-work';
import { injectChange } from '@shared/change';
import { PageLayout } from '@shared/page-layout';
import { listedName, nameOf } from '@shared/person-name';
import { counted } from '@shared/texts';

import { classOf } from '../absences/absence-texts';
import { fullDay, writeMinute } from '../timetable/schedule';
import { Answer, PupilSearch } from './pupil-search';
import {
  addedPupil,
  arrange,
  Found,
  hintOf,
  listOf,
  Mark,
  Marks,
  Place,
  PLACES,
  startMarks,
  StudyCall,
  StudyPupil,
} from './study-list';

const CHOICES: ChoiceOption<Mark>[] = [
  { value: 'present', label: 'Présent' },
  { value: 'absent', label: 'Absent' },
];

/**
 * Calls the pupils without a lesson, in the study room or in the library. Those who come without
 * being expected are added by their names.
 */
@Component({
  selector: 'gadia-study-call',
  imports: [
    AeActions,
    AeBanner,
    AeBreadcrumbs,
    AeButton,
    AeEmptyState,
    AeLine,
    AeLines,
    AeLineText,
    AeSegmentedControl,
    AeSkeletonRows,
    AeSummaryBar,
    PageLayout,
    PupilSearch,
  ],
  template: `
    <gadia-page-layout>
      <div class="flex flex-col gap-1.5">
        <ae-breadcrumbs [items]="path()" />
        <h1 class="ae-pagehead__title">{{ name() }}</h1>
        <p class="ae-ui ae-muted">{{ when() }}</p>
      </div>
      @if (change.problem() || problem(); as text) {
        <ae-banner tone="danger">
          {{ text }}
          @if (!call() || isOld()) {
            <button aeActions aeButton size="sm" (click)="load()">
              Relire la liste
            </button>
          }
        </ae-banner>
      }
      @if (call(); as known) {
        <section class="flex flex-col gap-3" aria-labelledby="add">
          <h2 id="add" class="ae-heading">Ajouter un élève</h2>
          <gadia-pupil-search
            class="max-w-xl"
            label="Chercher un élève à ajouter"
            (found)="found.set($event)"
            (failed)="problem.set($event)"
          />
          @if (found(); as answer) {
            <ul aeLines aria-label="Élèves trouvés">
              @for (one of answer.pupils; track one.pupil.id) {
                <li aeLine>
                  <div aeLineText>
                    <p class="ae-body ae-strong">{{ listedName(one.pupil) }}</p>
                    <p class="ae-small ae-muted">{{ classOf(one.pupil) }}</p>
                  </div>
                  @if (isListed(one)) {
                    <span class="ae-small ae-muted">Déjà dans la liste</span>
                  } @else {
                    <button aeButton size="sm" (click)="add(one)">
                      Ajouter<span class="ae-sr"> {{ nameOf(one.pupil) }}</span>
                    </button>
                  }
                </li>
              } @empty {
                <li class="ae-ui ae-muted">Aucun élève trouvé.</li>
              }
            </ul>
          }
        </section>
        <section class="flex flex-col gap-3" aria-labelledby="pupils">
          <h2 id="pupils" class="ae-heading">Élèves</h2>
          @if (pupils().length) {
            <ul aeLines>
              @for (one of pupils(); track one.pupil.id) {
                <li aeLine>
                  <div aeLineText>
                    <p class="ae-body ae-strong">{{ listedName(one.pupil) }}</p>
                    <p class="ae-small ae-muted">{{ detailOf(one) }}</p>
                  </div>
                  @if (one.isRelative) {
                    <span class="ae-small ae-muted">Pour un collègue</span>
                  } @else {
                    <span class="flex flex-wrap items-center gap-2">
                      @if (one.isExpected) {
                        <ae-segmented-control
                          [label]="nameOf(one.pupil)"
                          [options]="choices"
                          [value]="markOf(one)"
                          (valueChange)="mark(one, $event)"
                        />
                      } @else {
                        <button
                          aeButton
                          size="sm"
                          variant="quiet"
                          (click)="remove(one)"
                        >
                          Retirer<span class="ae-sr">
                            {{ nameOf(one.pupil) }}</span
                          >
                        </button>
                      }
                    </span>
                  }
                </li>
              }
            </ul>
          } @else {
            <div class="ae-card">
              <ae-empty-state
                icon="users-three"
                heading="Personne n’est attendu"
              >
                Ajoutez les élèves qui sont là.
              </ae-empty-state>
            </div>
          }
        </section>
        <ae-summary-bar class="-mx-4 md:mx-0" [summary]="summary()">
          <span class="ae-small ae-muted">{{ status() }}</span>
          <button
            aeActions
            aeButton
            size="lg"
            variant="primary"
            [disabled]="!known.canWrite || (known.version > 0 && !isChanged())"
            [loading]="change.sending()"
            (click)="save()"
          >
            {{ known.version ? 'Enregistrer' : 'Terminer l’appel' }}
          </button>
        </ae-summary-bar>
      } @else if (!problem()) {
        <ae-skeleton-rows [rows]="6" />
      }
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StudyCallPage {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly toaster = inject(AeToaster);
  private readonly unsaved = inject(UnsavedWork);
  protected readonly change = injectChange();
  protected readonly choices = CHOICES;
  protected readonly listedName = listedName;
  protected readonly nameOf = nameOf;
  protected readonly classOf = classOf;

  readonly day = input.required<string>();
  readonly start = input.required<string>();
  readonly end = input.required<string>();
  readonly where = input.required<string>();

  private readonly search = viewChild(PupilSearch);
  protected readonly call = signal<StudyCall | null>(null);
  private readonly added = signal<StudyPupil[]>([]);
  private readonly marks = signal<Marks>(new Map());
  protected readonly found = signal<Answer | null>(null);
  protected readonly problem = signal('');

  /** Somebody else has saved this list meanwhile */
  protected readonly isOld = signal(false);
  protected readonly isChanged = signal(false);

  private readonly place = computed<Place>(() =>
    this.where() === 'cdi' ? 'library' : 'study',
  );
  private readonly address = computed(() => ({
    day: this.day(),
    startMinute: Number(this.start()),
    endMinute: Number(this.end()),
    place: this.place(),
  }));
  protected readonly name = computed(() => PLACES[this.place()]);
  protected readonly path = computed(() => [
    { label: 'Permanence et CDI', link: '/permanence' },
    { label: this.name() },
  ]);
  protected readonly when = computed(() => {
    const { day, startMinute, endMinute } = this.address();
    return `${fullDay(day)}, de ${writeMinute(startMinute)} à ${writeMinute(endMinute)}`;
  });
  protected readonly pupils = computed(() => {
    const marks = this.marks();
    const known = this.call()?.pupils ?? [];
    const isKept = ({ pupil, isExpected, isRelative }: StudyPupil) =>
      isExpected || isRelative || marks.has(pupil.id);
    return [...this.added(), ...arrange(known)].filter(isKept);
  });
  private readonly list = computed(() => listOf(this.marks(), 0));
  protected readonly summary = computed(() => {
    const { present, absent } = this.list();
    return `${counted(present.length, 'présent')}, ${counted(absent.length, 'absent')}`;
  });
  protected readonly status = computed(() => {
    const known = this.call();
    if (!known?.canWrite) return 'L’appel ouvre au début de l’heure';
    if (this.isChanged()) return 'Pas encore enregistré';
    return known.version ? 'Enregistré' : 'Appel pas encore fait';
  });

  private pending = Subscription.EMPTY;

  constructor() {
    effect((onCleanup) => {
      this.address();
      untracked(() => {
        this.call.set(null);
        this.load();
      });
      onCleanup(() => this.pending.unsubscribe());
    });
  }

  protected load() {
    this.problem.set('');
    this.change.problem.set('');
    this.isOld.set(false);
    this.pending.unsubscribe();
    this.pending = this.api
      .call('study.show', { params: this.address() })
      .subscribe({
        next: (call) => {
          this.call.set(call);
          this.added.set([]);
          this.marks.set(startMarks(call));
          this.touch(false);
        },
        error: (failure: ApiFailure) =>
          this.problem.set(describeFailure(failure)),
      });
  }

  private touch(isChanged: boolean) {
    this.isChanged.set(isChanged);
    this.unsaved.exists.set(isChanged);
  }

  private note(id: string, mark: Mark | undefined) {
    const next = new Map(this.marks());
    if (mark) next.set(id, mark);
    else next.delete(id);
    this.marks.set(next);
    this.touch(true);
  }

  protected markOf({ pupil }: StudyPupil) {
    return this.marks().get(pupil.id) ?? null;
  }

  protected mark({ pupil }: StudyPupil, mark: Mark | null) {
    if (mark) this.note(pupil.id, mark);
  }

  protected isListed({ pupil }: Found) {
    return this.pupils().some((one) => one.pupil.id === pupil.id);
  }

  protected add(one: Found) {
    const isKnown = this.call()!.pupils.some(
      ({ pupil }) => pupil.id === one.pupil.id,
    );
    if (!isKnown) this.added.update((added) => [addedPupil(one), ...added]);
    this.note(one.pupil.id, 'present');
    this.search()?.clear();
  }

  protected remove({ pupil }: StudyPupil) {
    this.added.update((added) =>
      added.filter((one) => one.pupil.id !== pupil.id),
    );
    this.note(pupil.id, undefined);
  }

  protected detailOf(one: StudyPupil) {
    return [classOf(one.pupil), hintOf(one, this.place())]
      .filter(Boolean)
      .join('. ');
  }

  protected save() {
    const body = listOf(this.marks(), this.call()!.version);
    this.change.send(
      this.api.call('study.write', { params: this.address(), body }),
      () => {
        this.touch(false);
        this.toaster.show('Appel enregistré.', { tone: 'success' });
        void this.router.navigate(['/permanence'], {
          queryParams: { jour: this.day() },
        });
      },
      (failure) => {
        this.isOld.set(failure.code === 'E_CHANGED_MEANWHILE');
        return describeFailure(failure);
      },
    );
  }
}
