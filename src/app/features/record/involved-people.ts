import {
  ChangeDetectionStrategy,
  Component,
  inject,
  model,
} from '@angular/core';
import {
  AeIconButton,
  AeInput,
  AeLine,
  AeLines,
  AeLineText,
} from '@gadia/aether-ui';
import { map } from 'rxjs';

import { ApiClient } from '@core/api-client';
import { NameSearch } from '@shared/name-search';
import { listedName, nameOf } from '@shared/person-name';

import { classOf } from '../absences/absence-texts';
import { Part, PART_NAMES, Pupil } from './record-texts';

export interface Involved {
  pupil: Pupil;
  part: Part;
}

/**
 * The pupils of an incident, each one with their part in it
 */
@Component({
  selector: 'gadia-involved-people',
  imports: [AeIconButton, AeInput, AeLine, AeLines, AeLineText, NameSearch],
  template: `
    @if (people().length) {
      <ul aeLines aria-label="Élèves concernés">
        @for (one of people(); track one.pupil.id) {
          <li aeLine>
            <div aeLineText>
              <p class="ae-body ae-strong">{{ listedName(one.pupil) }}</p>
              <p class="ae-small ae-muted">{{ classOf(one.pupil) }}</p>
            </div>
            <select
              #part
              aeInput
              class="w-auto"
              [attr.aria-label]="'Rôle de ' + nameOf(one.pupil)"
              (change)="setPart(one, part.value)"
            >
              @for (known of parts; track known.value) {
                <option
                  [value]="known.value"
                  [selected]="known.value === one.part"
                >
                  {{ known.label }}
                </option>
              }
            </select>
            <button
              aeIconButton
              type="button"
              icon="x"
              [label]="'Retirer ' + nameOf(one.pupil)"
              (click)="remove(one)"
            ></button>
          </li>
        }
      </ul>
    }
    <gadia-name-search
      label="Ajouter un élève"
      [ask]="ask"
      [describe]="classOf"
      (picked)="add($event)"
    />
  `,
  host: { class: 'flex flex-col gap-3' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvolvedPeople {
  private readonly api = inject(ApiClient);
  protected readonly listedName = listedName;
  protected readonly nameOf = nameOf;
  protected readonly classOf = classOf;
  protected readonly parts = Object.entries(PART_NAMES).map(
    ([value, label]) => ({ value, label }),
  );

  readonly people = model.required<Involved[]>();

  protected readonly ask = (name: string) =>
    this.api
      .call('pupil_record.search', { query: { name } })
      .pipe(map(({ pupils }) => pupils));

  protected add(pupil: Pupil) {
    if (this.people().some((one) => one.pupil.id === pupil.id)) return;
    const part = this.people().length ? 'victim' : 'author';
    this.people.update((people) => [...people, { pupil, part }]);
  }

  protected remove(gone: Involved) {
    this.people.update((people) => people.filter((one) => one !== gone));
  }

  protected setPart(changed: Involved, part: string) {
    this.people.update((people) =>
      people.map((one) =>
        one === changed ? { ...one, part: part as Part } : one,
      ),
    );
  }
}
