import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Session } from '@core/session';
import { PageLayout } from '@shared/page-layout';

import { DayAbsence, DayBoard } from './absence-texts';
import { AbsencesOfDay, REFRESH_MS } from './day';

const TODAY = new Date().toLocaleDateString('sv');
const URL = `/api/attendance/days/${TODAY}`;
const THRESHOLDS = '/api/attendance/thresholds/';
const REASON = {
  id: 'ill',
  name: 'Maladie',
  isValid: true,
  isCounted: true,
  isHealth: true,
  isShownToFamily: true,
  isWithdrawn: false,
};

const absenceOf = (
  id: string,
  firstName: string,
  className: string,
): DayAbsence => ({
  id,
  date: TODAY,
  startMinute: 485,
  endMinute: 540,
  isOver: false,
  isJustified: false,
  isRelative: false,
  toCheck: [],
  pupil: { id: `${id}-pupil`, firstName, lastName: 'Martin', className },
  handling: {
    version: 2,
    reasonId: null,
    familyState: 'none',
    familyMessage: null,
    warnedAt: null,
    schoolState: 'open',
    comment: null,
    isToReview: false,
    handledAt: null,
  },
});

const board = (values: Partial<DayBoard> = {}): DayBoard => ({
  day: TODAY,
  readAt: new Date().toISOString(),
  rollCallDelay: 15,
  begun: 3,
  called: 3,
  uncalled: [],
  lateLists: [],
  absences: [],
  lates: [],
  out: [],
  announced: [],
  ...values,
});

const UNCALLED = {
  lesson: {
    id: 'english',
    date: TODAY,
    startMinute: 540,
    endMinute: 595,
    groups: [{ id: 'a', kind: 'class', name: '1re A' }],
    teachers: [{ id: 't', firstName: 'Ada', lastName: 'Roux' }],
    rooms: [{ id: 'r', name: 'B204' }],
    subject: {
      id: 's',
      name: 'Anglais',
      shortName: 'ANG',
      colour: 1,
      isGeneric: false,
    },
  },
} as unknown as DayBoard['uncalled'][number];

describe('Day of the school life', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AbsencesOfDay>;

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date());
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    TestBed.overrideComponent(PageLayout, {
      set: { template: '<ng-content />', imports: [] },
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    fixture.destroy();
    jasmine.clock().uninstall();
    localStorage.clear();
  });

  const page = () => fixture.nativeElement as HTMLElement;
  const text = () => (page().textContent ?? '').replace(/\s+/g, ' ');
  const button = (name: string) =>
    [...document.querySelectorAll<HTMLElement>('button')].find((one) =>
      one.textContent?.includes(name),
    )!;
  /** A computer opens an absence with the name, and a phone with a button */
  const opener = () =>
    [...page().querySelectorAll<HTMLElement>('section button')].find((one) =>
      /Martin Léa|Léa Martin/.test(one.textContent ?? ''),
    )!;
  const answer = (content: DayBoard) => {
    http.expectOne(URL).flush({ success: true, data: content });
    fixture.detectChanges();
  };

  const open = (
    content: DayBoard,
    actions = ['attendance.day', 'attendance.handle', 'attendance.call'],
    toFollow: object[] = [],
    unanswered: object = { total: 0, absences: [] },
  ) => {
    TestBed.inject(Session).load();
    http.expectOne('/api/auth/session').flush({
      success: true,
      data: { step: 'done', login: 'cpe', roles: ['school_life'], actions },
    });
    fixture = TestBed.createComponent(AbsencesOfDay);
    fixture.detectChanges();
    const month = TODAY.slice(0, 7);
    const asked = http.match(({ url }) => url.startsWith(THRESHOLDS));
    for (const one of asked) {
      const isCurrent = one.request.url.endsWith(month);
      const data = {
        month: one.request.url.slice(-7),
        pupils: isCurrent ? toFollow : [],
      };
      one.flush({ success: true, data });
    }
    http
      .match('/api/absences/to-remind')
      .forEach((one) => one.flush({ success: true, data: unanswered }));
    answer(content);
  };

  it('never says that everybody is there while a roll call is missing', () => {
    open(board({ called: 2, uncalled: [UNCALLED] }));
    expect(text()).toContain('Aucun absent dans les appels reçus');
    expect(text()).toContain('1 appel pas fait');
    expect(text()).toContain('Il manque un appel pour : 1re A');
  });

  it('says that nobody knows before the first roll call', () => {
    open(board({ begun: 0, called: 0 }));
    expect(text()).toContain('Aucun appel pour l’instant');
    expect(text()).toContain('On ne sait pas encore qui est là');
  });

  it('shows who has missed too many half-days, once and until somebody follows them', () => {
    const pupilOf = (firstName: string, handled: object | null) => ({
      pupil: absenceOf(firstName, firstName, '2de B').pupil,
      missed: { whole: 4, part: 1 },
      unexcused: { whole: 4, part: 1 },
      toCheck: 0,
      reached: 1,
      waiting: 0,
      handled,
    });
    const known = { by: { id: 'x' }, at: new Date().toISOString() };
    open(board(), undefined, [pupilOf('Léa', null), pupilOf('Zoé', known)]);
    expect(text()).toMatch(/1 élève à suivre/);
    expect(text()).toContain('Martin Léa');
    expect(text()).toMatch(/4 demi-journées sans motif valable en/);
    expect(text()).not.toContain('Zoé');
  });

  it('reads the day again without counting as a use', () => {
    open(board());
    jasmine.clock().tick(REFRESH_MS);
    const again = http.expectOne(URL);
    expect(again.request.headers.get('x-gadia-background')).toBe('1');
    again.flush({
      success: true,
      data: board({ absences: [absenceOf('one', 'Léa', '2de B')] }),
    });
    fixture.detectChanges();
    expect(text()).toContain('1 absent');
    expect(text()).toContain('Martin Léa');
  });

  it('does not read anything while the page is hidden', () => {
    open(board());
    const state = spyOnProperty(document, 'visibilityState');
    state.and.returnValue('hidden');
    jasmine.clock().tick(REFRESH_MS * 3);
    http.expectNone(URL);
    state.and.returnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    answer(board());
  });

  it('keeps the last list when the server stops answering, and says so', () => {
    open(board({ absences: [absenceOf('one', 'Léa', '2de B')] }));
    jasmine.clock().tick(REFRESH_MS);
    http.expectOne(URL).error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(text()).toContain('Martin Léa');
    expect(text()).toContain('Gadia ne répond plus');
    expect(text()).toContain('n’est pas forcément présent');
  });

  it('sends one decision for the absences that were read', () => {
    open(board({ absences: [absenceOf('one', 'Léa', '2de B')] }));
    opener().click();
    fixture.detectChanges();
    const said = {
      id: 'said',
      author: { id: 'anna', firstName: 'Anna', lastName: 'Martin' },
      reasonId: 'ill',
      reason: 'Maladie',
      text: 'Elle a de la fièvre',
      hasFile: true,
      sentAt: new Date().toISOString(),
      startsOn: TODAY,
      startMinute: 0,
      endsOn: TODAY,
      endMinute: 1440,
    };
    http
      .expectOne('/api/absences/one/statements')
      .flush({ success: true, data: { statements: [said] } });
    http
      .expectOne('/api/absence-reasons')
      .flush({ success: true, data: { reasons: [REASON] } });
    fixture.detectChanges();
    const drawer = document.querySelector('ae-modal')!;
    expect(drawer.textContent).toContain('Anna Martin');
    expect(drawer.textContent).toContain('Elle a de la fièvre');
    [...document.querySelectorAll<HTMLElement>('ae-modal label')]
      .find((one) => one.textContent?.includes('Acceptée'))!
      .click();
    fixture.detectChanges();
    button('Enregistrer').click();
    const sent = http.expectOne('/api/absences/decisions');
    expect(sent.request.body).toEqual({
      absences: [{ id: 'one', version: 2 }],
      reasonId: 'ill',
      familyState: 'none',
      schoolState: 'accepted',
      comment: null,
    });
    sent.flush({ success: true, data: null });
    fixture.detectChanges();
    answer(board());
    expect(text()).toContain('Aucun absent dans les appels reçus');
  });

  it('shows no way to handle an absence to a supervisor', () => {
    const seen = { ...absenceOf('one', 'Léa', '2de B'), handling: null };
    open(board({ absences: [seen] }), ['attendance.day']);
    expect(text()).toContain('Martin Léa');
    expect(opener()).toBeUndefined();
    expect(page().querySelector('input[type=checkbox]')).toBeNull();
    expect(text()).not.toContain('Jour précédent');
    http.expectNone('/api/absences/to-handle');
  });

  it('warns the families after showing who will receive the message', () => {
    open(
      board({
        absences: [
          absenceOf('one', 'Léa', '2de B'),
          {
            ...absenceOf('two', 'Paul', '2de B'),
            handling: {
              ...absenceOf('two', 'Paul', '2de B').handling!,
              warnedAt: new Date().toISOString(),
            },
          },
        ],
      }),
    );
    expect(text()).toContain('1 absence que personne n’a annoncée');
    (button('Les choisir dans la liste') ?? button('Prévenir')).click();
    fixture.detectChanges();
    button('Prévenir les familles')?.click();
    fixture.detectChanges();
    const absences = [{ id: 'one', version: 2 }];
    const preview = http.expectOne('/api/absences/notices/preview');
    expect(preview.request.body).toEqual({ absences });
    const anna = {
      id: 'anna',
      firstName: 'Anna',
      lastName: 'Martin',
      isMailed: true,
    };
    preview.flush({
      success: true,
      data: {
        recipients: [anna],
        withoutRecipient: [],
        alreadyWarned: 0,
        sentAt: null,
      },
    });
    fixture.detectChanges();
    expect(document.querySelector('ae-modal')!.textContent).toMatch(
      /1\sresponsable recevra ce message/,
    );
    button('Envoyer le message').click();
    const sent = http.expectOne('/api/absences/notices');
    expect(sent.request.body).toEqual({ absences, recipients: ['anna'] });
    sent.flush({ success: true, data: null });
    fixture.detectChanges();
    answer(board());
  });

  it('shows what was announced, and what families explained on other days', () => {
    open(
      board({
        announced: [
          {
            pupil: absenceOf('one', 'Léa', '2de B').pupil,
            hours: [{ startMinute: 0, endMinute: 1440 }],
          },
          {
            pupil: absenceOf('two', 'Paul', '2de B').pupil,
            hours: [{ startMinute: 0, endMinute: 1440 }],
          },
        ],
        absences: [absenceOf('two', 'Paul', '2de B')],
      }),
    );
    http.expectOne('/api/absences/to-handle').flush({
      success: true,
      data: {
        total: 7,
        absences: [{ ...absenceOf('old', 'Zoé', '1re A'), date: '2026-12-01' }],
      },
    });
    fixture.detectChanges();
    expect(text()).toContain('1 absence annoncée');
    expect(text()).toContain('Annoncée : toute la journée');
    expect(text()).toContain('7 justificatifs à traiter');
    expect(text()).toContain('Martin Zoé, 1re A');
    expect(text()).toContain('Et 6 autres');
  });
});
