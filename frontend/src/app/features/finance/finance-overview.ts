import { QueryStatus } from '../../ui/query-status';
import { financeOverviewQuery } from './finance-overview.api';
import { Component, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { financialSummary } from '../../core/accounts';
import { Icon } from '../../ui/icon';
import { RevenueChart } from '../overview/revenue-chart';
import { PlotCard } from '../../ui/charts/plot-card';
import { ring } from '../../ui/charts/plot';
import { receiptsByDay } from '../overview/revenue-series';
import { AccountNav, AccountView } from './account-ui';
@Component({
  selector: 'app-finance-overview',
  imports: [QueryStatus, AccountNav, RouterLink, Icon, RevenueChart, PlotCard],
  templateUrl: './finance-overview.html',
})
export class FinanceOverview extends AccountView {
  readonly remote = financeOverviewQuery(this.store.today);
  readonly summary = computed(() =>
    this.remote ? this.remote.value()!.summary : financialSummary(this.store.data()),
  );
  readonly costMix = computed(() => {
    const s = this.summary();
    const values = [s.operating, s.consumed, s.earned, s.lab.cost];
    return ring(
      this.i18n.t('Operating costs by source'),
      'JOD',
      ['Operating expenses', 'Inventory consumption', 'Doctor earnings', 'Laboratory expenses'].map(
        (name, n) => ({ text: this.i18n.label(name), values: [values[n] / 1000] }),
      ),
    );
  });
  readonly collections = computed(() =>
    this.remote
      ? new Map(Object.entries(this.remote.value()!.receipts))
      : receiptsByDay(this.store.invoices()),
  );
  readonly metrics = computed(() => {
    const s = this.summary();
    return [
      { label: 'Invoiced revenue', amount: s.revenue, icon: 'file', path: '/billing' },
      { label: 'Patient collections', amount: s.patient, icon: 'coins', path: '/billing' },
      { label: 'Operating expenses', amount: s.operating, icon: 'card', path: '/finance/expenses' },
      {
        label: 'Inventory consumption',
        amount: s.consumed,
        icon: 'box',
        path: '/finance/reports',
        report: 'consumption',
      },
    ];
  });
  readonly debts = computed(() => {
    const s = this.summary();
    return [
      { label: 'Supplier balances', amount: s.suppliers, path: '/finance/supplier-balances' },
      { label: 'Doctor balances', amount: s.doctors, path: '/finance/compensation' },
      { label: 'Unpaid clinic expenses', amount: s.unpaidExpenses, path: '/finance/expenses' },
      {
        label: 'Laboratory balances',
        amount: s.lab.balance,
        path: '/finance/reports',
        report: 'laboratory',
      },
    ];
  });
  readonly flows = computed(() => {
    const s = this.summary();
    return [
      {
        label: 'Cash inflows',
        amount: s.inflows,
        details: [
          { name: 'Patient collections', value: s.patient },
          { name: 'Insurer collections', value: s.insurer },
        ],
      },
      {
        label: 'Cash outflows',
        amount: s.outflows,
        details: [
          { name: 'Supplier payments', value: s.supplierPaid },
          { name: 'Doctor payments', value: s.doctorPaid },
          { name: 'Expense payments', value: s.expensesPaid },
          { name: 'Laboratory payments', value: s.lab.paid },
        ],
      },
    ];
  });
  width(amount: number) {
    return (100 * amount) / Math.max(1, this.summary().inflows, this.summary().outflows);
  }
}
