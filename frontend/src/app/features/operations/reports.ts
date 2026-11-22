import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { MessageKey } from '../../core/i18n/arabic';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { monthStart, shiftDay, shiftMonth, startOfWeek } from '../../core/date';
import { balances } from '../../core/finance';
import { labExpenseActivity } from '../../core/laboratory';
import { downloadBlob } from '../../core/download';
import { Icon } from '../../ui/icon';
import { AccountNav } from '../finance/account-ui';
import { accountReports, accountReportNames, ReportSection } from '../../core/account-reports';
type Period = 'Day' | 'Week' | 'Month';
type Section = ReportSection;
@Component({
  selector: 'app-reports',
  imports: [FormsModule, Icon, RouterLink, AccountNav],
  templateUrl: './reports.html',
})
export class Reports {
  readonly i18n = inject(LanguageService);
  readonly store = inject(ClinicStore);
  readonly report = input<string>();
  readonly laboratory = input<string>();
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly labOnly = computed(() => this.report() === 'laboratory');
  readonly financePage = this.route.snapshot.data['area'] === 'Finance';
  readonly kinds = Object.entries(accountReportNames);
  readonly selectedKind = computed(
    () =>
      this.kinds.find(([key]) => key === this.report())?.[0] as
        keyof typeof accountReportNames | undefined,
  );
  readonly periods: Period[] = ['Day', 'Week', 'Month'];
  chooseReport(report: string) {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { report: report || null },
    });
  }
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
    const labRows = s.labOrders
      .filter((o) => !this.labOnly() || !this.laboratory() || o.laboratoryId === this.laboratory())
      .map((o) => ({ order: o, ...labExpenseActivity(o, start, end) }))
      .filter((r) => r.cost || r.paid || r.balance);
    const ledgers = new Map<string, { cost: number; paid: number; balance: number }>();
    const labSummary = { cost: 0, paid: 0, balance: 0 };
    for (const row of labRows) {
      const id = row.order.laboratoryId;
      const ledger = ledgers.get(id) ?? { cost: 0, paid: 0, balance: 0 };
      for (const key of ['cost', 'paid', 'balance'] as const) {
        ledger[key] += row[key];
        labSummary[key] += row[key];
      }
      ledgers.set(id, ledger);
    }
    const labColumns: MessageKey[] = [
      'Costs in period (JOD)',
      'Paid in period (JOD)',
      'Closing balance (JOD)',
    ];
    const labSection: Section = {
      title: 'Laboratory expenses',
      columns: ['Laboratory', ...labColumns],
      rows: [...ledgers].map(([id, r]) => [
        this.store.laboratoryMap().get(id)?.name ?? id,
        r.cost / 1000,
        r.paid / 1000,
        r.balance / 1000,
      ]),
    };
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
      labSection,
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
        title: 'Expired stock at period end',
        columns: ['Material', 'Batch', 'Expiry date'],
        rows: s.inventory
          .filter((i) => i.expiry <= end)
          .map((i) => [i.name, i.batch, this.i18n.date(i.expiry)]),
      },
    ];
    const accounts = accountReports(
      s,
      start,
      end,
      (k) => this.i18n.label(k),
      (d) => this.i18n.date(d),
    );
    const kind = this.selectedKind();
    const orderSection: Section = {
      title: 'Expenses by laboratory order',
      columns: ['Laboratory order', 'Patient', 'Treatment plan', ...labColumns],
      rows: labRows.map(({ order, cost, paid, balance }) => [
        order.id,
        this.store.patientName(order.patientId),
        order.planId,
        cost / 1000,
        paid / 1000,
        balance / 1000,
      ]),
    };
    return {
      revenue,
      visits: visits.length,
      registrations,
      balancesNow,
      labSummary,
      sections: this.labOnly()
        ? [labSection, orderSection]
        : kind
          ? [accounts[kind]]
          : this.financePage
            ? [labSection, ...Object.values(accounts)]
            : [...sections, ...Object.values(accounts)],
    };
  });
  print(): void {
    window.print();
  }
  chooseLaboratory(laboratory: string): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { laboratory: laboratory || null },
      queryParamsHandling: 'merge',
    });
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
            [
              this.i18n.t(this.labOnly() ? 'Laboratory expense report' : 'Dental Clinic OS'),
              this.i18n.date(start),
              this.i18n.date(end),
            ],
            ...(this.labOnly() && this.laboratory()
              ? [
                  [
                    this.i18n.t('Laboratory'),
                    this.store.laboratoryMap().get(this.laboratory()!)?.name ?? '',
                  ],
                ]
              : []),
            ...(this.labOnly()
              ? [
                  [this.i18n.t('Costs in period (JOD)'), r.labSummary.cost / 1000],
                  [this.i18n.t('Paid in period (JOD)'), r.labSummary.paid / 1000],
                  [this.i18n.t('Closing balance (JOD)'), r.labSummary.balance / 1000],
                ]
              : [
                  [this.i18n.label('Collections (JOD)'), r.revenue / 1000],
                  [this.i18n.t('Appointments'), r.visits],
                  [this.i18n.t('New patients'), r.registrations],
                  [this.i18n.t('Current patient balances (JOD)'), r.balancesNow / 1000],
                ]),
          ],
          columns: [{ width: 33 }, { width: 18 }, { width: 18 }],
        },
        ...r.sections.map((s) => ({
          sheet: this.i18n.label(s.title).slice(0, 31),
          rightToLeft,
          data: [s.columns.map((c) => this.i18n.label(c)), ...s.rows],
          columns: s.columns.map((_, i) => ({ width: i === 0 ? 30 : 22 })),
        })),
      ];
      const selectedSheets =
        (this.financePage || this.selectedKind()) && !this.labOnly() ? sheets.slice(1) : sheets;
      const blob = await writeExcel(selectedSheets).toBlob();
      downloadBlob(
        blob,
        (this.labOnly()
          ? 'laboratory-expenses-'
          : this.financePage || this.selectedKind()
            ? 'financial-report-'
            : 'clinic-report-') +
          start +
          '-to-' +
          end +
          '.xlsx',
      );
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.exporting.set(false);
    }
  }
}
