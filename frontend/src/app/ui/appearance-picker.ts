import { Component, inject, output } from '@angular/core';
import { AppearanceService } from '../core/appearance';
import { LanguageService } from '../core/i18n/language';
import { Dialog } from './dialog';
import { Icon } from './icon';

@Component({
  selector: 'ui-appearance-picker',
  imports: [Dialog, Icon],
  templateUrl: './appearance-picker.html',
  styleUrl: './appearance-picker.css',
})
export class AppearancePicker {
  readonly i18n = inject(LanguageService);
  readonly appearance = inject(AppearanceService);
  readonly dismissed = output<void>();
  readonly options = [
    { id: 'blue', label: 'Classic blue' },
    { id: 'ice', label: 'Ice blue' },
  ] as const;
}
