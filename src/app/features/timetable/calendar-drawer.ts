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
  AeCopyField,
  AeFooter,
  AeModal,
  AeSkeletonRows,
  AeToaster,
} from '@gadia/aether-ui';
import { Observable } from 'rxjs';

import { ApiClient, ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { formatMoment } from '@shared/dates';

import { Owner } from './schedule-reader';

type Address = Response<'calendars.index'>[number];

/**
 * Secret address that puts a timetable in the calendar of a phone or of a computer. Gadia keeps only
 * its fingerprint: it is shown once, and another one takes its place.
 */
@Component({
  selector: 'gadia-calendar-drawer',
  imports: [
    AeActions,
    AeBanner,
    AeButton,
    AeCopyField,
    AeFooter,
    AeModal,
    AeSkeletonRows,
  ],
  templateUrl: './calendar-drawer.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarDrawer {
  private readonly api = inject(ApiClient);
  private readonly toaster = inject(AeToaster);

  readonly owner = input.required<Owner>();
  readonly closed = output<void>();

  /** Null until the first answer */
  private readonly addresses = signal<Address[] | null>(null);
  protected readonly isKnown = computed(() => this.addresses() !== null);
  protected readonly current = computed(() => {
    const { kind, id } = this.owner();
    const isOwn = (one: Address) => one.kind === kind && one.personId === id;
    return this.addresses()?.find(isOwn) ?? null;
  });
  protected readonly problem = signal('');
  protected readonly sending = signal<'open' | 'remove' | null>(null);

  /** Only while the panel stays open */
  protected readonly address = signal('');

  /** Phones and computers open their calendar with this one */
  protected readonly calendarLink = computed(() =>
    this.address().replace(/^https?:/, 'webcal:'),
  );
  protected readonly state = computed(() => {
    const current = this.current();
    if (!current) return '';
    const { createdAt, lastReadAt } = current;
    const reading = lastReadAt
      ? `Dernière lecture par un agenda le ${formatMoment(lastReadAt)}.`
      : 'Aucun agenda ne l’a encore lue.';
    return `Adresse créée le ${formatMoment(createdAt)}. ${reading}`;
  });

  constructor() {
    this.load();
  }

  protected load() {
    this.problem.set('');
    this.api.call('calendars.index').subscribe({
      next: (addresses) => this.addresses.set(addresses),
      error: (failure: ApiFailure) =>
        this.problem.set(describeFailure(failure)),
    });
  }

  protected create() {
    const { kind, id } = this.owner();
    if (kind !== 'teacher' && kind !== 'pupil') return;
    const body = { kind, personId: id };
    this.send('open', this.api.call('calendars.open', { body }), ({ path }) =>
      this.address.set(new URL(path, location.origin).href),
    );
  }

  protected remove(id: string) {
    const call = this.api.call('calendars.remove', { params: { id } });
    this.send('remove', call, () => {
      this.address.set('');
      this.toaster.show('Adresse supprimée');
    });
  }

  private send<Result>(
    action: 'open' | 'remove',
    call: Observable<Result>,
    done: (result: Result) => void,
  ) {
    if (this.sending()) return;
    this.sending.set(action);
    this.problem.set('');
    call.subscribe({
      next: (result) => {
        this.sending.set(null);
        done(result);
        this.load();
      },
      error: (failure: ApiFailure) => {
        this.sending.set(null);
        this.problem.set(describeFailure(failure));
      },
    });
  }
}
