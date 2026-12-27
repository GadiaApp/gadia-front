import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  effect,
  inject,
} from '@angular/core';
import {
  AeAlertScreen,
  AeDoorScreen,
  AePairingCode,
  AeUrgentScreen,
  displaySequence,
} from '@gadia/aether-ui/displays';

import { DisplayLoop } from './display-loop';
import { DisplayPageView } from './display-page';
import { hourOf, schoolTime, titleDay } from './display-texts';
import { describeDoor } from './door-state';
import { listShownPages, ShownPage } from './shown-pages';

/**
 * Asks the device to cut the picture, or to bring it back. The browser writes its console in its
 * log, where `gadia-display` of gadia-deploy looks for these very words.
 */
function tellDevice(power: 'on' | 'off') {
  console.info(`gadia-display-power:${power}`);
}

/**
 * Page of an information display, read from far away and never touched. An alert comes before an
 * urgent message, which comes before everything else.
 */
@Component({
  selector: 'gadia-root',
  imports: [
    AeAlertScreen,
    AeDoorScreen,
    AePairingCode,
    AeUrgentScreen,
    DisplayPageView,
  ],
  template: `
    @switch (view()) {
      @case ('waiting') {
        <p class="gadia-display-wait" role="status">En attente du réseau…</p>
      }
      @case ('code') {
        <ae-pairing-code
          [code]="loop.code()!.code"
          [minutesLeft]="loop.minutesLeft()"
        />
      }
      @case ('black') {
        <div class="gadia-display-black"></div>
      }
      @case ('alert') {
        @let alert = content()!.alert!;
        <ae-alert-screen
          [heading]="alert.heading"
          [text]="alert.text ?? undefined"
          [icon]="alert.icon"
          [color]="alert.color"
          [drill]="alert.isDrill"
          [orientation]="content()!.display.orientation"
        />
      }
      @case ('urgent') {
        @let urgent = content()!.messages.urgent!;
        <ae-urgent-screen
          [heading]="urgent.title"
          [text]="urgent.text"
          [time]="momentOf(urgent.startsAt)"
          [orientation]="content()!.display.orientation"
        />
      }
      @case ('door') {
        @let door = content()!.door!;
        <ae-door-screen
          [orientation]="content()!.display.orientation"
          [room]="door.room"
          [time]="hourOf(time().minute)"
          [date]="titleDay(time().day)"
          [state]="doorState().state"
          [next]="doorState().next"
          [rest]="doorState().rest"
          [staleSince]="staleSince()"
          [still]="content()!.display.isStill"
        />
      }
      @case ('pages') {
        <gadia-display-page
          [surroundings]="surroundings()!"
          [page]="sequence.current()"
          [now]="loop.now()!"
          [number]="sequence.page()"
          [count]="sequence.pages()"
          [staleSince]="staleSince()"
        />
      }
    }
  `,
  styles: `
    :host {
      display: block;
      min-height: 100dvh;
      cursor: none;
    }
    .gadia-display-wait {
      display: grid;
      place-items: center;
      height: 100dvh;
      margin: 0;
      font-size: 4vmin;
    }
    .gadia-display-black {
      height: 100dvh;
      background: #000;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DisplayApp {
  protected readonly loop = inject(DisplayLoop);
  protected readonly content = this.loop.content;
  protected readonly hourOf = hourOf;
  protected readonly titleDay = titleDay;

  /** The end of an alert is not repeated for ever without the network */
  protected readonly view = computed(() => {
    const content = this.content();
    if (this.loop.state() === 'unlinked')
      return this.loop.code() ? 'code' : 'waiting';
    if (!content) return 'waiting';
    if (content.alert && !(content.alert.state === 'over' && this.loop.isOld()))
      return this.loop.isLost() ? 'black' : 'alert';
    const { urgent } = content.messages;
    if (urgent && Date.parse(urgent.endsAt) > this.loop.now()!) return 'urgent';
    if (content.isOff) return 'black';
    if (!content.door) return 'pages';
    return this.loop.isOld() ? 'waiting' : 'door';
  });

  /** Without the network, "tomorrow" and the week are soon wrong */
  protected readonly surroundings = computed(() => {
    const content = this.content();
    if (!content || !this.loop.isOld()) return content;
    return { ...content, moment: null, weekKind: null };
  });

  protected readonly time = computed(() =>
    schoolTime(this.loop.now() ?? 0, this.content()?.zone ?? 'UTC'),
  );
  protected readonly staleSince = computed(() => {
    const since = this.loop.staleSince();
    if (since === null) return undefined;
    return hourOf(schoolTime(since, this.content()?.zone ?? 'UTC').minute);
  });
  protected readonly doorState = computed(() => {
    const { door, moment } = this.content()!;
    return describeDoor(door!, moment, this.time().minute);
  });

  private readonly minute = computed(() =>
    Math.floor((this.loop.now() ?? 0) / 60_000),
  );
  private readonly pages = computed<ShownPage[]>(() => {
    const content = this.content();
    if (!content || content.door || content.isOff) return [];
    const now = this.minute() * 60_000;
    return listShownPages(content, { now, isOld: this.loop.isOld() });
  });
  protected readonly sequence = displaySequence(this.pages);

  /** Nothing is known before the first answer: the screen then stays as it is */
  private readonly power = computed(() => {
    const view = this.view();
    if (view === 'black' && this.content()!.isOff) return 'off';
    return view === 'waiting' ? null : 'on';
  });

  constructor() {
    const root = inject(DOCUMENT).documentElement;
    effect(() => {
      root.dataset['theme'] = this.content()?.display.theme ?? 'light';
    });
    effect(() => {
      const alert = this.view() === 'alert' ? this.content()!.alert : null;
      this.loop.shownAlert.set(alert?.state === 'running' ? alert.id : null);
    });
    effect(() => {
      const power = this.power();
      if (power) tellDevice(power);
    });
    this.loop.start();
  }

  protected momentOf(date: string) {
    const { day, minute } = schoolTime(Date.parse(date), this.content()!.zone);
    return `${titleDay(day)}, ${hourOf(minute)}`;
  }
}
