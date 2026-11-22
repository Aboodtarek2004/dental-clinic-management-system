import { Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ClinicStore } from '../../core/clinic-store';
import { LanguageService } from '../../core/i18n/language';
import { LabOrder, labDeadline } from '../../core/laboratory';
import { Badge } from '../../ui/badge';

@Component({
  selector: 'lab-order-table',
  imports: [RouterLink, Badge],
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
}
