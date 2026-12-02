import { Component, inject, input, output } from '@angular/core';
import { LanguageService } from '../core/i18n/language';
import { apiError } from '../core/api/api-client';
@Component({
  selector: 'ui-query-status',
  template: `
    @if (error(); as reason) {
      <p class="message error" role="alert">{{ i18n.label(message(reason)) }}</p>
      <button type="button" class="btn" (click)="retry.emit()">{{ i18n.t('Try again') }}</button>
    } @else {
      <p role="status" class="message">{{ i18n.label('Loading workspace…') }}</p>
    }
  `,
})
export class QueryStatus {
  readonly i18n = inject(LanguageService);
  readonly error = input<unknown>();
  readonly retry = output<void>();
  message(reason: unknown) {
    return apiError(reason).message;
  }
}
