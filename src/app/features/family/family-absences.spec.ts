import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { Abilities } from '@core/abilities';
import { PageLayout } from '@shared/page-layout';

import { FamilyAbsences } from './family-absences';
import { Child, FamilyAbsence, FamilyBoard } from './family-texts';

const URL = '/api/family/attendance';
const REASONS = '/api/family/absence-reasons';

const absenceOf = (
  id: string,
  state: FamilyAbsence['state'],
  values: Partial<FamilyAbsence> = {},
): FamilyAbsence => ({
  id,
  date: '2027-03-04',
  startMinute: 605,
  endMinute: 715,
  isOver: true,
  state,
  reason: null,
  message: null,
  missed: [],
  ...values,
});

const childOf = (values: Partial<Child> = {}): Child => ({
  pupil: {
    id: 'emile',
    firstName: 'Émile',
    lastName: 'Colin',
    className: '1re A',
  },
  canJustify: true,
  leave: { regime: null, permission: null },
  absences: [],
  lates: [],
  announced: [],
  statements: [],
  ...values,
});

const boardOf = (...children: Child[]): FamilyBoard => ({
  from: '2026-09-01',
  to: '2027-07-04',
  readAt: '2027-03-04T12:00:00Z',
  children,
});

describe('Absences for the families', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;
  let page: HTMLElement;

  const open = async (
    board: FamilyBoard,
    address = '/mes-absences',
    isParent = true,
  ) => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: Abilities,
          useValue: { hasChildren: () => isParent },
        },
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(
          [{ path: 'mes-absences', component: FamilyAbsences }],
          withComponentInputBinding(),
        ),
      ],
    });
    TestBed.overrideComponent(PageLayout, {
      set: { imports: [], template: '<ng-content />' },
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create(address);
    page = harness.routeNativeElement!;
    await answer(board);
  };
  const settle = () => harness.fixture.whenStable();
  const answer = async (board: FamilyBoard) => {
    http.expectOne(URL).flush({ success: true, data: board });
    await settle();
  };
  const text = () => page.textContent!.replace(/\s+/g, ' ');
  const button = (name: string) =>
    [...page.querySelectorAll('button')].find((one) =>
      one.textContent!.includes(name),
    );
  const press = async (name: string) => {
    button(name)!.click();
    await settle();
  };

  afterEach(() => http.verify());

  it('asks for one answer, and sends the message then its document', async () => {
    await open(boardOf(childOf({ absences: [absenceOf('one', 'none')] })));
    await press('Justifier cette absence');
    http.expectOne(REASONS).flush({
      success: true,
      data: { reasons: [{ id: 'ill', name: 'Maladie' }] },
    });
    await settle();
    expect(button('Choisissez un motif')!.disabled).toBeTrue();
    page.querySelector<HTMLInputElement>('ae-choice-list input')!.click();
    await settle();
    await press('Continuer');
    await press('Continuer');
    const picker = page.querySelector<HTMLInputElement>('input[type=file]')!;
    const files = new DataTransfer();
    files.items.add(
      new File(['%PDF-'], 'mot.pdf', { type: 'application/pdf' }),
    );
    picker.files = files.files;
    picker.dispatchEvent(new Event('change'));
    await settle();
    await press('Envoyer à l’établissement');
    const sent = http.expectOne('/api/family/pupils/emile/statements');
    expect(sent.request.body).toEqual({
      startsOn: '2027-03-04',
      startMinute: 605,
      endsOn: '2027-03-04',
      endMinute: 715,
      reasonId: 'ill',
      text: null,
    });
    sent.flush({ success: true, data: { id: 'said' } });
    http
      .expectOne('/api/family/statements/said/file')
      .error(new ProgressEvent('error'));
    await settle();
    expect(text()).toContain('Votre message est reçu, mais pas le document');
    await press('Réessayer');
    http.expectNone('/api/family/pupils/emile/statements');
    http
      .expectOne('/api/family/statements/said/file')
      .flush({ success: true, data: null });
    await settle();
    await answer(
      boardOf(childOf({ absences: [absenceOf('one', 'justified')] })),
    );
    expect(text()).toContain('Envoyée');
  });

  it('shows the question of the school, and where to answer', async () => {
    const message = 'Un justificatif de transport ?';
    await open(
      boardOf(childOf({ absences: [absenceOf('one', 'asked', { message })] })),
    );
    expect(text()).toContain('L’établissement demande une précision');
    expect(text()).toContain(message);
    expect(button('Répondre')).toBeDefined();
  });

  it('only shows where it stands to somebody who follows, and to the pupil', async () => {
    const child = childOf({
      canJustify: false,
      absences: [absenceOf('one', 'none')],
    });
    await open(boardOf(child));
    expect(text()).toContain('Vous suivez, sans pouvoir répondre');
    expect(button('Justifier')).toBeUndefined();
    expect(button('Annoncer')).toBeUndefined();
    TestBed.resetTestingModule();
    await open(boardOf(child), '/mes-absences', false);
    expect(text()).toContain('Mes absences');
    expect(text()).toContain('Vos responsables répondent à l’établissement.');
    expect(text()).not.toContain('Vous suivez, sans pouvoir répondre');
  });

  it('announces an absence for the child that is chosen', async () => {
    await open(boardOf(childOf()), '/mes-absences?annoncer=true');
    http.expectOne(REASONS).flush({
      success: true,
      data: { reasons: [{ id: 'ill', name: 'Maladie' }] },
    });
    await settle();
    expect(button('Prévenir l’établissement')!.disabled).toBeTrue();
    const day = page.querySelector<HTMLInputElement>('input[type=date]')!;
    day.value = '2027-05-03';
    day.dispatchEvent(new Event('input'));
    const why = page.querySelector('select')!;
    why.value = 'ill';
    why.dispatchEvent(new Event('change'));
    await settle();
    await press('Prévenir l’établissement');
    const sent = http.expectOne('/api/family/pupils/emile/statements');
    expect(sent.request.body).toEqual({
      startsOn: '2027-05-03',
      startMinute: 0,
      endsOn: '2027-05-03',
      endMinute: 1440,
      reasonId: 'ill',
      text: null,
    });
    sent.flush({ success: true, data: { id: 'said' } });
    await settle();
    await answer(boardOf(childOf()));
  });

  it('withdraws an announcement that the person has written', async () => {
    const period = {
      startsOn: '2027-05-03',
      startMinute: 0,
      endsOn: '2027-05-03',
      endMinute: 1440,
    };
    const own = {
      ...period,
      id: 'said',
      reasonId: null,
      reason: null,
      text: 'Voyage',
      hasFile: false,
      sentAt: '2027-03-04T10:00:00Z',
      canWithdraw: true,
    };
    await open(boardOf(childOf({ announced: [period], statements: [own] })));
    await press('Retirer');
    document
      .querySelector<HTMLButtonElement>('[aeFooter] button:last-child')!
      .click();
    http
      .expectOne('/api/family/statements/said')
      .flush({ success: true, data: null });
    await settle();
    await answer(boardOf(childOf()));
    expect(text()).toContain('Aucune absence, aucun retard cette année.');
  });
});
