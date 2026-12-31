import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { Abilities } from '@core/abilities';
import { PageLayout } from '@shared/page-layout';

import { AttendanceForm } from './attendance-form';
import { LettersForm } from './letters-form';
import { RecordForm } from './record-form';
import { RightsForm } from './rights-form';
import { SchoolForm } from './school-form';

@Component({
  selector: 'gadia-settings',
  imports: [
    AttendanceForm,
    LettersForm,
    RecordForm,
    PageLayout,
    RightsForm,
    SchoolForm,
  ],
  template: `
    <gadia-page-layout>
      <h1 class="ae-pagehead__title">Réglages</h1>
      <gadia-school-form />
      @if (abilities.can('attendance.settings')) {
        <gadia-attendance-form />
        <gadia-letters-form />
        <gadia-record-form />
      }
      @if (abilities.can('rights.adjust')) {
        <gadia-rights-form />
      }
    </gadia-page-layout>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Settings {
  protected readonly abilities = inject(Abilities);
}
