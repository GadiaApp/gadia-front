import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { ApiClient } from '@core/api-client';

import { Lesson, OwnerKind, Schedule } from './schedule';

export interface Owner {
  kind: OwnerKind;
  id: string;

  /** "2de B", "Hélène Faure" */
  name: string;
}

/** Reads the published lessons of somebody, of a class or of a room. */
@Injectable({ providedIn: 'root' })
export class ScheduleReader {
  private readonly api = inject(ApiClient);

  /** What changes in the next days, for the person who is signed in or one of their children */
  readChanges({ kind, id }: Pick<Owner, 'kind' | 'id'>): Observable<Lesson[]> {
    return this.api
      .call('schedules.changes')
      .pipe(
        map(
          ({ schedules }) =>
            schedules.find((one) => one.kind === kind && one.id === id)
              ?.lessons ?? [],
        ),
      );
  }

  read(
    { kind, id }: Pick<Owner, 'kind' | 'id'>,
    from: string,
    to: string,
  ): Observable<Schedule> {
    const input = { params: { id }, query: { from, to } };
    switch (kind) {
      case 'pupil':
        return this.api.call('schedules.pupil', input);
      case 'group':
        return this.api.call('schedules.group', input);
      case 'teacher':
        return this.api.call('schedules.teacher', input);
      case 'room':
        return this.api.call('schedules.room', input);
    }
  }
}
