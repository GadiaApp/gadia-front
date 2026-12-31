import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { RouterLink } from '@angular/router';
import { AeButton, AePageSection } from '@gadia/aether-ui';

import { Abilities } from '@core/abilities';
import { PageLayout } from '@shared/page-layout';

import { AttendanceForm } from './attendance-form';
import { LettersForm } from './letters-form';
import { OffersForm } from './offers-form';
import { RecordForm } from './record-form';
import { RightsForm } from './rights-form';
import { SchoolForm } from './school-form';
import { TransitForm } from './transit-form';
import { WeatherForm } from './weather-form';

@Component({
  selector: 'gadia-settings',
  imports: [
    AeButton,
    AePageSection,
    AttendanceForm,
    LettersForm,
    OffersForm,
    RecordForm,
    RouterLink,
    PageLayout,
    RightsForm,
    SchoolForm,
    TransitForm,
    WeatherForm,
  ],
  template: `
    <gadia-page-layout>
      <h1 class="ae-pagehead__title">Réglages</h1>
      <gadia-school-form />
      @if (abilities.can('sign_in.adjust')) {
        <ae-page-section
          heading="Connexion"
          detail="L’ENT de l’établissement, et ce qui ouvre chaque espace."
        >
          <div>
            <a aeButton routerLink="/reglages/connexion">Régler la connexion</a>
          </div>
        </ae-page-section>
      }
      <gadia-offers-form />
      <gadia-transit-form />
      <gadia-weather-form />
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
