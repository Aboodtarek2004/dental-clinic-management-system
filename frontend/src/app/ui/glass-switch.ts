import { Component, inject } from '@angular/core';
import { AppearanceService } from '../core/appearance';
import { LanguageService } from '../core/i18n/language';

@Component({
  selector: 'ui-glass-switch',
  template: `
    <button
      type="button"
      role="switch"
      [attr.aria-checked]="appearance.settings().glass"
      aria-label="Liquid Glass"
      [title]="i18n.t('Glass effect') + ' · Liquid Glass'"
      (click)="appearance.toggleGlass()"
    >
      <i class="lens" aria-hidden="true"></i>
      <span dir="ltr">Liquid Glass</span>
      <i class="slider" aria-hidden="true"></i>
    </button>
  `,
  styleUrl: './glass-switch.css',
})
export class GlassSwitch {
  readonly appearance = inject(AppearanceService);
  readonly i18n = inject(LanguageService);
}
