import type { Response } from '@core/api-client';

export type LeaveRow = Response<'study.rules'>['pupils'][number];
export type LeaveRule = Pick<LeaveRow, 'regime' | 'permission'>;
export type Regime = NonNullable<LeaveRule['regime']>;
export type LeavePermission = NonNullable<LeaveRule['permission']>;

export const REGIMES: Record<Regime, string> = {
  external: 'Externe',
  half_board: 'Demi-pensionnaire',
  boarder: 'Interne',
};

export const PERMISSIONS: Record<LeavePermission, string> = {
  never: 'Pas de sortie entre deux cours',
  usual: 'Sortie dans les trous habituels',
  actual: 'Sortie aussi si un cours est annulé',
};

export const regimeText = ({ regime }: LeaveRule) =>
  regime ? REGIMES[regime] : 'Régime pas encore noté';

/** Without a permission, a pupil stays: it is better said than left empty */
export const permissionText = ({ permission }: LeaveRule) =>
  permission
    ? PERMISSIONS[permission]
    : 'Autorisation pas encore notée : pas de sortie entre deux cours';
