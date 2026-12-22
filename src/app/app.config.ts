import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';
import { provideTranslateService } from '@ngx-translate/core';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Reuses the prerendered home screen, and replays clicks made before the app started
    provideClientHydration(withEventReplay()),
    provideTranslateService({ fallbackLang: 'en' }),
  ],
};
