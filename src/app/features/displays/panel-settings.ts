import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AeBanner,
  AeCheckbox,
  AeCheckboxGroup,
  AeField,
  AeFileDrop,
  AeInput,
} from '@gadia/aether-ui';

import { ApiClient, Response } from '@core/api-client';
import { injectChange } from '@shared/change';

import { DraftPanel, Room, Settings } from './draft';

export type Station =
  Response<'transit.show'>['networks'][number]['stations'][number];

const IMAGES = 'image/png,image/jpeg,image/webp';
const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Settings of one panel. A kind without any setting shows nothing here.
 */
@Component({
  selector: 'gadia-panel-settings',
  imports: [
    AeBanner,
    AeCheckbox,
    AeCheckboxGroup,
    AeField,
    AeFileDrop,
    AeInput,
    RouterLink,
  ],
  template: `
    @let settings = panel().settings;
    @switch (panel().kind) {
      @case ('room_lessons') {
        <ae-checkbox-group
          class="max-h-72 overflow-y-auto"
          label="Salles montrées"
          [options]="roomOptions()"
          [value]="settings.roomIds ?? []"
          (valueChange)="set({ roomIds: $event })"
        >
          <p class="ae-ui ae-muted py-2">Aucune salle en service.</p>
        </ae-checkbox-group>
        <ae-field label="Heures montrées">
          <select #hours aeInput (change)="set({ hours: +hours.value })">
            <option value="2" [selected]="settings.hours === 2">
              L’heure en cours et la suivante
            </option>
            <option value="3" [selected]="settings.hours === 3">
              L’heure en cours et les deux suivantes
            </option>
          </select>
        </ae-field>
        <ae-checkbox
          label="Montrer le nom des remplaçants"
          hint="Tout visiteur le verra."
          [value]="settings.showsTeachers ?? false"
          (valueChange)="set({ showsTeachers: $event })"
        />
      }
      @case ('free_rooms') {
        @if (sites().length > 1) {
          <ae-field label="Site">
            <select
              #site
              aeInput
              (change)="set({ siteId: site.value || null })"
            >
              <option value="">Tous les sites</option>
              @for (one of sites(); track one.id) {
                <option
                  [value]="one.id"
                  [selected]="one.id === settings.siteId"
                >
                  {{ one.name }}
                </option>
              }
            </select>
          </ae-field>
        }
        @if (!hasOpenRooms()) {
          <ae-banner tone="info">
            Aucune salle n’est encore ouverte aux élèves. Cochez « Ouverte aux
            élèves » sur la fiche des salles, dans
            <a routerLink="/salles">Salles</a>.
          </ae-banner>
        }
      }
      @case ('departures') {
        <ae-checkbox-group
          label="Arrêts montrés"
          [options]="stationOptions()"
          [value]="settings.stationIds ?? []"
          (valueChange)="set({ stationIds: $event })"
        >
          <p class="ae-ui ae-muted py-2">
            Aucun arrêt n’est choisi. L’établissement les choisit dans
            <a routerLink="/reglages">Réglages</a>.
          </p>
        </ae-checkbox-group>
      }
      @case ('absent_teachers') {
        <ae-field label="Absences montrées">
          <select
            #span
            aeInput
            (change)="set({ span: span.value === 'week' ? 'week' : 'today' })"
          >
            <option value="today" [selected]="settings.span !== 'week'">
              Celles du jour
            </option>
            <option value="week" [selected]="settings.span === 'week'">
              Celles de la semaine
            </option>
          </select>
        </ae-field>
      }
      @case ('image') {
        @if (change.problem()) {
          <ae-banner tone="danger">{{ change.problem() }}</ae-banner>
        }
        @if (settings.imageId) {
          <img
            class="max-h-40 self-start rounded-control"
            [src]="'/api/display-images/' + settings.imageId"
            [alt]="settings.alt ?? ''"
          />
        }
        <ae-file-drop
          hint="PNG, JPEG ou WebP, 5 Mo au plus"
          [label]="settings.imageId ? 'Changer d’image' : 'Choisir une image'"
          [accept]="images"
          [disabled]="change.sending()"
          (picked)="send($event[0])"
          (refused)="refuse()"
        />
        <ae-field
          label="Ce que montre l’image"
          help="Pour qui ne peut pas la voir. Exemple : affiche du spectacle du 13 mars"
        >
          <input
            #alt
            aeInput
            maxlength="200"
            autocomplete="off"
            [value]="settings.alt ?? ''"
            (input)="set({ alt: alt.value })"
          />
        </ae-field>
        <ae-field label="Titre à côté de l’image, facultatif">
          <input
            #heading
            aeInput
            maxlength="100"
            autocomplete="off"
            [value]="settings.heading ?? ''"
            (input)="set({ heading: heading.value.trim() || null })"
          />
        </ae-field>
        <ae-field
          label="Dernier jour, facultatif"
          help="Ensuite, l’image n’apparaît plus."
        >
          <input
            #until
            aeInput
            type="date"
            [value]="settings.until ?? ''"
            (input)="set({ until: until.value || null })"
          />
        </ae-field>
      }
    }
  `,
  host: { class: 'flex flex-col gap-3 empty:hidden' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanelSettings {
  private readonly api = inject(ApiClient);
  protected readonly change = injectChange();

  readonly panel = input.required<DraftPanel>();
  readonly rooms = input.required<Room[]>();
  readonly sites = input.required<Response<'sites.index'>>();
  readonly stations = input<Station[]>([]);
  readonly changed = output<Settings>();

  protected readonly images = IMAGES;
  protected readonly roomOptions = computed(() =>
    this.rooms()
      .filter(({ isActive }) => isActive)
      .map(({ id, name }) => ({ value: id, label: name })),
  );
  protected readonly stationOptions = computed(() =>
    this.stations().map(({ id, name }) => ({ value: id, label: name })),
  );
  protected readonly hasOpenRooms = computed(() =>
    this.rooms().some(
      ({ isActive, isOpenToPupils }) => isActive && isOpenToPupils,
    ),
  );

  protected set(values: Settings) {
    this.changed.emit({ ...this.panel().settings, ...values });
  }

  protected refuse() {
    this.change.problem.set(
      'Ce fichier n’est pas une image PNG, JPEG ou WebP.',
    );
  }

  protected send(file: File) {
    if (file.size > MAX_BYTES)
      return this.change.problem.set(
        'Cette image est trop lourde : 5 Mo au plus.',
      );
    const body = new FormData();
    body.append('image', file);
    this.change.send(this.api.call('displays.add_image', { body }), ({ id }) =>
      this.set({ imageId: id }),
    );
  }
}
