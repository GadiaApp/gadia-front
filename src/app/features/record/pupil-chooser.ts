import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  model,
} from '@angular/core';
import { AeButton } from '@gadia/aether-ui';
import { map } from 'rxjs';

import { ApiClient } from '@core/api-client';
import { NameSearch } from '@shared/name-search';
import { nameOf } from '@shared/person-name';

import { classOf } from '../absences/absence-texts';
import { Pupil } from './record-texts';

/**
 * One pupil, among those whom the person can write about
 */
@Component({
  selector: 'gadia-pupil-chooser',
  imports: [AeButton, NameSearch],
  template: `
    @if (pupil(); as one) {
      <div class="flex items-center justify-between gap-3">
        <p class="ae-body">
          <strong>{{ nameOf(one) }}</strong
          ><span class="ae-small ae-muted block">{{ classOf(one) }}</span>
        </p>
        @if (!fixed()) {
          <button aeButton type="button" size="sm" (click)="pupil.set(null)">
            Changer d’élève
          </button>
        }
      </div>
    } @else {
      <gadia-name-search
        label="Chercher un élève"
        [ask]="ask"
        [describe]="classOf"
        (picked)="pupil.set($event)"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PupilChooser {
  private readonly api = inject(ApiClient);
  protected readonly nameOf = nameOf;
  protected readonly classOf = classOf;

  readonly pupil = model.required<Pupil | null>();
  readonly fixed = input(false);

  protected readonly ask = (name: string) =>
    this.api
      .call('pupil_record.search', { query: { name } })
      .pipe(map(({ pupils }) => pupils));
}
