import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { accountReportOptions, accountReports } from '../../core/account-reports';
import { clinicActivityReport, laboratoryExpenseReport } from '../../core/clinic-reports';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { monthStart, shiftDay, shiftMonth, startOfWeek } from '../../core/date';
import { LanguageService } from '../../core/i18n/language';
import { Icon } from '../../ui/icon';
import { AccountNav } from '../finance/account-ui';
import { downloadReportWorkbook, type ReportMetric, type ReportScope } from './report-workbook';

type Period = 'Day' | 'Week' | 'Month';

@Component({
  selector: 'app-reports',
  imports: [FormsModule, Icon, RouterLink, AccountNav],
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
  protected readonly reportOptions = accountReportOptions;
  readonly labOnly = computed(() => this.report() === 'laboratory');
  private readonly selectedLaboratoryId = computed(() =>
    this.labOnly() ? this.laboratory() : undefined,
  );
  private readonly selectedAccount = computed(
    () => accountReportOptions.find((option) => option.key === this.report())?.key,
  );
  protected readonly scope = computed<ReportScope>(() => {
    if (this.labOnly()) return 'laboratory';
    return this.financePage || this.selectedAccount() ? 'finance' : 'clinic';
  });

  readonly periods: Period[] = ['Day', 'Week', 'Month'];
  readonly period = signal<Period>('Week');
  readonly date = signal(this.store.today());
  readonly exporting = signal(false);
  readonly error = signal('');
  readonly range = computed(() => {
    const date = this.date() || this.store.today();
    switch (this.period()) {
      case 'Day':
        return { start: date, end: date };
      case 'Week': {
        const start = startOfWeek(date);
        return { start, end: shiftDay(start, 6) };
      }
      case 'Month':
        return { start: monthStart(date), end: shiftDay(shiftMonth(date, 1), -1) };
    }
  });

  private readonly clinicReport = computed(() =>
    clinicActivityReport(this.store.data(), this.range(), this.i18n, (id) =>
      this.store.staffName(id),
    ),
  );
  private readonly labReport = computed(() => {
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
  private readonly accounts = computed(() => {
    const { start, end } = this.range();
    return accountReports(
      this.store.data(),
      start,
      end,
      (key) => this.i18n.label(key),
      (day) => this.i18n.date(day),
    );
  });

  readonly result = computed(() => {
    const clinic = this.clinicReport();
    const lab = this.labReport();
    const totals = { ...clinic.summary, labSummary: lab.totals };
    if (this.labOnly()) return { ...totals, sections: [lab.byLaboratory, lab.byOrder] };
    const accounts = this.accounts();
    const selected = this.selectedAccount();
    if (selected) return { ...totals, sections: [accounts[selected]] };
    const activity = this.financePage ? [] : clinic.sections;
    return { ...totals, sections: [lab.byLaboratory, ...activity, ...Object.values(accounts)] };
  });

  protected readonly metrics = computed((): ReportMetric[] => {
    switch (this.scope()) {
      case 'finance':
        return [];
      case 'laboratory': {
        const { cost, paid, balance } = this.result().labSummary;
        return [
          { label: 'Costs in period (JOD)', value: cost / 1000 },
          { label: 'Paid in period (JOD)', value: paid / 1000 },
          { label: 'Closing balance (JOD)', value: balance / 1000 },
        ];
      }
      case 'clinic': {
        const { revenue, visits, registrations, balancesNow } = this.result();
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
    if (this.exporting()) return;
    this.exporting.set(true);
    this.error.set('');
    try {
      const laboratoryId = this.selectedLaboratoryId();
      await downloadReportWorkbook(
        {
          scope: this.scope(),
          range: this.range(),
          sections: this.result().sections,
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
