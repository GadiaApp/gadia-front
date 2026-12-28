import { SchoolYear } from '@core/school-years';
import { Course, FoundTeacher } from '@shared/course-texts';
import { formatSpan, today } from '@shared/dates';
import { readHours, writeHours } from '@shared/hours';
import { formatHours } from '@shared/texts';

type Person = Course['teachers'][number]['teacher'];

/** Somebody of a course that is being written */
export interface Member {
  /** Known by the API once it is saved */
  id?: string;
  person: Person;

  /** During the whole year: the dates are not asked */
  isWhole: boolean;

  /** Has finished: it stays in the history, and nothing changes it */
  isOver: boolean;

  /** Does not work here yet, and will need another password */
  isNew: boolean;

  /** Is a guardian or a former pupil: to be confirmed before it is saved */
  origin: FoundTeacher['origin'];
  startsOn: string;

  /** Empty to go on until the end of the year */
  endsOn: string;

  /** Their part, when the teachers share the hours. Empty for an equal one */
  hours: string;
}

export function readTeam({ teachers }: Course, year: SchoolYear): Member[] {
  return teachers.map(({ id, teacher, startsOn, endsOn, weeklyMinutes }) => ({
    id,
    person: teacher,
    isWhole:
      startsOn <= year.startsOn && (endsOn === null || endsOn >= year.endsOn),
    isOver: endsOn !== null && endsOn < today(),
    isNew: false,
    origin: null,
    startsOn,
    endsOn: endsOn ?? '',
    hours: writeHours(weeklyMinutes),
  }));
}

/** The hours that the parts leave without anybody, or give twice. Empty when they fit. */
export function gapOfShares(team: Member[], weeklyMinutes: number | null) {
  const own = team
    .filter(({ isOver, isWhole }) => isWhole && !isOver)
    .map(({ hours }) => readHours(hours));
  if (!weeklyMinutes || own.some((minutes) => !minutes)) return '';
  const total = own.reduce<number>((sum, minutes) => sum + (minutes ?? 0), 0);
  if (total === weeklyMinutes) return '';
  const gap = formatHours(Math.abs(weeklyMinutes - total));
  return total < weeklyMinutes
    ? `Il reste ${gap} sans professeur.`
    : `Les parts dépassent la durée de ${gap}.`;
}

export function writeTeam(team: Member[]) {
  return team
    .filter(({ isOver }) => !isOver)
    .map(({ id, person, isWhole, startsOn, endsOn, hours }) => {
      const own = {
        teacherId: person.id,
        weeklyMinutes: readHours(hours) ?? null,
      };
      if (!id && isWhole) return own;
      return { ...own, ...(id && { id }), startsOn, endsOn: endsOn || null };
    });
}

export function describeRole(
  member: Member,
  team: Member[],
  year: SchoolYear,
  sharesHours = false,
) {
  const { isOver, isWhole, startsOn, endsOn } = member;
  if (isOver) return `A enseigné ${formatSpan(startsOn, endsOn)}`;
  const whole = team.filter((one) => one.isWhole).length;
  if (!isWhole) return whole ? 'Remplaçant' : 'Une partie de l’année';
  return whole > 1
    ? sharesHours
      ? 'Une partie des heures, toute l’année'
      : 'Professeurs ensemble, toute l’année'
    : year.state === 'upcoming'
      ? 'Titulaire, toute l’année à venir'
      : 'Titulaire, toute l’année';
}
