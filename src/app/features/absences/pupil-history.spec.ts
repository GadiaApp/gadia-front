import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { PageLayout } from '@shared/page-layout';

import { PupilHistory } from './pupil-history';

const URL = '/api/pupils/chloe/attendance';
const FOLLOW = '/api/attendance/thresholds/2027-03';
const HANDLED = {
  by: { id: 'cpe', firstName: 'Louise', lastName: 'Boyer' },
  at: '2027-03-09T10:00:00Z',
};
const PE = { id: 'pe', name: 'EPS' };
const EXEMPTION = {
  id: 'knee',
  subject: PE,
  startsOn: '2027-03-01',
  endsOn: '2027-03-26',
  mustAttend: true,
};

const history = (handled: object | null, exemptions: object[] = []) => ({
  pupil: {
    id: 'chloe',
    firstName: 'Chloé',
    lastName: 'Haddad',
    className: '2de B',
  },
  from: '2026-09-01',
  to: '2027-03-09',
  absences: [],
  statements: [],
  lates: [],
  halfDays: [],
  months: [
    {
      month: '2027-03',
      missed: { whole: 4, part: 0 },
      unexcused: { whole: 4, part: 0 },
      toCheck: 0,
      reached: 1,
      handled,
    },
  ],
  exemptions,
  letters: [],
  leave: { regime: null, permission: null },
  subjects: [PE, { id: 'maths', name: 'Mathématiques' }],
});

describe('Year of a pupil', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<PupilHistory>;

  beforeEach(() => {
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

  afterEach(() => fixture.destroy());

  const page = () => fixture.nativeElement as HTMLElement;
  const text = () => (page().textContent ?? '').replace(/\s+/g, ' ');
  const press = (name: string) => {
    [...document.querySelectorAll<HTMLElement>('button')]
      .find((one) => one.textContent?.includes(name))!
      .click();
    fixture.detectChanges();
  };
  const answer = (content: object) => {
    http.expectOne(URL).flush({ success: true, data: content });
    http
      .expectOne('/api/absence-reasons')
      .flush({ success: true, data: { reasons: [] } });
    fixture.detectChanges();
  };
  const open = (content: object) => {
    fixture = TestBed.createComponent(PupilHistory);
    fixture.componentRef.setInput('id', 'chloe');
    fixture.detectChanges();
    answer(content);
  };

  it('leads back to the day', () => {
    open(history(null));
    const link = page().querySelector<HTMLAnchorElement>('ae-breadcrumbs a');
    expect(link?.getAttribute('href')).toBe('/absences');
  });

  it('asks to follow a threshold, then says who did it', () => {
    open(history(null));
    expect(text()).toMatch(
      /À suivre : 4 demi-journées sans motif valable en mars/,
    );
    press('Noter comme suivi');
    const sent = http.expectOne(FOLLOW);
    expect(sent.request.body).toEqual({
      pupilId: 'chloe',
      threshold: 1,
      isHandled: true,
    });
    sent.flush({ success: true, data: null });
    answer(history(HANDLED));
    expect(text()).not.toContain('À suivre');
    expect(text()).toContain('suivi par Louise Boyer');
  });

  it('adds an exemption, and never asks why', () => {
    open(history(null));
    press('Ajouter une dispense');
    const type = (selector: string, value: string, event: string) => {
      const field = document.querySelector<HTMLInputElement>(
        `#exemption ${selector}`,
      )!;
      field.value = value;
      field.dispatchEvent(new Event(event));
      fixture.detectChanges();
    };
    expect(document.querySelector('#exemption textarea')).toBeNull();
    type('select', 'pe', 'change');
    const [from, until] = document.querySelectorAll('#exemption [type=date]');
    from.id = 'from';
    until.id = 'until';
    type('#from', '2027-03-01', 'input');
    type('#until', '2027-03-26', 'input');
    press('Enregistrer');
    const sent = http.expectOne('/api/exemptions');
    expect(sent.request.body).toEqual({
      pupilId: 'chloe',
      subjectId: 'pe',
      mustAttend: false,
      startsOn: '2027-03-01',
      endsOn: '2027-03-26',
    });
    sent.flush({ success: true, data: { id: 'knee' } });
    answer(history(null, [EXEMPTION]));
    expect(text()).toContain('EPS');
    expect(text()).toContain('Vient quand même en cours');
  });
});
