import { PagedTable } from '../../ui/paged-table';
import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ClinicStore } from '../../core/clinic-store';
import { LanguageService } from '../../core/i18n/language';
import { LabOrderAction } from './order-action';
import {
  LabOrder,
  labDeadline,
  labActionLabels,
  labCorrectionTargets,
  nextLabStatuses,
} from '../../core/laboratory';
import { Badge } from '../../ui/badge';
import { Icon } from '../../ui/icon';

@Component({
  selector: 'lab-order-table',
  imports: [RouterLink, PagedTable, Badge, Icon, LabOrderAction],
  templateUrl: './lab-order-table.html',
  styleUrl: './lab-order-table.css',
})
export class LabOrderTable {
  readonly store = inject(ClinicStore);
  readonly i18n = inject(LanguageService);
  readonly orders = input.required<LabOrder[]>();
  readonly showPatient = input(true);
  readonly showLaboratory = input(true);
  readonly deadline = labDeadline;
  readonly updating = signal<{ order: LabOrder; action: 'status' | 'correct' } | null>(null);
  readonly correctable = computed(
    () =>
      new Set(
        this.orders()
          .filter((order) => labCorrectionTargets(order, this.store.role()).length)
          .map((order) => order.id),
      ),
  );
  readonly labels = labActionLabels;
  readonly next = nextLabStatuses;
}
