import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { CalculationStore } from './calculation-store';

const POLL_MS = 3000;
const BUSY_POLL_MS = 15_000;
const BUSY = {
  timetableId: 'other',
  author: { id: 'p', firstName: 'Jade', lastName: 'Brun' },
  startedAt: '2027-03-01T08:00:00Z',
  maxSeconds: 600,
};
const solver = (busy: object | null) => ({ isSet: true, problem: null, busy });

describe('The calculation of a draft', () => {
  let http: HttpTestingController;
  let store: CalculationStore;
  const answer = (url: string, data: unknown) =>
    http.expectOne(url).flush({ success: true, data });
  const open = (busy: object | null, last: object | null) => {
    store.open('d');
    answer('/api/timetables/d/lessons', { lessons: [] });
    answer('/api/schedules/choices', {});
    answer('/api/room-types', []);
    answer('/api/solver', solver(busy));
    answer('/api/timetables/d/calculation', last);
  };

  beforeEach(() => {
    jasmine.clock().install();
    TestBed.configureTestingModule({
      providers: [
        CalculationStore,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject(CalculationStore);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    jasmine.clock().uninstall();
  });

  it('checks the draft with the rules that are set aside', () => {
    open(null, null);
    store.verify('placed', ['lunch'], ['pupils']);
    const { request } = http.expectOne('/api/timetables/d/solver-check');
    expect(request.body).toEqual({
      keeps: 'placed',
      relaxed: ['lunch'],
      protects: ['pupils'],
    });
  });

  it('knows that the solver is free once the calculation ends', () => {
    open(BUSY, { id: 'c', state: 'running' });
    jasmine.clock().tick(POLL_MS);
    answer('/api/timetables/d/calculation', { id: 'c', state: 'finished' });
    answer('/api/solver', solver(null));
    expect(store.solver()?.busy).toBeNull();
    jasmine.clock().tick(BUSY_POLL_MS);
    http.verify();
  });

  it('waits for the end of the calculation of somebody else', () => {
    open(BUSY, null);
    jasmine.clock().tick(BUSY_POLL_MS);
    answer('/api/solver', solver(BUSY));
    jasmine.clock().tick(BUSY_POLL_MS);
    answer('/api/solver', solver(null));
    expect(store.solver()?.busy).toBeNull();
    jasmine.clock().tick(BUSY_POLL_MS);
    http.verify();
  });

  it('says that it has no news after three silent answers', () => {
    open(BUSY, { id: 'c', state: 'running' });
    for (const isQuiet of [false, false, true]) {
      jasmine.clock().tick(POLL_MS);
      http
        .expectOne('/api/timetables/d/calculation')
        .error(new ProgressEvent('error'));
      expect(store.hasNoNews()).toBe(isQuiet);
    }
  });
});
