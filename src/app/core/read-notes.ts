import { inject, Injectable, signal } from '@angular/core';

import { Session } from './session';
import { SharedComputer } from './shared-computer';

const KEY = 'gadia-read';

/** Enough for the notes of the home page, whoever uses this browser */
const MOST = 300;

/**
 * Notes of the home page that a person has read, on this device only. Nothing is written on a
 * shared computer: the note then comes back at the next visit.
 */
@Injectable({ providedIn: 'root' })
export class ReadNotes {
  private readonly session = inject(Session);
  private readonly shared = inject(SharedComputer);
  private readonly read = signal(this.load());

  has(id: string) {
    return this.read().includes(this.nameOf(id));
  }

  add(id: string) {
    this.read.update((read) => [...read, this.nameOf(id)].slice(-MOST));
    if (!this.shared.isShared())
      localStorage.setItem(KEY, JSON.stringify(this.read()));
  }

  private nameOf(id: string) {
    return `${this.session.account()?.login} ${id}`;
  }

  private load(): string[] {
    try {
      const read: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
      return Array.isArray(read) ? read : [];
    } catch {
      return [];
    }
  }
}
