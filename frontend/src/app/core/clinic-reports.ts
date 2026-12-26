import { AppointmentStatus, type Appointment, type ClinicData } from './models';
import { visitNames } from './contracts';
import { timings } from './visit-timing';
import type { ReportSection } from './account-reports';
import { sumAmount } from './accounts';
import { balances } from './finance';
import { receivedFor } from './insurance-shares';
import type { LanguageService } from './i18n/language';
import { labExpenseActivity, type LabOrder } from './laboratory';

export interface ReportRange {
  start: string;
  end: string;
}

function visitSections(
  visits: Appointment[],
  staffName: (id: string) => string,
  language: Pick<LanguageService, 'label'>,
): ReportSection[] {
  const dentists = new Map<string, { scheduled: number; completed: number; missed: number }>();
  const procedures = new Map<Appointment['type'], number>();
  for (const visit of visits) {
    const counts = dentists.get(visit.dentistId) ?? { scheduled: 0, completed: 0, missed: 0 };
    counts.scheduled++;
    if (visit.status === AppointmentStatus.Completed) {
      counts.completed++;
      procedures.set(visit.type, (procedures.get(visit.type) ?? 0) + 1);
    }
    if (visit.status === AppointmentStatus.Cancelled || visit.status === AppointmentStatus.NoShow)
      counts.missed++;
    dentists.set(visit.dentistId, counts);
  }
  return [
    {
      title: 'Dentist activity',
      columns: ['Dentist', 'Visits', 'Completed', 'Cancelled or missed'],
      rows: [...dentists].map(([id, counts]) => [
        staffName(id),
        counts.scheduled,
        counts.completed,
        counts.missed,
      ]),
    },
    {
      title: 'Procedures completed',
      columns: ['Visit type', 'Completed'],
      rows: [...procedures]
        .sort(([, left], [, right]) => right - left)
        .map(([type, count]) => [language.label(visitNames[type]), count]),
    },
  ];
}

export function clinicActivityReport(
  data: ClinicData,
  { start, end }: ReportRange,
  language: Pick<LanguageService, 'label' | 'date'>,
  staffName: (id: string) => string,
) {
  const inRange = (date: string) => date >= start && date <= end;
  const visits = data.appointments.filter((visit) => inRange(visit.date));
  const payments = data.invoices
    .flatMap((invoice) => invoice.payments)
    .filter((payment) => inRange(payment.date));
  const invoicesById = new Map(
    data.invoices
      .filter((invoice) => inRange(invoice.date))
      .map((invoice) => [invoice.id, invoice]),
  );

  const sections: ReportSection[] = [
    ...visitSections(visits, staffName, language),
    {
      title: 'Session timing',
      columns: ['Visit type', 'Timed visits', 'Booked (min)', 'Actual (min)', 'Start offset (min)'],
      rows: [...new Set(visits.filter((v) => v.actualEnd).map((v) => v.type))].map((type) => {
        const stats = timings(visits.filter((v) => v.type === type));
        return [
          language.label(visitNames[type]),
          stats.count,
          stats.planned,
          stats.duration,
          stats.startOffset,
        ];
      }),
    },
    {
      title: 'Payments received',
      columns: ['Payer', 'Receipts', 'Received (JOD)'],
      rows: ['Patient', 'Insurer'].map((payer) => {
        const receipts = payments.filter((payment) => payment.payer === payer);
        return [language.label(payer), receipts.length, sumAmount(receipts) / 1000];
      }),
    },
    {
      title: 'Insurance by invoice date',
      columns: [
        'Claim',
        'Invoice',
        'Provider',
        'Membership ID',
        'Status',
        'Requested (JOD)',
        'Approved (JOD)',
        'Received (JOD)',
      ],
      rows: data.claims
        .filter((claim) => invoicesById.has(claim.invoiceId))
        .map((claim) => [
          claim.id,
          claim.invoiceId,
          claim.provider,
          claim.member,
          language.label(claim.status),
          claim.requested / 1000,
          claim.approved / 1000,
          receivedFor(invoicesById.get(claim.invoiceId)!, claim) / 1000,
        ]),
    },
    {
      title: 'Expired stock at period end',
      columns: ['Material', 'Batch', 'Expiry date'],
      rows: data.inventory
        .filter((item) => item.expiry <= end)
        .map((item) => [item.name, item.batch, language.date(item.expiry)]),
    },
  ];

  return {
    summary: {
      revenue: sumAmount(payments),
      visits: visits.length,
      registrations: data.patients.filter((patient) => inRange(patient.registered)).length,
      balancesNow: data.invoices.reduce(
        (sum, invoice) => sum + balances(invoice).patientBalance,
        0,
      ),
    },
    sections,
  };
}

export function laboratoryExpenseReport(
  orders: readonly LabOrder[],
  { start, end }: ReportRange,
  laboratoryName: (id: string) => string,
  patientName: (id: string) => string,
) {
  const totals = { cost: 0, paid: 0, balance: 0 };
  const ledgers = new Map<string, typeof totals>();
  const columns = ['Costs in period (JOD)', 'Paid in period (JOD)', 'Closing balance (JOD)'];
  const byOrder: ReportSection = {
    title: 'Expenses by laboratory order',
    columns: ['Laboratory order', 'Patient', 'Treatment plan', ...columns],
    rows: [],
  };
  for (const order of orders) {
    const activity = labExpenseActivity(order, start, end);
    if (!activity.cost && !activity.paid && !activity.balance) continue;
    const ledger = ledgers.get(order.laboratoryId) ?? { cost: 0, paid: 0, balance: 0 };
    for (const key of ['cost', 'paid', 'balance'] as const) {
      ledger[key] += activity[key];
      totals[key] += activity[key];
    }
    ledgers.set(order.laboratoryId, ledger);
    byOrder.rows.push([
      order.id,
      patientName(order.patientId),
      order.planId,
      activity.cost / 1000,
      activity.paid / 1000,
      activity.balance / 1000,
    ]);
  }
  const byLaboratory: ReportSection = {
    title: 'Laboratory expenses',
    columns: ['Laboratory', ...columns],
    rows: [...ledgers].map(([id, { cost, paid, balance }]) => [
      laboratoryName(id),
      cost / 1000,
      paid / 1000,
      balance / 1000,
    ]),
  };
  return { totals, byLaboratory, byOrder };
}
