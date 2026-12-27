import { provideHttpClient } from '@angular/common/http';
import {
  ErrorHandler,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { loadSheet } from '@gadia/aether-ui';
import displays from '@gadia/aether-ui/displays.css' with { loader: 'file' };

import { DisplayApp } from './display-app';
import { DisplayErrors } from './display-errors';

/** Starts the page of an information display, with the sheet of its parts */
export async function startDisplay() {
  await loadSheet(displays);
  return bootstrapApplication(DisplayApp, {
    providers: [
      provideBrowserGlobalErrorListeners(),
      provideHttpClient(),
      { provide: ErrorHandler, useExisting: DisplayErrors },
    ],
  });
}
