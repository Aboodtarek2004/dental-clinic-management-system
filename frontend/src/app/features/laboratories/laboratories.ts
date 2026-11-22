import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ClinicStore } from '../../core/clinic-store';
import { LanguageService } from '../../core/i18n/language';
import { searchText } from '../../core/i18n/search';
import {
  LabOrder,
  labDeadline,
  labNeedsAttention,
  labStatuses,
  labTotals,
  openLabOrder,
} from '../../core/laboratory';
import { Feedback } from '../../ui/feedback';
import { Icon } from '../../ui/icon';
import { LabOrderTable } from './lab-order-table';
import { LaboratoryEditor } from './laboratory-editor';
import { DeletedRecords } from '../../ui/deleted-records';

@Component({
  selector: 'app-laboratories',
  imports: [FormsModule, RouterLink, Icon, LabOrderTable, LaboratoryEditor, DeletedRecords],
  templateUrl: './laboratories.html',
  styleUrl: './laboratories.css',
})
export class Laboratories {
  readonly store = inject(ClinicStore);
  readonly i18n = inject(LanguageService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly feedback = inject(Feedback);
  readonly view = input<string>();
  readonly filter = input<string>();
  readonly query = signal('');
  readonly status = signal('');
  readonly laboratory = signal('');
  readonly adding = signal(false);
  readonly statuses = labStatuses;
  readonly counters = [
    { key: 'active', label: 'Open orders', icon: 'clipboard' },
    { key: 'due', label: 'Due within 7 days', icon: 'calendar' },
    { key: 'late', label: 'Overdue', icon: 'clock' },
    { key: 'revision', label: 'Revision required', icon: 'activity' },
  ] as const;
  matches(o: LabOrder, key: string | undefined): boolean {
    const today = this.store.today();
    switch (key) {
      case 'active':
        return openLabOrder(o);
      case 'due':
        return labDeadline(o, today) === 'Due within 7 days';
      case 'late':
        return labDeadline(o, today) === 'Overdue';
      case 'revision':
        return o.status === 'Revision required';
      case 'follow-up':
        return labNeedsAttention(o, today, this.store.role());
      default:
        return true;
    }
  }
  readonly metrics = computed(() =>
    this.counters.map((c) => ({
      ...c,
      count: this.store.labOrders().filter((o) => this.matches(o, c.key)).length,
    })),
  );
  readonly list = computed(() => {
    const term = searchText(this.query());
    const labs = this.store.laboratoryMap();
    return this.store
      .labOrders()
      .filter(
        (o) =>
          this.matches(o, this.filter()) &&
          (!this.status() || o.status === this.status()) &&
          (!this.laboratory() || o.laboratoryId === this.laboratory()) &&
          searchText(
            [
              o.id,
              this.store.patientName(o.patientId),
              o.planId,
              labs.get(o.laboratoryId)?.name,
              this.i18n.label(o.workType),
            ].join(' '),
          ).includes(term),
      )
      .sort(
        (a, b) =>
          Number(openLabOrder(b)) - Number(openLabOrder(a)) || a.dueDate.localeCompare(b.dueDate),
      );
  });
  readonly directoryQuery = signal('');
  readonly directory = computed(() => {
    const term = searchText(this.directoryQuery());
    return this.store
      .data()
      .laboratories.filter((l) =>
        searchText(
          [l.name, l.contact, l.phone, l.email, ...l.services.map((s) => this.i18n.label(s))].join(
            ' ',
          ),
        ).includes(term),
      )
      .map((lab) => {
        const orders = this.store.labOrders().filter((o) => o.laboratoryId === lab.id);
        return { lab, count: orders.length, balance: labTotals(orders).balance };
      });
  });
  setFilter(filter: string): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { filter: filter || null },
      queryParamsHandling: 'merge',
    });
  }
  saved(id: string): void {
    this.adding.set(false);
    this.feedback.show('Laboratory saved.');
    void this.router.navigate(['/laboratories/directory', id]);
  }
}
