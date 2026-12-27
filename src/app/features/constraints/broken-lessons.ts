import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { AeActions, AeBanner, AeButton } from '@gadia/aether-ui';

import { DraftStore } from '../building/draft-store';
import { Issue, writePlace } from '../building/draft-texts';

const MOST_NAMED = 3;

/**
 * Lessons already placed in the draft that no longer respect the constraints of the page. They
 * stay where they are: only a person moves them.
 */
@Component({
  selector: 'gadia-broken-lessons',
  imports: [AeActions, AeBanner, AeButton, RouterLink],
  template: `
    @if (lessons().length) {
      <ae-banner tone="warning" [heading]="heading()">
        {{ names() }}
        {{
          lessons().length > 1
            ? 'Elles restent placées tant que vous ne les bougez pas.'
            : 'Elle reste placée tant que vous ne la bougez pas.'
        }}
        <a
          aeActions
          aeButton
          size="sm"
          routerLink="/emploi-du-temps/construire"
          [queryParams]="query()"
          >Voir dans Construire</a
        >
      </ae-banner>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrokenLessons {
  private readonly draft = inject(DraftStore);

  readonly codes = input.required<Issue['code'][]>();

  /** Whose constraints, or all of them */
  readonly targetId = input<string>();
  readonly view = input<Record<string, string>>({});

  protected readonly lessons = computed(() => {
    const book = this.draft.book();
    if (!book) return [];
    const [codes, targetId] = [this.codes(), this.targetId()];
    const ids = this.draft
      .issues()
      .filter(
        (one) =>
          codes.includes(one.code) && (!targetId || one.targetId === targetId),
      )
      .flatMap(({ lessonIds }) => lessonIds);
    return [...new Set(ids)].flatMap((id) => book.lessons.get(id) ?? []);
  });
  protected readonly heading = computed(() => {
    const count = this.lessons().length;
    return count > 1
      ? `${count} séances déjà placées ne respectent pas ces règles`
      : 'Une séance déjà placée ne respecte pas ces règles';
  });
  protected readonly names = computed(() => {
    const book = this.draft.book()!;
    const lessons = this.lessons();
    const texts = lessons.slice(0, MOST_NAMED).map((lesson) => {
      const { weekday, startMinute } = lesson;
      const name = book.nameOf(lesson);
      if (weekday === null || startMinute === null) return `${name}.`;
      const place = writePlace({ weekday, startMinute }).toLowerCase();
      return `${name}, ${place}.`;
    });
    const left = lessons.length - texts.length;
    if (left) texts.push(left > 1 ? `Et ${left} autres.` : 'Et une autre.');
    return texts.join(' ');
  });
  protected readonly query = computed(() => {
    const timetable = this.draft.book()?.board.timetable;
    return { version: timetable?.id, ...this.view() };
  });
}
