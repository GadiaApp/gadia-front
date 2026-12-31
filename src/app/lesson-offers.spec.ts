import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { DisplayContent } from '@features/display/display-client';
import { coversOf } from '@features/display/display-texts';
import { DayLesson, describeOffer } from '@features/today/day-texts';
import { OfferForm } from '@features/today/offer-form';

import { PAUL, TestApp } from './testing';

const OWN = '/api/substitution-offers';
const SETTING = '/api/settings/substitution-offers';
const OFFER = {
  id: 'o1',
  isTaken: false,
  lesson: {
    date: '2027-03-09',
    startMinute: 780,
    endMinute: 835,
    subject: 'Anglais',
    groups: ['2de A'],
    rooms: ['B207'],
  },
};
const NAME = 'Mardi 9 mars, 13\u00a0h à 13\u00a0h\u00a055, 2de A';
const person = (id: string, lastName: string, hasDeclined = false) => ({
  id,
  firstName: 'Zoé',
  lastName,
  hasDeclined,
});

describe('Lessons offered to several teachers', () => {
  let app: TestApp;
  const open = async (url: string, actions: string[]) => {
    await app.answer('/api/auth/session', { ...PAUL, actions });
    await TestBed.inject(Router).navigateByUrl(url);
    await app.settle();
  };
  const accept = async (url: string, method: string) => {
    const sent = app.http.expectOne(
      (one) => one.url === url && one.method === method,
    );
    sent.flush({ success: true, data: null });
    await app.settle();
    return sent.request.body as unknown;
  };

  beforeEach(() => {
    app = new TestApp();
    app.offers = null;
  });
  afterEach(() => {
    app.http.match(() => true);
    app.element.remove();
    localStorage.clear();
  });

  describe('on the home page', () => {
    it('are taken, then read again', async () => {
      await open('/', ['lesson.take']);
      await app.answer(OWN, { offers: [OFFER] });
      expect(app.text()).toContain(NAME.replace(/\u00a0/g, ' '));
      expect(app.text()).toContain('Anglais, B207');
      await app.click(`Je le prends : ${NAME}`);
      await accept(`${OWN}/o1/take`, 'POST');
      await app.answer(OWN, { offers: [] });
      expect(app.text()).toContain('Le cours est à vous.');
      expect(app.text()).not.toContain('Remplacements à prendre');
    });

    it('say when a colleague was faster', async () => {
      await open('/', ['lesson.take']);
      await app.answer(OWN, { offers: [OFFER] });
      await app.click(`Je le prends : ${NAME}`);
      await app.refuse(`${OWN}/o1/take`, 409, 'E_OFFER_TAKEN');
      await app.answer(OWN, { offers: [{ ...OFFER, isTaken: true }] });
      expect(app.text()).toContain('Un collègue vient de prendre ce cours.');
      expect(app.text()).toContain('Un collègue l’a pris.');
      expect(() => app.button(`Je le prends : ${NAME}`)).toThrow();
    });

    it('are refused without any reason', async () => {
      await open('/', ['lesson.take']);
      await app.answer(OWN, { offers: [OFFER] });
      await app.click(`Je ne peux pas : ${NAME}`);
      expect(await accept(`${OWN}/o1/decline`, 'POST')).toBeNull();
    });

    it('are not asked for by those who cannot take any', async () => {
      await open('/', []);
      app.http.expectNone(OWN);
    });
  });

  describe('in the settings', () => {
    const toggle = () =>
      app.element
        .querySelector<HTMLElement>('gadia-offers-form input')!
        .click();
    const isOn = () =>
      app.element.querySelector<HTMLInputElement>('gadia-offers-form input')!
        .checked;

    it('are turned on', async () => {
      await open('/reglages', ['school.update']);
      await app.answer(SETTING, { isOn: false });
      toggle();
      await app.settle();
      expect(await accept(SETTING, 'PUT')).toEqual({ isOn: true });
      expect(isOn()).toBeTrue();
    });

    it('stay as they were when the change is refused', async () => {
      await open('/reglages', ['school.update']);
      await app.answer(SETTING, { isOn: false });
      toggle();
      await app.settle();
      await app.refuse(SETTING, 409, 'E_OTHER');
      expect(isOn()).toBeFalse();
    });
  });

  it('are sent to those who are chosen in several lists', async () => {
    const fixture = TestBed.createComponent(OfferForm);
    const lesson = {
      id: 'l1',
      version: 4,
      teachers: [{ id: 't1' }, { id: 't2' }],
      absentTeacherIds: ['t2'],
    } as unknown as DayLesson;
    fixture.componentRef.setInput('lesson', lesson);
    fixture.componentRef.setInput('groups', [
      { label: 'Classe', options: [{ value: 'a', label: 'A' }] },
      {
        label: 'Autres',
        options: [
          { value: 'b', label: 'B' },
          { value: 'c', label: 'C' },
        ],
      },
    ]);
    fixture.autoDetectChanges();
    const boxes = [...fixture.nativeElement.querySelectorAll('input')];
    for (const index of [0, 1, 2, 1]) {
      boxes[index].click();
      await fixture.whenRenderingDone();
    }
    const form = fixture.componentInstance;
    expect(form.action()).toBe('Proposer à 2 professeurs');
    form.send();
    const { request } = app.http.expectOne('/api/occurrences/l1/offer');
    expect(request.body).toEqual({
      version: 4,
      isUrgent: true,
      absentId: 't2',
      teacherIds: ['a', 'c'],
    });
  });

  it('are told in a few words to those who follow the day', () => {
    const offer = { id: 'o', lessonId: 'l', isLate: false };
    const [leroy, roy] = [person('1', 'Leroy'), person('2', 'Roy', true)];
    expect(describeOffer(undefined)).toBe('');
    expect(describeOffer({ ...offer, teachers: [leroy, roy] })).toBe(
      'Proposé à Zoé Leroy. 1 refus',
    );
    expect(
      describeOffer({ ...offer, isLate: true, teachers: [leroy] }),
    ).toContain('décidez maintenant');
    expect(describeOffer({ ...offer, teachers: [roy] })).toBe(
      'Proposé, mais personne ne peut le prendre',
    );
  });

  it('name the day on a display only when it is another one', () => {
    const one = {
      id: '1',
      day: '2027-03-09',
      startMinute: 780,
      endMinute: 835,
      subject: 'Anglais',
      groups: ['2de A'],
      rooms: ['B207'],
    };
    const panel = {
      id: 'p',
      kind: 'open_substitutions',
      lessons: [one, { ...one, id: '2', day: '2027-03-10', rooms: [] }],
    } as Extract<
      DisplayContent['pages'][number]['panels'][number],
      { kind: 'open_substitutions' }
    >;
    const [first, second] = coversOf(panel, '2027-03-09');
    expect(first).toEqual(
      jasmine.objectContaining({
        time: '13\u00a0h',
        classroom: '2de A',
        room: 'B207',
      }),
    );
    expect(second.time).toContain('10 mars');
    expect(second.room).toBeUndefined();
  });
});
