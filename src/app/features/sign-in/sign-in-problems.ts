export interface SignInProblem {
  tone: 'warning' | 'danger';
  heading?: string;
  text: string;
}

interface Ways {
  /** Only named when the school has a single one: the API does not say which one it was */
  provider?: string;
  isGadiaOpen?: boolean;
}

/** Why the API sends somebody back to the sign-in page, in its address */
export function describeProblem(
  code: string | undefined,
  { provider = 'L’ENT', isGadiaOpen = false }: Ways = {},
): SignInProblem | null {
  switch (code) {
    case 'ent-injoignable':
      return {
        tone: 'warning',
        heading: `${provider} ne répond pas`,
        text: isGadiaOpen
          ? 'Utilisez votre compte Gadia, ou réessayez plus tard.'
          : 'Réessayez dans quelques minutes.',
      };
    case 'ent-refuse':
      return {
        tone: 'danger',
        heading: 'La connexion n’a pas abouti',
        text: 'Gadia n’a pas pu vérifier la réponse de l’ENT. Réessayez. Si cela continue, prévenez votre établissement.',
      };
    case 'ent-demande-expiree':
      return {
        tone: 'warning',
        text: 'Votre demande a expiré. Recommencez.',
      };
    case 'ent-compte-indisponible':
      return {
        tone: 'danger',
        text: 'Votre compte Gadia ne peut pas s’ouvrir. Demandez au secrétariat de votre établissement.',
      };
    case 'ent-autre-compte':
      return {
        tone: 'warning',
        text: 'Une autre personne était connectée dans ce navigateur. Recommencez.',
      };
    case 'trop-essais':
      return {
        tone: 'warning',
        text: 'Trop de tentatives. Réessayez dans quelques minutes.',
      };
    default:
      return null;
  }
}
