import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import {
  AeChangeRow,
  AeCountdownDate,
  AeDisplayFrame,
  AeDisplayHeader,
  AeDisplayMessage,
  AeDisplayPanel,
  AeCoverRow,
  AeDepartureRow,
  AeFreeRoomList,
  AeMessagePage,
  AePoster,
  AeRoomBoard,
  AeWeather,
} from '@gadia/aether-ui/displays';

import { initialsOf } from '@shared/school-brand';

import { capacityOf } from './capacity';
import { DisplayContent } from './display-client';
import {
  absencesOf,
  boardOf,
  changeRowsOf,
  datesOf,
  departuresOf,
  describeMoment,
  coversOf,
  freeRoomsOf,
  hourOf,
  schoolTime,
  sourceOf,
  titleDay,
  weatherOf,
  weatherSource,
} from './display-texts';
import { Paged } from './paged';
import { headerLines, ShownPage, ShownPanel } from './shown-pages';

/** What a page needs of the content, so that a draft can be drawn too */
export type Surroundings = Pick<
  DisplayContent,
  'zone' | 'school' | 'display' | 'weekKind' | 'moment' | 'messages'
>;

const OLD = {
  text: 'Informations non à jour',
  detail: 'Le réseau est coupé. Elles reviendront toutes seules.',
};

/**
 * One page of an information display: its header, then its panels. The same one, in a small box,
 * is the preview of who composes it.
 */
@Component({
  selector: 'gadia-display-page',
  imports: [
    AeChangeRow,
    AeCountdownDate,
    AeDisplayFrame,
    AeDisplayHeader,
    AeDisplayMessage,
    AeDisplayPanel,
    AeCoverRow,
    AeDepartureRow,
    AeFreeRoomList,
    AeMessagePage,
    AePoster,
    AeRoomBoard,
    AeWeather,
    Paged,
  ],
  template: `
    @let around = surroundings();
    <ae-display-frame
      [orientation]="around.display.orientation"
      [layout]="page()?.layout ?? 'one'"
      [still]="around.display.isStill"
    >
      <ae-display-header
        [time]="hourOf(time().minute)"
        [date]="titleDay(time().day)"
        [week]="week()"
        [school]="around.school.name ?? 'Gadia'"
        [short]="initialsOf(around.school.name ?? 'Gadia')"
        [logo]="around.school.logo ?? undefined"
        [moment]="moment().moment"
        [title]="moment().title"
        [next]="moment().next"
        [place]="around.display.place ?? undefined"
        [messages]="lines()"
        [page]="number()"
        [pages]="count()"
        [pageSeconds]="page()?.seconds ?? 10"
        [staleSince]="staleSince()"
      />
      @for (shown of [page()]; track shown?.id) {
        @if (shown?.message; as message) {
          <ae-message-page [heading]="message.title" [text]="message.text" />
        }
        @for (panel of shown?.panels ?? []; track panel.id) {
          @switch (panel.kind) {
            @case ('room_lessons') {
              @if (panel.hours.length && panel.rooms.length) {
                <ae-room-board
                  #list="paged"
                  label="Cours par salle"
                  [gadiaPaged]="boardOf(panel)"
                  [perPage]="capacity(panel, $index)"
                  [hours]="hoursOf(panel.hours)"
                  [rooms]="list.shown()"
                />
              } @else {
                <ae-display-panel
                  heading="Cours par salle"
                  empty="Plus de cours aujourd’hui"
                />
              }
            }
            @case ('day_changes') {
              <ae-display-panel
                #list="paged"
                heading="Changements du jour"
                emptyIcon="check-circle"
                emptyDetail="Tous les cours ont lieu à l’heure et dans la salle prévues."
                [gadiaPaged]="changeRowsOf(panel, now(), time().day)"
                [perPage]="capacity(panel, $index)"
                [empty]="
                  panel.changes.length ? undefined : 'Aucun changement à venir'
                "
                [page]="list.page()"
                [pages]="list.pages()"
              >
                @for (row of list.shown(); track row.id) {
                  <ae-change-row
                    [time]="row.time"
                    [classroom]="row.classroom"
                    [subject]="row.subject"
                    [change]="row.change"
                    [room]="row.room"
                    [text]="row.text"
                    [fresh]="row.fresh"
                  />
                }
              </ae-display-panel>
            }
            @case ('free_rooms') {
              <ae-display-panel
                #list="paged"
                heading="Salles libres"
                [gadiaPaged]="panel.rooms"
                [perPage]="capacity(panel, $index)"
                [emptyIcon]="panel.isOpen ? 'calendar-blank' : 'clock'"
                [empty]="
                  panel.rooms.length
                    ? undefined
                    : panel.isOpen
                      ? 'Aucune salle libre'
                      : 'Pas de cours en ce moment'
                "
                [emptyDetail]="
                  panel.isOpen
                    ? undefined
                    : 'Les salles libres s’affichent pendant les heures de cours.'
                "
                [page]="list.page()"
                [pages]="list.pages()"
              >
                <ae-free-room-list
                  [groups]="freeRoomsOf(panel, list.shown())"
                />
              </ae-display-panel>
            }
            @case ('next_dates') {
              <ae-display-panel
                heading="Prochaines dates"
                emptyIcon="calendar-blank"
                [empty]="panel.dates.length ? undefined : 'Aucune date à venir'"
              >
                @for (
                  date of datesOf(panel).slice(0, capacity(panel, $index));
                  track date.id
                ) {
                  <ae-countdown-date
                    [date]="date.date"
                    [name]="date.name"
                    [detail]="date.detail"
                    [days]="date.days"
                  />
                }
              </ae-display-panel>
            }
            @case ('open_substitutions') {
              <ae-display-panel
                #list="paged"
                heading="Remplacements à prendre"
                emptyIcon="check-circle"
                foot="Pour en prendre un, ouvrez Gadia : il est sur votre accueil."
                [gadiaPaged]="coversOf(panel, time().day)"
                [perPage]="capacity(panel, $index)"
                [empty]="
                  panel.lessons.length
                    ? undefined
                    : 'Aucun remplacement à prendre'
                "
                [page]="list.page()"
                [pages]="list.pages()"
              >
                @for (cover of list.shown(); track cover.id) {
                  <ae-cover-row
                    [time]="cover.time"
                    [classroom]="cover.classroom"
                    [subject]="cover.subject"
                    [room]="cover.room"
                  />
                }
              </ae-display-panel>
            }
            @case ('departures') {
              @let leaving = departuresOf(panel, now(), surroundings().zone);
              <ae-display-panel
                #list="paged"
                heading="Prochains départs"
                [emptyIcon]="panel.isAvailable ? 'clock' : 'cloud-slash'"
                [foot]="leaving.length ? sourceOf(panel) : undefined"
                [gadiaPaged]="leaving"
                [perPage]="capacity(panel, $index)"
                [empty]="
                  !panel.isAvailable
                    ? 'Informations indisponibles'
                    : leaving.length
                      ? undefined
                      : 'Aucun départ prochainement'
                "
                [page]="list.page()"
                [pages]="list.pages()"
              >
                @for (one of list.shown(); track one.id) {
                  <ae-departure-row
                    [line]="one.isUnnamed ? 'Train' : one.line"
                    [icon]="one.isUnnamed ? 'train' : undefined"
                    [time]="one.time"
                    [color]="one.color"
                    [textColor]="one.textColor"
                    [round]="one.isRound"
                    [destination]="one.destination"
                    [minutes]="one.minutes"
                    [notice]="one.notice"
                  />
                }
              </ae-display-panel>
            }
            @case ('weather') {
              <ae-display-panel
                heading="Météo"
                emptyIcon="cloud-slash"
                [foot]="weatherSource(panel, surroundings().zone)"
                [empty]="
                  panel.isAvailable ? undefined : 'Informations indisponibles'
                "
              >
                <ae-weather [moments]="weatherOf(panel)" />
              </ae-display-panel>
            }
            @case ('absent_teachers') {
              <ae-display-panel
                #list="paged"
                heading="Professeurs absents"
                emptyIcon="check-circle"
                [gadiaPaged]="absencesOf(panel, time().day)"
                [perPage]="capacity(panel, $index)"
                [empty]="
                  panel.absences.length ? undefined : 'Aucun professeur absent'
                "
                [page]="list.page()"
                [pages]="list.pages()"
              >
                @for (one of list.shown(); track one.id) {
                  <ae-display-message
                    quiet
                    [heading]="one.name"
                    [text]="one.text"
                  />
                }
              </ae-display-panel>
            }
            @case ('messages') {
              <ae-display-panel
                #list="paged"
                heading="Messages"
                [gadiaPaged]="panel.messages"
                [perPage]="capacity(panel, $index)"
                [empty]="panel.messages.length ? undefined : 'Aucun message'"
                [page]="list.page()"
                [pages]="list.pages()"
              >
                @for (one of list.shown(); track one.id) {
                  <ae-display-message [heading]="one.title" [text]="one.text" />
                }
              </ae-display-panel>
            }
            @case ('image') {
              @if (panel.image; as image) {
                <ae-poster
                  [src]="image.url"
                  [alt]="image.alt"
                  [heading]="image.heading ?? undefined"
                  [text]="image.text ?? undefined"
                />
              } @else {
                <ae-display-panel
                  heading="Affiche"
                  empty="Aucune affiche en ce moment"
                />
              }
            }
            @case ('old') {
              <ae-display-panel
                emptyIcon="cloud-slash"
                [heading]="nameOf(panel.former)"
                [empty]="old.text"
                [emptyDetail]="old.detail"
              />
            }
            @case ('broken') {
              <ae-display-panel
                heading="Informations"
                empty="Rien à afficher ici"
              />
            }
          }
        }
      }
    </ae-display-frame>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DisplayPageView {
  readonly surroundings = input.required<Surroundings>();
  readonly page = input.required<ShownPage | undefined>();

  /** Hour of the server */
  readonly now = input.required<number>();
  readonly number = input(1);
  readonly count = input(1);

  /** Hour of the last answer, only when the network is down */
  readonly staleSince = input<string>();

  protected readonly time = computed(() =>
    schoolTime(this.now(), this.surroundings().zone),
  );
  protected readonly week = computed(() => {
    const kind = this.surroundings().weekKind;
    return kind ? (kind === 'a' ? 'A' : 'B') : undefined;
  });
  protected readonly moment = computed(() =>
    describeMoment(this.surroundings().moment, this.time().day),
  );
  protected readonly lines = computed(
    () => headerLines(this.surroundings(), this.now()),
    { equal: (one, other) => one.join('\n') === other.join('\n') },
  );

  protected readonly old = OLD;
  protected readonly hourOf = hourOf;
  protected readonly titleDay = titleDay;
  protected readonly initialsOf = initialsOf;
  protected readonly boardOf = boardOf;
  protected readonly changeRowsOf = changeRowsOf;
  protected readonly freeRoomsOf = freeRoomsOf;
  protected readonly coversOf = coversOf;
  protected readonly departuresOf = departuresOf;
  protected readonly sourceOf = sourceOf;
  protected readonly weatherOf = weatherOf;
  protected readonly weatherSource = weatherSource;
  protected readonly datesOf = datesOf;
  protected readonly absencesOf = absencesOf;
  protected readonly hoursOf = (hours: { startMinute: number }[]) =>
    hours.map(({ startMinute }) => hourOf(startMinute));

  protected capacity(
    panel: Exclude<ShownPanel, { kind: 'old' }>,
    index: number,
  ) {
    const { orientation } = this.surroundings().display;
    return capacityOf(
      panel.kind,
      this.page()?.layout ?? 'one',
      index,
      orientation,
    );
  }

  protected nameOf(kind: string) {
    const names: Record<string, string> = {
      room_lessons: 'Cours par salle',
      day_changes: 'Changements du jour',
      free_rooms: 'Salles libres',
      absent_teachers: 'Professeurs absents',
      open_substitutions: 'Remplacements à prendre',
    };
    return names[kind] ?? 'Informations';
  }
}
