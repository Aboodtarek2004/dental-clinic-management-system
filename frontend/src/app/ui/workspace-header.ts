import { DemoPicker } from './demo-picker';
import { AppearanceService } from '../core/appearance';
import { GlassSwitch } from './glass-switch';
import { isRunning } from '../core/visit-timing';
import { AppointmentStatus } from '../core/models';
import { QueryStatus } from './query-status';
import { alertsQuery } from '../features/alerts/alerts.api';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ClinicStore } from '../core/clinic-store';
import { labNeedsAttention } from '../core/laboratory';
import { initials } from '../core/date';
import { LanguageService } from '../core/i18n/language';
import { Dialog } from './dialog';
import { Icon } from './icon';
import { LanguageSwitch } from './language-switch';
import { WorkspaceSearch } from './workspace-search';

@Component({
  selector: 'ui-workspace-header',
  imports: [
    DemoPicker,
    GlassSwitch,
    QueryStatus,
    Dialog,
    Icon,
    LanguageSwitch,
    RouterLink,
    WorkspaceSearch,
  ],
  templateUrl: './workspace-header.html',
  styleUrl: './workspace-header.css',
})
export class WorkspaceHeader {
  readonly appearance = inject(AppearanceService);
  readonly i18n = inject(LanguageService);
  readonly store = inject(ClinicStore);
  readonly title = input.required<string>();
  readonly menu = output<void>();
  readonly profiles = output<void>();
  readonly searching = signal(false);
  readonly alertsOpen = signal(false);
  readonly initials = initials;
  readonly searchLabel = computed(() => {
    if (this.store.role() === 'Clinic administrator')
      return this.i18n.t('Search patients, appointments, invoices…');
    return this.store.finance()
      ? this.i18n.t('Search invoices')
      : this.i18n.t('Search patients and appointments…');
  });
  readonly remote = alertsQuery(this.store.today);
  readonly alerts = computed(() => {
    const counts = this.remote?.hasValue() ? this.remote.value() : undefined;
    if (this.remote && !counts) return [];
    const rows = [];
    if (this.store.role() !== 'Accountant')
      rows.push({
        label: this.i18n.t('Laboratory orders needing follow-up'),
        count:
          counts?.labFollowUp ??
          this.store
            .labOrders()
            .filter((o) => labNeedsAttention(o, this.store.today(), this.store.role())).length,
        icon: 'laboratory',
        path: '/laboratories',
        params: { filter: 'follow-up' },
      });
    if (this.store.finance())
      rows.push({
        label: this.i18n.t('Pending insurance claims'),
        count: counts?.pendingClaims ?? this.store.pendingClaims().length,
        icon: 'shield',
        path: '/insurance',
        params: { filter: 'pending' },
      });
    if (this.store.role() === 'Clinic administrator')
      rows.push({
        label: this.i18n.t('Low-stock items'),
        count: counts?.lowStock ?? this.store.lowStock().length,
        icon: 'box',
        path: '/inventory',
        params: { filter: 'low' },
      });
    if (!this.store.finance())
      rows.push({
        label: this.i18n.t('Appointments awaiting confirmation today'),
        count:
          counts?.pendingVisits ??
          this.store
            .visits()
            .filter(
              (v) =>
                v.date === this.store.today() &&
                !isRunning(v) &&
                v.status === AppointmentStatus.Pending,
            ).length,
        icon: 'calendar',
        path: '/appointments',
        params: { date: this.store.today() },
      });
    return rows.filter((row) => row.count > 0);
  });
}
