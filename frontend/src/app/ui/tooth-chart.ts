import { conditionName } from '../core/contracts';
import { ToothProblem, Condition } from '../core/models';
import { Component, computed, inject, input, output } from '@angular/core';
import { toothArches, toothSymbol } from '../core/dentition';
import { LanguageService } from '../core/i18n/language';

@Component({
  selector: 'ui-tooth-chart',
  templateUrl: './tooth-chart.html',
  styleUrl: './tooth-chart.css',
})
export class ToothChart {
  readonly conditionName = conditionName;
  readonly i18n = inject(LanguageService);
  readonly primary = input(false);
  readonly selected = input.required<number[]>();
  readonly conditions = input<ReadonlyMap<number, Condition>>(new Map());
  readonly picked = output<number>();
  readonly arches = computed(() => toothArches(this.primary()));
  glyph(t: number): string {
    const problem = this.conditions().get(t);
    if (problem === ToothProblem.Missing || problem === ToothProblem.Extracted) return 'missing';
    return toothSymbol(t);
  }
}
