import { Component, inject, input, model } from '@angular/core';
import { initials } from '../core/date';
import { LanguageService } from '../core/i18n/language';
import { Icon } from './icon';

@Component({
  selector: 'ui-record-tools',
  imports: [Icon],
  template: `
    <h2>
      {{ heading() }} <bdi class="record-count" aria-live="polite">{{ i18n.number(count()) }}</bdi>
    </h2>
    <div class="inline no-print">
      @if (searchLabel()) {
        <div class="searchbox">
          <ui-icon name="search" />
          <input
            #search
            type="search"
            [attr.aria-label]="searchLabel()"
            [placeholder]="placeholder() || searchLabel()"
            [value]="query()"
            (input)="query.set(search.value)"
          />
        </div>
      }
      <ng-content />
    </div>
  `,
})
export class RecordTools {
  readonly i18n = inject(LanguageService);
  readonly heading = input.required<string>();
  readonly count = input.required<number>();
  readonly searchLabel = input('');
  readonly placeholder = input('');
  readonly query = model('');
}

@Component({
  selector: 'ui-initials',
  host: {
    class: 'avatar small',
    'aria-hidden': 'true',
    '[attr.data-tint]': 'key().charCodeAt(key().length - 1) % 5',
  },
  template: '{{ initials(name()) }}',
})
export class Initials {
  readonly initials = initials;
  readonly name = input.required<string>();
  readonly key = input.required<string>();
}
