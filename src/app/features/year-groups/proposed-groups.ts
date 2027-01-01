import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeChoiceList,
  AeCounts,
  AeEffects,
  AeEmptyState,
  AeFooter,
  AeIcon,
  AeInput,
  AeLine,
  AeLines,
  AeLineText,
  AeModal,
  AeNote,
  AeSidePanel,
  AeSubjectMark,
  AeToaster,
  AeWarning,
  IconName,
  injectFocus,
} from '@gadia/aether-ui';
import { Observable } from 'rxjs';

import { ApiClient, ApiFailure } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { yearName } from '@core/school-years';
import { injectChange } from '@shared/change';
import { formatDay } from '@shared/dates';
import { listedName } from '@shared/person-name';
import { counted, listed } from '@shared/texts';

import {
  blockName,
  byText,
  describeReason,
  describeRoom,
  Plan,
  Unplaced,
} from './group-texts';
import { GroupsFrame } from './groups-frame';
import { GroupsStore } from './groups-store';

type Answer = 'join' | 'rename';

const NO_LONGER = 'E_CHANGED_MEANWHILE';

/**
 * The groups that are proposed for a level. Nothing is real before somebody creates them.
 */
@Component({
  selector: 'gadia-proposed-groups',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeChoiceList,
    AeCounts,
    AeEffects,
    AeEmptyState,
    AeFooter,
    AeIcon,
    AeInput,
    AeLine,
    AeLines,
    AeLineText,
    AeModal,
    AeNote,
    AeSidePanel,
    AeSubjectMark,
    AeWarning,
    GroupsFrame,
    RouterLink,
  ],
  providers: [GroupsStore],
  templateUrl: './proposed-groups.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProposedGroups {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  private readonly focus = injectFocus();
  protected readonly store = inject(GroupsStore);
  protected readonly change = injectChange();
  protected readonly creation = injectChange();
  protected readonly counted = counted;

  readonly annee = input<string>();
  readonly niveau = input<string>();

  protected readonly plan = computed(() => this.store.electives()?.plan);
  private readonly people = computed(
    () =>
      new Map(
        (this.store.electives()?.pupils ?? []).map((one) => [
          one.id,
          { name: listedName(one), className: one.className ?? '' },
        ]),
      ),
  );
  private readonly offers = computed(
    () =>
      new Map(
        this.store.electives()?.offers.map((one) => [one.subjectId, one]),
      ),
  );
  protected readonly offered = computed(() =>
    [...this.offers().keys()]
      .map((id) => ({ id, name: this.store.subjectName(id) }))
      .sort((a, b) => byText(a.name, b.name)),
  );

  /** What was just created, to say it once the proposal is gone */
  protected readonly created = signal('');

  protected readonly groups = computed(() => {
    const plan = this.plan();
    if (!plan) return [];
    const counts = plan.groups.map(() => 0);
    for (const rank of plan.pupils.flatMap(({ groups }) => groups))
      counts[rank]++;
    return plan.groups.map((group, rank) => ({
      ...group,
      rank,
      count: counts[rank],
      room: describeRoom(counts[rank], this.offers().get(group.subjectId)),
      color: this.store.subjectColor(group.subjectId),
    }));
  });
  protected readonly columns = computed(() => {
    const blocks = this.store.electives()?.blocks ?? 0;
    return Array.from({ length: blocks }, (_, block) => {
      const groups = this.groups().filter((group) => group.block === block);
      const pupils = groups.reduce((sum, { count }) => sum + count, 0);
      return {
        block,
        heading: `Bloc ${block + 1}`,
        detail: `${counted(groups.length, 'groupe')}, ${counted(pupils, 'élève')}`,
        groups,
      };
    });
  });
  private readonly used = computed(() =>
    this.groups().filter(({ count }) => count > 0),
  );
  private readonly placedCount = computed(
    () => this.plan()?.pupils.filter(({ groups }) => groups.length).length ?? 0,
  );
  protected readonly counts = computed(() => {
    const waiting = this.plan()?.unplaced.length ?? 0;
    return [
      { label: 'élèves placés', count: this.placedCount() },
      { label: 'élèves sans place', count: waiting },
      { label: 'groupes', count: this.groups().length },
    ];
  });
  protected readonly unplaced = computed(() =>
    (this.plan()?.unplaced ?? [])
      .map((one) => ({
        ...one,
        ...this.describePupil(one.id),
        reasonText: describeReason(one, this.store.subjectName),
        openingText: one.opening
          ? `Ajouter ${this.store.subjectName(one.opening.subjectId)} au ${blockName(one.opening.block)}`
          : '',
      }))
      .sort((a, b) => byText(a.name, b.name)),
  );
  protected readonly changes = computed(() =>
    (this.plan()?.changes ?? []).map(({ id, formerIds, subjectIds }) => {
      const { name } = this.describePupil(id);
      if (!subjectIds.length) return `${name} n’a plus de vœu à ce niveau.`;
      return formerIds.length
        ? `${name} a choisi ${this.store.nameAll(subjectIds)}, à la place de ${this.store.nameAll(formerIds)}.`
        : `${name} a choisi ${this.store.nameAll(subjectIds)}.`;
    }),
  );

  /** The group or the pupil in the panel */
  protected readonly openRank = signal<number | null>(null);
  protected readonly openPupilId = signal<string | null>(null);
  protected readonly openGroup = computed(() =>
    this.groups().find(({ rank }) => rank === this.openRank()),
  );
  protected readonly members = computed(() => {
    const rank = this.openRank();
    return (this.plan()?.pupils ?? [])
      .filter(({ groups }) => rank !== null && groups.includes(rank))
      .map(({ id }) => ({ id, ...this.describePupil(id) }))
      .sort((a, b) => byText(a.name, b.name));
  });
  protected readonly memberClasses = computed(() => {
    const byClass = new Map<string, number>();
    for (const { className } of this.members())
      byClass.set(className, (byClass.get(className) ?? 0) + 1);
    return [...byClass]
      .sort(([a], [b]) => byText(a, b))
      .map(([name, count]) => `${name || 'Autres'} : ${count}`)
      .join(', ');
  });
  protected readonly panel = computed(() => {
    const id = this.openPupilId();
    if (id) {
      const { name, className, subjects } = this.describePupil(id);
      return { heading: name, subtitle: `${className}. ${subjects}` };
    }
    const group = this.openGroup();
    const most = group && this.offers().get(group.subjectId)?.maxSize;
    return {
      heading: group?.name ?? '',
      subtitle: group
        ? `${counted(group.count, 'élève')}, ${most} au plus. Bloc ${group.block + 1}`
        : '',
    };
  });

  /** Null while the possible places are read */
  protected readonly places = signal<number[][] | null>(null);
  protected readonly placeIndex = signal<string | null>(null);
  protected readonly placeOptions = computed(() => {
    const names = (ranks: number[]) =>
      ranks.map((rank) => this.groups()[rank]?.name ?? '');
    const current = this.groupsOf(this.openPupilId());
    return (this.places() ?? []).map((ranks, index) => {
      const arriving = ranks.filter((rank) => !current.includes(rank));
      const leaving = current.filter((rank) => !ranks.includes(rank));
      return {
        value: String(index),
        label: listed(names(arriving)),
        hint: leaving.length
          ? `À la place de ${listed(names(leaving))}. Rien d’autre ne change.`
          : 'À des heures différentes.',
      };
    });
  });
  protected readonly isPlaced = computed(
    () => this.groupsOf(this.openPupilId()).length > 0,
  );

  protected readonly isCreating = signal(false);
  protected readonly taken = computed(() =>
    this.used().filter(({ takenBy }) => takenBy > 0),
  );
  protected readonly answers = signal<Record<number, Answer>>({});
  protected readonly lacksAnswer = computed(() =>
    this.taken().some(({ rank }) => !this.answers()[rank]),
  );
  protected readonly effects = computed(() => {
    const year = this.store.year();
    const groups = this.used().length;
    const waiting = this.unplaced().length;
    const effects: { icon: IconName; text: string }[] = [
      {
        icon: 'users-three',
        text: `${counted(groups, 'groupe')} pour ${year ? yearName(year) : 'la rentrée'}.`,
      },
      {
        icon: 'student',
        text: `${counted(this.placedCount(), 'élève inscrit', 'élèves inscrits')}.`,
      },
      {
        icon: 'book-open-text',
        text: `${counted(groups, 'enseignement')} sans professeur. Vous les choisirez ensuite.`,
      },
    ];
    return waiting
      ? [
          ...effects,
          {
            icon: 'warning' as const,
            text: `${counted(waiting, 'élève restera', 'élèves resteront')} sans groupe. Vous pourrez les placer plus tard.`,
          },
        ]
      : effects;
  });
  protected readonly start = computed(() => {
    const year = this.store.year();
    return year ? formatDay(year.startsOn) : '';
  });

  constructor() {
    effect(() => {
      this.store.askedYear.set(this.annee());
      this.store.askedLevel.set(this.niveau());
      untracked(() => {
        this.created.set('');
        this.closePanel();
      });
    });
  }

  protected takenOptions({
    name,
    count,
    takenBy,
    subjectId,
  }: {
    name: string;
    count: number;
    takenBy: number;
    subjectId: string;
  }) {
    const most = this.offers().get(subjectId)?.maxSize ?? 0;
    return [
      {
        value: 'join' as const,
        label: 'Ajouter les élèves à ce groupe',
        hint: `${name} aura jusqu’à ${takenBy + count} élèves.`,
        warnings:
          takenBy + count > most ? [`Le maximum est ${most}.`] : undefined,
      },
      {
        value: 'rename' as const,
        label: 'Créer le groupe sous un autre nom',
        hint: `Le nouveau groupe s’appellera « ${name} bis ». L’ancien ne change pas.`,
      },
    ];
  }

  protected answer(rank: number, answer: Answer | null) {
    if (answer) this.answers.update((known) => ({ ...known, [rank]: answer }));
  }

  protected showGroup(rank: number) {
    this.openPupilId.set(null);
    this.openRank.update((known) => (known === rank ? null : rank));
  }

  protected showPupil(id: string) {
    const plan = this.plan();
    if (!plan) return;
    this.change.problem.set('');
    this.openStep(id);
    this.places.set(null);
    this.placeIndex.set(null);
    this.api
      .call('electives.places', {
        params: { id: plan.id },
        query: { pupilId: id },
      })
      .subscribe({
        next: (places) => {
          if (this.openPupilId() === id) this.places.set(places);
        },
        error: (failure: ApiFailure) =>
          this.change.problem.set(describeFailure(failure)),
      });
  }

  protected backToGroup() {
    this.openStep(null);
    this.change.problem.set('');
  }

  protected closePanel() {
    this.openRank.set(null);
    this.openPupilId.set(null);
  }

  protected move() {
    const [plan, id] = [this.plan(), this.openPupilId()];
    const groups = this.places()?.[Number(this.placeIndex() ?? -1)];
    if (!plan || !id || !groups) return;
    const { name } = this.describePupil(id);
    const text = this.isPlaced()
      ? `${name} change de groupe.`
      : `${name} a une place.`;
    this.write(
      this.api.call('electives.move', {
        params: { id: plan.id },
        body: { version: plan.version, pupilId: id, groups },
      }),
      text,
      () => this.openStep(null),
    );
  }

  protected addFrom(select: HTMLSelectElement, block: number) {
    const subjectId = select.value;
    select.value = '';
    if (subjectId) this.add(subjectId, block);
  }

  protected addFor({ opening }: Pick<Unplaced, 'opening'>) {
    if (opening) this.add(opening.subjectId, opening.block);
  }

  protected removeGroup(rank: number) {
    const plan = this.plan();
    if (!plan) return;
    this.write(
      this.api.call('electives.remove_group', {
        params: { id: plan.id },
        body: { version: plan.version, rank },
      }),
      'Groupe retiré.',
      () => this.closePanel(),
    );
  }

  protected openCreation() {
    this.answers.set({});
    this.creation.problem.set('');
    this.isCreating.set(true);
  }

  protected create() {
    const plan = this.plan();
    if (!plan || this.lacksAnswer()) return;
    const groups = counted(this.used().length, 'groupe créé', 'groupes créés');
    const pupils = counted(this.placedCount(), 'élève a', 'élèves ont');
    const taken = this.taken().map(({ rank }) => ({
      rank,
      answer: this.answers()[rank],
    }));
    this.creation.send(
      this.api.call('electives.apply', {
        params: { id: plan.id },
        body: { version: plan.version, taken },
      }),
      () => {
        this.isCreating.set(false);
        this.closePanel();
        this.created.set(`${groups} pour la rentrée. ${pupils} leurs groupes.`);
        this.store.reload();
      },
      (failure) => {
        if (failure.code === NO_LONGER) this.store.reload();
        return describeFailure(failure);
      },
    );
  }

  /**
   * The button that changes the content of the panel goes away with it. The title stays until the
   * panel closes: the browser can then give the focus back.
   */
  private openStep(pupilId: string | null) {
    this.openPupilId.set(pupilId);
    if (this.openRank() !== null) this.focus('ae-side-panel h2');
  }

  private add(subjectId: string, block: number) {
    const plan = this.plan();
    if (!plan) return;
    this.write(
      this.api.call('electives.add_group', {
        params: { id: plan.id },
        body: { version: plan.version, subjectId, block },
      }),
      `Un groupe de ${this.store.subjectName(subjectId)} est ajouté au ${blockName(block)}, encore vide.`,
      () => undefined,
    );
  }

  /** Two people can work on the same proposal: what the other one did is read again */
  private write(call: Observable<unknown>, text: string, done: () => void) {
    this.change.send(
      call,
      () => {
        this.toaster.show(text, { tone: 'success' });
        done();
        this.store.reload();
      },
      (failure) => {
        if (failure.code === NO_LONGER) this.store.reload();
        return describeFailure(failure);
      },
    );
  }

  private groupsOf(id: string | null): number[] {
    const pupils: Plan['pupils'] = this.plan()?.pupils ?? [];
    return pupils.find((one) => one.id === id)?.groups ?? [];
  }

  private describePupil(id: string) {
    const person = this.people().get(id);
    const pupil = this.plan()?.pupils.find((one) => one.id === id);
    return {
      name: person?.name ?? 'Un élève qui n’est plus à ce niveau',
      className: person?.className ?? '',
      subjects: this.store.nameAll(pupil?.subjectIds ?? []),
    };
  }
}
