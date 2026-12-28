import { GlassSwitch } from './glass-switch';
import { Component, inject, output } from '@angular/core';
import {
  displayModes,
  AppearanceService,
  palettes,
  patterns,
  densities,
  sidebarIcons,
  sidebarStyles,
} from '../core/appearance';
import { LanguageService } from '../core/i18n/language';
import { Dialog } from './dialog';
import { Icon } from './icon';

@Component({
  selector: 'ui-appearance-picker',
  imports: [Dialog, Icon, GlassSwitch],
  templateUrl: './appearance-picker.html',
  styleUrl: './appearance-picker.css',
})
export class AppearancePicker {
  readonly i18n = inject(LanguageService);
  readonly appearance = inject(AppearanceService);
  readonly dismissed = output<void>();
  readonly modes = displayModes;
  readonly options = palettes;
  readonly patterns = patterns;
  readonly densities = densities;
  readonly sidebarIcons = sidebarIcons;
  readonly sidebarStyles = sidebarStyles;
}
