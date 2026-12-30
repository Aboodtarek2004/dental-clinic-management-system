import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { LanguageService } from '../core/i18n/language';
import { Icon } from './icon';

@Component({
  selector: 'ui-paged-table',
  imports: [Icon],
  styleUrl: './paged-table.css',
  template: `
    <div class="table-scroll" #start [attr.tabindex]="pages() > 1 ? -1 : null">
      <ng-content />
    </div>
    @if (pages() > 1) {
      <nav class="pager no-print" [attr.aria-label]="label()">
        <span aria-live="polite">{{
          i18n.t('{range} of {total}', {
            range:
              '⁦' +
              i18n.number(offset() + 1) +
              '–' +
              i18n.number(offset() + visible().length) +
              '⁩',
            total: i18n.number(rows().length),
          })
        }}</span>
        <div class="buttons">
          <button
            type="button"
            [attr.aria-label]="i18n.t('Previous')"
            [title]="i18n.t('Previous')"
            [disabled]="page() === 1"
            (click)="go(page() - 1, start)"
          >
            <ui-icon name="chevron-left" />
          </button>
          @for (n of numbers(); track $index) {
            @if (n) {
              <button
                type="button"
                [attr.aria-current]="page() === n ? 'page' : null"
                [attr.aria-label]="i18n.t('Go to page {page}', { page: i18n.number(n) })"
                (click)="go(n, start)"
              >
                {{ i18n.number(n) }}
              </button>
            } @else {
              <span aria-hidden="true">…</span>
            }
          }
          <button
            type="button"
            [attr.aria-label]="i18n.t('Next')"
            [title]="i18n.t('Next')"
            [disabled]="page() === pages()"
            (click)="go(page() + 1, start)"
          >
            <ui-icon name="chevron-right" />
          </button>
        </div>
      </nav>
    }
  `,
})
export class PagedTable<T> {
  readonly i18n = inject(LanguageService);
  readonly label = input.required<string>();
  readonly rows = input.required<readonly T[]>();
  private readonly size = 12;
  // Filtering replaces the source list. Page changes never change the source or its totals.
  readonly page = linkedSignal({ source: this.rows, computation: () => 1 });
  readonly pages = computed(() => Math.ceil(this.rows().length / this.size));
  readonly offset = computed(() => (this.page() - 1) * this.size);
  readonly visible = computed(() => this.rows().slice(this.offset(), this.offset() + this.size));
  readonly numbers = computed(() => {
    const last = this.pages();
    if (last <= 7) return Array.from({ length: last }, (_, i) => i + 1);
    const p = this.page();
    if (p <= 4) return [1, 2, 3, 4, 5, 0, last];
    if (p >= last - 3) return [1, 0, last - 4, last - 3, last - 2, last - 1, last];
    return [1, 0, p - 1, p, p + 1, 0, last];
  });
  go(n: number, start: HTMLElement) {
    this.page.set(n);
    start.focus({ preventScroll: true });
    start.scrollIntoView?.({ block: 'start' });
  }
}
