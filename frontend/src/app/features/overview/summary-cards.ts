import { Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../../core/i18n/language';
import { Icon } from '../../ui/icon';

export interface SummaryCard {
  tone: 'sky' | 'violet' | 'mint' | 'rose' | 'blue' | 'amber';
  icon: string;
  label: string;
  value: string;
  currency?: boolean;
  detail: string;
  path: string;
  params?: Record<string, string>;
}
@Component({
  selector: 'app-summary-cards',
  imports: [Icon, RouterLink],
  templateUrl: './summary-cards.html',
  styleUrl: './summary-cards.css',
})
export class SummaryCards {
  readonly i18n = inject(LanguageService);
  readonly cards = input.required<readonly SummaryCard[]>();
}
