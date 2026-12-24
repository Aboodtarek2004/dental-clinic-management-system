import { Component, inject, model } from '@angular/core';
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
  styles:
    '.procedure-row{display:grid;grid-template-columns:minmax(0,2fr) minmax(130px,.9fr) minmax(75px,.7fr) auto;gap:8px;align-items:end}.procedure-row input{width:100%;min-width:0}.procedure-row label{font-size:.82rem;display:grid;gap:4px}@media(max-width:510px){.procedure-row{grid-template-columns:1fr 1fr auto}.procedure-row label:first-child{grid-column:1/-1}}',
})
export class ProcedureEditor {
  readonly i18n = inject(LanguageService);
  readonly items = model.required<Procedure[]>();
  readonly fils = toFils;
  readonly general = ['Cleaning', 'Orthodontics', 'Checkup', 'Consultation'];
  add(): void {
    this.items.update((items) => [...items, blankProcedure()]);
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
