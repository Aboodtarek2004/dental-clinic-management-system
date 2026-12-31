import { provideHttpClient, withNoXsrfProtection } from '@angular/common/http';
import { inject, provideAppInitializer } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { LanguageService } from '../../core/i18n/language';
import { PatientReview, REVIEW_TOKEN } from './patient-review';

export const start = (token: string) =>
  bootstrapApplication(PatientReview, {
    providers: [
      provideHttpClient(withNoXsrfProtection()),
      { provide: REVIEW_TOKEN, useValue: token },
      provideAppInitializer(() => inject(LanguageService).initialize()),
    ],
  });
