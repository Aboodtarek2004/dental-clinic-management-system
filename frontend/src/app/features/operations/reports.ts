import { QueryStatus } from '../../ui/query-status';
import { reportQuery, salaryReport } from './reports.api';
import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ReportTable } from './report-table';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  accountReport,
  accountReportOptions,
  type AccountReportKind,
} from '../../core/account-reports';
import { clinicActivityReport, laboratoryExpenseReport } from '../../core/clinic-reports';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { validDate } from '../../core/account-store';
import { PlotCard } from '../../ui/charts/plot-card';
import type { Plot } from '../../ui/charts/plot';
import { ActivityMap } from './activity-map';
import {
  clinicTrend,
  appointmentMix,
  cashActivity,
  sessionTime,
  recordedExpenses,
  registrations,
} from './report-activity';
import { periods, Period, reportRange, movePeriod, comparableRange } from './report-period';
import { accountCards, sectionPlots } from './section-plots';
import { LanguageService } from '../../core/i18n/language';
import { Icon } from '../../ui/icon';
import { AccountNav } from '../finance/account-ui';
import { downloadReportWorkbook, type ReportMetric, type ReportScope } from './report-workbook';

@Component({
  selector: 'app-reports',
  imports: [
    RouterLink,
    QueryStatus,
    FormsModule,
    Icon,
    ReportTable,
    AccountNav,
    PlotCard,
    ActivityMap,
  ],
  styleUrl: './reports.css',
  templateUrl: './reports.html',
})
export class Reports {
  readonly report = input<string>();
  readonly laboratory = input<string>();
  readonly i18n = inject(LanguageService);
  readonly store = inject(ClinicStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly financePage = this.route.snapshot.data['area'] === 'Finance';
  protected readonly pageTitle = this.financePage ? 'Financial reports' : 'Clinic reports';
  protected readonly reportOptions = computed(() =>
    this.store.commissions()
      ? accountReportOptions
      : accountReportOptions.filter((o) => o.key !== 'earnings' && o.key !== 'payments'),
  );
  readonly labOnly = computed(() => this.report() === 'laboratory');
  private readonly selectedLaboratoryId = computed(() =>
    this.labOnly() ? this.laboratory() : undefined,
  );
  protected readonly selectedAccount = computed(
    () => this.reportOptions().find((option) => option.key === this.report())?.key,
  );
  protected readonly scope = computed<ReportScope>(() => {
    if (this.labOnly()) return 'laboratory';
    return this.financePage || this.selectedAccount() ? 'finance' : 'clinic';
  });

  readonly periods = periods;
  readonly tables = signal(false);
  readonly period = signal<Period>('Month');
  readonly date = signal(this.store.today());
  readonly exporting = signal(false);
  readonly error = signal('');
  readonly anchor = computed(() => (validDate(this.date()) ? this.date() : this.store.today()));
  readonly range = computed(() => reportRange(this.anchor(), this.period()));
  readonly priorRange = computed(() =>
    reportRange(movePeriod(this.anchor(), this.period(), -1), this.period()),
  );
  readonly ongoing = computed(
    () => this.store.today() >= this.range().start && this.store.today() < this.range().end,
  );
  readonly comparable = computed(() =>
    this.ongoing()
      ? comparableRange(this.priorRange(), this.period(), this.store.today())
      : this.priorRange(),
  );
  readonly comparisonLabel = computed(() =>
    this.ongoing()
      ? {
          Day: 'Previous day',
          Week: 'Same period last week',
          Month: 'Same period last month',
          Year: 'Same period last year',
        }[this.period()]
      : this.previousLabel(),
  );
  readonly previousLabel = computed(
    () =>
      ({
        Day: 'Previous day',
        Week: 'Previous week',
        Month: 'Previous month',
        Year: 'Previous year',
      })[this.period()],
  );
  move(step: number) {
    const next = movePeriod(this.anchor(), this.period(), step);
    if (validDate(next)) this.date.set(next);
  }
  readonly activity = computed(() =>
    this.store
      .data()
      .appointments.filter((v) => v.date >= this.range().start && v.date <= this.range().end),
  );
  readonly flow = computed(() =>
    cashActivity(this.store.data(), this.range(), this.period(), this.i18n),
  );
  private financeValues(range: ReturnType<typeof reportRange>) {
    const flow =
      range === this.range()
        ? this.flow()
        : cashActivity(this.store.data(), range, this.period(), this.i18n);
    const bills = this.store
      .data()
      .expenses.filter((e) => e.date >= range.start && e.date <= range.end)
      .reduce((n, e) => n + e.amount, 0);
    return [flow.income, flow.out, flow.net, bills].map((v) => v / 1000);
  }
  readonly prior = computed(() => {
    if (
      this.remote ||
      this.selectedAccount() ||
      this.labOnly() ||
      this.range().start > this.store.today()
    )
      return [];
    const r = this.comparable();
    if (this.financePage) return this.financeValues(r);
    const data = this.store.data();
    const within = (d: string) => d >= r.start && d <= r.end;
    const income = data.invoices.reduce(
      (n, item) => n + item.payments.reduce((v, p) => v + (within(p.date) ? p.amount : 0), 0),
      0,
    );
    return [
      income / 1000,
      // Bookings include later dates, so compare them with the entire previous period.
      data.appointments.filter(
        (v) => v.date >= this.priorRange().start && v.date <= this.priorRange().end,
      ).length,
      data.patients.filter((p) => within(p.registered)).length,
    ];
  });
  readonly plots = computed<Plot[]>(() => {
    const sections = this.sections(),
      i = this.i18n;
    const forTitle = (title: string) =>
      sections.filter((s) => s.title === title).flatMap((s) => sectionPlots(s, i));
    if (this.selectedAccount() || this.labOnly() || this.remote)
      return sections.flatMap((s) => sectionPlots(s, i));
    const cash = this.flow();
    if (this.financePage)
      return [
        cash.trend,
        cash.uses,
        ...forTitle('Expenses'),
        ...(this.period() === 'Day'
          ? []
          : [recordedExpenses(this.store.data(), this.range(), this.period(), i)]),
        ...forTitle('Laboratory expenses'),
        ...forTitle('Doctor earnings').slice(0, 1),
        cash.sources,
      ];
    const visits = this.activity();
    return [
      clinicTrend(visits, this.range(), this.period(), i),
      appointmentMix(visits, i),
      ...(this.period() === 'Day' ? [] : [sessionTime(visits, this.range(), this.period(), i)]),
      ...forTitle('Dentist activity'),
      registrations(this.store.data(), this.range(), this.period(), i),
      ...forTitle('Session timing'),
      ...forTitle('Procedures completed'),
      cash.trend,
      cash.sources,
    ];
  });
  readonly showTables = computed(() => this.tables() || !this.plots().length);
  readonly cards = computed<readonly { label: string; value: number; suffix?: string }[]>(() => {
    const kind = this.selectedAccount(),
      s = this.sections()[0];
    return kind && s && !this.metrics().length ? accountCards(kind, s) : this.metrics();
  });
  readonly cardIcons = computed(() =>
    this.scope() === 'clinic'
      ? ['wallet', 'calendar', 'user-plus', 'card']
      : this.labOnly()
        ? ['laboratory', 'check-ring', 'clock']
        : ['coins', 'card', 'activity', 'receipt'],
  );
  readonly abs = Math.abs;
  readonly activePlots = computed(() =>
    this.plots().filter((c) => c.points.some((p) => p.values.some((v) => v !== 0))),
  );
  readonly selectedTitle = computed(
    () => this.reportOptions().find((o) => o.key === this.selectedAccount())?.title,
  );
  readonly selectedLabName = computed(
    () => this.store.laboratoryMap().get(this.selectedLaboratoryId() ?? '')?.name,
  );

  private readonly clinicReport = computed(() =>
    clinicActivityReport(this.store.data(), this.range(), this.i18n, (id) =>
      this.store.staffName(id),
    ),
  );
  readonly labReport = computed(() => {
    const laboratoryId = this.selectedLaboratoryId();
    const orders = this.store.data().labOrders;
    const laboratories = this.store.laboratoryMap();
    return laboratoryExpenseReport(
      laboratoryId ? orders.filter((order) => order.laboratoryId === laboratoryId) : orders,
      this.range(),
      (id) => laboratories.get(id)?.name ?? id,
      (id) => this.store.patientName(id),
    );
  });
  readonly remote = reportQuery(() => {
    const filters: Record<string, string> = {
      ...this.range(),
      scope: this.scope(),
      language: this.i18n.language(),
    };
    const kind = this.selectedAccount(),
      lab = this.selectedLaboratoryId();
    if (kind) filters['kind'] = kind;
    if (lab) filters['laboratoryId'] = lab;
    return filters;
  });
  readonly ready = computed(() => !this.remote || this.remote.hasValue());
  private readonly remoteReport = computed(() => {
    if (!this.remote?.hasValue()) return undefined;
    const report = this.remote.value();
    return this.store.commissions() ? report : salaryReport(report, this.i18n);
  });
  readonly sections = computed(() => {
    if (this.remote) return this.remoteReport()?.sections ?? [];
    if (this.labOnly()) {
      const lab = this.labReport();
      return [lab.byLaboratory, lab.byOrder];
    }
    const { start, end } = this.range();
    const data = this.store.data();
    const build = (key: AccountReportKind) =>
      accountReport(
        key,
        data,
        start,
        end,
        (text) => this.i18n.label(text),
        (day) => this.i18n.date(day),
      );
    const selected = this.selectedAccount();
    if (selected) return [build(selected)];
    return [
      this.flow().section,
      this.labReport().byLaboratory,
      ...(this.financePage ? [] : this.clinicReport().sections),
      ...this.reportOptions().map(({ key }) => build(key)),
    ];
  });

  protected readonly metrics = computed((): ReportMetric[] => {
    if (this.remote) return this.remoteReport()?.metrics ?? [];
    switch (this.scope()) {
      case 'finance': {
        if (this.selectedAccount()) return [];
        const values = this.financeValues(this.range());
        const labels = [
          'Cash inflows (JOD)',
          'Cash outflows (JOD)',
          'Net cash flow (JOD)',
          'Expenses recorded (JOD)',
        ] as const;
        return labels.map((label, n) => ({ label, value: values[n] }));
      }
      case 'laboratory': {
        const { cost, paid, balance } = this.labReport().totals;
        return [
          { label: 'Costs in period (JOD)', value: cost / 1000 },
          { label: 'Paid in period (JOD)', value: paid / 1000 },
          { label: 'Closing balance (JOD)', value: balance / 1000 },
        ];
      }
      case 'clinic': {
        const { revenue, visits, registrations, balancesNow } = this.clinicReport().summary;
        return [
          { label: 'Collections (JOD)', value: revenue / 1000, suffix: 'JOD' },
          { label: 'Appointments', value: visits },
          { label: 'New patients', value: registrations },
          {
            label: 'Current patient balances',
            exportLabel: 'Current patient balances (JOD)',
            value: balancesNow / 1000,
            suffix: 'JOD',
          },
        ];
      }
    }
  });

  chooseReport(report: string): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { report: report || null },
    });
  }

  chooseLaboratory(laboratory: string): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { laboratory: laboratory || null },
      queryParamsHandling: 'merge',
    });
  }

  print(): void {
    window.print();
  }

  async export(): Promise<void> {
    if (this.exporting() || !this.ready()) return;
    this.exporting.set(true);
    this.error.set('');
    try {
      const laboratoryId = this.selectedLaboratoryId();
      await downloadReportWorkbook(
        {
          scope: this.scope(),
          range: this.range(),
          sections: this.sections(),
          metrics: this.metrics(),
          laboratoryName: laboratoryId
            ? (this.store.laboratoryMap().get(laboratoryId)?.name ?? '')
            : undefined,
        },
        this.i18n,
      );
    } catch (reason) {
      this.error.set(errorText(reason));
    } finally {
      this.exporting.set(false);
    }
  }
}
