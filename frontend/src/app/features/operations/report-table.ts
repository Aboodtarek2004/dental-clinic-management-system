import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ReportSection } from '../../core/account-reports';
import { LanguageService } from '../../core/i18n/language';

type Sort = { index: number; direction: 'ascending' | 'descending' };

@Component({
  selector: 'report-table',
  imports: [RouterLink],
  templateUrl: './report-table.html',
  styleUrl: './report-table.css',
})
export class ReportTable {
  readonly i18n = inject(LanguageService);
  readonly section = input.required<ReportSection>();
  // The locally generated daily ledger supplies exact period totals in fils.
  readonly totals = input<number[]>();
  readonly order = linkedSignal<ReportSection, Sort | null>({
    source: this.section,
    computation: () => null,
  });
  readonly numeric = computed(() => {
    const { columns, rows } = this.section();
    return columns.map(
      (_, index) => rows.length > 0 && rows.every((row) => typeof row[index] === 'number'),
    );
  });
  readonly rows = computed(() => {
    const original = this.section().rows;
    const sort = this.order();
    if (!sort) return original;
    const sign = sort.direction === 'ascending' ? 1 : -1;
    // Sort a copy so charts, exports and the original chronological order remain intact.
    return [...original].sort((a, b) => sign * (Number(a[sort.index]) - Number(b[sort.index])));
  });
  toggle(index: number, viewport: HTMLElement) {
    this.order.update((sort) => {
      if (sort?.index !== index) return { index, direction: 'descending' };
      return sort.direction === 'descending' ? { index, direction: 'ascending' } : null;
    });
    viewport.scrollTop = 0;
  }
}
