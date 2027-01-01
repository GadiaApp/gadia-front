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
import {
  AeBanner,
  AeButton,
  AeChoiceList,
  AeEmptyState,
  AeField,
  AeIconButton,
  AeInlineQuestion,
  AeInput,
  AeLine,
  AeLines,
  AeLineText,
  AeToaster,
} from '@gadia/aether-ui';
import { of } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { injectChange } from '@shared/change';
import { addDays } from '@features/timetable/schedule';
import { formatDay } from '@shared/dates';
import { FoundName, NameSearch } from '@shared/name-search';
import { listedName } from '@shared/person-name';
import { plain } from '@shared/texts';

import { GroupsFrame } from './groups-frame';
import { GroupsStore } from './groups-store';

type Wish = Response<'wishes.index'>[number];
type Kind = Wish['kind'];

/** Days after the start of the year when everything is erased */
const KEPT_DAYS = 30;

const KINDS: { value: Kind; label: string; hint: string }[] = [
  {
    value: 'never',
    label: 'Ne jamais mettre ensemble',
    hint: 'Gadia vous prévient si ce n’est pas possible.',
  },
  {
    value: 'apart',
    label: 'Éviter de mettre ensemble',
    hint: 'Si c’est possible.',
  },
  { value: 'together', label: 'Mettre ensemble', hint: 'Si c’est possible.' },
];

/**
 * Pupils whom the school wants apart or together in the classes of the year to come
 */
@Component({
  selector: 'gadia-separate-pupils',
  imports: [
    AeBanner,
    AeButton,
    AeChoiceList,
    AeEmptyState,
    AeField,
    AeIconButton,
    AeInlineQuestion,
    AeInput,
    AeLine,
    AeLines,
    AeLineText,
    GroupsFrame,
    NameSearch,
  ],
  providers: [GroupsStore],
  templateUrl: './separate-pupils.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeparatePupils {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  protected readonly store = inject(GroupsStore);
  protected readonly change = injectChange();
  protected readonly removal = injectChange();
  protected readonly kinds = KINDS;
  protected readonly listedName = listedName;

  readonly annee = input<string>();
  readonly niveau = input<string>();

  private readonly wishes = signal<Wish[] | null>(null);
  protected readonly problem = signal('');
  protected readonly isRead = computed(() => this.wishes() !== null);
  protected readonly groups = computed(() => {
    const ids = new Set(this.store.pupils().map(({ id }) => id));
    const here = (this.wishes() ?? []).filter(({ pupils }) =>
      pupils.some(({ id }) => ids.has(id)),
    );
    return KINDS.map(({ value, label }) => ({
      kind: value,
      label,
      list: here.filter(({ kind }) => kind === value),
    })).filter(({ list }) => list.length);
  });
  protected readonly erasedOn = computed(() => {
    const year = this.store.year();
    return year ? formatDay(addDays(year.startsOn, KEPT_DAYS)) : '';
  });

  /** The form: two people, what is wanted, and why */
  protected readonly chosen = signal<(FoundName | null)[]>([null, null]);
  protected readonly kind = signal<Kind | null>(null);
  protected readonly reason = signal('');
  protected readonly editingId = signal<string | null>(null);
  protected readonly deletingId = signal<string | null>(null);
  protected readonly isTried = signal(false);
  protected readonly slots = computed(() =>
    ['Premier élève', 'Second élève'].map((label, rank) => ({
      label,
      rank,
      person: this.chosen()[rank],
    })),
  );
  protected readonly lack = computed(() => {
    if (this.chosen().some((one) => !one)) return 'Choisissez deux élèves.';
    return this.kind() ? '' : 'Dites ce que vous souhaitez.';
  });
  private readonly classNames = computed(
    () =>
      new Map(
        this.store
          .pupils()
          .map(({ id, formerClass }) => [id, formerClass?.name ?? '']),
      ),
  );
  protected readonly classOf = ({ id }: FoundName) =>
    this.classNames().get(id) ?? '';

  /** Only the pupils of the level, without the one who is already chosen */
  protected readonly find = (search: string) => {
    const text = plain(search);
    const taken = new Set(this.chosen().map((one) => one?.id));
    return of(
      this.store
        .pupils()
        .filter(
          (pupil) =>
            !taken.has(pupil.id) && plain(listedName(pupil)).includes(text),
        ),
    );
  };

  constructor() {
    effect(() => {
      this.store.askedYear.set(this.annee());
      this.store.askedLevel.set(this.niveau());
      untracked(() => this.clear());
    });
    effect(() => {
      const id = this.store.year()?.id;
      untracked(() => {
        this.wishes.set(null);
        if (id) this.read(id);
      });
    });
  }

  protected pick(rank: number, person: FoundName | null) {
    this.chosen.update((known) =>
      known.map((one, index) => (index === rank ? person : one)),
    );
  }

  protected edit({ id, kind, reason, pupils }: Wish) {
    this.change.problem.set('');
    this.deletingId.set(null);
    this.editingId.set(id);
    this.chosen.set(pupils);
    this.kind.set(kind);
    this.reason.set(reason ?? '');
  }

  protected clear() {
    this.editingId.set(null);
    this.chosen.set([null, null]);
    this.kind.set(null);
    this.reason.set('');
    this.isTried.set(false);
    this.change.problem.set('');
  }

  protected save() {
    this.isTried.set(true);
    const [year, kind, id] = [this.store.year(), this.kind(), this.editingId()];
    if (!year || !kind || this.lack()) return;
    const body = {
      kind,
      pupilIds: this.chosen().flatMap((one) => one?.id ?? []),
      reason: this.reason().trim() || null,
    };
    const call = id
      ? this.api.call('wishes.update', { params: { id }, body })
      : this.api.call('wishes.create', { params: { id: year.id }, body });
    this.change.send(call, () => {
      this.toaster.show(id ? 'Demande modifiée.' : 'Demande ajoutée.', {
        tone: 'success',
      });
      this.clear();
      this.read(year.id);
    });
  }

  protected remove(id: string) {
    const call = this.api.call('wishes.remove', { params: { id } });
    this.removal.send(call, () => {
      this.toaster.show('Demande supprimée.', { tone: 'success' });
      this.deletingId.set(null);
      if (this.editingId() === id) this.clear();
      this.read(this.store.year()!.id);
    });
  }

  private read(id: string) {
    this.api.call('wishes.index', { params: { id } }).subscribe({
      next: (wishes) => {
        this.problem.set('');
        this.wishes.set(wishes);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }
}
