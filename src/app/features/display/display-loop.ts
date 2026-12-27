import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  signal,
} from '@angular/core';

import { BrowserPage } from '@core/browser-page';

import { DisplayErrors } from './display-errors';
import {
  DisplayClient,
  DisplayCode,
  DisplayContent,
  Reading,
} from './display-client';

const MINUTE = 60_000;
const UNLINKED_WAIT = 5;
const FAILED_WAIT = 10;
const LONGEST_VERSION = 2 * 60 * MINUTE;

/** The page says how old it is once two answers are missing */
const LATE_AFTER = 1.5 * MINUTE;

/** Then a wrong room is worse than none */
const OLD_AFTER = 15 * MINUTE;

/** An alert stays without the network, but not for ever */
const LOST_AFTER = 120 * MINUTE;

/**
 * Reads the content of the display again and again: it asks, waits as long as the server
 * wants, then asks again. A slow network never piles up the requests, and an error while
 * drawing never stops the reading: an alert has to arrive.
 */
@Injectable({ providedIn: 'root' })
export class DisplayLoop {
  private readonly client = inject(DisplayClient);
  private readonly page = inject(BrowserPage);
  private readonly errors = inject(DisplayErrors);

  readonly content = signal<DisplayContent | null>(null);
  readonly code = signal<DisplayCode | null>(null);
  readonly state = signal<'starting' | 'unlinked' | 'linked'>('starting');

  /** The alert that is really drawn: the next reading tells it to the server */
  readonly shownAlert = signal<string | null>(null);

  private readonly tick = signal(performance.now());
  private readonly answer = signal<{ time: number; at: number } | null>(null);
  private release: { name: string; since: number } | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  private isStopped = false;

  /** Hour of the server. The clock of the device can be wrong, or change. */
  readonly now = computed(() => {
    const answer = this.answer();
    return answer ? answer.time + this.tick() - answer.at : null;
  });

  private readonly age = computed(() => {
    const answer = this.answer();
    return answer ? this.tick() - answer.at : 0;
  });

  /** Time of the last answer, once it is late */
  readonly staleSince = computed(() =>
    this.age() > LATE_AFTER ? this.answer()!.time : null,
  );
  readonly isOld = computed(() => this.age() > OLD_AFTER);
  readonly isLost = computed(() => this.age() > LOST_AFTER);

  readonly minutesLeft = computed(() => {
    const [code, now] = [this.code(), this.now()];
    if (!code || now === null) return undefined;
    return Math.max(1, Math.ceil((Date.parse(code.expiresAt) - now) / MINUTE));
  });

  constructor() {
    const clock = setInterval(() => this.tick.set(performance.now()), 1000);
    inject(DestroyRef).onDestroy(() => {
      this.isStopped = true;
      clearInterval(clock);
      clearTimeout(this.timer);
    });
  }

  async start() {
    const reading = await this.client.read(
      this.content()?.digest ?? null,
      this.shownAlert(),
    );
    const seconds = await this.follow(reading);
    if (!this.isStopped)
      this.timer = setTimeout(() => this.start(), seconds * 1000);
  }

  private async follow(reading: Reading): Promise<number> {
    if (reading.kind === 'failed') {
      this.tick.set(performance.now());
      return FAILED_WAIT;
    }
    if (reading.kind === 'unlinked') return this.showCode();

    this.setTime(reading.serverTime);
    this.state.set('linked');
    this.code.set(null);
    if (reading.kind === 'content') this.content.set(reading.content);
    this.renew();
    return reading.nextIn;
  }

  /** The code is asked again when it is about to end. Somebody may be typing the last one. */
  private async showCode() {
    this.content.set(null);
    this.shownAlert.set(null);
    this.state.set('unlinked');
    const [code, now] = [this.code(), this.now()];
    if (code && now !== null && now < Date.parse(code.expiresAt))
      return UNLINKED_WAIT;
    const next = await this.client.askCode();
    if (next) this.setTime(Date.parse(next.now));
    this.code.set(next);
    return next ? UNLINKED_WAIT : FAILED_WAIT;
  }

  private setTime(time: number) {
    const at = performance.now();
    this.tick.set(at);
    this.answer.set({ time, at });
  }

  /**
   * Called after an answer: the server is there. A new version of Gadia is loaded between two
   * lessons, or after two hours when the display never knows of a break. After an error, the
   * page does not wait for them. Never during an alert: it has to stay on the screen.
   */
  private renew() {
    const content = this.content();
    if (!content) return;
    const isBusy = content.alert !== null || content.messages.urgent !== null;
    if (isBusy) return;
    if (this.errors.needsReload()) return this.page.reload();
    const at = performance.now();
    this.release ??= { name: content.release, since: at };
    if (this.release.name === content.release) {
      this.release.since = at;
      return;
    }
    const isCalm = content.moment !== null || content.isOff;
    const isLate = at - this.release.since > LONGEST_VERSION;
    if (isCalm || isLate) this.page.reload();
  }
}
