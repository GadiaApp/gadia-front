import { ApiFailure, Response } from '@core/api-client';
import { describeFailure } from '@core/error-messages';
import { yearName } from '@core/school-years';
import { counted } from '@shared/texts';

export type FormLine = Response<'forms.index'>[number];
export type PaperForm = Response<'forms.show'>;
export type FormPupil = PaperForm['pupils'][number];
export type Sheet = NonNullable<FormPupil['sheet']>;
export type ServedPupil = FormPupil & { sheet: Sheet };
export type Scan = Response<'form_scans.index'>[number];
export type ScannedPage = Scan['pages'][number];
export type PageRole = ScannedPage['role'];
export type OpenSheet = Response<'form_scans.show'>;
export type SheetPage = OpenSheet['pages'][number];
export type ReviewReason = NonNullable<OpenSheet['review']>[number];
export type Level = Response<'levels.index'>[number];

const french = new Intl.Collator('fr', { numeric: true });
export const byText = (a: string, b: string) => french.compare(a, b);

export const isServed = (pupil: FormPupil): pupil is ServedPupil =>
  pupil.sheet !== null;

export const stateOf = ({
  printedAt,
  closedAt,
}: Pick<FormLine, 'printedAt' | 'closedAt'>) => {
  if (closedAt) return { label: 'Clos', icon: 'lock-simple' } as const;
  return printedAt
    ? ({ label: 'Imprimé', icon: 'printer' } as const)
    : ({ label: 'Brouillon', icon: 'pencil-simple' } as const);
};

/** "192 feuilles revenues sur 198", for a form that is on paper */
export function describeReturn({
  printedAt,
  sheetCount,
  returnedCount,
}: FormLine) {
  if (!printedAt) return 'Pas encore imprimé';
  if (!returnedCount) return 'Aucune feuille revenue';
  return `${counted(returnedCount, 'feuille revenue', 'feuilles revenues')} sur ${sheetCount}`;
}

/** Where to go first: what waits for a person, or else the next step */
export function firstPage({ printedAt, returnedCount, reviewCount }: FormLine) {
  if (!printedAt) return 'questionnaire';
  if (reviewCount) return 'pages';
  return returnedCount ? 'resultats' : 'scans';
}

export interface FormDraft {
  title: string;
  question: string;
  isSigned: boolean;
  giveBackTo: string;
  giveBackOn: string;
}

export const suggestDraft = (
  level: { name: string },
  year: { name: string; startsOn: string },
): FormDraft => ({
  title: `Vœux, ${level.name}, ${yearName(year)}`,
  question: `Que souhaitez-vous suivre à la rentrée ${year.startsOn.slice(0, 4)} ?`,
  isSigned: true,
  giveBackTo: '',
  giveBackOn: '',
});

export const draftOf = (form: PaperForm): FormDraft => ({
  title: form.title,
  question: form.question,
  isSigned: form.isSigned,
  giveBackTo: form.giveBackTo ?? '',
  giveBackOn: form.giveBackOn ?? '',
});

/** As the API takes it: an empty box is a missing value */
export const sentDraft = (draft: FormDraft) => ({
  title: draft.title.trim(),
  question: draft.question.trim(),
  isSigned: draft.isSigned,
  giveBackTo: draft.giveBackTo.trim() || null,
  giveBackOn: draft.giveBackOn || null,
});

/** The first reason is the one that a person settles first */
const REVIEWS: [ReviewReason, string][] = [
  [
    'versions',
    'Il y a plusieurs réponses pour cette feuille. Choisissez la bonne.',
  ],
  ['attached', 'Gadia n’a pas pu lire les cases. Recopiez-les.'],
  ['count', 'Il n’y a pas le bon nombre de cases noircies.'],
  ['doubt', 'Une case est mal effacée, ou noircie trop légèrement.'],
  ['signature', 'Il manque la signature d’un responsable.'],
];

const SHORT_REVIEWS: Record<ReviewReason, string> = {
  versions: 'Plusieurs réponses',
  attached: 'Rattachée à la main',
  count: 'Pas le bon nombre de cases',
  doubt: 'Case douteuse',
  signature: 'Sans signature',
};

export const explainReview = (reasons: ReviewReason[]) =>
  REVIEWS.filter(([reason]) => reasons.includes(reason)).map(
    ([, text]) => text,
  );

export const shortReview = (reasons: ReviewReason[]) =>
  reasons.map((reason) => SHORT_REVIEWS[reason]).join(', ');

const UNREADABLE: Record<NonNullable<ScannedPage['reason']>, string> = {
  code: 'Le code du coin ne se lit pas.',
  marks: 'Il manque un repère. La page est peut-être coupée ou pliée.',
  distorted: 'La page est trop déformée.',
  several: 'Plusieurs feuilles se chevauchent sur cette page.',
  size: 'La page n’est pas au format A4.',
};

export const explainUnreadable = ({ reason }: ScannedPage) =>
  reason ? UNREADABLE[reason] : 'Gadia n’a pas pu lire cette page.';

interface Advice {
  heading: string;
  advice: string;
}

/** Nothing is read from these scans: a person has to scan again */
export const SCAN_PROBLEMS: Record<NonNullable<Scan['problem']>, Advice> = {
  too_coarse: {
    heading: 'Ce scan n’est pas assez précis',
    advice:
      'Il faut 200 ou 300 points par pouce. Gadia n’a rien lu, pour ne pas se tromper. Changez ce réglage sur le copieur, puis scannez de nouveau.',
  },
  locked: {
    heading: 'Ce fichier a un mot de passe',
    advice:
      'Gadia ne peut pas l’ouvrir. Enlevez le mot de passe dans les réglages du copieur.',
  },
  broken: {
    heading: 'Ce fichier ne s’ouvre pas',
    advice: 'Il est abîmé, ou ce n’est pas un PDF. Scannez de nouveau.',
  },
  too_many_pages: {
    heading: 'Ce fichier a trop de pages',
    advice: 'Scannez le paquet en deux fois.',
  },
  too_heavy: {
    heading: 'Une page de ce fichier est trop lourde',
    advice:
      'Scannez en noir et blanc ou en gris, à 200 ou 300 points par pouce.',
  },
};

const FILE_REFUSALS: Record<string, Advice> = {
  E_SCAN_TOO_LARGE: {
    heading: 'Ce fichier est trop lourd',
    advice: 'La limite est 100 Mo. Scannez en noir et blanc, ou en deux fois.',
  },
  E_FILE_EMPTY: {
    heading: 'Ce fichier est vide',
    advice: 'Scannez de nouveau.',
  },
};

export const WRONG_KIND: Advice = {
  heading: 'Ce n’est pas un PDF',
  advice: 'Choisissez le format PDF sur le copieur, puis scannez de nouveau.',
};

export const TOO_LARGE = FILE_REFUSALS['E_SCAN_TOO_LARGE'];
export const MOST_SCAN_BYTES = 100 * 1024 * 1024;

/** Null when the problem does not come from the file: the next ones would fail too */
export const explainFile = ({ code }: ApiFailure) =>
  FILE_REFUSALS[code] ?? null;

export interface RoleText {
  one: string;
  many: string;
  hint: string;
}

/** In the order of the page: what waits for a person is at the top */
export const ROLES: [PageRole, RoleText][] = [
  [
    'read',
    { one: 'lue', many: 'lues', hint: 'Leur réponse est claire, ou décidée.' },
  ],
  [
    'review',
    {
      one: 'à relire',
      many: 'à relire',
      hint: 'Un doute. Une personne décide.',
    },
  ],
  [
    'unreadable',
    {
      one: 'illisible',
      many: 'illisibles',
      hint: 'Gadia ne sait pas de quelle feuille il s’agit.',
    },
  ],
  [
    'duplicate',
    {
      one: 'en double',
      many: 'en double',
      hint: 'La même feuille scannée plusieurs fois. Comptée une seule fois.',
    },
  ],
  [
    'unknown',
    {
      one: 'd’un autre questionnaire',
      many: 'd’un autre questionnaire',
      hint: 'Elles ne comptent pas ici.',
    },
  ],
  [
    'blank',
    {
      one: 'blanche',
      many: 'blanches',
      hint: 'Des versos. Il n’y a rien à faire.',
    },
  ],
];

/** So many specialities, or a technological series alone */
export function isWholeAnswer(
  ids: string[],
  { count, options }: Pick<PaperForm, 'count' | 'options'>,
) {
  const hasSeries = options.some(
    ({ id, isSeries }) => isSeries && ids.includes(id),
  );
  return ids.length === (hasSeries ? 1 : count);
}

/** "Il en faut 3, ou une seule série technologique." */
export const describeCount = ({
  count,
  options,
}: Pick<PaperForm, 'count' | 'options'>) =>
  options.some(({ isSeries }) => isSeries)
    ? `Il en faut ${count}, ou une seule série technologique.`
    : `Il en faut ${count}.`;

/** A wish as the paper would say it: its specialities, or its series */
export const answerOfChoice = (choice: NonNullable<FormPupil['choice']>) =>
  choice.seriesId ? [choice.seriesId] : choice.subjectIds;

const isSame = (a: string[], b: string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

/**
 * What the paper would change in the wishes: pupils who had none, and those who had another one.
 * Somebody who chose nothing on the paper keeps what they had.
 */
export function compareChoices({ levelId, pupils }: PaperForm) {
  const answered = pupils
    .filter(isServed)
    .filter(({ sheet }) => sheet.state === 'answered' && !sheet.isOwnFamily)
    .filter(({ sheet }) => sheet.answerIds?.length);
  const fresh = answered.filter(({ choice }) => !choice);
  const different = answered.filter(
    ({ choice, sheet }) =>
      choice &&
      (choice.levelId !== levelId ||
        !isSame(answerOfChoice(choice), sheet.answerIds ?? [])),
  );
  return { fresh, different };
}

/** The pupils that a form is for: those of the level just below, and whoever has a sheet */
export function expectedPupils(
  { pupils, levelId }: PaperForm,
  levels: Level[],
) {
  const rank = levels.findIndex(({ id }) => id === levelId);
  const below = rank > 0 ? levels[rank - 1].id : null;
  return pupils.filter(
    (pupil) =>
      pupil.sheet ||
      (below !== null && pupil.class?.levelId === below) ||
      pupil.choice?.levelId === levelId,
  );
}

export interface ClassLine {
  id: string;
  name: string;
  levelId: string | null;
  pupils: FormPupil[];
}

/** By class, in the order of their names. Somebody without any class is in none of them. */
export function groupByClass(pupils: FormPupil[]): ClassLine[] {
  const classes = new Map<string, ClassLine>();
  for (const pupil of pupils) {
    if (!pupil.class) continue;
    const known = classes.get(pupil.class.id) ?? { ...pupil.class, pupils: [] };
    classes.set(known.id, { ...known, pupils: [...known.pupils, pupil] });
  }
  return [...classes.values()].sort((a, b) => byText(a.name, b.name));
}

const FAILURES: Record<string, string> = {
  E_FORM_INCOMPLETE:
    'Ce niveau n’a pas encore assez de matières à choisir. Complétez d’abord les réglages des groupes.',
  E_TOO_MANY_ANSWERS:
    'Il y a trop de matières pour une seule page. En gros caractères, la place est plus petite.',
  E_FORM_PRINTED: 'Ce questionnaire est déjà imprimé : il ne change plus.',
  E_NOTHING_TO_PRINT: 'Il n’y a aucune nouvelle feuille à préparer.',
  E_CLASS_NOT_FOLLOWED: 'Vous ne suivez personne dans une de ces classes.',
  E_YEAR_STARTED:
    'Cette année a déjà commencé : ses vœux ne se demandent plus sur papier.',
  E_FORM_CLOSED: 'Ce questionnaire est clos : il ne reçoit plus rien.',
  E_FORM_BUSY:
    'Un scan est en cours de lecture, ou des feuilles sont encore à relire.',
  E_SHEET_NOT_FOUND:
    'Aucune feuille de ce questionnaire ne porte ce numéro. Vérifiez chaque signe.',
  E_ANSWER_REFUSED: 'Cette réponse ne va pas avec le questionnaire.',
  E_CHOICES_DIFFER:
    'D’autres élèves ont maintenant un vœu différent. Choisissez aussi pour eux.',
};

export const describeFormFailure = (failure: ApiFailure) =>
  FAILURES[failure.code] ?? describeFailure(failure);
