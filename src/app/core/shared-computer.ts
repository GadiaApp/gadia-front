import { Injectable } from '@angular/core';

const KEY = 'gadia-shared-until';
const SESSION_KEY = 'gadia-shared-session';

/**
 * One hour, as on the server, and a minute because their clocks do not start together
 */
const IDLE_MS = 61 * 60_000;

/**
 * When a shared computer must forget the person. All the tabs read the same moment, because an
 * activity in one of them keeps the session of the others.
 */
@Injectable({ providedIn: 'root' })
export class SharedComputer {
  /** "openedAt" names the session that has to end with this marker, and no other one */
  start(isShared: boolean, openedAt?: string) {
    this.stop();
    if (!isShared) return;
    this.postpone();
    if (openedAt) localStorage.setItem(SESSION_KEY, openedAt);
  }

  openedAt() {
    return localStorage.getItem(SESSION_KEY);
  }

  isShared() {
    return localStorage.getItem(KEY) !== null;
  }

  stop() {
    localStorage.removeItem(KEY);
    localStorage.removeItem(SESSION_KEY);
  }

  /** The server has just seen the person. Once the hour is over, it is too late. */
  extend() {
    if (localStorage.getItem(KEY) && !this.isOver()) this.postpone();
  }

  isOver(): boolean {
    const end = localStorage.getItem(KEY);
    return end !== null && Date.now() >= Number(end);
  }

  private postpone() {
    localStorage.setItem(KEY, String(Date.now() + IDLE_MS));
  }
}
