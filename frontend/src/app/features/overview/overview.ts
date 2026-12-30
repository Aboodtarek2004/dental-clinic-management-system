import { appointmentLabel, isRunning } from '../../core/visit-timing';
import { visitNames } from '../../core/contracts';
import { AppointmentStatus } from '../../core/models';
import { QueryStatus } from '../../ui/query-status';
import { overviewQuery } from './overview.api';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore } from '../../core/clinic-store';
import { initials, monthStart } from '../../core/date';
import { balances } from '../../core/finance';
import { financialSummary } from '../../core/accounts';
import { labDeadline } from '../../core/laboratory';
import { Icon } from '../../ui/icon';
import { AllergyAlert } from '../../ui/allergy-alert';
import { VisitTime } from '../../ui/visit-time';
import { VisitControl } from '../../ui/visit-control';
import { ReminderButton } from '../../ui/appointment-reminder';
import { Badge } from '../../ui/badge';
import { RevenueChart } from './revenue-chart';
import { PlotCard } from '../../ui/charts/plot-card';
import { Plot, series } from '../../ui/charts/plot';
import { appointmentMix } from '../operations/report-activity';
import { receiptsByDay } from './revenue-series';
import { SummaryCards, SummaryCard } from './summary-cards';

@Component({
  selector: 'app-overview',
  imports: [
    QueryStatus,
    RouterLink,
    Icon,
    Badge,
    VisitControl,
    ReminderButton,
    AllergyAlert,
    VisitTime,
    RevenueChart,
    PlotCard,
    SummaryCards,
  ],
  templateUrl: './overview.html',
  styleUrls: ['./overview.css', './schedule.css'],
})
export class Overview {
  readonly visitNames = visitNames;
  readonly appointmentLabel = appointmentLabel;
  readonly i18n = inject(LanguageService);
  readonly store = inject(ClinicStore);
  private readonly pickedDate = signal('');
  readonly date = computed(() => this.pickedDate() || this.store.today());
  readonly remote = overviewQuery(this.date);
  readonly isToday = computed(() => this.date() === this.store.today());
  readonly day = computed(() =>
    this.remote
      ? this.remote.value()!.appointments
      : this.store
          .visits()
          .filter((v) => v.date === this.date())
          .sort((a, b) => a.start.localeCompare(b.start)),
  );
  readonly statusPlot = computed(() => appointmentMix(this.day(), this.i18n));
  readonly roomPlot = computed<Plot>(() => {
    const rooms = new Map<string, number>();
    for (const v of this.day()) {
      if (v.status === AppointmentStatus.Cancelled || v.status === AppointmentStatus.NoShow)
        continue;
      rooms.set(v.roomId, (rooms.get(v.roomId) ?? 0) + v.minutes);
    }
    const title = this.i18n.t('Booked time by room');
    return {
      kind: 'rank',
      unit: 'min',
      title,
      note: this.i18n.t('Excludes cancellations and no-shows'),
      series: series(title),
      points: [...rooms]
        .sort((a, b) => b[1] - a[1])
        .map(([room, minutes]) => ({ text: this.store.roomName(room), values: [minutes] })),
    };
  });
  readonly visibleVisits = computed(() =>
    [...this.day()].sort((a, b) => Number(isRunning(b)) - Number(isRunning(a))).slice(0, 5),
  );
  readonly receipts = computed(() =>
    this.remote
      ? new Map(Object.entries(this.remote.value()!.receipts))
      : receiptsByDay(this.store.invoices()),
  );
  private readonly openBalances = computed(() =>
    this.store
      .invoices()
      .map((i) => balances(i).patientBalance)
      .filter((amount) => amount > 0),
  );
  private readonly invoicePatients = computed(
    () => new Map(this.store.invoices().map((i) => [i.id, this.store.patientName(i.patientId)])),
  );
  readonly claims = computed(() =>
    this.remote
      ? this.remote.value()!.claims
      : this.store
          .pendingClaims()
          .slice(0, 3)
          .map((c) => ({ ...c, patient: this.invoicePatients().get(c.invoiceId) ?? '' })),
  );
  readonly stock = computed(() =>
    this.remote ? this.remote.value()!.stock : this.store.lowStock().slice(0, 3),
  );
  readonly deliveries = computed(() =>
    this.remote
      ? this.remote.value()!.deliveries
      : this.store
          .labOrders()
          .filter((o) => labDeadline(o, this.store.today()) === 'Due within 7 days')
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
          .slice(0, 5),
  );
  readonly initials = initials;
  readonly obligations = computed((): SummaryCard[] => {
    const s = this.remote ? this.remote.value()!.obligations : financialSummary(this.store.data()),
      i = this.i18n;
    const cards: SummaryCard[] = [
      {
        tone: 'amber',
        icon: 'box',
        label: i.label('Supplier balances'),
        value: i.money(s.suppliers),
        currency: true,
        detail: i.label('Purchase invoices outstanding'),
        path: '/finance/supplier-balances',
      },
      {
        tone: 'violet',
        icon: 'staff',
        label: i.label('Doctor balances'),
        value: i.money(s.doctors),
        currency: true,
        detail: i.label('Earned compensation outstanding'),
        path: '/finance/compensation',
      },
      {
        tone: 'rose',
        icon: 'card',
        label: i.label('Unpaid clinic expenses'),
        value: i.money(s.unpaidExpenses),
        currency: true,
        detail: i.label('Operating bills outstanding'),
        path: '/finance/expenses',
      },
    ];
    return this.store.commissions()
      ? cards
      : cards.filter((card) => card.path !== '/finance/compensation');
  });
  readonly quickActions = [
    { label: 'Book appointment', icon: 'calendar-plus', path: '/appointments' },
    { label: 'Add patient', icon: 'user-plus', path: '/patients' },
    { label: 'Create invoice', icon: 'file-plus', path: '/billing' },
    { label: 'New treatment plan', icon: 'plan', path: '/plans' },
  ] as const;
  readonly cards = computed((): SummaryCard[] => {
    const i = this.i18n;
    const date = this.date();
    const patients = this.store.data().patients;
    const month = monthStart(date);
    const receipts = this.receipts().get(date);
    const totals = this.remote?.value()?.totals;
    const open = totals ? [] : this.openBalances();
    const claims = this.store.pendingClaims();
    return [
      {
        tone: 'sky',
        icon: 'calendar',
        label: i.t(this.isToday() ? 'Appointments today' : 'Day appointments'),
        value: i.number(this.day().length),
        detail: i.t('{count} confirmed', {
          count: i.number(
            this.day().filter((v) => !isRunning(v) && v.status === AppointmentStatus.Confirmed)
              .length,
          ),
        }),
        path: '/appointments',
        params: { date },
      },
      {
        tone: 'violet',
        icon: 'users',
        label: i.t('Registered patients'),
        value: i.number(totals?.patients ?? patients.length),
        detail: i.t('{count} registered this month', {
          count: i.number(
            totals?.monthRegistrations ??
              patients.filter((p) => p.registered >= month && p.registered <= date).length,
          ),
        }),
        path: '/patients',
      },
      {
        tone: 'mint',
        icon: 'coins',
        label: i.label('Daily collections'),
        value: i.money(receipts?.amount ?? 0),
        currency: true,
        detail: i.t('Receipts recorded: {count}', {
          count: i.number(receipts?.payments.length ?? 0),
        }),
        path: '/billing',
        params: { received: date },
      },
      {
        tone: 'rose',
        icon: 'card',
        label: i.t('Patient balances'),
        value: i.money(totals?.patientBalance ?? open.reduce((sum, n) => sum + n, 0)),
        currency: true,
        detail: i.t('Open invoices: {count}', {
          count: i.number(totals?.openInvoices ?? open.length),
        }),
        path: '/billing',
        params: { balance: 'patient' },
      },
      {
        tone: 'blue',
        icon: 'shield',
        label: i.t('Pending insurance claims'),
        value: i.number(totals?.pendingClaims ?? claims.length),
        detail: i.t('{amount} JOD requested', {
          amount: i.money(totals?.requested ?? claims.reduce((sum, c) => sum + c.requested, 0)),
        }),
        path: '/insurance',
        params: { filter: 'pending' },
      },
      {
        tone: 'amber',
        icon: 'box',
        label: i.t('Low-stock items'),
        value: i.number(totals?.lowStock ?? this.store.lowStock().length),
        detail: i.t('At or below reorder level'),
        path: '/inventory',
        params: { filter: 'low' },
      },
    ];
  });
  chooseDate(input: HTMLInputElement): void {
    if (input.validity.valid) this.pickedDate.set(input.value);
    input.value = this.date();
  }
}
