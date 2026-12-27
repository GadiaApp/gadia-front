import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

const DISPLAY_ADDRESS = /^\/ecran\/?$/;

/**
 * An information display is not a person: it starts alone, without the session, the menu nor
 * the pages of the application.
 */
async function start() {
  if (!DISPLAY_ADDRESS.test(location.pathname))
    return bootstrapApplication(App, appConfig);
  const { startDisplay } = await import('./app/features/display/start');
  return startDisplay();
}

start().catch((err) => console.error(err));
