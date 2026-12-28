import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { allergyAlerts } from '../core/allergies';
import { AllergySeverity, AllergyStatus } from '../core/models';
import { ClinicStore } from '../core/clinic-store';
import { LanguageService } from '../core/i18n/language';
@Component({
  selector: 'ui-allergy-alert',
  imports: [RouterLink],
  template: `@if (rows().length) {
    @if (compact()) {
      <a
        class="caution"
        [routerLink]="['/patients', patientId()]"
        [queryParams]="{ section: 'allergies' }"
        [title]="summary()"
        >{{ i18n.t('Allergies') }} · {{ i18n.number(rows().length) }}</a
      >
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
  readonly compact = input(false);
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
