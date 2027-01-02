import { Response } from '@core/api-client';

type Match = Response<'photos.match'>['matches'][number];

/** Why a file goes to nobody */
export const DOUBTS: Record<NonNullable<Match['doubt']>, string> = {
  unknown: 'Aucune personne ne porte ce nom ou ce numéro.',
  several: 'Plusieurs personnes portent ce nom.',
  repeated: 'Plusieurs fichiers sont pour la même personne.',
  refused: 'La famille refuse la photo.',
};

interface Named {
  name: string;
}

/** Puts each file beside its answer: those with an owner, and the others */
export function sortFiles<File extends Named>(files: File[], matches: Match[]) {
  const all = files.map((file, rank) => ({ file, ...matches[rank] }));
  return {
    ready: all.flatMap(({ file, person }) =>
      person ? [{ file, person }] : [],
    ),
    left: all.flatMap(({ file, doubt }) =>
      doubt ? [{ file, text: DOUBTS[doubt] }] : [],
    ),
  };
}
