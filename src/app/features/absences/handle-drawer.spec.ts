import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { today } from '@shared/dates';

import { HandleDrawer } from './handle-drawer';

const absence = (id: string, values: object = {}) => ({
  id,
  date: today(),
  startMinute: 1,
  endMinute: 60,
  isOver: false,
  isJustified: false,
  handling: {
    version: 3,
    reasonId: null,
    familyState: 'none',
    schoolState: 'open',
    familyMessage: null,
    comment: null,
    isToReview: false,
    warnedAt: null,
    handledAt: null,
  },
  pupil: { id: 'lea', firstName: 'Léa', lastName: 'Roy', className: '2de B' },
  ...values,
});

describe('The end of an absence in the drawer', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<HandleDrawer>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => fixture.destroy());

  const open = (absences: object[]) => {
    fixture = TestBed.createComponent(HandleDrawer);
    fixture.componentRef.setInput('absences', absences);
    fixture.detectChanges();
  };
  const labelled = <Kind extends HTMLElement>(kind: string, name: string) =>
    [...document.querySelectorAll<Kind>(kind)].find((one) =>
      one.textContent?.includes(name),
    );
  const choose = (name: string) => {
    labelled('label', name)!.click();
    fixture.detectChanges();
  };
  const type = (time: string) => {
    const field = document.querySelector<HTMLInputElement>('input[type=time]')!;
    field.value = time;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const save = () => {
    labelled('button', 'Enregistrer')!.click();
    fixture.detectChanges();
  };

  it('sends that the pupil is away for the whole day', () => {
    open([absence('one')]);
    choose('Absent toute la journée');
    save();
    const { body } = http.expectOne('/api/absences/decisions').request;
    expect(body.absences).toEqual([{ id: 'one', version: 3 }]);
    expect(body.until).toBe(1440);
  });

  it('sends the hour when the pupil arrived on a past day', () => {
    open([absence('one', { date: '2026-01-05', startMinute: 480 })]);
    expect(labelled('label', 'Arrivera plus tard')).toBeUndefined();
    choose('Déjà arrivé dans l’établissement');
    type('08:12');
    save();
    const { body } = http.expectOne('/api/absences/decisions').request;
    expect(body.until).toBe(492);
  });

  it('sends nothing while the hour does not fit', () => {
    open([absence('one', { date: '2026-01-05', startMinute: 480 })]);
    choose('Déjà arrivé dans l’établissement');
    save();
    expect(document.body.textContent).toContain('Indiquez l’heure.');
    type('07:30');
    expect(document.body.textContent).toContain('vient avant l’absence');
    http.expectNone('/api/absences/decisions');
  });

  it('is not asked for several absences', () => {
    open([absence('one'), absence('two')]);
    expect(labelled('label', 'Absent toute la journée')).toBeUndefined();
  });
});
