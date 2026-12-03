import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  provideRouter,
  TitleStrategy,
  withComponentInputBinding,
  withInMemoryScrolling,
} from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { ClinicStore } from './core/clinic-store';
import { routes } from './app.routes';
import { LanguageService } from './core/i18n/language';
import { ClinicPageTitle } from './core/i18n/page-title';
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(),
    provideAppInitializer(() => inject(ClinicStore).initialize()),
    provideAppInitializer(() => inject(LanguageService).initialize()),
    { provide: TitleStrategy, useClass: ClinicPageTitle },
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'top' }),
    ),
  ],
};
