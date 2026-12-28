import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { UnsavedWork } from '@core/unsaved-work';
import { PageLayout } from '@shared/page-layout';

import { StudyCallPage } from './study-call';

const URL = '/api/study/2027-03-08/540/595/study';

const named = (id: string, firstName: string) => ({
  id,
  firstName,
  lastName: 'Haddad',
  className: '2de B',
});
const listed = (pupil: object, values: object = {}) => ({
  pupil,
  isPresent: null,
  isExpected: true,
  isAnnounced: false,
  isElsewhere: false,
  isAway: false,
  isRelative: false,
  ...values,
});
const CHLOE = named('chloe', 'Chloé');
const OSCAR = named('oscar', 'Oscar');

describe('Call of a study period', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<StudyCallPage>;

  beforeEach(() => {
    jasmine.clock().install();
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
  });

  const page = () => fixture.nativeElement as HTMLElement;
  const text = () => (page().textContent ?? '').replace(/\s+/g, ' ');
  const button = (name: string) =>
    [...page().querySelectorAll<HTMLButtonElement>('button')].find((one) =>
      one.textContent?.includes(name),
    )!;
  const press = (name: string) => {
    button(name).click();
    fixture.detectChanges();
  };
  const show = (...pupils: object[]) => {
    http.expectOne(URL).flush({
      success: true,
      data: {
        day: '2027-03-08',
        startMinute: 540,
        endMinute: 595,
        place: 'study',
        version: 0,
        canWrite: true,
        pupils,
      },
    });
    fixture.detectChanges();
  };
  const open = (...pupils: object[]) => {
    fixture = TestBed.createComponent(StudyCallPage);
    const address = { day: '2027-03-08', start: '540', end: '595' };
    for (const [name, value] of Object.entries({ ...address, where: 'salle' }))
      fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    show(...pupils);
  };
  const search = (name: string) => {
    const field = page().querySelector<HTMLInputElement>(
      'ae-search-field input',
    )!;
    field.value = name;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    jasmine.clock().tick(300);
    http.expectOne(`/api/gate?name=${name}`).flush({
      success: true,
      data: {
        day: '2027-03-08',
        minute: 545,
        hasMore: false,
        pupils: [{ pupil: OSCAR, answer: 'stay' }],
      },
    });
    fixture.detectChanges();
  };

  it('sends the whole list, with the ones added by their names', () => {
    const router = spyOn(TestBed.inject(Router), 'navigate');
    open(listed(CHLOE));
    expect(text()).toContain('1 présent, 0 absent');
    [...page().querySelectorAll<HTMLInputElement>('input[type=radio]')]
      .at(1)!
      .click();
    fixture.detectChanges();
    search('osc');
    press('Ajouter');
    expect(text()).toContain('1 présent, 1 absent');
    expect(text()).toContain('Pas attendu ici');
    expect(TestBed.inject(UnsavedWork).exists()).toBeTrue();
    press('Terminer l’appel');
    const sent = http.expectOne(URL);
    expect(sent.request.body).toEqual({
      version: 0,
      present: ['oscar'],
      absent: ['chloe'],
    });
    sent.flush({ success: true, data: null });
    expect(TestBed.inject(UnsavedWork).exists()).toBeFalse();
    expect(router).toHaveBeenCalled();
  });

  it('forgets somebody added by mistake', () => {
    open();
    search('osc');
    press('Ajouter');
    press('Retirer');
    expect(text()).toContain('Personne n’est attendu');
    expect(text()).toContain('0 présent, 0 absent');
  });

  it('offers to read the list again when a colleague has changed it', () => {
    open(listed(CHLOE));
    press('Terminer l’appel');
    http
      .expectOne(URL)
      .flush(
        { success: false, error: { code: 'E_CHANGED_MEANWHILE' } },
        { status: 409, statusText: 'Conflict' },
      );
    fixture.detectChanges();
    press('Relire la liste');
    show(listed(CHLOE, { isPresent: false }));
    expect(text()).toContain('0 présent, 1 absent');
  });
});
