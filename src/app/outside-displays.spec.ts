import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { DisplayContent } from '@features/display/display-client';
import {
  departuresOf,
  sourceOf,
  weatherOf,
  weatherSource,
} from '@features/display/display-texts';

import { PAUL, TestApp } from './testing';

type Panel<Kind> = Extract<
  DisplayContent['pages'][number]['panels'][number],
  { kind: Kind }
>;

const TRANSIT = '/api/settings/transit';
const WEATHER = '/api/settings/weather';
const NETWORK = {
  id: 'n1',
  name: 'Réseau de Bordeaux',
  hasLiveTimes: true,
  state: 'ready',
  validUntil: '2100-07-02',
  readAt: '2027-01-04T05:00:00Z',
  stations: [{ id: 's1', name: 'Quinconces' }],
};

describe('What the displays show of the town', () => {
  let app: TestApp;

  const text = () => app.element.textContent!.replace(/\s+/g, ' ');
  const button = (name: string) =>
    [...app.element.querySelectorAll('button')].find(
      (one) => one.textContent!.replace(/\s+/g, ' ').trim() === name,
    )!;
  async function press(name: string) {
    button(name).click();
    await app.settle();
  }
  async function type(label: string, value: string) {
    const field = [...app.element.querySelectorAll('input')].find(
      (one) =>
        one.ariaLabel === label ||
        one.labels?.[0]?.textContent?.trim() === label,
    )!;
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((done) => setTimeout(done, 350));
    await app.settle();
  }
  async function open(networks: object[], hasKey = true) {
    app = new TestApp();
    app.outside = null;
    await app.answer('/api/auth/session', {
      ...PAUL,
      actions: ['school.update'],
    });
    await TestBed.inject(Router).navigateByUrl('/reglages');
    await app.settle();
    await app.answer(TRANSIT, { networks });
    await app.answer(WEATHER, { hasKey, town: null });
  }

  afterEach(() => {
    app.http.match(() => true);
    app.element.remove();
    localStorage.clear();
  });

  it('follows a network found in the catalogue', async () => {
    await open([]);
    await type('Chercher un réseau', 'bordeaux');
    await app.answer(`${TRANSIT}/catalogue?search=bordeaux`, {
      networks: [
        {
          resourceId: '21',
          name: 'Réseau de Bordeaux',
          detail: 'Bus',
          hasLiveTimes: true,
        },
      ],
    });
    expect(text()).toContain('Bus. Temps réel');
    await press('Suivre Réseau de Bordeaux');
    const { request } = app.http.expectOne(
      ({ method, url }) => method === 'POST' && url === `${TRANSIT}/networks`,
    );
    expect(request.body).toEqual({ resourceId: '21' });
  });

  it('says what is known of each network', async () => {
    await open([
      NETWORK,
      { ...NETWORK, id: 'n2', name: 'Périmé', validUntil: '2020-01-01' },
      {
        ...NETWORK,
        id: 'n3',
        name: 'Muet',
        state: 'failed',
        readAt: null,
        stations: [],
      },
    ]);
    expect(text()).toContain('Horaires connus jusqu’au 2 juillet 2100');
    expect(text()).toContain('Horaires périmés');
    expect(text()).toContain('ne peuvent pas être lus');
    expect(
      app.element.querySelector('[aria-label="Chercher un réseau"]'),
    ).toBeNull();
  });

  it('adds a station to those already chosen', async () => {
    await open([NETWORK]);
    await type('Chercher un arrêt de Réseau de Bordeaux', 'gare');
    await app.answer(`${TRANSIT}/networks/n1/stations?search=gare`, {
      stations: [
        { id: 's2', name: 'Gare', latitude: 44.8, longitude: -0.5 },
        { id: 's1', name: 'Quinconces', latitude: 44.8, longitude: -0.5 },
      ],
    });
    const map = app.element.querySelector<HTMLAnchorElement>(
      'a[href*="openstreetmap"]',
    )!;
    expect(map.href).toContain('mlat=44.8&mlon=-0.5');
    expect(button('Ajouter Quinconces')).toBeUndefined();
    await press('Ajouter Gare');
    const { request } = app.http.expectOne(({ method }) => method === 'PUT');
    expect(request.body).toEqual({ stationIds: ['s1', 's2'] });
  });

  it('says who can turn the weather on when the server has no key', async () => {
    await open([], false);
    expect(text()).toContain('gadia weather');
    expect(text()).not.toContain('Chercher une commune');
  });

  it('chooses the town of the weather', async () => {
    await open([]);
    await type('Chercher une commune', 'marsan');
    await app.answer(`${WEATHER}/towns?search=marsan`, {
      towns: [{ code: '40192', name: 'Mont-de-Marsan', department: '40' }],
    });
    await press('Choisir Mont-de-Marsan');
    const { request } = app.http.expectOne(({ method }) => method === 'PUT');
    expect(request.body).toEqual({ townCode: '40192' });
  });
});

describe('Panels of the town', () => {
  const NOW = Date.parse('2027-01-05T07:00:20Z');
  const departure = (at: string, values: object = {}) => ({
    station: 'Lycée',
    line: '4',
    destination: 'Gare',
    at,
    mode: 'other',
    color: null,
    textColor: null,
    isLive: true,
    notice: null,
    ...values,
  });
  const panel = (departures: object[]) =>
    ({
      id: 'p',
      kind: 'departures',
      isAvailable: true,
      sources: ['Réseau de Bordeaux'],
      departures,
    }) as Panel<'departures'>;

  it('counts the minutes left, and forgets what has gone or is too far', () => {
    const shown = departuresOf(
      panel([
        departure('2027-01-05T06:55:00Z'),
        departure('2027-01-05T07:00:00Z'),
        departure('2027-01-05T07:05:00Z'),
        departure('2027-01-05T09:00:00Z'),
      ]),
      NOW,
      'Europe/Paris',
    );
    expect(shown.map(({ minutes }) => minutes)).toEqual([0, 4]);
    expect(shown[0].destination).toBe('Gare');
  });

  it('draws trams and metros round, with the colours of the network', () => {
    const at = '2027-01-05T07:05:00Z';
    const red = { color: '#e50040', textColor: '#ffffff' };
    const shown = departuresOf(
      panel([
        departure(at, { mode: 'tram', ...red }),
        departure(at, { mode: 'metro' }),
        departure(at),
      ]),
      NOW,
      'Europe/Paris',
    );
    expect(shown.map(({ isRound }) => isRound)).toEqual([true, true, false]);
    expect(shown[0]).toEqual(jasmine.objectContaining(red));
  });

  it('tells a train by its hour, and long before it leaves', () => {
    const at = '2027-01-05T11:47:00Z';
    const shown = departuresOf(
      panel([
        departure(at, { mode: 'train', line: 'L45', color: '#3e844c' }),
        departure(at, { mode: 'train', line: '433E' }),
        departure(at),
      ]),
      NOW,
      'Europe/Paris',
    );
    expect(shown.map(({ time }) => time)).toEqual([
      '12\u00a0h\u00a047',
      '12\u00a0h\u00a047',
    ]);
    expect(shown.map(({ isUnnamed }) => isUnnamed)).toEqual([false, true]);
    expect(shown[0].isRound).toBeFalse();
  });

  it('names the stations when there are several', () => {
    const shown = departuresOf(
      panel([
        departure('2027-01-05T07:05:00Z'),
        departure('2027-01-05T07:06:00Z', { station: 'Mairie' }),
      ]),
      NOW,
      'Europe/Paris',
    );
    expect(shown[1].destination).toBe('Gare, depuis Mairie');
  });

  it('never lets a planned hour look live', () => {
    const live = departure('2027-01-05T07:05:00Z');
    const planned = departure('2027-01-05T07:05:00Z', { isLive: false });
    const start = (departures: object[]) =>
      sourceOf(panel(departures)).split('. ')[0];
    expect(start([live])).toBe('Temps réel');
    expect(start([planned])).toBe('Horaires prévus');
    expect(start([live, planned])).toBe('Temps réel et horaires prévus');
  });

  it('tells the weather with its source and its hour', () => {
    const weather = {
      id: 'w',
      kind: 'weather',
      isAvailable: true,
      town: 'Bordeaux',
      readAt: '2027-01-05T13:30:00Z',
      moments: [
        { hour: null, sky: 'rain', temperature: 9 },
        { hour: 17, sky: 'sun', temperature: 7 },
      ],
    } as Panel<'weather'>;
    expect(weatherOf(weather).map(({ label }) => label)).toEqual([
      'Maintenant',
      '17\u00a0h',
    ]);
    expect(weatherSource(weather, 'Europe/Paris')).toBe(
      'Source : Météo-France, lue à 14\u00a0h\u00a030',
    );
  });
});
