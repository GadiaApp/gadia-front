import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { LeaveDrawer } from './leave-drawer';

const CHLOE = { id: 'chloe', firstName: 'Chloé', lastName: 'Haddad' };
const OSCAR = { id: 'oscar', firstName: 'Oscar', lastName: 'Haddad' };

describe('Regime and permission to go out', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<LeaveDrawer>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => fixture.destroy());

  const open = (pupils: object[], rule?: object) => {
    fixture = TestBed.createComponent(LeaveDrawer);
    fixture.componentRef.setInput('pupils', pupils);
    fixture.componentRef.setInput('rule', rule);
    fixture.detectChanges();
  };
  const labelled = <Kind extends HTMLElement>(kind: string, name: string) =>
    [...document.querySelectorAll<Kind>(kind)].find((one) =>
      one.textContent?.includes(name),
    )!;
  const save = () => {
    labelled('button', 'Enregistrer').click();
    fixture.detectChanges();
  };

  it('only changes for several pupils what was chosen', () => {
    open([CHLOE, OSCAR]);
    expect(
      labelled<HTMLButtonElement>('button', 'Enregistrer').disabled,
    ).toBeTrue();
    labelled('label', 'Externe').click();
    fixture.detectChanges();
    save();
    expect(http.expectOne('/api/leave-rules').request.body).toEqual({
      pupilIds: ['chloe', 'oscar'],
      regime: 'external',
    });
  });

  it('begins with what is written for one pupil', () => {
    open([CHLOE], { regime: 'half_board', permission: 'never' });
    labelled('label', 'Sortie dans les trous habituels').click();
    fixture.detectChanges();
    save();
    expect(http.expectOne('/api/leave-rules').request.body).toEqual({
      pupilIds: ['chloe'],
      regime: 'half_board',
      permission: 'usual',
    });
  });
});
