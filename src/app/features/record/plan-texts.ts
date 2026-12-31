import { Response } from '@core/api-client';

export type Plan = Response<'support_plans.index'>['plans'][number];

export const PLAN_NAMES: Record<Plan['type'], string> = {
  ppre: 'Programme personnalisé de réussite éducative (PPRE)',
  pap: 'Plan d’accompagnement personnalisé (PAP)',
  pps: 'Projet personnalisé de scolarisation (PPS)',
  pai: 'Projet d’accueil individualisé (PAI)',
};
