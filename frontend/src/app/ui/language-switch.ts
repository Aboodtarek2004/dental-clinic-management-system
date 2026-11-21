import { Component, inject } from '@angular/core';
import { LanguageService } from '../core/i18n/language';
import { Icon } from './icon';

@Component({
  selector: 'ui-language-switch',
  imports: [Icon],
  styleUrl: './language-switch.css',
  template: `<span class="caption">{{ i18n.t('Language') }}</span>
    <button
      type="button"
      class="language-switch"
      [attr.lang]="i18n.language() === 'en' ? 'ar' : 'en'"
      (click)="i18n.setLanguage(i18n.language() === 'en' ? 'ar' : 'en')"
    >
      <ui-icon name="globe" />
      {{ i18n.language() === 'en' ? 'العربية' : 'English' }}
    </button>`,
})
export class LanguageSwitch {
  readonly i18n = inject(LanguageService);
}
