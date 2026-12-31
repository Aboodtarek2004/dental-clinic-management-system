import { Component, inject, input } from '@angular/core';
import { LanguageService } from '../../core/i18n/language';
import { Icon } from '../../ui/icon';

@Component({
  selector: 'review-brand',
  imports: [Icon],
  template: `
    @if (publicPage()) {
      <img src="tooth-mark.svg" alt="" width="42" height="42" />
    } @else {
      <span class="brand-mark"><ui-icon name="tooth" /></span>
    }
    <span class="identity">
      <small>{{ i.t('Dental Clinic OS') }}</small>
      <strong
        ><bdi>{{ title() || i.t('Session review') }}</bdi></strong
      >
    </span>
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 11px;
      min-width: 0;
      letter-spacing: normal;
    }
    img,
    .brand-mark {
      flex: none;
    }
    .identity {
      display: grid;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    small {
      font-weight: 600;
      font-size: 0.78rem;
      line-height: 1.5;
    }
    strong {
      font-size: 1.13rem;
      font-weight: 750;
      color: var(--ink);
      line-height: 1.4;
    }
  `,
})
export class ReviewBrand {
  readonly i = inject(LanguageService);
  readonly publicPage = input(false);
  readonly title = input('');
}
