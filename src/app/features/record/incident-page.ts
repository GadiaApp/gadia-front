import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import {
  AeBadge,
  AeBanner,
  AeBreadcrumbs,
  AeButton,
  AeField,
  AeInput,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';

import { ApiClient } from '@core/api-client';
import { injectChange } from '@shared/change';
import { formatMoment } from '@shared/dates';
import { PageLayout } from '@shared/page-layout';
import { nameOf } from '@shared/person-name';

import { injectContent } from './content';
import { Involved, InvolvedPeople } from './involved-people';
import { LoadProblem } from './load-problem';
import { MeasureDrawer } from './measure-drawer';
import { MeasureLines } from './measure-lines';
import { FullIncident, placeOf, Pupil } from './record-texts';

const involvedIn = (incident: FullIncident | null): Involved[] =>
  (incident?.people ?? []).map(({ part, ...pupil }) => ({ pupil, part }));

/**
 * An incident, with what the school life notes, answers and decides
 */
@Component({
  selector: 'gadia-incident-page',
  imports: [
    AeBadge,
    AeBanner,
    AeBreadcrumbs,
    AeButton,
    AeField,
    AeInput,
    AeSkeletonRows,
    InvolvedPeople,
    LoadProblem,
    MeasureDrawer,
    MeasureLines,
    PageLayout,
  ],
  template: `
    <gadia-page-layout>
      <div class="flex min-w-0 flex-col gap-1.5">
        <ae-breadcrumbs [items]="path" />
        <h1 class="ae-pagehead__title">
          {{ incident()?.kind?.name ?? 'Incident' }}
        </h1>
        @if (incident(); as one) {
          <p class="ae-ui ae-muted">
            {{ placeOf(one) }}. Signalé par {{ nameOf(one.author) }},
            {{ formatMoment(one.reportedAt) }}.
          </p>
          <ae-badge
            class="self-start"
            [tone]="one.state === 'open' ? 'warning' : 'success'"
            >{{ one.state === 'open' ? 'À traiter' : 'Traité' }}</ae-badge
          >
        }
      </div>
      <gadia-load-problem [text]="shown.problem()" (retried)="shown.load()" />
      @if (incident(); as one) {
        <div class="flex flex-col gap-6 lg:flex-row lg:items-start">
          <div class="flex min-w-0 flex-1 flex-col gap-6">
            <section class="flex flex-col gap-3" aria-labelledby="facts">
              <h2 id="facts" class="ae-heading">Ce qui s’est passé</h2>
              <p class="ae-card ae-body whitespace-pre-line break-words p-4">
                {{ one.facts }}
              </p>
            </section>
            <section class="flex flex-col gap-3" aria-labelledby="measures">
              <h2 id="measures" class="ae-heading">Punitions et sanctions</h2>
              @if (one.measures.length) {
                <gadia-measure-lines
                  insideIncident
                  label="Punitions et sanctions"
                  [measures]="one.measures"
                  (changed)="shown.load()"
                />
              } @else {
                <p class="ae-ui ae-muted">Rien pour le moment.</p>
              }
              @if (one.people.length) {
                <ul class="flex flex-col gap-3">
                  @for (pupil of one.people; track pupil.id) {
                    <li class="flex flex-wrap items-center gap-2">
                      <span class="ae-ui flex-1">{{ nameOf(pupil) }}</span>
                      <button aeButton size="sm" (click)="give(pupil, false)">
                        Donner une punition<span class="ae-sr">
                          à {{ nameOf(pupil) }}</span
                        >
                      </button>
                      <button aeButton size="sm" (click)="give(pupil, true)">
                        Préparer une sanction<span class="ae-sr">
                          pour {{ nameOf(pupil) }}</span
                        >
                      </button>
                    </li>
                  }
                </ul>
              }
            </section>
          </div>
          <form
            class="ae-card flex flex-col gap-5 p-4 lg:w-96"
            (submit)="$event.preventDefault(); save()"
          >
            <h2 class="ae-heading">Traitement</h2>
            @if (change.problem(); as text) {
              <ae-banner tone="danger">{{ text }}</ae-banner>
            }
            <gadia-involved-people [(people)]="people" />
            <ae-field
              label="Notes de la vie scolaire"
              help="Seules la vie scolaire et la direction les lisent."
            >
              <textarea
                #note
                aeInput
                rows="4"
                maxlength="3000"
                [value]="notes()"
                (input)="notes.set(note.value)"
              ></textarea>
            </ae-field>
            <ae-field
              label="Réponse à la personne qui a signalé"
              help="Un professeur la lit dans « Suivi des élèves »."
            >
              <textarea
                #reply
                aeInput
                rows="3"
                maxlength="1000"
                [value]="answer()"
                (input)="answer.set(reply.value)"
              ></textarea>
            </ae-field>
            <div class="flex flex-wrap gap-2">
              <button
                aeButton
                type="submit"
                [variant]="one.state === 'open' ? 'secondary' : 'primary'"
                [disabled]="change.sending()"
              >
                Enregistrer
              </button>
              @if (one.state === 'open') {
                <button
                  aeButton
                  type="button"
                  variant="primary"
                  [disabled]="change.sending()"
                  (click)="save('handled')"
                >
                  Marquer comme traité
                </button>
              } @else {
                <button
                  aeButton
                  type="button"
                  [disabled]="change.sending()"
                  (click)="save('open')"
                >
                  Rouvrir
                </button>
              }
            </div>
          </form>
        </div>
      } @else if (!shown.problem()) {
        <ae-skeleton-rows [rows]="5" />
      }
    </gadia-page-layout>
    @if (given(); as to) {
      <gadia-measure-drawer
        [pupil]="to.pupil"
        [decision]="to.isDecision"
        [incidentId]="id()"
        (done)="finish($event)"
        (closed)="given.set(null)"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IncidentPage {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);
  protected readonly change = injectChange();
  protected readonly nameOf = nameOf;
  protected readonly placeOf = placeOf;
  protected readonly formatMoment = formatMoment;
  protected readonly path = [
    { label: 'Suivi des élèves', href: '/suivi' },
    { label: 'Incident' },
  ];

  /** In the address */
  readonly id = input.required<string>();
  protected readonly shown = injectContent(() =>
    this.api.call('incidents.show', { params: { id: this.id() } }),
  );
  protected readonly incident = computed((): FullIncident | null =>
    this.shown.content(),
  );
  protected readonly given = signal<{
    pupil: Pupil;
    isDecision: boolean;
  } | null>(null);

  /** What is typed stays when a measure is given in the meantime */
  protected readonly people = this.typed(involvedIn);
  protected readonly notes = this.typed((one) => one?.notes ?? '');
  protected readonly answer = this.typed((one) => one?.answer ?? '');

  constructor() {
    effect(() => {
      this.id();
      untracked(() => this.shown.restart());
    });
  }

  /** Follows the incident that was read, unless something else was typed */
  private typed<Value>(read: (incident: FullIncident | null) => Value) {
    const write = (value: Value) => JSON.stringify(value);
    return linkedSignal<FullIncident | null, Value>({
      source: this.incident,
      computation: (incident, previous) => {
        const isTyped =
          incident &&
          previous?.source &&
          write(previous.value) !== write(read(previous.source));
        return isTyped ? previous.value : read(incident);
      },
    });
  }

  protected give(pupil: Pupil, isDecision: boolean) {
    this.given.set({ pupil, isDecision });
  }

  protected save(state?: FullIncident['state']) {
    const incident = this.incident();
    if (!incident) return;
    const { id, version } = incident;
    const people = this.people().map(({ pupil, part }) => ({
      pupilId: pupil.id,
      part,
    }));
    const body = {
      version,
      people,
      notes: this.notes().trim() || null,
      answer: this.answer().trim() || null,
      ...(state && { state }),
    };
    this.change.send(
      this.api.call('incidents.update', { params: { id }, body }),
      () =>
        this.finish(
          state === 'handled' ? 'Incident traité.' : 'Changement enregistré.',
        ),
    );
  }

  protected finish(text: string) {
    this.given.set(null);
    this.toaster.show(text, { tone: 'success' });
    this.shown.load();
  }
}
