import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideRouter } from '@angular/router';

import { today } from '@shared/dates';

import { AnnounceDrawer } from './announce-drawer';

const LEA = {
  id: 'lea',
  firstName: 'Léa',
  lastName: 'Roy',
  className: '2de B',
};

describe('An absence told by telephone', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AnnounceDrawer>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AnnounceDrawer);
    fixture.componentRef.setInput('pupil', LEA);
    fixture.detectChanges();
    http.expectOne('/api/absence-reasons').flush({
      success: true,
      data: {
        reasons: [
          { id: 'ill', name: 'Maladie', isWithdrawn: false },
          { id: 'old', name: 'Ancien motif', isWithdrawn: true },
        ],
      },
    });
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  const labelled = <Kind extends HTMLElement>(kind: string, name: string) =>
    [...document.querySelectorAll<Kind>(kind)].find((one) =>
      one.textContent?.includes(name),
    )!;
  const save = () => labelled<HTMLButtonElement>('button', 'Enregistrer');

  it('is a whole day at first, and needs no reason', () => {
    save().click();
    const { body } = http.expectOne('/api/pupils/lea/statements').request;
    expect(body).toEqual({
      startsOn: today(),
      startMinute: 0,
      endsOn: today(),
      endMinute: 1440,
      reasonId: null,
      text: null,
    });
  });

  it('becomes a late arrival, with an hour', () => {
    labelled('label', 'Arrive en retard').click();
    fixture.detectChanges();
    expect(save().disabled).toBeTrue();
    const field = document.querySelector<HTMLInputElement>('input[type=time]')!;
    field.value = '09:30';
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    save().click();
    const { body } = http.expectOne('/api/pupils/lea/statements').request;
    expect(body.startMinute).toBe(0);
    expect(body.endMinute).toBe(570);
  });

  it('only offers the reasons that are still used', () => {
    expect(labelled('option', 'Maladie')).toBeDefined();
    expect(labelled('option', 'Ancien motif')).toBeUndefined();
  });
});
