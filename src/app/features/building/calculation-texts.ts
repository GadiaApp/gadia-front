import { Response } from '@core/api-client';
import { counted, listed } from '@shared/texts';

export type Solver = Response<'calculations.solver'>;
export type Calculation = NonNullable<Response<'calculations.last'>>;
export type CalculationResult = Response<'calculations.result'>;
export type SolverCheck = Response<'solver.check'>;
export type Finding = Calculation['findings'][number];
export type LeftOut = Calculation['leftOut'][number];
export type Missing = SolverCheck['missing'][number];
export type Levels = Solver['levels'];
export type Preference = keyof Levels;

/** The page where something can be corrected */
export type FixLink =
  | 'constraints'
  | 'classes'
  | 'rooms'
  | 'hours'
  | 'lessons'
  | 'board';

/** Something to correct, and where */
export interface Obstacle {
  text: string;
  link: FixLink;
}

/** The names of the school: the solver only knows identifiers */
export interface Names {
  /** The solver counts over all the weeks: two in a school with weeks A and B */
  weekCount: number;
  lesson: (id: string) => string;
  person: (id: string) => string;
  group: (id: string) => string;
  room: (id: string) => string;
  roomType: (id: string) => string;
}

export const FIX_LINKS: Record<FixLink, { path: string; label: string }> = {
  constraints: {
    path: '/emploi-du-temps/contraintes',
    label: 'Voir les contraintes',
  },
  classes: { path: '/classes', label: 'Voir les classes et les groupes' },
  rooms: { path: '/salles', label: 'Voir les salles' },
  hours: { path: '/emploi-du-temps/horaires', label: 'Voir les horaires' },
  lessons: { path: '/emploi-du-temps/seances', label: 'Voir les séances' },
  board: { path: '/emploi-du-temps/construire', label: 'Voir la grille' },
};

const MOST_NAMES = 5;

/** A few names, then how many others */
function listFew(names: string[]) {
  const others = names.length - MOST_NAMES;
  if (others <= 0) return listed(names);
  return `${names.slice(0, MOST_NAMES).join(', ')} et ${counted(others, 'autre')}`;
}

/** The name of a lesson has a comma: they are separated by something else */
function listLessons(ids: string[], { lesson }: Names) {
  const names = ids.slice(0, MOST_NAMES).map(lesson);
  const others = ids.length - names.length;
  return [...names, ...(others > 0 ? [counted(others, 'autre')] : [])].join(
    ' ; ',
  );
}

export function describeMissing(
  { code, ids }: Missing,
  names: Names,
): Obstacle {
  const count = ids.length;
  switch (code) {
    case 'no_slots':
      return {
        text: 'Les heures de cours de cette année ne sont pas données.',
        link: 'hours',
      };
    case 'no_lessons':
      return { text: 'Ce brouillon n’a aucune séance.', link: 'lessons' };
    case 'teacher_gone':
      return {
        text: `${counted(count, 'séance a', 'séances ont')} un professeur qui n’a plus cet enseignement : ${listLessons(ids, names)}.`,
        link: 'lessons',
      };
    case 'locks_clash':
      return {
        text: `Des séances qui ne doivent pas bouger se gênent : ${listLessons(ids, names)}.`,
        link: 'board',
      };
    case 'room_capacity':
      return {
        text: `${counted(count, 'salle n’a pas', 'salles n’ont pas')} de nombre de places : ${listFew(ids.map(names.room))}.`,
        link: 'rooms',
      };
    case 'group_size':
      return {
        text: `${counted(count, 'groupe n’a', 'groupes n’ont')} aucun élève : ${listFew(ids.map(names.group))}.`,
        link: 'classes',
      };
    default:
      return {
        text: 'Une donnée nécessaire au calcul manque.',
        link: 'lessons',
      };
  }
}

const TOO_MANY: Record<string, string> = {
  sessions: 'séances',
  teachers: 'professeurs',
  groups: 'classes et groupes',
  profiles: 'combinaisons de groupes différentes entre élèves',
  rooms: 'salles',
};

export const describeTooMany = (size: string) =>
  `L’établissement a trop de ${TOO_MANY[size] ?? 'données'} pour le calcul automatique.`;

const LEFT_OUT: Record<LeftOut['code'], string> = {
  half_days: 'Les limites et les libertés par demi-journée',
  own_limit: 'Les limites propres à une personne ou à une classe',
  day_minutes: 'Le compte des heures d’une journée, pour certaines séances',
  subject_day: 'Le nombre de cours d’une matière par jour, selon la classe',
  subject_gap: 'L’écart demandé entre deux matières',
  link: 'Certains liens entre séances : ordre, même jour, jours différents',
  weekly_hours: 'Les indisponibilités en semaine A ou B seulement',
  wished_hours: 'Les heures que des classes ou des salles préfèrent éviter',
  wished_limit: 'Les limites souhaitées, mais pas obligatoires',
  wished_lunch: 'Le temps de repas souhaité',
  several_rooms: 'Les séances qui occupent plusieurs salles à la fois',
  off_grid: 'Les séances verrouillées en dehors des créneaux',
  no_room:
    'Les séances sans type de salle : aucune salle n’a de nombre de places',
  recess: 'Les récréations : ce solveur est trop ancien pour les respecter',
  start:
    'Les heures de début permises : ce solveur est trop ancien pour les respecter',
  long_travel: 'Les trajets entre deux sites plus longs qu’un créneau',
};

export const describeLeftOut = ({ code }: LeftOut) =>
  LEFT_OUT[code] ?? 'Une autre règle de l’établissement';

/** Who or what a cause is about, by kind */
function nameResources({ resources }: Finding, names: Names) {
  const idsOf = (wanted: Finding['resources'][number]['kind']) =>
    resources.filter(({ kind }) => kind === wanted).map(({ id }) => id);
  return {
    people: listFew(idsOf('teacher').map(names.person)),
    groups: listFew(idsOf('group').map(names.group)),
    rooms: listFew(idsOf('room').map(names.room)),
    types: listFew(idsOf('roomType').map((id) => `« ${names.roomType(id)} »`)),
  };
}

/** One cause, with the names of the school. Never the code of the solver */
export function describeCause(finding: Finding, names: Names): Obstacle {
  const { people, groups, rooms, types } = nameResources(finding, names);
  const { cause, required, available, lessonIds } = finding;
  const lessons = listLessons(lessonIds, names);
  const which = lessons ? ` : ${lessons}` : '';
  const weeks = names.weekCount > 1 ? ' sur deux semaines' : '';
  switch (cause) {
    case 'teacher_overloaded': {
      const who = people || 'Un professeur';
      return {
        text:
          required !== null && available !== null
            ? `${who} a ${counted(required, 'créneau', 'créneaux')} de cours${weeks}, et ${available} ${available > 1 ? 'sont possibles' : 'est possible'}.`
            : `${who} a plus de cours que de créneaux possibles.`,
        link: 'constraints',
      };
    }
    case 'students_overloaded':
      return {
        text: `Les élèves de ${groups || 'certaines classes'} ont plus de cours que de créneaux.`,
        link: 'lessons',
      };
    case 'rooms_overloaded':
      return {
        text: types
          ? `Il n’y a pas assez de salles ${types} pour toutes les séances qui en demandent.`
          : 'Il n’y a pas assez de salles pour toutes les séances.',
        link: 'rooms',
      };
    case 'no_room_of_type':
      return {
        text: types
          ? `Aucune salle ${types} n’est disponible.`
          : `Aucune salle ne convient à ces séances${which}.`,
        link: 'rooms',
      };
    case 'rooms_too_small':
      return {
        text: `Aucune salle ${types ? `${types} ` : ''}n’est assez grande${groups ? ` pour ${groups}` : which}.`,
        link: 'rooms',
      };
    case 'equipment_missing':
    case 'equipment_overloaded':
      return {
        text: `Il n’y a pas assez de matériel pour ces séances${which}.`,
        link: 'rooms',
      };
    case 'aligned_sessions_share_teacher':
      return {
        text: `Des séances doivent avoir lieu en même temps, avec le même professeur${people ? ` (${people})` : ''}${which}.`,
        link: 'lessons',
      };
    case 'aligned_sessions_share_students':
      return {
        text: `Des séances doivent avoir lieu en même temps, avec des élèves en commun${which}.`,
        link: 'lessons',
      };
    case 'session_too_long':
      return {
        text: `Une séance est plus longue que toutes les demi-journées${which}.`,
        link: 'lessons',
      };
    case 'session_has_no_place':
      return {
        text: `Aucun créneau ne convient à une séance${which}.${rooms || people ? ` Voyez les indisponibilités de ${people || rooms}.` : ''}`,
        link: 'constraints',
      };
    case 'lock_on_forbidden_place':
      return {
        text: `Une séance est verrouillée à une place interdite${which}.`,
        link: 'board',
      };
    case 'conflicting_locks':
      return {
        text: `Des séances qui ne doivent pas bouger se gênent${which}.`,
        link: 'board',
      };
    case 'contradictory_bindings':
    case 'bound_sessions_have_no_common_place':
      return {
        text: `Des séances liées ne peuvent pas être placées ensemble${which}.`,
        link: 'lessons',
      };
    case 'course_needs_more_days':
      return {
        text: `Un enseignement a trop de séances pour le nombre de jours possibles${which}.`,
        link: 'constraints',
      };
    case 'unusable_timetable':
      return {
        text: `Pour améliorer la grille, chaque séance doit avoir une place et respecter les règles${which}.`,
        link: 'board',
      };
    case 'not_found_in_time':
      return {
        text: `Le calcul n’a pas trouvé de place à temps${which}.`,
        link: 'board',
      };
    default: {
      const about = [people, groups, rooms, types].filter(Boolean).join(', ');
      return {
        text: `Des règles ne peuvent pas être respectées ensemble${which || (about ? ` : ${about}` : '')}.`,
        link: 'constraints',
      };
    }
  }
}

/** People whose week must not get worse while the timetable is improved */
export type Protected = Calculation['protects'][number];

export const PROTECTED: { id: Protected; label: string; hint: string }[] = [
  {
    id: 'pupils',
    label: 'Aucun élève n’y perd',
    hint: 'Ni plus d’heures vides, ni plus d’heures dans des journées déjà chargées',
  },
  {
    id: 'teachers',
    label: 'Aucun professeur n’y perd',
    hint: 'Ni plus d’heures vides, ni plus de jours de présence, ni plus de cours aux heures qu’il préfère libres',
  },
];

export const describeProtected = (protects: Protected[]) =>
  PROTECTED.filter(({ id }) => protects.includes(id))
    .map(({ label, hint }) => `${label} : ${hint.toLowerCase()}.`)
    .join(' ');

export type RuleFamily = Finding['families'][number];

/** What a school can set aside for one calculation */
export const FAMILIES: Record<RuleFamily, { label: string; hint: string }> = {
  hours: {
    label: 'Indisponibilités et horaires',
    hint: 'Heures où une personne ou une salle n’est pas là, début et fin de journée',
  },
  days: {
    label: 'Heures par jour',
    hint: 'Heures par jour et par demi-journée, durée d’une journée',
  },
  half_days: {
    label: 'Demi-journées',
    hint: 'Demi-journées libres ou travaillées',
  },
  subjects: {
    label: 'Matières',
    hint: 'Cours d’une matière par jour, écart entre deux matières',
  },
  links: { label: 'Liens entre séances', hint: 'En même temps, à la suite…' },
  lunch: { label: 'Repas', hint: 'Le temps pour manger' },
  recess: {
    label: 'Récréations',
    hint: 'Des séances pourront les traverser',
  },
  room_size: {
    label: 'Taille des salles',
    hint: 'Des salles pourront avoir trop peu de places',
  },
};

/** Those that the last result has named come first */
export function sortFamilies(findings: Finding[]) {
  const named = new Set(findings.flatMap(({ families }) => families));
  const all = Object.keys(FAMILIES) as RuleFamily[];
  return [
    ...all.filter((family) => named.has(family)),
    ...all.filter((family) => !named.has(family)),
  ].map((id) => ({ id, ...FAMILIES[id], isNamed: named.has(id) }));
}

const FAILURES: Record<string, string> = {
  UNREACHABLE:
    'Le calcul automatique n’a pas répondu pendant une demi-heure. Réessayez plus tard.',
  KEY_REFUSED:
    'La clé du calcul automatique est refusée. La personne qui gère le serveur doit la vérifier.',
  NO_SOLVER: 'Le calcul automatique n’est plus réglé sur ce serveur.',
  INCOMPATIBLE:
    'Gadia et le calcul automatique n’ont pas la même version. La personne qui gère le serveur doit mettre Gadia à jour.',
  INTERRUPTED: 'Le calcul a été arrêté avant de trouver une grille.',
  TOO_LONG: 'Le calcul aurait dû finir depuis longtemps. Il a été abandonné.',
  INVALID_GRID:
    'La grille reçue ne respectait pas les règles de Gadia. Elle a été refusée.',
};

export const describeFailedCalculation = (code: string | null) =>
  FAILURES[code ?? ''] ?? 'Gadia n’a pas pu terminer ce calcul.';

const PROBLEMS: Record<string, string> = {
  E_SOLVER_KEY_REFUSED: FAILURES['KEY_REFUSED'],
  E_SOLVER_INCOMPATIBLE: FAILURES['INCOMPATIBLE'],
};

/** Why the solver cannot be used now */
export const describeProblem = (code: string) =>
  PROBLEMS[code] ??
  'Vos réglages sont gardés, et vous pouvez continuer à placer les séances à la main.';

export const STAGES = [
  { id: 'waiting', name: 'En attente', detail: 'Le calcul attend son tour.' },
  {
    id: 'checking',
    name: 'Vérification',
    detail: 'Les règles peuvent-elles aller ensemble ?',
  },
  {
    id: 'placing',
    name: 'Placement',
    detail: 'Les séances trouvent une place.',
  },
  {
    id: 'explaining',
    name: 'Recherche des causes',
    detail: 'Seulement si des séances ne trouvent pas de place.',
  },
  {
    id: 'improving',
    name: 'Amélioration',
    detail: 'La grille suit mieux vos préférences.',
  },
  {
    id: 'verifying',
    name: 'Contrôle final',
    detail: 'Toutes les règles sont vérifiées encore une fois.',
  },
] as const;

export const PREFERENCES: { id: Preference; name: string }[] = [
  { id: 'pupilGaps', name: 'Moins d’heures vides pour les élèves' },
  { id: 'teacherGaps', name: 'Moins d’heures vides pour les professeurs' },
  { id: 'courseSpread', name: 'Une matière répartie dans la semaine' },
  { id: 'dailyBalance', name: 'Des journées équilibrées' },
  { id: 'teacherWishes', name: 'Les vœux des professeurs' },
  { id: 'teacherDays', name: 'Moins de jours de présence' },
  { id: 'roomStability', name: 'Garder la même salle' },
  {
    id: 'roomChanges',
    name: 'Même salle pour deux cours qui se suivent',
  },
  { id: 'wishes', name: 'Respecter les souhaits des contraintes' },
  {
    id: 'previousChanges',
    name: 'Peu de changements par rapport à la grille actuelle',
  },
];

export const LEVEL_NAMES = [
  'Sans importance',
  'Peu important',
  'Moyennement important',
  'Important',
  'Très important',
];

export type PresetId = 'balanced' | 'pupils' | 'teachers' | 'stable';

/** Settings to start from. The numbers follow the order of the preferences */
export const PRESETS: {
  id: PresetId;
  name: string;
  detail: string;
  levels: number[];
}[] = [
  {
    id: 'balanced',
    name: 'Équilibré',
    detail: 'Un peu de tout, pour commencer.',
    levels: [2, 2, 2, 2, 2, 2, 2, 0],
  },
  {
    id: 'pupils',
    name: 'Journées des élèves',
    detail: 'Peu d’heures vides, matières réparties.',
    levels: [4, 1, 3, 3, 1, 1, 1, 0],
  },
  {
    id: 'teachers',
    name: 'Journées des professeurs',
    detail: 'Leurs vœux et leurs heures vides d’abord.',
    levels: [1, 4, 1, 1, 4, 3, 2, 0],
  },
  {
    id: 'stable',
    name: 'Changer le moins possible',
    detail: 'La grille actuelle bouge peu.',
    levels: [1, 1, 1, 1, 1, 1, 2, 4],
  },
];

export function levelsOf(id: PresetId) {
  const { levels } = PRESETS.find((preset) => preset.id === id)!;
  return Object.fromEntries(
    PREFERENCES.map((preference, index) => [preference.id, levels[index]]),
  ) as Levels;
}

/** Null when somebody changed one of its levels */
export function findPreset(levels: Levels): PresetId | null {
  const isSame = (id: PresetId) => {
    const preset = levelsOf(id);
    return PREFERENCES.every((one) => preset[one.id] === levels[one.id]);
  };
  return PRESETS.find(({ id }) => isSame(id))?.id ?? null;
}
