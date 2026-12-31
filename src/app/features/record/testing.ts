import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Abilities, Action } from '@core/abilities';
import { PageLayout } from '@shared/page-layout';

import { Entry, Measure } from './record-texts';

const PERSON = { id: 'cpe', firstName: 'Louise', lastName: 'Boyer' };

export const NINA = {
  id: 'nina',
  firstName: 'Nina',
  lastName: 'Roussel',
  className: '2de B',
};

export const measureOf = (values: Partial<Measure> = {}): Measure => ({
  id: 'work',
  version: 3,
  type: 'work',
  state: 'given',
  pupil: NINA,
  author: PERSON,
  writtenBy: PERSON,
  supervisor: null,
  room: null,
  reason: 'Bavardages',
  task: 'Exercice 4',
  givenOn: '2027-03-04',
  startsOn: null,
  endsOn: null,
  startMinute: null,
  endMinute: null,
  hours: null,
  suspendedUntil: null,
  liftedOn: null,
  decidedBy: null,
  shownFrom: '2027-03-04T17:00:00Z',
  isShown: true,
  signatures: [],
  erasedOn: '2027-08-31',
  heardOn: null,
  incidentId: null,
  ...values,
});

export const entryOf = (values: Partial<Entry> = {}): Entry => ({
  id: 'word',
  version: 1,
  kind: 'remark',
  text: 'Matériel oublié',
  pupil: NINA,
  author: PERSON,
  needsSignature: true,
  writtenOn: '2027-03-04',
  shownFrom: '2027-03-04T17:00:00Z',
  isShown: true,
  signatures: [],
  ...values,
});

/**
 * One part of the pages of the pupil record, with a false API and the rights that a test gives
 */
export class RecordTest<Part> {
  readonly http: HttpTestingController;
  readonly fixture: ComponentFixture<Part>;

  constructor(
    part: Type<Part>,
    { inputs = {}, actions = [], hasChildren = false }: Given = {},
  ) {
    const can = (action: Action) => actions.includes(action);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: Abilities,
          useValue: { can, hasChildren: () => hasChildren },
        },
      ],
    });
    TestBed.overrideComponent(PageLayout, {
      set: { template: '<ng-content />', imports: [] },
    });
    this.http = TestBed.inject(HttpTestingController);
    this.fixture = TestBed.createComponent(part);
    for (const [name, value] of Object.entries(inputs))
      this.fixture.componentRef.setInput(name, value);
    this.fixture.detectChanges();
  }

  answer(url: string, data: unknown) {
    this.http.expectOne(url).flush({ success: true, data });
    this.fixture.detectChanges();
  }

  text() {
    return (document.body.textContent ?? '').replace(/\s+/g, ' ');
  }

  has(kind: string, name: string) {
    return !!this.find(kind, name);
  }

  private find(kind: string, name: string) {
    return [...document.querySelectorAll<HTMLElement>(kind)].find(
      (one) =>
        (one.getAttribute('aria-label') ?? one.textContent)?.trim() === name,
    );
  }

  click(name: string) {
    const found = this.find('button', name);
    if (!found) throw new Error(`No button is named ${name}`);
    found.click();
    this.fixture.detectChanges();
  }

  type(label: string, value: string) {
    const field = [...document.querySelectorAll('label')].find((one) =>
      one.textContent?.trim().startsWith(label),
    )?.control as HTMLInputElement | undefined;
    if (!field) throw new Error(`No field is named ${label}`);
    field.value = value;
    const event = field.tagName === 'SELECT' ? 'change' : 'input';
    field.dispatchEvent(new Event(event, { bubbles: true }));
    this.fixture.detectChanges();
  }

  /** The body of the change that was sent, which then succeeds */
  sent(url: string) {
    const request = this.http.expectOne(url);
    const { method, body } = request.request;
    request.flush({ success: true, data: { id: 'new' } });
    this.fixture.detectChanges();
    return { method, body };
  }
}

interface Given {
  inputs?: Record<string, unknown>;
  actions?: Action[];
  hasChildren?: boolean;
}
