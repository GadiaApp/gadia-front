import { provideHttpClient } from '@angular/common/http';
import {
  ApplicationConfig,
  isDevMode,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  provideRouter,
  TitleStrategy,
  withComponentInputBinding,
  withDisabledInitialNavigation,
  withRouterConfig,
} from '@angular/router';

import { provideServiceWorker } from '@angular/service-worker';

import { TabTitle } from '@core/tab-title';

import { routes } from './app.routes';

/**
 * The first page is chosen by App, once the API has said who is signed in.
 *
 * The service worker only keeps the code of the application, so that it opens without a network.
 * The answers of the API never go through it.
 */
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withDisabledInitialNavigation(),
      withRouterConfig({ resolveNavigationPromiseOnError: true }),
    ),
    provideHttpClient(),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
    { provide: TitleStrategy, useExisting: TabTitle },
  ],
};
