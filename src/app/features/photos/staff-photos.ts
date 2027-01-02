import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeBanner,
  AeButton,
  AeEmptyState,
  AeModal,
  AePageSection,
  AeSegmentedControl,
  AeSkeletonRows,
} from '@gadia/aether-ui';

import { Abilities } from '@core/abilities';
import { ApiClient, ApiFailure } from '@core/api-client';
import { BrowserPage } from '@core/browser-page';
import { describeFailure } from '@core/error-messages';
import { PageLayout } from '@shared/page-layout';
import { nameOf } from '@shared/person-name';

import { PhotoChanger } from './photo-changer';
import { PhotoGrid, Photographed } from './photo-grid';

type Kind = 'teachers' | 'staff';

const KINDS: { value: Kind; label: string }[] = [
  { value: 'teachers', label: 'Professeurs' },
  { value: 'staff', label: 'Personnels' },
];
const EXPORTS = [
  { kind: 'pupils', label: 'Exporter celles des élèves' },
  { kind: 'teachers', label: 'Exporter celles des professeurs' },
  { kind: 'staff', label: 'Exporter celles des personnels' },
];

/**
 * The photos of those who work at the school. Those of the pupils are in the page of each class.
 */
@Component({
  selector: 'gadia-staff-photos',
  imports: [
    AeBanner,
    AeButton,
    AeEmptyState,
    AeModal,
    AePageSection,
    AeSegmentedControl,
    AeSkeletonRows,
    PageLayout,
    PhotoChanger,
    PhotoGrid,
    RouterLink,
  ],
  template: `
    <gadia-page-layout compact>
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="flex flex-col gap-0.5">
          <h1 class="ae-pagehead__title">Trombinoscopes</h1>
          <p class="ae-ui ae-muted">
            Celui des élèves est dans la fiche de chaque classe.
          </p>
        </div>
        <div class="flex flex-wrap gap-2.5">
          @if (people()?.length) {
            <button
              aeButton
              type="button"
              icon="printer"
              (click)="page.print()"
            >
              Imprimer le trombinoscope
            </button>
          }
          @if (canChange) {
            <a aeButton variant="primary" routerLink="/personnes/photos"
              >Importer les photos</a
            >
          }
        </div>
      </div>
      <ae-segmented-control
        class="self-start"
        label="Qui montrer"
        [options]="kinds"
        [value]="kind()"
        (valueChange)="kind.set($event ?? 'teachers')"
      />
      @if (problem(); as text) {
        <ae-banner tone="danger">{{ text }}</ae-banner>
      } @else if (people(); as all) {
        @if (all.length) {
          <gadia-photo-grid
            [people]="all"
            [heading]="title()"
            [canChange]="canChange"
            (opened)="openId.set($event)"
          />
        } @else {
          <ae-empty-state icon="users" heading="Personne pour l’instant">
            Les photos s’afficheront ici.
          </ae-empty-state>
        }
      } @else {
        <ae-skeleton-rows [rows]="6" />
      }
      @if (canChange) {
        <ae-page-section
          heading="Exporter les photos"
          detail="Un fichier ZIP. Chaque photo porte le nom puis le prénom : Gadia sait la réimporter."
        >
          <div class="flex flex-wrap gap-2.5">
            @for (one of exports; track one.kind) {
              <a
                aeButton
                download
                [href]="'/api/photos/export?kind=' + one.kind"
                >{{ one.label }}</a
              >
            }
          </div>
        </ae-page-section>
      }
    </gadia-page-layout>
    <ae-modal
      [heading]="openName()"
      [open]="!!opened()"
      (openChange)="$event || openId.set(null)"
    >
      @if (opened(); as person) {
        <gadia-photo-changer
          canChange
          [personId]="person.id"
          [photo]="person.photo"
          (changed)="load()"
        />
      }
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StaffPhotos {
  private readonly api = inject(ApiClient);
  protected readonly page = inject(BrowserPage);
  protected readonly canChange = inject(Abilities).can('photo.import');
  protected readonly kinds = KINDS;
  protected readonly exports = EXPORTS;

  protected readonly kind = signal<Kind>('teachers');
  protected readonly title = computed(
    () => KINDS.find(({ value }) => value === this.kind())!.label,
  );
  protected readonly people = signal<Photographed[] | null>(null);
  protected readonly problem = signal('');
  protected readonly openId = signal<string | null>(null);
  protected readonly opened = computed(() =>
    this.people()?.find(({ id }) => id === this.openId()),
  );
  protected readonly openName = computed(() => {
    const person = this.opened();
    return person ? nameOf(person) : '';
  });

  constructor() {
    effect((onCleanup) => {
      this.kind();
      const answer = untracked(() => {
        this.people.set(null);
        return this.load();
      });
      onCleanup(() => answer.unsubscribe());
    });
  }

  protected load() {
    const query = { kind: this.kind() };
    return this.api.call('photos.staff', { query }).subscribe({
      next: ({ people }) => {
        this.problem.set('');
        this.people.set(people);
      },
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }
}
