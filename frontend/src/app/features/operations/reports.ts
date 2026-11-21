import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { MessageKey } from '../../core/i18n/arabic';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { monthStart, shiftDay, shiftMonth, startOfWeek } from '../../core/date';
import { balances } from '../../core/finance';
import { downloadBlob } from '../../core/download';
import { Icon } from '../../ui/icon';
type Period = 'Day' | 'Week' | 'Month';
interface Section {
  title: MessageKey;
  columns: MessageKey[];
  rows: (string | number)[][];
}
@Component({ selector: 'app-reports', imports: [FormsModule, Icon], templateUrl: './reports.html' })
export class Reports {
  readonly i18n = inject(LanguageService);
  readonly store = inject(ClinicStore);
  readonly periods: Period[] = ['Day', 'Week', 'Month'];
  readonly period = signal<Period>('Week');
  readonly date = signal(this.store.today());
  readonly exporting = signal(false);
  readonly error = signal('');
  readonly range = computed(() => {
    const date = this.date() || this.store.today();
    const period = this.period();
    if (period === 'Day') return { start: date, end: date };
    if (period === 'Week') {
      const start = startOfWeek(date);
      return { start, end: shiftDay(start, 6) };
    }
    return { start: monthStart(date), end: shiftDay(shiftMonth(date, 1), -1) };
  });
  readonly result = computed(() => {
    const s = this.store.data();
    const { start, end } = this.range();
    const inRange = (day: string) => day >= start && day <= end;
    const visits = s.appointments.filter((a) => inRange(a.date));
    const payments = s.invoices.flatMap((i) => i.payments).filter((p) => inRange(p.date));
    const revenue = payments.reduce((n, p) => n + p.amount, 0);
    const registrations = s.patients.filter((p) => inRange(p.registered)).length;
    const balancesNow = s.invoices.reduce((sum, i) => sum + balances(i).patientBalance, 0);
    const dentistCounts = new Map<
      string,
      { scheduled: number; completed: number; missed: number }
    >();
    const procedures = new Map<string, number>();
    for (const a of visits) {
      const counts = dentistCounts.get(a.dentistId) ?? { scheduled: 0, completed: 0, missed: 0 };
      counts.scheduled++;
      if (a.status === 'Completed') {
        counts.completed++;
        procedures.set(a.type, (procedures.get(a.type) ?? 0) + 1);
      }
      if (a.status === 'Cancelled' || a.status === 'No-Show') counts.missed++;
      dentistCounts.set(a.dentistId, counts);
    }
    const invoices = new Map(s.invoices.map((i) => [i.id, i]));
    const claims = s.claims.filter((c) => {
      const i = invoices.get(c.invoiceId);
      return i && inRange(i.date);
    });
    const sections: Section[] = [
      {
        title: 'Dentist activity',
        columns: ['Dentist', 'Visits', 'Completed', 'Cancelled or missed'],
        rows: [...dentistCounts].map(([id, c]) => [
          this.store.staffName(id),
          c.scheduled,
          c.completed,
          c.missed,
        ]),
      },
      {
        title: 'Procedures completed',
        columns: ['Visit type', 'Completed'],
        rows: [...procedures]
          .sort((a, b) => b[1] - a[1])
          .map(([type, count]) => [this.i18n.label(type), count]),
      },
      {
        title: 'Payments received',
        columns: ['Payer', 'Receipts', 'Received (JOD)'],
        rows: ['Patient', 'Insurer'].map((payer) => {
          const rows = payments.filter((p) => p.payer === payer);
          return [
            this.i18n.label(payer),
            rows.length,
            rows.reduce((n, p) => n + p.amount, 0) / 1000,
          ];
        }),
      },
      {
        title: 'Insurance by invoice date',
        columns: ['Claim', 'Status', 'Requested (JOD)', 'Approved (JOD)'],
        rows: claims.map((c) => [
          c.id,
          this.i18n.label(c.status),
          c.requested / 1000,
          c.approved / 1000,
        ]),
      },
      {
        title: 'Material consumption',
        columns: ['Material', 'Units used', 'Cost (JOD)'],
        rows: s.inventory
          .map((i) => {
            const used = i.movements
              .filter((m) => inRange(m.date) && m.delta < 0)
              .reduce((n, m) => n - m.delta, 0);
            return [i.name, used, (used * i.unitCost) / 1000] as [string, number, number];
          })
          .filter((row) => row[1] > 0),
      },
      {
        title: 'Expired stock at period end',
        columns: ['Material', 'Batch', 'Expiry date'],
        rows: s.inventory
          .filter((i) => i.expiry <= end)
          .map((i) => [i.name, i.batch, this.i18n.date(i.expiry)]),
      },
    ];
    return { revenue, visits: visits.length, registrations, balancesNow, sections };
  });
  print(): void {
    window.print();
  }
  async export(): Promise<void> {
    this.exporting.set(true);
    this.error.set('');
    try {
      const { default: writeExcel } = await import('write-excel-file/universal');
      const { start, end } = this.range();
      const r = this.result();
      const rightToLeft = this.i18n.language() === 'ar';
      const sheets = [
        {
          sheet: this.i18n.t('Summary'),
          rightToLeft,
          data: [
            [this.i18n.t('Dental Clinic OS'), this.i18n.date(start), this.i18n.date(end)],
            [this.i18n.t('Revenue (JOD)'), r.revenue / 1000],
            [this.i18n.t('Appointments'), r.visits],
            [this.i18n.t('New patients'), r.registrations],
            [this.i18n.t('Current patient balances (JOD)'), r.balancesNow / 1000],
          ],
          columns: [{ width: 33 }, { width: 18 }, { width: 18 }],
        },
        ...r.sections.map((s) => ({
          sheet: this.i18n.t(s.title).slice(0, 31),
          rightToLeft,
          data: [s.columns.map((c) => this.i18n.t(c)), ...s.rows],
          columns: s.columns.map((_, i) => ({ width: i === 0 ? 30 : 22 })),
        })),
      ];
      const blob = await writeExcel(sheets).toBlob();
      downloadBlob(blob, 'clinic-report-' + start + '-to-' + end + '.xlsx');
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.exporting.set(false);
    }
  }
}
