import { Component, computed, inject, input, output } from '@angular/core';
import { toothArches } from '../core/dentition';
import { Condition } from '../core/models';
import { LanguageService } from '../core/i18n/language';

@Component({
  selector: 'ui-tooth-chart',
  templateUrl: './tooth-chart.html',
  styleUrl: './tooth-chart.css',
})
export class ToothChart {
  readonly i18n = inject(LanguageService);
  readonly primary = input(false);
  readonly selected = input.required<number[]>();
  readonly conditions = input<ReadonlyMap<number, Condition>>(new Map());
  readonly picked = output<number>();
  readonly arches = computed(() => toothArches(this.primary()));
  glyph(t: number): string {
    if (this.conditions().get(t) === 'Missing') return 'missing';
    const p = t % 10;
    if (p < 3) return 'incisor';
    if (p === 3) return 'canine';
    return !this.primary() && p < 6 ? 'premolar' : 'molar';
  }
}
