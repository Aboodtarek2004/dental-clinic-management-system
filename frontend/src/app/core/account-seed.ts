import { procedureRef } from './procedures';
import { Accounts } from './accounts';
import { shiftDay } from './date';

export function demoAccounts(today: string): Accounts {
  const previous = shiftDay(today, -2);
  return {
    suppliers: [
      {
        id: 'SUP-0001',
        name: 'Amman Dental Supply',
        contact: 'Ahmad Nasser',
        phone: '+962 6 000 0311',
        email: 'orders@amman.example',
        address: 'Shmeisani, Amman',
      },
      {
        id: 'SUP-0002',
        name: 'Cedar Medical Supply',
        contact: 'Sara Khalil',
        phone: '+962 6 000 0312',
        email: 'orders@cedar.example',
        address: 'Gardens Street, Amman',
      },
    ],
    purchases: [
      {
        id: 'PO-0001',
        supplierId: 'SUP-0001',
        number: 'ADS-1842',
        date: previous,
        lines: [{ materialId: 'MAT-0041', quantity: 10, unitCost: 18000 }],
      },
    ],
    supplierPayments: [
      {
        id: 'SP-0001',
        supplierId: 'SUP-0001',
        purchaseId: 'PO-0001',
        date: previous,
        amount: 100000,
        method: 'Bank transfer',
        reference: 'TR-6021',
        notes: '',
      },
    ],
    receipts: [],
    expenses: [
      {
        id: 'EX-0001',
        category: 'Electricity',
        description: 'Clinic electricity bill',
        date: previous,
        due: shiftDay(today, 6),
        amount: 150000,
      },
    ],
    expensePayments: [],
    rates: [
      { doctorId: 'lina', percent: 40, effectiveFrom: '2020-01-01' },
      { doctorId: 'omar', percent: 30, effectiveFrom: '2020-01-01' },
      { doctorId: 'noor', percent: 25, effectiveFrom: '2020-01-01' },
    ],
    earnings: [
      { label: 'Consultation', value: 20000 },
      { label: 'Composite filling', value: 80000 },
    ].map((row, i) => ({
      ...row,
      id: 'DE-000' + (i + 1),
      procedureId: procedureRef('PL-0102', i),
      planId: 'PL-0102',
      doctorId: 'lina',
      date: today,
      rate: 40,
      amount: row.value * 0.4,
      kind: 'Completion',
      reason: '',
    })),
    doctorPayments: [
      {
        id: 'DP-0001',
        doctorId: 'lina',
        date: today,
        amount: 15000,
        method: 'Cash',
        reference: 'V-0142',
        notes: '',
      },
    ],
  };
}
