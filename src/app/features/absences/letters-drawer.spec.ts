import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { LettersDrawer, LetterTopic } from './letters-drawer';

const CHLOE = {
  id: 'chloe',
  firstName: 'Chloé',
  lastName: 'Haddad',
  className: '2de B',
};
const ANNA = { id: 'anna', name: 'Anna Haddad' };
const TOPIC = {
  pupils: [CHLOE],
  absences: [{ id: 'monday', handling: { version: 3 } }],
} as unknown as LetterTopic;
const template = (kind: string) => ({ id: kind, kind, name: `Texte ${kind}` });

describe('Letters to the families', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<LettersDrawer>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => fixture.destroy());

  const text = () => (document.body.textContent ?? '').replace(/\s+/g, ' ');
  const button = (name: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('button')].find((one) =>
      one.textContent?.includes(name),
    )!;
  const answer = (url: string, data: object) => {
    const sent = http.expectOne(url);
    sent.flush({ success: true, data });
    fixture.detectChanges();
    return sent.request.body as object;
  };
  const show = (missingAddress: string | null = null) =>
    answer('/api/letters/preview', {
      letters: [
        {
          pupil: CHLOE,
          recipients: [ANNA],
          missingAddress,
          subject: 'Absence de Chloé',
          blocks: [{ text: 'Bonjour,' }, { items: ['lundi 8 mars'] }],
        },
      ],
      withoutRecipient: [],
    });
  const open = (topic = TOPIC) => {
    fixture = TestBed.createComponent(LettersDrawer);
    fixture.componentRef.setInput('topic', topic);
    fixture.detectChanges();
    answer('/api/letter-templates', {
      letterhead: null,
      templates: ['summons', 'threshold', 'absences'].map(template),
      variables: {},
    });
  };

  it('shows the letter first, then makes it for those who were read', () => {
    open();
    expect(show()).toEqual({
      templateId: 'absences',
      absences: [{ id: 'monday', version: 3 }],
    });
    expect(text()).not.toContain('Texte threshold');
    expect(text()).toContain('Pour Chloé Haddad');
    expect(text()).toContain('lundi 8 mars');
    button('Faire le courrier').click();
    expect(answer('/api/letters', { batchId: 'batch' })).toEqual({
      templateId: 'absences',
      absences: [{ id: 'monday', version: 3 }],
      recipients: ['anna'],
    });
    const link = document.querySelector('a[download]');
    expect(link?.getAttribute('href')).toBe('/api/letter-batches/batch/file');
  });

  it('says that an address has to be written by hand', () => {
    open();
    show('hidden');
    expect(text()).toContain('adresse confidentielle, à écrire à la main');
  });

  it('waits for the day, the hour and the place of a meeting', () => {
    open({ ...TOPIC, absences: [] });
    http.expectNone('/api/letters/preview');
    expect(button('Voir l’aperçu').disabled).toBeTrue();
    const type = (selector: string, value: string) => {
      const field = document.querySelector<HTMLInputElement>(selector)!;
      field.value = value;
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    type('input[type=date]', '2027-03-15');
    type('input[type=time]', '16:30');
    type('input[maxlength="150"]', 'bureau 12');
    button('Voir l’aperçu').click();
    expect(show()).toEqual({
      templateId: 'summons',
      pupilIds: ['chloe'],
      meeting: { day: '2027-03-15', minute: 990, place: 'bureau 12' },
    });
  });
});
