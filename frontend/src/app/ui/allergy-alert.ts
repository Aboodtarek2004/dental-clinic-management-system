import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { allergyAlerts } from '../core/allergies';
import { AllergySeverity, AllergyStatus } from '../core/models';
import { ClinicStore } from '../core/clinic-store';
import { LanguageService } from '../core/i18n/language';
import { Icon } from './icon';
@Component({
  selector: 'ui-allergy-alert',
  imports: [RouterLink, Icon],
  template: `@if (rows().length) {
    @if (compact()) {
      <a
        class="caution"
        [class.counter]="compact() === 'count'"
        [routerLink]="['/patients', patientId()]"
        [queryParams]="{ section: 'allergies' }"
        [title]="summary()"
        [attr.aria-label]="
          i18n.t('Allergies') + ' · ' + i18n.number(rows().length) + ' · ' + summary()
        "
      >
        @if (compact() === 'count') {
          <ui-icon name="alert" />
        } @else {
          {{ i18n.t('Allergies') }} ·
        }
        {{ i18n.number(rows().length) }}
      </a>
    } @else {
      <div class="message" role="status" [class.high]="rows()[0].severity === 3">
        <strong>{{ i18n.t('Allergies') }}</strong>
        @for (a of rows(); track a.id) {
          <span>
            · <bdi>{{ a.allergen }}</bdi> ({{ i18n.label(severity[a.severity]) }}
            @if (a.status === 0) {
              , {{ i18n.t('Status') }} {{ i18n.label(status[a.status]) }}
            }
            )</span
          >
        }
      </div>
    }
  }`,
  styles: `
    .caution {
      color: var(--negative);
      font-size: 0.78rem;
      font-weight: 680;
      display: inline-block;
      text-decoration: none;
      border-inline-start: 2px solid #dc6871;
      padding-inline-start: 5px;
    }
    .caution:hover {
      text-decoration: underline;
    }
    .counter {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      min-height: 24px;
      padding: 2px 7px;
      border: 0;
      border-radius: 8px;
      background: var(--negative-soft);
      font-variant-numeric: tabular-nums;
    }
    .counter:hover {
      outline: 1px solid currentColor;
      text-decoration: none;
    }
    :host {
      display: block;
    }
    :host:empty {
      display: none;
    }
    .message {
      background: var(--warning-soft);
      color: var(--warning);
      border-inline-start: 4px solid #c98a23;
      overflow-wrap: anywhere;
    }
    .high {
      background: var(--negative-soft);
      color: var(--negative);
      border-color: #c24048;
    }
  `,
})
export class AllergyAlert {
  readonly i18n = inject(LanguageService);
  readonly store = inject(ClinicStore);
  readonly compact = input<boolean | 'count'>(false);
  readonly summary = computed(() =>
    this.rows()
      .map((a) => a.allergen + ' · ' + this.i18n.label(this.severity[a.severity]))
      .join(', '),
  );
  readonly patientId = input.required<string>();
  readonly severity = AllergySeverity;
  readonly status = AllergyStatus;
  readonly rows = computed(() =>
    this.store.clinical()
      ? allergyAlerts(this.store.patient(this.patientId())?.allergies ?? [])
      : [],
  );
}
