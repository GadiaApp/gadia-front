import type { Response } from '@core/api-client';

export type LetterTemplate =
  Response<'letter_templates.index'>['templates'][number];
export type LetterKind = LetterTemplate['kind'];
export type LetterVariables = Response<'letter_templates.index'>['variables'];

export const LETTER_KINDS: Record<LetterKind, string> = {
  absences: 'Absences',
  threshold: 'Demi-journées manquées',
  summons: 'Rendez-vous',
  measure: 'Punition ou sanction',
};

/** What a text names between braces and that a letter of this kind cannot say */
export const unknownWords = (
  text: string,
  kind: LetterKind,
  variables: LetterVariables,
) => {
  const known: readonly string[] = variables[kind];
  return [...text.normalize('NFC').matchAll(/\{([^{}]*)\}/g)]
    .map(([, name]) => name)
    .filter((name) => !known.includes(name));
};
