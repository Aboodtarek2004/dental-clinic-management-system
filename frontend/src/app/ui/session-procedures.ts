import { Component, computed, inject, input, model } from '@angular/core';
import { LanguageService } from '../core/i18n/language';
import type { Plan } from '../core/models';
import { acceptsSessions, procedureRows } from '../core/plan-sessions';

@Component({
  selector: 'session-procedures',
  template: `
    <fieldset>
      <legend>{{ i18n.t('Procedures completed in this session') }}</legend>
      <div class="options">
        @for (row of rows(); track row.id) {
          <label [class.chosen]="ids().includes(row.id)">
            <input
              type="checkbox"
              [value]="row.id"
              [checked]="ids().includes(row.id)"
              (change)="toggle(row.id)"
            />
            <span>
              <strong dir="auto">{{ row.label }}</strong>
              @if (row.tooth) {
                · {{ i18n.t('Tooth') }} <bdi>{{ row.tooth }}</bdi>
              }
            </span>
          </label>
        } @empty {
          <small>{{ i18n.t('No open procedures') }}</small>
        }
      </div>
    </fieldset>
    <small>{{
      i18n.t(
        'Check only finished procedures. Leave the rest open and describe progress in the note.'
      )
    }}</small>
  `,
  styles: `
    fieldset {
      margin: 0;
      border: 0;
      padding: 0;
      min-width: 0;
    }
    legend {
      padding: 0;
      font-weight: 650;
      font-size: 0.9rem;
      margin-bottom: 5px;
    }
    .options {
      display: grid;
      gap: 7px;
      grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr));
    }
    label {
      cursor: pointer;
      display: flex;
      gap: 10px;
      align-items: center;
      padding: 9px 12px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: var(--surface);
      font-size: 0.9rem;
      overflow-wrap: anywhere;
    }
    label.chosen {
      border-color: var(--blue);
      background: var(--blue-wash);
      color: var(--navy);
    }
    input[type='checkbox'] {
      width: 18px;
      height: 18px;
      min-height: 0;
      margin: 0;
      flex-shrink: 0;
      accent-color: var(--blue);
    }
    small {
      display: block;
      font-weight: 400;
    }
    fieldset + small {
      margin-block-start: 6px;
      color: var(--muted);
      line-height: 1.5;
    }
  `,
})
export class SessionProcedures {
  readonly plan = input.required<Plan>();
  readonly ids = model.required<string[]>();
  readonly i18n = inject(LanguageService);
  readonly rows = computed(() => {
    const plan = this.plan();
    return procedureRows(plan).filter((r) => acceptsSessions(plan, r));
  });
  toggle(id: string) {
    this.ids.update((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  }
}
