import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { searchText } from '../../core/i18n/search';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore } from '../../core/clinic-store';
import { balances } from '../../core/finance';
import { dateKey, initials, localDay } from '../../core/date';
import { ListFilters } from '../../ui/list-filters';
import { Icon } from '../../ui/icon';
import { InvoiceEditor } from './invoice-editor';
import { DeletedRecords } from '../../ui/deleted-records';

const invoiceStates = [
  { status: 'Unpaid', icon: 'unpaid', tone: 'rose' },
  { status: 'Partially paid', icon: 'partial', tone: 'amber' },
  { status: 'Paid', icon: 'check-ring', tone: 'mint' },
] as const;
type InvoiceStatus = (typeof invoiceStates)[number]['status'];

@Component({
  selector: 'app-billing',
  imports: [RouterLink, ListFilters, Icon, InvoiceEditor, DeletedRecords],
  templateUrl: './billing.html',
  styleUrls: ['../../ui/record-table.css', '../../ui/financial-summary.css', './billing.css'],
})
export class Billing {
  readonly i18n = inject(LanguageService);
  readonly store = inject(ClinicStore);
  private readonly params = inject(ActivatedRoute).snapshot.queryParamMap;
  private readonly router = inject(Router);
  readonly adding = signal(this.params.has('new'));
  readonly plan = this.params.get('plan') ?? '';
  readonly query = signal('');
  readonly filter = signal<InvoiceStatus | ''>('');
  readonly received = input<string>();
  readonly balance = input<string>();
  readonly receivedDate = computed(() => {
    const key = this.received();
    return key && /^\d{4}-\d{2}-\d{2}$/.test(key) && dateKey(localDay(key)) === key ? key : '';
  });
  readonly patientBalances = computed(() => this.balance() === 'patient');
  readonly patientAmounts = computed(() => this.patientBalances() && !this.receivedDate());
  readonly context = computed(() => {
    const date = this.receivedDate();
    return date
      ? this.i18n.t('Payments received on {date}', { date: this.i18n.date(date) })
      : this.patientBalances()
        ? this.i18n.t('Patient balances')
        : '';
  });
  readonly finalColumn = computed(() =>
    this.i18n.t(
      this.receivedDate()
        ? 'Received that day'
        : this.patientBalances()
          ? 'Patient balance'
          : 'Open balance',
    ),
  );

  private readonly invoiceRows = computed(() => {
    const date = this.receivedDate();
    const patientOnly = this.patientAmounts();
    return this.store.invoices().map((invoice) => {
      const patient = this.store.patientName(invoice.patientId);
      const balance = balances(invoice);
      const total = patientOnly ? balance.patientShare : balance.total;
      const paid = patientOnly ? balance.patientPaid : balance.patientPaid + balance.insurerPaid;
      // The dashboard links to a receipt day. An invoice may have payments on other days.
      let fromPatient = 0;
      let fromInsurance = 0;
      if (date) {
        for (const p of invoice.payments) {
          if (p.date !== date) continue;
          if (p.payer === 'Patient') fromPatient += p.amount;
          else if (p.payer === 'Insurer') fromInsurance += p.amount;
        }
      }
      const received = fromPatient + fromInsurance;
      return {
        invoice,
        patient,
        initials: initials(patient),
        tint: invoice.patientId.charCodeAt(invoice.patientId.length - 1) % 5,
        search: searchText([invoice.id, patient, invoice.patientId].join(' ')),
        balance,
        total,
        paid,
        tone: invoiceStates.find((s) => s.status === balance.status)?.tone,
        received,
        fromPatient,
        fromInsurance,
        amount: date ? received : patientOnly ? balance.patientBalance : balance.open,
      };
    });
  });

  private readonly matches = computed(() => {
    const term = searchText(this.query());
    const date = this.receivedDate();
    const patientOnly = this.patientBalances();
    return this.invoiceRows().filter(
      (row) =>
        (!date || row.received > 0) &&
        (!patientOnly || row.balance.patientBalance > 0) &&
        row.search.includes(term),
    );
  });
  readonly tabs = computed(() => {
    const rows = this.matches();
    return [
      { status: '' as const, label: 'All', icon: 'layers', count: rows.length },
      ...invoiceStates.map(({ status, icon }) => ({
        status,
        icon,
        label: status,
        count: rows.filter((row) => row.balance.status === status).length,
      })),
    ];
  });
  readonly rows = computed(() => {
    const status = this.filter();
    return status ? this.matches().filter((row) => row.balance.status === status) : this.matches();
  });
  readonly summary = computed(() => {
    const patientOnly = this.patientAmounts();
    let total = 0,
      paid = 0,
      patientBalance = 0,
      insurerBalance = 0,
      fromPatient = 0,
      fromInsurance = 0;
    for (const row of this.rows()) {
      total += row.total;
      paid += row.paid;
      patientBalance += row.balance.patientBalance;
      if (!patientOnly) insurerBalance += row.balance.insurerBalance;
      fromPatient += row.fromPatient;
      fromInsurance += row.fromInsurance;
    }
    return { total, paid, patientBalance, insurerBalance, fromPatient, fromInsurance };
  });
  readonly size = 12;
  readonly pages = computed(() => Math.max(1, Math.ceil(this.rows().length / this.size)));
  readonly page = linkedSignal({ source: this.rows, computation: () => 1 });
  readonly visible = computed(() => {
    const start = (this.page() - 1) * this.size;
    return this.rows().slice(start, start + this.size);
  });

  clearFilters(): void {
    this.query.set('');
    this.filter.set('');
  }

  changePage(page: number, register: HTMLElement): void {
    this.page.set(page);
    register.focus({ preventScroll: true });
    register.scrollIntoView?.({ block: 'start' });
  }

  open(id: string): void {
    this.adding.set(false);
    void this.router.navigate(['/billing', id]);
  }
}
