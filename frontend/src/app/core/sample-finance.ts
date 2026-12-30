import { procedureRef } from './procedures';
import {
  AppointmentStatus,
  PlanStatus,
  VisitType,
  type ClinicData,
  type ClaimStatus,
  type Invoice,
} from './models';
import { commission, rateOn, expenseCategories } from './accounts';
import { shiftDay } from './date';
import { applyMovement } from './inventory-accounting';

const padded = (n: number) => String(n).padStart(4, '0');
const statusCycle: ClaimStatus[] = [
  'Paid',
  'Approved',
  'Partially Approved',
  'Submitted',
  'Under Review',
  'Rejected',
  'Draft',
];
const deposits = ['Cash', 'Card', 'Bank transfer'];

// Amounts stay in whole fils, including the separate 20% and 30% portions of INV-0248.
export function fillInvoices(s: ClinicData, today: string) {
  const first = s.invoices[0];
  const primary = s.policies.find((p) => p.id === first.policyId)!;
  const secondary = s.policies.find(
    (p) => p.patientId === first.patientId && p.id !== first.policyId,
  )!;
  primary.percent = 20;
  secondary.percent = 30;
  delete first.policyId;
  first.coverage = [primary, secondary].map((p) => ({
    policyId: p.id,
    amount: p.percent * 1000,
    percent: p.percent,
  }));
  first.insurerShare = 50000;
  s.claims[0].requested = s.claims[0].approved = 20000;
  s.claims.push({
    id: 'CL-0325',
    invoiceId: first.id,
    provider: s.providers[1].name,
    policyId: secondary.id,
    member: secondary.member,
    requested: 30000,
    approved: 0,
    status: 'Submitted',
  });
  first.items = first.items.map((item, index) => ({
    ...item,
    id: procedureRef(first.planId!, index),
  }));
  first.doctorCommission = { doctorId: 'lina', percent: 40, standaloneCompleted: false };
  for (const earning of s.earnings) earning.invoiceId = first.id;

  for (const plan of s.plans.filter(
    (p) => p.status !== PlanStatus.Cancelled && p.id !== first.planId,
  )) {
    const rows = plan.procedures.map((p, i) => ({ ...p, id: procedureRef(plan.id, i) }));
    if (!rows.some((p) => p.status === 'Completed')) continue;
    const day = s.appointments.find((v) => v.id === plan.sessions[0].appointmentId)!.date;
    const invoiceId = 'INV-' + padded(248 + s.invoices.length);
    const rate = rateOn(s, plan.dentistId, day)!.percent;
    s.invoices.push({
      id: invoiceId,
      planId: plan.id,
      patientId: plan.patientId,
      items: rows,
      date: day,
      insurerShare: 0,
      discount: 0,
      payments: [],
      doctorCommission: { doctorId: plan.dentistId, percent: rate, standaloneCompleted: false },
    });
    for (const row of rows.filter((p) => p.status === 'Completed')) {
      s.earnings.push({
        id: 'DE-' + row.id,
        invoiceId,
        planId: plan.id,
        procedureId: row.id,
        label: row.label,
        doctorId: plan.dentistId,
        date: day,
        kind: 'Completion',
        value: row.fee,
        rate,
        amount: commission(row.fee, rate),
        reason: '',
      });
    }
  }
  for (let index = 5; index < 225; index++) {
    if (index > 17 && index % 3 !== 0) continue;
    const provider = s.providers[index % 2];
    const expired = index % 17 === 0;
    s.policies.push({
      id: 'POL-' + padded(6408 + index),
      providerId: provider.id,
      patientId: s.patients[index].id,
      start: shiftDay(today, -100),
      end: shiftDay(today, expired ? -2 : index % 8 === 0 ? 12 : 205),
      percent: 50,
      limit: 2000000,
      member: 'MEM-' + padded(1270 + index),
    });
  }
  let sequence = 0;
  const totals = new Map<string, number>();
  for (const v of s.appointments) {
    if (v.status !== AppointmentStatus.Completed || v.planId) continue;
    const count = totals.get(v.date) ?? 0;
    const n = sequence++;
    if (count >= 2 + (n % 3)) continue;
    totals.set(v.date, count + 1);
    const id = 'INV-' + padded(248 + s.invoices.length);
    const rate = rateOn(s, v.dentistId, v.date)!.percent;
    const fee =
      (v.type === VisitType.Consultation
        ? 20
        : v.type === VisitType.FollowUp
          ? 30
          : 55 + (n % 9) * 10) * 1000;
    const discount = n % 7 === 2 ? 5000 : 0;
    const net = fee - discount;
    const policy = s.policies.find(
      (p) => p.patientId === v.patientId && p.start <= v.date && p.end >= v.date,
    );
    const covered = policy ? Math.round((net * policy.percent) / 100) : 0;
    const label =
      v.type === VisitType.Consultation
        ? 'Consultation'
        : v.type === VisitType.FollowUp
          ? 'Follow-up'
          : 'Composite filling';
    const bill: Invoice = {
      id,
      patientId: v.patientId,
      date: v.date,
      planId: null,
      discount,
      insurerShare: covered,
      payments: [],
      items: [
        { label, fee, tooth: v.type === VisitType.Treatment ? [26, 16, 34, 46][n % 4] : null },
      ],
      doctorCommission: { doctorId: v.dentistId, percent: rate, standaloneCompleted: true },
    };
    const due = net - covered;
    const paid = n % 16 === 0 ? 0 : n % 5 === 0 ? Math.floor(due / 2) : due;
    if (paid)
      bill.payments.push({
        id: 'RC-S' + n,
        date: v.date,
        payer: 'Patient',
        method: deposits[n % 3],
        amount: paid,
      });
    if (policy) {
      bill.coverage = [{ policyId: policy.id, amount: covered, percent: policy.percent }];
      const status = statusCycle[s.claims.length % statusCycle.length];
      const approved =
        status === 'Partially Approved'
          ? Math.floor(covered / 2)
          : status === 'Approved' || status === 'Paid'
            ? covered
            : 0;
      const claimId = 'CL-' + padded(320 + s.claims.length);
      s.claims.push({
        id: claimId,
        invoiceId: id,
        policyId: policy.id,
        member: policy.member,
        requested: covered,
        approved,
        provider: s.providers.find((p) => p.id === policy.providerId)!.name,
        status,
      });
      if (status === 'Paid')
        bill.payments.push({
          id: 'RC-I' + n,
          claimId,
          payer: 'Insurer',
          method: 'Bank transfer',
          amount: approved,
          date: v.date,
        });
    }
    s.invoices.push(bill);
    s.earnings.push({
      id: 'DE-S' + n,
      procedureId: id + '-DIRECT',
      invoiceId: id,
      planId: '',
      doctorId: v.dentistId,
      date: v.date,
      label: 'Standalone invoice',
      value: net,
      amount: commission(net, rate),
      rate,
      kind: 'Completion',
      reason: '',
    });
  }
}

const expenses = [
  ['إيجار العيادة', 850],
  ['فاتورة الكهرباء', 135],
  ['فاتورة المياه', 42],
  ['اشتراك الإنترنت', 32],
  ['صيانة كرسي الأسنان', 120],
  ['رواتب الفريق', 1550],
  ['قرطاسية ومطبوعات', 27],
] as const;
export function fillLedger(s: ClinicData, today: string) {
  const day = (ago: number) => shiftDay(today, -ago);
  for (let i = 0; i < 21; i++) {
    const k = i % 7;
    const [description, dinars] = expenses[k];
    const age = 3 + i * 4;
    const id = 'EX-' + padded(i + 2);
    const amount = (dinars + (k === 0 ? 0 : i % 6)) * 1000;
    s.expenses.push({
      id,
      category: expenseCategories[k],
      description,
      amount,
      date: day(age),
      due: day(age - 10),
    });
    if (i === 2 || i === 4) continue;
    const partial = i === 0 || i === 6;
    s.expensePayments.push({
      id: 'EP-' + padded(i + 1),
      expenseId: id,
      date: day(age - 2),
      amount: partial ? amount / 2 : amount,
      method: i % 3 ? 'Bank transfer' : 'Cash',
      reference: 'EXP-' + padded(80 + i),
      notes: partial ? 'دفعة أولى' : 'سداد كامل',
    });
  }
  // One partly received and one fully received supplier invoice, alongside the open order.
  for (const [k, index] of [2, 3].entries()) {
    const supplier = s.suppliers[k];
    const item = s.inventory[index];
    const purchaseId = 'PO-' + padded(2 + k);
    const quantity = k ? 24 : 12;
    const received = k ? 24 : 8;
    const receiptId = 'GR-' + padded(1 + k);
    const batch = 'LOT-' + (810 + k);
    const expiry = day(-285 - k * 36);
    const date = day(6 - k);
    s.purchases.push({
      id: purchaseId,
      supplierId: supplier.id,
      number: 'SUP-' + padded(602 + k),
      date: day(7),
      lines: [{ materialId: item.id, unitCost: item.unitCost, quantity }],
    });
    s.receipts.push({
      id: receiptId,
      purchaseId,
      date,
      lines: [{ materialId: item.id, batch, expiry, quantity: received }],
    });
    s.inventory[index] = applyMovement(
      item,
      { id: 'MV-IN' + k, receiptId, date, delta: received, note: 'استلام بضاعة' },
      item.unitCost,
      batch,
      expiry,
    );
    s.supplierPayments.push({
      id: 'SP-' + padded(2 + k),
      supplierId: supplier.id,
      purchaseId,
      date: day(4 - k),
      method: 'Bank transfer',
      amount: item.unitCost * (k ? quantity : 4),
      reference: 'BNK-' + (420 + k),
      notes: k ? 'سداد كامل' : 'دفعة على الحساب',
    });
  }
  for (const [i, item] of s.inventory.entries()) {
    s.inventory[i] = applyMovement(item, {
      id: 'MV-OUT' + i,
      date: day(1 + (i % 3)),
      delta: -(1 + (i % 3)),
      note: 'استهلاك غرفة ' + (1 + (i % 3)),
    });
  }
  for (const [i, rate] of s.rates.entries()) {
    for (const [j, ago] of [50, 22, 3].entries()) {
      const date = day(ago);
      const balance =
        s.earnings
          .filter((e) => e.doctorId === rate.doctorId && e.date <= date)
          .reduce((total, e) => total + e.amount, 0) -
        s.doctorPayments
          .filter((p) => p.doctorId === rate.doctorId && p.date <= date)
          .reduce((total, p) => total + p.amount, 0);
      const amount = Math.floor((balance * 0.7) / 1000) * 1000;
      if (amount > 0)
        s.doctorPayments.push({
          id: 'DP-' + padded(2 + i * 3 + j),
          doctorId: rate.doctorId,
          date,
          amount,
          method: 'Bank transfer',
          reference: 'PAY-' + i + j,
          notes: 'دفعة من مستحقات الطبيب',
        });
    }
  }
}
