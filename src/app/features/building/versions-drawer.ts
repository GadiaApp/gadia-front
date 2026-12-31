import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeBadge,
  AeBanner,
  AeButton,
  AeField,
  AeInlineQuestion,
  AeInput,
  AeModal,
  AeRadioGroup,
  ChoiceOption,
} from '@gadia/aether-ui';
import { Observable } from 'rxjs';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { SchoolYear, yearName } from '@core/school-years';
import { formatPeriod } from '@shared/dates';
import { counted } from '@shared/texts';

type Version = Response<'timetables.index'>[number];

const STATES = {
  draft: { label: 'Brouillon', tone: 'info' },
  published: { label: 'Publiée', tone: 'success' },
  archived: { label: 'Archivée', tone: 'neutral' },
} as const;

type Content = 'all' | 'lessons';

const CONTENTS: ChoiceOption<Content>[] = [
  {
    value: 'all',
    label: 'Les séances et leur placement',
    hint: 'Pour retoucher l’emploi du temps.',
  },
  {
    value: 'lessons',
    label: 'Les séances seulement',
    hint: 'Sans les heures, ni les salles, ni les verrous : tout est à placer.',
  },
];

/**
 * The versions of the timetable of a year: creates, renames and deletes the drafts. A published
 * one stays as it was: a new version starts from it.
 */
@Component({
  selector: 'gadia-versions-drawer',
  imports: [
    AeBadge,
    AeBanner,
    AeButton,
    AeField,
    AeInlineQuestion,
    AeInput,
    AeModal,
    AeRadioGroup,
    RouterLink,
  ],
  templateUrl: './versions-drawer.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VersionsDrawer {
  private readonly api = inject(ApiClient);
  protected readonly canImport = inject(Abilities).can('import.run');
  protected readonly states = STATES;
  protected readonly formatPeriod = formatPeriod;

  readonly year = input.required<SchoolYear>();
  readonly versions = input.required<Version[]>();
  readonly openId = input('');

  /** A draft to open: chosen in the list, or just created */
  readonly chosen = output<string>();
  readonly changed = output<void>();
  readonly closed = output<void>();

  protected readonly subtitle = computed(
    () => `Année ${yearName(this.year())}`,
  );
  protected readonly name = linkedSignal(
    () => `Version ${this.versions().length + 1}`,
  );

  /** The last one published is the usual base of the next: the others end before it */
  protected readonly fromId = linkedSignal(
    () =>
      this.versions()
        .filter(({ state }) => state === 'published')
        .sort((one, other) => one.startsOn.localeCompare(other.startsOn))
        .at(-1)?.id ?? '',
  );
  protected readonly contents = CONTENTS;
  protected readonly content = signal<Content | null>('all');
  protected readonly editing = signal<Version | null>(null);
  protected readonly deletingId = signal('');
  protected readonly sending = signal(false);
  protected readonly problem = signal('');

  protected describe({ lessonCount, unplacedCount }: Version) {
    if (!lessonCount) return 'Aucune séance';
    const lessons = counted(lessonCount, 'séance');
    return unplacedCount
      ? `${lessons}, dont ${unplacedCount} à placer`
      : lessons;
  }

  protected create() {
    const [name, fromId] = [this.name().trim(), this.fromId()];
    const keepsPlaces = this.content() !== 'lessons';
    if (!name) {
      this.problem.set('Donnez un nom à cette version.');
      return;
    }
    this.send(
      this.api.call('timetables.create', {
        params: { id: this.year().id },
        body: { name, ...(fromId && { fromId, keepsPlaces }) },
      }),
      ({ id }) => this.chosen.emit(id),
    );
  }

  protected save(name: string, startsOn: string, endsOn: string) {
    const { id, version } = this.editing()!;
    this.send(
      this.api.call('timetables.update', {
        params: { id },
        body: { version, name: name.trim(), startsOn, endsOn },
      }),
      () => {
        this.editing.set(null);
        this.changed.emit();
      },
    );
  }

  protected remove(id: string) {
    this.send(this.api.call('timetables.remove', { params: { id } }), () => {
      this.deletingId.set('');
      this.changed.emit();
    });
  }

  private send<Answer>(
    call: Observable<Answer>,
    done: (answer: Answer) => void,
  ) {
    if (this.sending()) return;
    this.sending.set(true);
    this.problem.set('');
    call.subscribe({
      next: (answer) => {
        this.sending.set(false);
        done(answer);
      },
      error: (failure: ApiFailure) => {
        this.sending.set(false);
        this.problem.set(describeFailure(failure));
      },
    });
  }
}
