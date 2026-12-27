import { inject, Injectable } from '@angular/core';

import { Response } from './api-client';
import {
  Author,
  Noted,
  receiveHere,
  RollCall,
  Sending,
} from './roll-call-content';
import { SharedComputer } from './shared-computer';

export type RollCallDay = Response<'roll_calls.today'>;
type Account = Extract<Response<'sign_in.show'>, { step: 'done' }>;

/** The lessons that somebody gives on one day, and who it is */
export interface KeptDay {
  login: string;
  account: Account;
  today: RollCallDay;

  /** In milliseconds */
  readAt: number;
}

export interface WaitingSending {
  body: Sending;

  /** The server may have received it, even without an answer */
  isTried: boolean;
}

/** One lesson on this device */
export interface KeptLesson {
  login: string;
  id: string;
  day: string;

  /** Tells the lesson without any pupil */
  title: string;

  /** Who does the roll call */
  author: Author;

  /** The last answer of the server, or null once the person has signed out: no name stays */
  content: RollCall | null;
  draft: [string, Noted][];
  isCorrecting: boolean;

  /** The oldest first */
  waiting: WaitingSending[];

  /** Code of the refusal of the server, until the person has read it */
  refusal: string | null;
}

/** Same time as on the server, which refuses an older list */
const KEPT_FOR_DAYS = 7;
const DAY_MS = 86_400_000;
const NAME = 'gadia-roll-calls';
const OWNER_KEY = 'gadia-roll-calls-of';

const isTooOld = (day: string, today: string) =>
  Date.parse(today) - Date.parse(day) > KEPT_FOR_DAYS * DAY_MS;

const hasToStay = ({ waiting, refusal }: KeptLesson) =>
  waiting.length > 0 || refusal !== null;

/** Only what is needed to send the list, or to tell why it was refused */
const withoutNames = (lesson: KeptLesson): KeptLesson => ({
  ...lesson,
  content: null,
  draft: [],
  isCorrecting: false,
});

/** The roll call with what waits here, as if the server had received it */
export const readHere = ({ content, waiting, author }: KeptLesson) =>
  waiting.reduce(
    (before, { body }) => before && receiveHere(before, body, author),
    content,
  );

/**
 * A list that has never left takes in its correction: the server only sees one list, even on
 * another day, when it would refuse a correction. Otherwise both go, one after the other.
 */
export function addSending(
  waiting: WaitingSending[],
  body: Sending,
): WaitingSending[] {
  const last = waiting.at(-1);
  if (!last || last.isTried) return [...waiting, { body, isTried: false }];
  const former = new Map(last.body.pupils.map((one) => [one.pupilId, one]));
  for (const entry of body.pupils) {
    const seen = former.get(entry.pupilId)?.seen ?? entry.seen;
    former.set(entry.pupilId, { ...entry, seen });
  }
  const merged = { ...body, pupils: [...former.values()] };
  return [...waiting.slice(0, -1), { body: merged, isTried: false }];
}

const answerOf = <Result>(request: IDBRequest<Result>) =>
  new Promise<Result>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const endOf = (transaction: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });

/**
 * The roll calls of the day on this device, so that they can be done without a network. A
 * shared computer keeps nothing, and a browser can refuse to: every answer is then empty.
 */
@Injectable({ providedIn: 'root' })
export class KeptRollCalls {
  private readonly shared = inject(SharedComputer);
  private opening: Promise<IDBDatabase | null> | null = null;

  async canKeep() {
    return (await this.open()) !== null;
  }

  /** Without waiting: whether somebody has left something here */
  hasOwner() {
    return localStorage.getItem(OWNER_KEY) !== null;
  }

  /** The day of the last person signed in here, if it is still this one */
  async dayOf(day: string): Promise<KeptDay | null> {
    const owner = localStorage.getItem(OWNER_KEY);
    if (!owner) return null;
    const kept = await this.read<KeptDay>('days', (store) => store.get(owner));
    return kept?.today.day === day ? kept : null;
  }

  async keepDay(day: KeptDay) {
    await this.write(['days'], (transaction) => {
      localStorage.setItem(OWNER_KEY, day.login);
      transaction.objectStore('days').put(day);
    });
  }

  async lesson(login: string, id: string): Promise<KeptLesson | null> {
    const find = (store: IDBObjectStore) => store.get([login, id]);
    return (await this.read<KeptLesson>('lessons', find)) ?? null;
  }

  async lessonsOf(login: string): Promise<KeptLesson[]> {
    const list = (store: IDBObjectStore) => store.getAll();
    const all = (await this.read<KeptLesson[]>('lessons', list)) ?? [];
    return all.filter((one) => one.login === login);
  }

  /**
   * Reads and writes one lesson at once: another tab, or the sending, can change it too. Null
   * removes it.
   */
  async change(
    login: string,
    id: string,
    decide: (former: KeptLesson | null) => KeptLesson | null,
  ) {
    await this.write(['lessons'], (transaction) => {
      const store = transaction.objectStore('lessons');
      const request = store.get([login, id]);
      request.onsuccess = () => {
        const next = decide(request.result ?? null);
        if (next) store.put(next);
        else store.delete([login, id]);
      };
    });
  }

  /**
   * Removes the lists of another day or of another person. A list that was not received stays,
   * without any name for somebody else.
   */
  async clean(login: string | null, today: string) {
    if (localStorage.getItem(OWNER_KEY) !== login)
      localStorage.removeItem(OWNER_KEY);
    await this.write(['days', 'lessons'], (transaction) => {
      each<KeptDay>(transaction.objectStore('days'), (one) =>
        one.login === login && one.today.day === today ? one : null,
      );
      each<KeptLesson>(transaction.objectStore('lessons'), (one) => {
        if (isTooOld(one.day, today)) return null;
        if (one.login === login && one.day === today) return one;
        if (!hasToStay(one)) return null;
        return one.login === login ? one : withoutNames(one);
      });
    });
  }

  private async read<Result>(
    name: string,
    ask: (store: IDBObjectStore) => IDBRequest,
  ): Promise<Result | null> {
    const base = await this.open();
    if (!base) return null;
    return answerOf(ask(base.transaction(name).objectStore(name)));
  }

  private async write(
    names: string[],
    act: (transaction: IDBTransaction) => void,
  ) {
    const base = await this.open();
    if (!base) return;
    const transaction = base.transaction(names, 'readwrite');
    act(transaction);
    await endOf(transaction);
  }

  private open(): Promise<IDBDatabase | null> {
    if (this.shared.isShared()) return Promise.resolve(null);
    this.opening ??= this.create().catch(() => null);
    return this.opening;
  }

  private create() {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('days', { keyPath: 'login' });
      request.result.createObjectStore('lessons', { keyPath: ['login', 'id'] });
    };
    return answerOf(request);
  }
}

function each<Row>(
  store: IDBObjectStore,
  decide: (row: Row) => Row | null,
): void {
  const request = store.openCursor();
  request.onsuccess = () => {
    const cursor = request.result;
    if (!cursor) return;
    const next = decide(cursor.value);
    if (!next) cursor.delete();
    else if (next !== cursor.value) cursor.update(next);
    cursor.continue();
  };
}
