import { inject, Injectable } from '@angular/core';

import { Response } from './api-client';
import {
  Author,
  isSame,
  knownOf,
  Noted,
  PupilEntry,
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

/** What the person has chosen for a pupil, and the version of the note that they had seen */
export interface KeptNote {
  pupilId: string;
  noted: Noted;
  seen: number;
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
  draft: KeptNote[];
  isCorrecting: boolean;

  /** The oldest first */
  waiting: WaitingSending[];

  /** Code of the refusal of the server, until the person has read it */
  refusal: string | null;
}

/**
 * How long the list of somebody else stays. The server takes it for seven days: later, its
 * author still learns that it did not arrive.
 */
const KEPT_FOR_DAYS = 30;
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
  const merged = {
    ...body,
    pupils: mergePupils(last.body.pupils, body.pupils),
  };
  return [...waiting.slice(0, -1), { body: merged, isTried: false }];
}

/** What several lists say in the end, each pupil with the first note that was seen */
function mergePupils(former: PupilEntry[], next: PupilEntry[]) {
  const entries = new Map(former.map((one) => [one.pupilId, one]));
  for (const entry of next) {
    const seen = entries.get(entry.pupilId)?.seen ?? entry.seen;
    entries.set(entry.pupilId, { ...entry, seen });
  }
  return [...entries.values()];
}

/** The lists that wait, as notes to look at again. Without the names, nothing can be shown. */
export function notesOf({ content, waiting }: KeptLesson): KeptNote[] {
  const pupils = new Map(content?.pupils.map((pupil) => [pupil.id, pupil]));
  return waiting
    .reduce<PupilEntry[]>((all, { body }) => mergePupils(all, body.pupils), [])
    .filter((entry) => {
      const pupil = pupils.get(entry.pupilId);
      return pupil && !isSame(entry, knownOf(pupil));
    })
    .map(({ pupilId, seen, state, lateMinutes, exit }) => ({
      pupilId,
      seen,
      noted: { state, lateMinutes, exit },
    }));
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

  /** The browser has refused to write, when it is full for example */
  private isRefused = false;

  async canKeep() {
    return !this.isRefused && (await this.open()) !== null;
  }

  /** Without waiting: who has left something here */
  owner() {
    return localStorage.getItem(OWNER_KEY);
  }

  /** The day of the last person signed in here, if it is still this one */
  async dayOf(day: string): Promise<KeptDay | null> {
    const owner = this.owner();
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
   * removes it. Tells whether it was written.
   */
  async change(
    login: string,
    id: string,
    decide: (former: KeptLesson | null) => KeptLesson | null,
  ) {
    return this.write(['lessons'], (transaction) => {
      const store = transaction.objectStore('lessons');
      const request = store.get([login, id]);
      request.onsuccess = () => {
        const next = decide(request.result ?? null);
        try {
          if (next) store.put(next);
          else store.delete([login, id]);
        } catch {
          transaction.abort();
        }
      };
    });
  }

  /**
   * Removes the lists of another day or of another person. A list that was not received stays,
   * without any name. The server alone tells its author that it comes too late: the clock of a
   * device can be wrong.
   */
  async clean(login: string | null, today: string) {
    if (this.owner() !== login) localStorage.removeItem(OWNER_KEY);
    await this.write(['days', 'lessons'], (transaction) => {
      each<KeptDay>(transaction.objectStore('days'), (one) =>
        one.login === login && one.today.day === today ? one : null,
      );
      each<KeptLesson>(transaction.objectStore('lessons'), (one) => {
        const isMine = one.login === login;
        if (isMine && one.day === today) return one;
        const isOver = !isMine && isTooOld(one.day, today);
        return isOver || !hasToStay(one) ? null : withoutNames(one);
      });
    });
  }

  private async read<Result>(
    name: string,
    ask: (store: IDBObjectStore) => IDBRequest,
  ): Promise<Result | null> {
    return this.attempt((base) =>
      answerOf(ask(base.transaction(name).objectStore(name))),
    );
  }

  private async write(
    names: string[],
    act: (transaction: IDBTransaction) => void,
  ): Promise<boolean> {
    const isWritten = await this.attempt(async (base) => {
      const transaction = base.transaction(names, 'readwrite');
      act(transaction);
      await endOf(transaction);
      return true;
    });
    if (!isWritten && !this.shared.isShared()) this.isRefused = true;
    return isWritten === true;
  }

  /** A browser can close the store of a page that sleeps: it is opened again, once */
  private async attempt<Result>(
    work: (base: IDBDatabase) => Promise<Result>,
  ): Promise<Result | null> {
    for (let tries = 0; tries < 2; tries++) {
      const base = await this.open();
      if (!base) return null;
      try {
        return await work(base);
      } catch {
        this.opening = null;
      }
    }
    return null;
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
