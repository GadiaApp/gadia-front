import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { AeButton } from '@gadia/aether-ui';
import { AeChangeList, LessonChange } from '@gadia/aether-ui/timetable';

import { ApiClient, Response } from '@core/api-client';
import { counted, ofName } from '@shared/texts';

import { listChanges, momentOf } from '../timetable/schedule';

type Own = Response<'schedules.changes'>['schedules'][number];

/** The others are read in the timetable */
const FIRST = 4;

/**
 * The lessons of the next days that differ from the usual ones, for the person who is signed in and
 * their children. Nothing shows without any change, nor when the reading fails: the timetable says
 * it too.
 */
@Component({
  selector: 'gadia-coming-changes',
  imports: [AeButton, AeChangeList, RouterLink],
  template: `
    @for (own of schedules(); track own.kind + own.id) {
      <section
        class="flex flex-col gap-3"
        [attr.aria-labelledby]="own.kind + own.id"
      >
        <h2 class="ae-heading" [id]="own.kind + own.id">
          {{ own.heading }}
        </h2>
        <ae-change-list
          [changes]="own.changes"
          (chosen)="open($event, own.address)"
        />
        <a
          aeButton
          class="self-start"
          routerLink="/emploi-du-temps"
          [queryParams]="own.address"
          >{{ own.more || 'Voir l’emploi du temps' }}</a
        >
      </section>
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComingChanges {
  private readonly router = inject(Router);
  private readonly found = signal<Own[]>([]);
  protected readonly schedules = computed(() => {
    const now = momentOf(new Date());
    const isAlone = this.found().length === 1;
    return this.found().flatMap(({ kind, id, firstName, lessons }) => {
      const changes = listChanges(lessons, kind, now, id);
      if (!changes.length) return [];
      const count = counted(changes.length, 'changement');
      const whose =
        isAlone || kind === 'teacher' ? '' : ` ${ofName(firstName)}`;
      const left = changes.length - FIRST;
      return [
        {
          kind,
          id,
          heading: `${count} dans l’emploi du temps${whose}`,
          changes: changes.slice(0, FIRST),
          more:
            left > 0
              ? `Voir ${counted(left, 'autre changement', 'autres changements')}`
              : '',
          address: { pour: isAlone ? null : id },
        },
      ];
    });
  });

  constructor() {
    inject(ApiClient)
      .call('schedules.changes')
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: ({ schedules }) => this.found.set(schedules),
        error: () => {},
      });
  }

  /** The timetable, on the day of the change */
  protected open({ id }: LessonChange, address: { pour: string | null }) {
    const change = this.schedules()
      .flatMap(({ changes }) => changes)
      .find((one) => one.id === id);
    void this.router.navigate(['/emploi-du-temps'], {
      queryParams: { ...address, jour: change?.heldOn },
    });
  }
}
