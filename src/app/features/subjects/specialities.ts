import { plain } from '@shared/texts';

import { Subject } from './subject-list';

export interface Speciality {
  name: string;

  /** What a subject that is created is called, and its short name */
  created: string;
  short: string;

  /** Other ways to write it, without accents nor punctuation */
  aliases: string[];

  /** Names of what it is taught as, when it has several teachers */
  parts?: string[];

  /** The same name alone is another subject, such as an option: it has to say that it is a speciality */
  isStrict?: boolean;

  hint?: string;
}

const art = (name: string, short: string, aliases: string[]): Speciality => ({
  name: `Arts : ${name}`,
  created: `Spécialité ${name}`,
  short: `Spé ${short}`,
  aliases: [plain(name), ...aliases],
  isStrict: true,
});

const language = (name: string, short: string): Speciality => ({
  name: `LLCER : ${name}`,
  created: `Spécialité LLCER ${name}`,
  short: `Spé ${short}`,
  aliases: [`llcer ${plain(name)}`, `llce ${plain(name)}`],
});

const ancient = (name: string): Speciality => ({
  name: `LLCA : ${name}`,
  created: `Spécialité LLCA ${name}`,
  short: `Spé ${name}`,
  aliases: [`llca ${name}`, name],
  isStrict: true,
});

/** The specialities of the general track. The school only offers some of them. */
export const SPECIALITIES: Speciality[] = [
  {
    name: 'Mathématiques',
    created: 'Spécialité mathématiques',
    short: 'Spé maths',
    aliases: ['mathematiques', 'maths'],
  },
  {
    name: 'Physique-chimie',
    created: 'Spécialité physique-chimie',
    short: 'Spé PC',
    aliases: ['physique chimie', 'pc'],
  },
  {
    name: 'Sciences de la vie et de la Terre',
    created: 'Spécialité SVT',
    short: 'Spé SVT',
    aliases: ['svt', 'sciences de la vie et de la terre'],
  },
  {
    name: 'Sciences économiques et sociales',
    created: 'Spécialité SES',
    short: 'Spé SES',
    aliases: ['ses', 'sciences economiques et sociales'],
  },
  {
    name: 'Histoire-géographie, géopolitique et sciences politiques',
    created: 'Spécialité HGGSP',
    short: 'Spé HGGSP',
    aliases: [
      'hggsp',
      'histoire geographie geopolitique et sciences politiques',
    ],
  },
  {
    name: 'Humanités, littérature et philosophie',
    created: 'Spécialité HLP',
    short: 'Spé HLP',
    aliases: ['hlp', 'humanites litterature et philosophie'],
    parts: ['hlp lettres', 'hlp litterature', 'hlp philosophie', 'hlp philo'],
  },
  {
    name: 'Numérique et sciences informatiques',
    created: 'Spécialité NSI',
    short: 'Spé NSI',
    aliases: ['nsi', 'numerique et sciences informatiques'],
  },
  {
    name: 'Sciences de l’ingénieur',
    created: 'Spécialité sciences de l’ingénieur',
    short: 'Spé SI',
    aliases: ['si', 'sciences de l ingenieur'],
    isStrict: true,
  },
  language('anglais', 'LLCER anglais'),
  {
    ...language('anglais, monde contemporain', 'LLCE AMC'),
    created: 'Spécialité LLCE AMC',
    aliases: [
      'amc',
      'llce amc',
      'llcer amc',
      'anglais monde contemporain',
      'llcer anglais monde contemporain',
      'llce anglais monde contemporain',
    ],
  },
  language('allemand', 'LLCER allemand'),
  language('espagnol', 'LLCER espagnol'),
  language('italien', 'LLCER italien'),
  ancient('latin'),
  ancient('grec'),
  art('arts plastiques', 'arts plastiques', []),
  art('cinéma-audiovisuel', 'cinéma', ['cinema audiovisuel', 'cinema']),
  art('danse', 'danse', []),
  art('histoire des arts', 'hist. des arts', []),
  art('musique', 'musique', []),
  art('théâtre', 'théâtre', []),
  art('arts du cirque', 'cirque', ['cirque']),
  {
    name: 'Éducation physique, pratiques et culture sportives',
    created: 'Spécialité EPPCS',
    short: 'Spé EPPCS',
    aliases: ['eppcs', 'education physique pratiques et culture sportives'],
  },
  {
    name: 'Biologie-écologie',
    created: 'Spécialité biologie-écologie',
    short: 'Spé bio-écologie',
    aliases: ['biologie ecologie'],
    hint: 'Dans les lycées agricoles seulement.',
  },
];

const PREFIX = /^(specialite|spe) /;

const reduce = (name: string) =>
  plain(name)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export interface OfferedSpeciality {
  speciality: Speciality;

  /** What the school calls it. Null when it has to be created */
  subject: Subject | null;

  /** What it is taught as, when the school already has several subjects for it */
  parts: Subject[];
}

/** Finds the subject of the school for each speciality: one that says so comes before the others */
export function matchSpecialities(subjects: Subject[]): OfferedSpeciality[] {
  const known = subjects.map((subject) => {
    const name = reduce(subject.name);
    return {
      subject,
      name: name.replace(PREFIX, ''),
      isNamed: PREFIX.test(name) || subject.isElective,
    };
  });
  return SPECIALITIES.map((speciality) => {
    const aliases = speciality.aliases.map(reduce);
    const found = known.filter(
      ({ name, isNamed, subject }) =>
        aliases.includes(name) &&
        !subject.isGeneric &&
        (isNamed || !speciality.isStrict),
    );
    const best = found.find(({ isNamed }) => isNamed) ?? found.at(0);
    const subject = best?.subject ?? null;
    const parts = known.filter(
      ({ name, subject: one }) =>
        speciality.parts?.includes(name) &&
        [null, subject?.id].includes(one.wholeId),
    );
    return { speciality, subject, parts: parts.map((one) => one.subject) };
  });
}
