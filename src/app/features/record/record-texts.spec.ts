import {
  hasOutcome,
  shownText,
  signedText,
  stateOf,
  whenOf,
} from './record-texts';
import { entryOf, measureOf } from './testing';

const plain = (text: string) => text.replace(/\s+/g, ' ');

describe('Words about a measure', () => {
  it('tell the day, the hours and the room of a detention', () => {
    const detention = measureOf({
      type: 'detention',
      startsOn: '2027-03-10',
      startMinute: 1020,
      endMinute: 1080,
      room: { id: 'r', name: 'Salle 12' },
    });
    expect(plain(whenOf(detention))).toBe(
      'Mercredi 10 mars, de 17 h à 18 h, Salle 12',
    );
  });

  it('say that a suspended exclusion is not carried out', () => {
    const suspended = measureOf({
      type: 'school_exclusion',
      suspendedUntil: '2028-03-04',
    });
    expect(whenOf(suspended)).toContain('Avec sursis');
    expect(hasOutcome(suspended)).toBeFalse();
    const lifted = measureOf({
      type: 'school_exclusion',
      suspendedUntil: '2028-03-04',
      liftedOn: '2027-04-01',
      startsOn: '2027-04-05',
      endsOn: '2027-04-07',
    });
    expect(whenOf(lifted)).not.toContain('sursis');
  });

  it('follow what became of it', () => {
    expect(stateOf(measureOf()).label).toBe('À suivre');
    expect(stateOf(measureOf({ state: 'missed' })).label).toBe('Pas rendu');
    const warning = measureOf({ type: 'warning' });
    expect(stateOf(warning).label).toBe('Donnée');
    expect(stateOf(measureOf({ state: 'prepared' })).label).toBe('À décider');
  });
});

describe('What the family can read', () => {
  it('is told to those who write', () => {
    expect(shownText(entryOf())).toBe('La famille peut le lire');
    const held = entryOf({ isShown: false, shownFrom: null });
    expect(shownText(held)).toContain('Gardé');
    expect(shownText(entryOf({ isShown: false }))).toContain('le lira');
  });

  it('names those who have signed', () => {
    expect(signedText(entryOf())).toBe('Pas encore signé');
    const guardian = { id: 'anna', firstName: 'Anna', lastName: 'Roux' };
    const signatures = [{ guardian, signedAt: '2027-03-05T08:00:00Z' }];
    expect(signedText(entryOf({ signatures }))).toBe('Lu par Anna Roux');
  });
});
