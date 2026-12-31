import { announcedPeriod, endOf } from './announce-texts';

const said = {
  day: '2027-03-08',
  lastDay: '',
  half: 'morning' as const,
  from: '',
  to: '',
};

describe('What a family says on the telephone', () => {
  it('makes a late arrival last since the morning', () => {
    const period = announcedPeriod('late', { ...said, to: '09:30' });
    expect(period).toEqual({
      startsOn: '2027-03-08',
      startMinute: 0,
      endsOn: '2027-03-08',
      endMinute: 570,
    });
    expect(announcedPeriod('late', said)).toBeNull();
  });

  it('makes an early departure last until the evening', () => {
    const period = announcedPeriod('early', { ...said, from: '15:00' });
    expect(period?.startMinute).toBe(900);
    expect(period?.endMinute).toBe(1440);
    expect(announcedPeriod('early', said)).toBeNull();
  });
});

describe('The end of an absence', () => {
  const today = { startMinute: 480, now: 600 };

  it('is only an arrival once the hour has passed', () => {
    expect(endOf('arrived', '08:12', today)).toEqual({ until: 492 });
    expect(endOf('arrived', '10:30', today).problem).toContain('pas encore');
    expect(endOf('expected', '10:30', today)).toEqual({ until: 630 });
    expect(endOf('expected', '09:00', today).problem).toContain('déjà');
  });

  it('comes after the beginning of the absence', () => {
    expect(endOf('arrived', '08:00', today).problem).toContain('avant');
    expect(endOf('arrived', '', today).problem).toBeDefined();
  });

  it('knows no later hour on a past day', () => {
    const past = { startMinute: 480, now: null };
    expect(endOf('arrived', '16:00', past)).toEqual({ until: 960 });
  });

  it('stays as it is, or lasts the whole day', () => {
    expect(endOf('unchanged', '', today)).toEqual({ until: null });
    expect(endOf('whole', '', today)).toEqual({ until: 1440 });
  });
});
