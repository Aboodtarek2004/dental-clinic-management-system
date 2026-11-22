import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ClinicStore } from '../../core/clinic-store';
import { LanguageService } from '../../core/i18n/language';
import { labTotals } from '../../core/laboratory';
import { Feedback } from '../../ui/feedback';
import { Icon } from '../../ui/icon';
import { LabOrderTable } from './lab-order-table';
import { LabFiles } from './lab-files';
import { LaboratoryEditor } from './laboratory-editor';

@Component({
  selector: 'app-laboratory-profile',
  imports: [RouterLink, Icon, LabOrderTable, LabFiles, LaboratoryEditor],
  templateUrl: './laboratory-profile.html',
})
export class LaboratoryProfile {
  readonly id = input.required<string>();
  readonly store = inject(ClinicStore);
  readonly i18n = inject(LanguageService);
  readonly feedback = inject(Feedback);
  readonly editing = signal(false);
  readonly lab = computed(() => this.store.laboratoryMap().get(this.id()));
  readonly orders = computed(() =>
    this.store
      .labOrders()
      .filter((o) => o.laboratoryId === this.id())
      .sort((a, b) => b.createdDate.localeCompare(a.createdDate)),
  );
  readonly totals = computed(() => labTotals(this.orders()));
  readonly payments = computed(() =>
    this.orders()
      .flatMap((order) => order.payments.map((payment) => ({ order, payment })))
      .sort((a, b) => b.payment.date.localeCompare(a.payment.date)),
  );
}
