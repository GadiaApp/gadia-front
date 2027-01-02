import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  AeBanner,
  AeButton,
  AeField,
  AeIconButton,
  AeInput,
  AeSegmentedControl,
  AeSkeletonRows,
  AeToaster,
  AeToggleTiles,
  AeWarning,
} from '@gadia/aether-ui';
import { Observable } from 'rxjs';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { counted } from '@shared/texts';

import { byText, PupilChoice } from './group-texts';
import { GroupsStore } from './groups-store';
import {
  Asked,
  askedAt,
  findLack,
  findShared,
  findStage,
  MOST_INTENDED,
  MOST_REQUESTS,
  Orientation,
  raise,
  Stage,
} from './orientation-texts';

/** How many pupils the API takes at once */
const MOST_AT_ONCE = 200;

const STAGES = [
  { value: 'intention' as const, label: 'Intentions' },
  { value: 'final' as const, label: 'Choix définitif' },
];

/**
 * What the ticked pupils ask for the year to come, at each stage and in order, then what the school
 * decides. The decision counts first, then the first final request, then the first intention.
 */
@Component({
  selector: 'gadia-orientation-panel',
  imports: [
    AeBanner,
    AeButton,
    AeField,
    AeIconButton,
    AeInput,
    AeSegmentedControl,
    AeSkeletonRows,
    AeToggleTiles,
    AeWarning,
  ],
  template: `
    @if (problem() || change.problem(); as text) {
      <ae-banner tone="danger">{{ text }}</ae-banner>
    }
    @if (known()) {
      <ae-segmented-control
        label="Étape"
        [options]="stages"
        [value]="stage()"
        (valueChange)="$event && stage.set($event)"
      />
      @if (!shared()) {
        <ae-warning class="ae-ui" iconSize="sm" iconWeight="fill"
          >Ces élèves n’ont pas les mêmes vœux. Enregistrer les
          remplace.</ae-warning
        >
      }
      <ol class="flex flex-col gap-3" aria-label="Vœux, dans l’ordre">
        @for (one of draft(); track $index) {
          <li class="flex flex-col gap-2 border-t border-border pt-3">
            <div class="flex items-center gap-1">
              <strong class="ae-ui flex-1">Vœu {{ $index + 1 }}</strong>
              @if ($index) {
                <button
                  aeIconButton
                  size="sm"
                  icon="arrow-up"
                  [label]="'Monter le vœu ' + ($index + 1)"
                  (click)="lift($index)"
                ></button>
              }
              <button
                aeIconButton
                size="sm"
                icon="trash"
                [label]="'Retirer le vœu ' + ($index + 1)"
                (click)="drop($index)"
              ></button>
            </div>
            <select
              #training
              aeInput
              [attr.aria-label]="'Formation du vœu ' + ($index + 1)"
              (change)="choose($index, training.value)"
            >
              <option value="">Choisir une formation…</option>
              @for (item of store.trainings(); track item.id) {
                <option
                  [value]="item.id"
                  [selected]="item.id === one.trainingId"
                >
                  {{ item.name }}
                </option>
              }
            </select>
            @if (tilesOf(one); as tiles) {
              <ae-toggle-tiles
                [label]="'Spécialités du vœu ' + ($index + 1)"
                [tiles]="tiles"
                [most]="stage() === 'final' ? most() : mostIntended"
                [value]="one.subjectIds"
                (valueChange)="give($index, $event)"
              />
            }
          </li>
        }
      </ol>
      @if (draft().length < mostRequests) {
        <button
          aeButton
          size="sm"
          icon="plus"
          class="self-start"
          (click)="add()"
        >
          Ajouter un vœu
        </button>
      }
      @if (lack(); as text) {
        <p class="ae-ui ae-muted" role="status">{{ text }}</p>
      } @else {
        <button
          aeButton
          block
          variant="primary"
          [loading]="change.sending()"
          (click)="save()"
        >
          Enregistrer pour {{ counted(pupils().length, 'élève') }}
        </button>
      }
      @if (stage() === 'intention' && toConfirm().length) {
        <button
          aeButton
          block
          [disabled]="change.sending()"
          (click)="confirm()"
        >
          Confirmer les intentions de
          {{ counted(toConfirm().length, 'élève') }}
        </button>
        <p class="ae-small ae-muted">
          Elles deviennent leur choix définitif. Un choix définitif déjà
          enregistré ne change pas.
        </p>
      }
      @if (canDecide()) {
        <ae-field
          class="border-t border-border pt-3"
          label="Décision du conseil"
          help="Elle compte avant les vœux, pour les groupes et les classes. Elle s’enregistre tout de suite."
        >
          <select
            #decision
            aeInput
            [disabled]="change.sending()"
            (change)="decide(decision.value)"
          >
            @if (decided() === undefined) {
              <option value="mixed" selected disabled>
                Différente selon les élèves
              </option>
            }
            <option value="" [selected]="decided() === null">
              Pas encore décidé
            </option>
            @for (item of store.trainings(); track item.id) {
              <option [value]="item.id" [selected]="item.id === decided()">
                {{ item.name }}
              </option>
            }
          </select>
        </ae-field>
      }
    } @else if (!problem()) {
      <ae-skeleton-rows [rows]="3" />
    }
  `,
  host: { class: 'flex flex-col gap-3' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrientationPanel {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  private readonly abilities = inject(Abilities);
  protected readonly store = inject(GroupsStore);
  protected readonly change = injectChange();

  readonly pupils = input.required<PupilChoice[]>();

  /** How many specialities a final choice has */
  readonly most = input.required<number>();
  readonly saved = output<void>();

  protected readonly stages = STAGES;
  protected readonly mostRequests = MOST_REQUESTS;
  protected readonly mostIntended = MOST_INTENDED;
  protected readonly counted = counted;
  protected readonly problem = signal('');
  protected readonly canDecide = computed(() =>
    this.abilities.can('placement.prepare'),
  );

  /** Null until the answer comes */
  protected readonly known = signal<Map<string, Orientation> | null>(null);
  private readonly own = computed(() =>
    this.pupils().map(({ id }) => this.known()?.get(id)),
  );
  protected readonly stage = linkedSignal<Stage>(() => findStage(this.own()));
  protected readonly shared = computed(() =>
    findShared(this.own().map((one) => askedAt(one, this.stage()))),
  );
  protected readonly draft = linkedSignal<Asked[]>(() => {
    const shared = this.shared();
    return shared?.length ? shared : [this.start()];
  });
  protected readonly lack = computed(() =>
    findLack(this.draft(), this.store.trainings(), this.stage(), this.most()),
  );
  protected readonly toConfirm = computed(() =>
    this.own().flatMap((one) =>
      one?.intentions.length && !one.finals.length ? [one.id] : [],
    ),
  );

  /** Undefined when the school did not decide the same for all of them */
  protected readonly decided = computed(() => {
    const ids = new Set(this.own().map((one) => one?.decidedId ?? null));
    return ids.size === 1 ? [...ids][0] : undefined;
  });
  private readonly offered = computed(() =>
    this.store
      .subjects()
      .filter(({ isElective, isActive }) => isElective && isActive)
      .map(({ id }) => id),
  );

  constructor() {
    effect(() => {
      const id = this.store.year()?.id;
      untracked(() => id && this.read(id));
    });
  }

  /** Those of the training, or of the whole school when the training has no list of its own */
  protected tilesOf({ trainingId, subjectIds }: Asked) {
    const training = this.store.trainings().find(({ id }) => id === trainingId);
    if (!training?.hasElectives) return null;
    const { electiveIds } = training;
    const ids = electiveIds.length ? electiveIds : this.offered();
    return [...new Set([...ids, ...subjectIds])]
      .map((id) => ({ value: id, label: this.store.subjectName(id) }))
      .sort((a, b) => byText(a.label, b.label));
  }

  protected add() {
    this.draft.update((list) => [
      ...list,
      { ...this.start(), trainingId: null },
    ]);
  }

  protected drop(index: number) {
    this.draft.update((list) => list.filter((_, rank) => rank !== index));
  }

  protected lift(index: number) {
    this.draft.update((list) => raise(list, index));
  }

  protected choose(index: number, trainingId: string) {
    const training = this.store.trainings().find(({ id }) => id === trainingId);
    this.edit(index, (one) => ({
      ...one,
      trainingId: training?.id ?? null,
      subjectIds: training?.hasElectives ? one.subjectIds : [],
    }));
  }

  protected give(index: number, subjectIds: string[]) {
    this.edit(index, (one) => ({ ...one, subjectIds }));
  }

  protected save() {
    const requests = this.draft();
    const body = { stage: this.stage(), requests, pupilIds: this.ids() };
    this.send(
      (params) => this.api.call('orientations.update', { params, body }),
      `Vœux enregistrés pour ${counted(body.pupilIds.length, 'élève')}.`,
    );
  }

  protected confirm() {
    const pupilIds = this.toConfirm().slice(0, MOST_AT_ONCE);
    this.send(
      (params) =>
        this.api.call('orientations.confirm', { params, body: { pupilIds } }),
      `Intentions confirmées pour ${counted(pupilIds.length, 'élève')}.`,
    );
  }

  protected decide(trainingId: string) {
    const body = { trainingId: trainingId || null, pupilIds: this.ids() };
    const count = counted(body.pupilIds.length, 'élève');
    this.send(
      (params) => this.api.call('orientations.decide', { params, body }),
      trainingId
        ? `Décision enregistrée pour ${count}.`
        : `Décision retirée pour ${count}.`,
    );
  }

  private ids() {
    return this.pupils()
      .slice(0, MOST_AT_ONCE)
      .map(({ id }) => id);
  }

  private start(): Asked {
    const usual = this.store.trainings().find(({ isDefault }) => isDefault);
    return {
      levelId: this.store.level()?.id ?? '',
      trainingId: usual?.id ?? null,
      subjectIds: [],
    };
  }

  private edit(index: number, change: (one: Asked) => Asked) {
    this.draft.update((list) =>
      list.map((one, rank) => (rank === index ? change(one) : one)),
    );
  }

  private send(
    call: (params: { id: string }) => Observable<unknown>,
    text: string,
  ) {
    const id = this.store.year()?.id;
    if (!id) return;
    this.change.send(call({ id }), () => {
      this.toaster.show(text, { tone: 'success' });
      this.read(id);
      this.saved.emit();
    });
  }

  private read(id: string) {
    this.api.call('orientations.index', { params: { id } }).subscribe({
      next: (orientations) => {
        this.problem.set('');
        this.known.set(new Map(orientations.map((one) => [one.id, one])));
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }
}
