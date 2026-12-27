import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

const DISPLAY_ADDRESS = /^\/ecran\/?$/;
const RETRY_MS = 10_000;

/**
 * An information display is not a person: it starts alone, without the session, the menu nor
 * the pages of the application.
 */
async function startDisplay() {
  try {
    const display = await import('./app/features/display/start');
    await display.startDisplay();
  } catch {
    document.querySelector('gadia-root')!.textContent = 'En attente du réseau…';
    setTimeout(reloadOnceAnswered, RETRY_MS);
  }
}

/**
 * A part of the page did not arrive. Nobody is there to load it again, and a reload without
 * the server would leave the error of the browser on the screen.
 */
async function reloadOnceAnswered() {
  const answer = await fetch('/api/health/live').catch(() => null);
  if (answer?.ok) location.reload();
  else setTimeout(reloadOnceAnswered, RETRY_MS);
}

if (DISPLAY_ADDRESS.test(location.pathname)) startDisplay();
else bootstrapApplication(App, appConfig).catch((err) => console.error(err));
