import { Component, inject, input, model } from '@angular/core';
import { LanguageService } from '../core/i18n/language';
import { Icon } from './icon';

interface StatusTab<T> {
  status: T;
  label: string;
  icon: string;
  count: number;
}

@Component({
  selector: 'ui-list-filters',
  imports: [Icon],
  host: { class: 'no-print' },
  styleUrl: './list-filters.css',
  template: `
    <div class="states" role="group" [attr.aria-label]="statusLabel()">
      @for (tab of tabs(); track tab.status) {
        <button
          type="button"
          [attr.aria-pressed]="status() === tab.status"
          (click)="status.set(tab.status)"
        >
          <ui-icon art="duotone" [name]="tab.icon" />
          {{ i18n.label(tab.label) }}
          <bdi>{{ i18n.number(tab.count) }}</bdi>
        </button>
      }
    </div>
    <div class="tools">
      <div class="searchbox">
        <ui-icon name="search" />
        <input
          #search
          type="search"
          [attr.aria-label]="searchLabel()"
          [placeholder]="placeholder()"
          [value]="query()"
          (input)="query.set(search.value)"
        />
      </div>
      <ng-content />
    </div>
  `,
})
export class ListFilters<T extends string | number> {
  readonly i18n = inject(LanguageService);
  readonly tabs = input.required<readonly StatusTab<T>[]>();
  readonly statusLabel = input.required<string>();
  readonly searchLabel = input.required<string>();
  readonly placeholder = input.required<string>();
  readonly query = model.required<string>();
  readonly status = model.required<T>();
}
