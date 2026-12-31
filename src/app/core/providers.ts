import { Injectable } from '@angular/core';

/** The browser opens this address itself: the API answers with the page of the provider */
export function providerStart(id: string, returnTo = '/'): string {
  const path = `/api/auth/providers/${encodeURIComponent(id)}/start`;
  return returnTo === '/'
    ? path
    : `${path}?${new URLSearchParams({ returnTo })}`;
}

/** Provider that still knows the person, once Gadia has let them go */
export interface Exit {
  name: string;

  /** Null when the provider does not answer */
  signOutUrl: string | null;
}

const EXIT_KEY = 'gadia-provider-exit';
const LEFT_KEY = 'gadia-provider-left';

/** An address that the provider wrote is only followed on the web */
const isSafe = (address: unknown) =>
  typeof address === 'string' && address.startsWith('https://');

/**
 * What is left to do at the provider after a sign-out. The page is loaded again in between, and
 * the address must stay out of the history: it lives as long as the tab.
 */
@Injectable({ providedIn: 'root' })
export class ProviderExit {
  keep({ name, signOutUrl }: Exit) {
    sessionStorage.setItem(EXIT_KEY, JSON.stringify({ name, signOutUrl }));
  }

  read(): Exit | null {
    try {
      const exit = JSON.parse(sessionStorage.getItem(EXIT_KEY) ?? 'null');
      if (typeof exit?.name !== 'string') return null;
      const signOutUrl = isSafe(exit.signOutUrl) ? exit.signOutUrl : null;
      return { name: exit.name, signOutUrl };
    } catch {
      return null;
    }
  }

  /** The person goes to the provider to sign out there, and will come back */
  leave() {
    sessionStorage.removeItem(EXIT_KEY);
    sessionStorage.setItem(LEFT_KEY, 'oui');
  }

  /** Tells once that the person comes back from there */
  hasLeft(): boolean {
    const hasLeft = sessionStorage.getItem(LEFT_KEY) !== null;
    sessionStorage.removeItem(LEFT_KEY);
    return hasLeft;
  }
}
