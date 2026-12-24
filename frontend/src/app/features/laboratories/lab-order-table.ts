import { Component, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ClinicStore } from '../../core/clinic-store';
import { LanguageService } from '../../core/i18n/language';
import { LabOrderAction } from './order-action';
import { LabOrder, labDeadline, labActionLabels, nextLabStatuses } from '../../core/laboratory';
import { Badge } from '../../ui/badge';

@Component({
  selector: 'lab-order-table',
  imports: [RouterLink, Badge, LabOrderAction],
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
  readonly updating = signal<LabOrder | null>(null);
  readonly labels = labActionLabels;
  readonly next = nextLabStatuses;
}
