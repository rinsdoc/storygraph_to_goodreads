import { ApplicationConfig, mergeApplicationConfig } from '@angular/core';
import { provideRouter } from '@angular/router';
import { RenderMode, provideServerRendering, withRoutes } from '@angular/ssr';

import { App } from './app';
import { appConfig } from './app.config';

/**
 * Only used at build time, to prerender the home screen of each language. The routes just
 * tell Angular which pages to write: the app has no router outlet, and the browser gets no router.
 */
const serverConfig: ApplicationConfig = {
  providers: [
    provideRouter([
      { path: '', pathMatch: 'full', component: App },
      { path: 'es', component: App },
    ]),
    provideServerRendering(withRoutes([{ path: '**', renderMode: RenderMode.Prerender }])),
  ],
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
