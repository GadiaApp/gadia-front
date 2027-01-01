import { plain } from './texts';

/** Levels before the specialities, in the words of the schools */
const BEFORE =
  /^(6|5|4|3)(e|eme|emes)?\b|^(sixieme|cinquieme|quatrieme|troisieme)|^2(n?de|nd)\b|^seconde/;

/**
 * The specialities only exist in the last two years of a lycée. A level with an unknown name can
 * have some: the school decides.
 */
export const canHaveSpecialities = ({ name }: { name: string }) =>
  !BEFORE.test(plain(name).trim());
