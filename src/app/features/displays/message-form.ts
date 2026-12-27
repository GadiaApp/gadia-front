import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  AeActions,
  AeBanner,
  AeButton,
  AeCheckbox,
  AeCheckboxGroup,
  AeChoiceList,
  AeField,
  AeFooter,
  AeInput,
  AeModal,
  ChoiceOption,
} from '@gadia/aether-ui';
import { AeDisplayPreview, AeUrgentScreen } from '@gadia/aether-ui/displays';

import { ApiClient } from '@core/api-client';
import { School } from '@core/school';
import { DisplayPageView } from '@features/display/display-page';
import { HEADER_LENGTH } from '@features/display/shown-pages';
import { injectChange } from '@shared/change';
import { formatToday, today } from '@shared/dates';

import {
  describeOff,
  describeReach,
  Message,
  readTime,
  Target,
} from './display-names';
import { samplePage, surroundingsOf } from './samples';

type Place = Message['place'];

const PLACES: ChoiceOption<Place>[] = [
  {
    value: 'header',
    label: 'Dans le bandeau, en haut',
    hint: 'Les pages continuent. Le message alterne avec les autres informations du bandeau.',
  },
  {
    value: 'page',
    label: 'Sur une page à part',
    hint: 'Elle s’ajoute aux pages qui se suivent, 15 secondes à chaque tour.',
  },
  {
    value: 'urgent',
    label: 'Urgent : en plein écran, tout de suite',
    hint: 'Il remplace tout jusqu’à ce que vous l’arrêtiez, ou jusqu’au soir.',
  },
];
const MOST = 280;

/**
 * Writes a message for the displays, with what it will look like.
 */
@Component({
  selector: 'gadia-message-form',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeCheckbox,
    AeCheckboxGroup,
    AeChoiceList,
    AeDisplayPreview,
    AeField,
    AeFooter,
    AeInput,
    AeModal,
    AeUrgentScreen,
    DisplayPageView,
  ],
  template: `
    <ae-modal
      placement="side"
      heading="Nouveau message"
      description="Tout le monde le lira, visiteurs compris. N’écrivez jamais le nom d’un élève."
      width="40rem"
      [open]="true"
      (openChange)="$event || closed.emit()"
    >
      <form
        id="message"
        class="flex flex-col gap-4"
        novalidate
        (submit)="$event.preventDefault(); save()"
      >
        @if (change.problem()) {
          <ae-banner tone="danger">{{ change.problem() }}</ae-banner>
        }
        <ae-field label="Titre">
          <input
            #titleField
            aeInput
            maxlength="100"
            autocomplete="off"
            [value]="title()"
            (input)="title.set(titleField.value)"
          />
        </ae-field>
        <ae-field
          label="Texte"
          [help]="text().length + ' caractères sur ' + most"
        >
          <textarea
            #textField
            aeInput
            rows="3"
            [attr.maxlength]="most"
            [value]="text()"
            (input)="text.set(textField.value)"
          ></textarea>
        </ae-field>
        <ae-choice-list
          cards
          label="Où l’afficher"
          [options]="places"
          [value]="place()"
          (valueChange)="place.set($event ?? 'header')"
        />
        @if (isLong()) {
          <ae-banner tone="info" heading="Ce message est long pour le bandeau.">
            Il faut du temps pour le lire en entier. Une page à part le montre
            d’un seul coup.
            <button
              aeActions
              aeButton
              size="sm"
              type="button"
              (click)="place.set('page')"
            >
              Le mettre sur une page à part
            </button>
          </ae-banner>
        }
        @if (place() === 'urgent') {
          <ae-banner tone="warning" heading="Ce n’est pas une alarme.">
            Un écran éteint ou sans réseau ne le montrera pas. En cas de danger,
            suivez les consignes de sécurité de l’établissement. {{ off() }}
          </ae-banner>
        } @else {
          <div class="flex flex-wrap gap-3">
            <ae-field class="flex-[1_1_9rem]" label="Premier jour">
              <input
                #fromDay
                aeInput
                type="date"
                [value]="startsOn()"
                (input)="startsOn.set(fromDay.value)"
              />
            </ae-field>
            <ae-field class="flex-[1_1_7rem]" label="À partir de">
              <input
                #fromTime
                aeInput
                type="time"
                [value]="startTime()"
                (input)="startTime.set(fromTime.value)"
              />
            </ae-field>
            <ae-field class="flex-[1_1_9rem]" label="Dernier jour">
              <input
                #untilDay
                aeInput
                type="date"
                [min]="startsOn()"
                [value]="endsOn()"
                (input)="endsOn.set(untilDay.value)"
              />
            </ae-field>
            <ae-field class="flex-[1_1_7rem]" label="Jusqu’à">
              <input
                #untilTime
                aeInput
                type="time"
                [value]="endTime()"
                (input)="endTime.set(untilTime.value)"
              />
            </ae-field>
          </div>
        }
        <fieldset class="flex flex-col gap-2">
          <legend class="ae-ui ae-strong mb-2">Écrans</legend>
          <ae-checkbox
            [label]="'Tous les écrans (' + reachable().length + ')'"
            [(value)]="isForAll"
          />
          @if (!isForAll()) {
            <ae-checkbox-group
              label="Écrans choisis"
              [options]="options()"
              [(value)]="displayIds"
            />
          }
          @if (place() !== 'urgent' && hasDoors()) {
            <p class="ae-small ae-muted">
              Les portes de salle ne montrent que les messages urgents.
            </p>
          }
        </fieldset>
        <ae-display-preview [label]="title() || 'message'">
          @if (place() === 'urgent') {
            <ae-urgent-screen
              [heading]="title() || 'Titre'"
              [text]="text()"
              [time]="day"
            />
          } @else {
            <gadia-display-page
              [surroundings]="around()"
              [page]="page()"
              [now]="now"
            />
          }
        </ae-display-preview>
      </form>
      <ng-container aeFooter>
        <p class="ae-small ae-muted flex-1 self-center" role="status">
          {{ missing() || reach() }}
        </p>
        <button aeButton (click)="closed.emit()">Annuler</button>
        <button
          aeButton
          type="submit"
          form="message"
          [variant]="place() === 'urgent' ? 'danger' : 'primary'"
          [disabled]="!!missing()"
          [loading]="change.sending()"
        >
          {{
            place() === 'urgent'
              ? 'Afficher sur ces écrans'
              : 'Enregistrer le message'
          }}
        </button>
      </ng-container>
    </ae-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageForm {
  private readonly api = inject(ApiClient);
  private readonly school = inject(School);
  protected readonly change = injectChange();

  readonly displays = input.required<Target[]>();

  /** Gives what to tell the person */
  readonly saved = output<string>();
  readonly closed = output<void>();

  protected readonly places = PLACES;
  protected readonly most = MOST;
  protected readonly now = Date.now();
  protected readonly day = formatToday();

  protected readonly title = signal('');
  protected readonly text = signal('');
  protected readonly place = signal<Place>('header');
  protected readonly startsOn = signal(today());
  protected readonly startTime = signal('00:00');
  protected readonly endsOn = signal(today());
  protected readonly endTime = signal('18:00');
  protected readonly isForAll = signal(true);
  protected readonly displayIds = signal<string[]>([]);

  protected readonly hasDoors = computed(() =>
    this.displays().some(({ kind }) => kind === 'door'),
  );

  /** A door only shows what is urgent */
  protected readonly reachable = computed(() =>
    this.displays().filter(
      ({ kind }) => kind === 'hall' || this.place() === 'urgent',
    ),
  );
  protected readonly options = computed(() =>
    this.reachable().map(({ id, name, isOnline }) => ({
      value: id,
      label: name,
      hint: isOnline ? undefined : 'Hors ligne',
    })),
  );
  private readonly chosen = computed(() =>
    this.reachable().filter(
      ({ id }) => this.isForAll() || this.displayIds().includes(id),
    ),
  );
  protected readonly off = computed(() => describeOff(this.chosen()));
  protected readonly reach = computed(() => describeReach(this.chosen()));
  protected readonly isLong = computed(
    () =>
      this.place() === 'header' &&
      `${this.title()} : ${this.text()}`.length > HEADER_LENGTH,
  );

  protected readonly missing = computed(() => {
    if (!this.title().trim()) return 'Écrivez un titre.';
    if (!this.text().trim()) return 'Écrivez le texte.';
    if (!this.chosen().length) return 'Choisissez au moins un écran.';
    if (this.place() === 'urgent') return '';
    const [from, until] = [
      `${this.startsOn()} ${this.startTime()}`,
      `${this.endsOn()} ${this.endTime()}`,
    ];
    if (from.length < 16 || until.length < 16)
      return 'Choisissez le début et la fin.';
    return until > from ? '' : 'La fin doit être après le début.';
  });

  private readonly draft = computed(() => ({
    id: 'draft',
    title: this.title() || 'Titre',
    text: this.text() || 'Texte du message',
    place: this.place(),
    startsAt: new Date(this.now).toISOString(),
    endsAt: new Date(this.now + 60_000).toISOString(),
  }));
  protected readonly around = computed(() => ({
    ...surroundingsOf(this.school.identity()),
    messages: {
      header: this.place() === 'header' ? [this.draft()] : [],
      page: [],
      urgent: null,
    },
  }));
  protected readonly page = computed(() => ({
    id: this.place(),
    seconds: 15,
    layout: 'one' as const,
    panels: this.place() === 'header' ? samplePage('day_changes').panels : [],
    message: this.place() === 'page' ? this.draft() : undefined,
  }));

  protected save() {
    if (this.missing()) return;
    const isUrgent = this.place() === 'urgent';
    const body = {
      title: this.title().trim(),
      text: this.text().trim(),
      place: this.place(),
      startsOn: isUrgent ? null : this.startsOn(),
      startMinute: isUrgent ? null : readTime(this.startTime()),
      endsOn: isUrgent ? null : this.endsOn(),
      endMinute: isUrgent ? null : readTime(this.endTime()),
      displayIds: this.isForAll() ? [] : this.chosen().map(({ id }) => id),
    };
    this.change.send(this.api.call('display_messages.create', { body }), () =>
      this.saved.emit(
        isUrgent
          ? 'Message envoyé. Il s’affiche en 30 secondes au plus.'
          : 'Message enregistré.',
      ),
    );
  }
}
