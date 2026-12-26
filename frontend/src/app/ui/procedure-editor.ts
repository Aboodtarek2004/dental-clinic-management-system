import { Component, inject, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '../core/i18n/language';
import { Procedure } from '../core/models';
import { toFils } from '../core/finance';
import { isFdiTooth } from '../core/dentition';
import { Icon } from './icon';
export const blankProcedure = (tooth: number | null = null): Procedure => ({
  label: '',
  tooth,
  fee: 0,
});
export function validRows(items: readonly Procedure[]): boolean {
  return (
    items.length > 0 &&
    items.every(
      (i) =>
        i.label.trim() &&
        Number.isSafeInteger(i.fee) &&
        i.fee >= 0 &&
        (i.tooth === null || isFdiTooth(i.tooth)),
    )
  );
}
@Component({
  selector: 'procedure-editor',
  imports: [FormsModule, Icon],
  templateUrl: './procedure-editor.html',
  styles: `
    .procedure-row {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(130px, 0.9fr) minmax(75px, 0.7fr) auto;
      gap: 8px;
      align-items: end;
    }
    .procedure-row.treatment {
      grid-template-columns:
        minmax(120px, 2fr) minmax(112px, 1fr) minmax(104px, 1fr) minmax(90px, 0.8fr)
        auto;
    }
    .procedure-row input {
      width: 100%;
      min-width: 0;
    }
    .procedure-row label {
      font-size: 0.82rem;
      display: grid;
      gap: 4px;
      min-width: 0;
    }
    @media (max-width: 650px) {
      .procedure-row,
      .procedure-row.treatment {
        grid-template-columns: 1fr 1fr auto;
      }
      .procedure-row label:first-child {
        grid-column: 1/-1;
      }
      .treatment label:first-child {
        grid-column: 1/2;
      }
      .treatment label:nth-child(2) {
        grid-column: 2/4;
      }
    }
  `,
})
export class ProcedureEditor {
  readonly i18n = inject(LanguageService);
  readonly items = model.required<Procedure[]>();
  readonly withSessions = input(false);
  readonly fils = toFils;
  readonly general = ['Cleaning', 'Orthodontics', 'Checkup', 'Consultation'];
  add(): void {
    const item = blankProcedure();
    if (this.withSessions()) item.expectedSessions = 1;
    this.items.update((items) => [...items, item]);
  }
  remove(index: number): void {
    this.items.update((items) => items.filter((_, i) => i !== index));
  }
  change(index: number, patch: Partial<Procedure>): void {
    this.items.update((items) =>
      items.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  }
}
