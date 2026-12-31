import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PageLayout } from '@shared/page-layout';

import { Gate } from './gate';

const URL = '/api/gate?name=mar';
const LEA = {
  id: 'lea',
  firstName: 'Léa',
  lastName: 'Martin',
  className: '2de B',
};

describe('Gate', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<Gate>;

  beforeEach(() => {
    jasmine.clock().install();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    TestBed.overrideComponent(PageLayout, {
      set: { template: '<ng-content />', imports: [] },
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Gate);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    jasmine.clock().uninstall();
  });

  const text = () =>
    ((fixture.nativeElement as HTMLElement).textContent ?? '').replace(
      /\s+/g,
      ' ',
    );
  const type = (name: string) => {
    const field = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLInputElement>('input')!;
    field.value = name;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    jasmine.clock().tick(300);
  };
  const answer = (outcome: string) => {
    http.expectOne(URL).flush({
      success: true,
      data: {
        day: '2027-03-08',
        minute: 545,
        hasMore: false,
        pupils: [{ pupil: LEA, answer: outcome }],
      },
    });
    fixture.detectChanges();
  };

  it('waits for two letters', () => {
    type('m');
    http.expectNone(() => true);
    expect(text()).not.toContain('Aucun élève');
  });

  it('tells who can go out, and looks again later', () => {
    type('mar');
    answer('stay');
    expect(text()).toContain('Doit rester');
    jasmine.clock().tick(30_000);
    answer('leave');
    expect(text()).toContain('Peut sortir');
  });

  it('never leaves an old answer when the server fails', () => {
    type('mar');
    answer('leave');
    jasmine.clock().tick(30_000);
    http.expectOne(URL).flush(null, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(text()).not.toContain('Peut sortir');
  });
});
