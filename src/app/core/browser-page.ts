import { Injectable } from '@angular/core';

/**
 * What the browser does for the page. Opening an address loads everything again: nothing that
 * was in memory stays, and nothing is asked first, because a closed session must not wait.
 */
@Injectable({ providedIn: 'root' })
export class BrowserPage {
  private isForced = false;

  open(address: string) {
    this.isForced = true;
    location.assign(address);
  }

  /** The browser asks before the person closes or reloads the page, while this is true */
  confirmLeaving(isNeeded: () => boolean) {
    window.addEventListener('beforeunload', (event) => {
      if (!this.isForced && isNeeded()) event.preventDefault();
    });
  }

  /** Tells whether the person accepted */
  ask(question: string) {
    return confirm(question);
  }

  print() {
    print();
  }

  /** Puts a text in a file, among the downloads of the person */
  save(fileName: string, content: string) {
    const address = URL.createObjectURL(
      new Blob([content], { type: 'text/csv;charset=utf-8' }),
    );
    const link = document.createElement('a');
    link.href = address;
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(address), 60_000);
  }

  /** Tells whether the browser accepted */
  async copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  reload() {
    this.isForced = true;
    location.reload();
  }
}
