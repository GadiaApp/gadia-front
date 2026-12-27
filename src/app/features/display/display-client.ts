import {
  HttpClient,
  HttpErrorResponse,
  HttpResponse,
} from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';

import { Answer, Api, ApiError } from '@core/api.types';

const TIMEOUT_MS = 15_000;
const LEAST_WAIT = 2;
const MOST_WAIT = 120;
const USUAL_WAIT = 30;

export type DisplayContent = NonNullable<Api['display.show']['response']>;
export type DisplayCode = Api['display.ask_code']['response'];

/** What the server said, or that it said nothing */
export type Reading =
  | {
      kind: 'content';
      content: DisplayContent;
      serverTime: number;
      nextIn: number;
    }
  | { kind: 'same'; serverTime: number; nextIn: number }
  | { kind: 'unlinked' }
  | { kind: 'failed' };

/**
 * The two calls of a display. They are apart from those of the application, which are about a
 * person who is signed in.
 */
@Injectable({ providedIn: 'root' })
export class DisplayClient {
  private readonly http = inject(HttpClient);

  /** "known" is the digest of the last content, and "alert" the one that the screen shows */
  async read(known: string | null, alert: string | null): Promise<Reading> {
    const params = { ...(known && { known }), ...(alert && { alert }) };
    try {
      const response = await firstValueFrom(
        this.http
          .get<Answer<DisplayContent> | null>('/api/display', {
            params,
            observe: 'response',
          })
          .pipe(timeout(TIMEOUT_MS)),
      );
      return this.understand(response);
    } catch (error) {
      return isUnlinked(error) ? { kind: 'unlinked' } : { kind: 'failed' };
    }
  }

  /** Null when the server does not give one: the display asks again later */
  async askCode(): Promise<DisplayCode | null> {
    try {
      const answer = await firstValueFrom(
        this.http
          .post<Answer<DisplayCode>>('/api/display/code', null)
          .pipe(timeout(TIMEOUT_MS)),
      );
      return answer.data;
    } catch {
      return null;
    }
  }

  /** A proxy can answer in place of the server: its page is not a content */
  private understand({
    status,
    headers,
    body,
  }: HttpResponse<Answer<DisplayContent> | null>): Reading {
    const serverTime = Date.parse(headers.get('X-Server-Time') ?? '');
    if (Number.isNaN(serverTime)) return { kind: 'failed' };
    const asked = Number(headers.get('X-Next-In')) || USUAL_WAIT;
    const nextIn = Math.min(Math.max(asked, LEAST_WAIT), MOST_WAIT);
    if (status === 204) return { kind: 'same', serverTime, nextIn };
    if (body?.success !== true) return { kind: 'failed' };
    return { kind: 'content', content: body.data, serverTime, nextIn };
  }
}

const isUnlinked = (error: unknown) =>
  error instanceof HttpErrorResponse &&
  (error.error as Partial<ApiError> | null)?.error?.code ===
    'E_DISPLAY_UNLINKED';
