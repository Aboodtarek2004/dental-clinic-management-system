import { Component, computed, inject, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClinicStore } from '../../core/clinic-store';
import { LanguageService } from '../../core/i18n/language';
import { blankShare, type ShareInput, splitInsurance } from '../../core/insurance-shares';
import { addInsuranceRow, policiesOn } from '../../core/policies';
import { Icon } from '../../ui/icon';

@Component({
  selector: 'insurance-split',
  imports: [FormsModule, Icon],
  templateUrl: './insurance-split.html',
  styleUrl: './insurance-split.css',
})
export class InsuranceSplit {
  readonly store = inject(ClinicStore);
  readonly i18n = inject(LanguageService);
  readonly patientId = input.required<string>();
  readonly date = input.required<string>();
  readonly total = input.required<number>();
  readonly rows = model.required<ShareInput[]>();
  readonly policies = computed(() => policiesOn(this.store.data(), this.patientId(), this.date()));
  readonly selected = computed(() => new Set(this.rows().map((r) => r.policyId)));
  readonly split = computed(() => splitInsurance(this.rows(), this.total()));
  update(index: number, patch: Partial<ShareInput>) {
    this.rows.update((rows) => rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }
  select(index: number, id: string) {
    const p = this.policies().find((p) => p.id === id);
    this.update(index, {
      policyId: p?.id ?? '',
      provider: undefined,
      member: undefined,
      mode: 'percent',
      value: p?.percent || null,
    });
  }
  mode(index: number, mode: ShareInput['mode']) {
    const current = this.split().rows[index].amount;
    this.update(index, {
      mode,
      value:
        mode === 'amount'
          ? current / 1000
          : this.total() > 0
            ? Math.round((10000 * current) / this.total()) / 100
            : null,
    });
  }
  add() {
    this.rows.update((rows) => addInsuranceRow(rows, this.policies()));
  }
  remove(index: number) {
    this.rows.update((rows) =>
      rows.length === 1 ? [blankShare()] : rows.filter((_, i) => i !== index),
    );
  }
}
