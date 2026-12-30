import {
  AppointmentStatus,
  MedicalHistoryType,
  PlanStatus,
  ToothProblem,
  VisitType,
  AllergySeverity,
  AllergyStatus,
  AllergyType,
  Appointment,
  Claim,
  ClinicData,
  Invoice,
  Patient,
  Staff,
  StockItem,
} from './models';
import { shiftDay } from './date';
import { demoAccounts } from './account-seed';
import { readPerson } from './person-name';

const demoVisitTypes = [
  VisitType.Treatment,
  VisitType.Consultation,
  VisitType.Treatment,
  VisitType.Consultation,
  VisitType.FollowUp,
  VisitType.FollowUp,
  VisitType.Treatment,
];
const given =
  'Maya Sami Noor Rami Hala Yara Adam Dana Zaid Tala Leen Omar Dina Farah Karim Lara Lina Ruba Nadia Samir Hasan Hani Mariam Jana Sara Rawan Yasmin Nour Layla Nabil Rania Jude Tareq Amir Aya Mira Fadi Dalia'.split(
    ' ',
  );
const family =
  'Haddad Khalil Mansour Aziz Saleh Hamdan Nasser Salem Ali Qasem Khalaf Shami Mahdi Jaber Karam Faris Taher Saad Barakat Matar Salim Hamad Awad Nasr Amin Eid Rashed Rahal Radi Habib Masri Azzam Darwish Yasin Naim Sabri'.split(
    ' ',
  );
const starts = [
  '09:00',
  '10:00',
  '11:00',
  '11:30',
  '12:00',
  '12:00',
  '12:30',
  '13:00',
  '13:00',
  '13:30',
  '14:00',
  '14:00',
  '14:30',
  '15:00',
  '15:00',
  '15:30',
  '16:00',
  '16:30',
];

function demoStaff(id: string, name: string, role: Staff['role']): Staff {
  return {
    id,
    ...readPerson({ name }),
    role,
    email: id + '@clinic.example',
    active: true,
    start: '08:00',
    end: '18:00',
  };
}
function makePatients(today: string): Patient[] {
  return Array.from({ length: 1284 }, (_, i) => {
    const first = given[i % given.length];
    const last = family[(i + Math.floor(i / given.length)) % family.length];
    return {
      id: 'P-' + (1042 + i),
      ...readPerson({ firstName: first, middleName: '', lastName: last }),
      phone: '+962 7 0000 ' + String(i).padStart(4, '0'),
      email: first.toLowerCase() + '.' + (1042 + i) + '@example.test',
      birthDate: 1972 + (i % 31) + '-04-12',
      allergies:
        i === 0
          ? [
              {
                id: 'demo-1',
                allergen: 'Penicillin',
                type: AllergyType.Drug,
                severity: AllergySeverity.Severe,
                status: AllergyStatus.Active,
                reaction: '',
                updatedAt: new Date(shiftDay(today, -1) + 'T09:00:00').toISOString(),
                author: 'Dr. Lina Saleh',
              },
            ]
          : [],
      medications: '',
      history: '',
      registered: shiftDay(today, -(i % 365)),
    };
  });
}
export function createDemo(today: string): ClinicData {
  const patients = makePatients(today);
  const staff = [
    demoStaff('salma', 'Salma Ali', 'Clinic administrator'),
    demoStaff('lina', 'Dr. Lina Saleh', 'Dentist'),
    demoStaff('omar', 'Dr. Omar Ali', 'Dentist'),
    demoStaff('noor', 'Dr. Noor Saad', 'Dentist'),
    demoStaff('dina', 'Dina Nader', 'Receptionist'),
    demoStaff('rana', 'Rana Nader', 'Accountant'),
  ];
  const appointments: Appointment[] = [];
  [12, 16, 18, 14, 17].forEach((count, day) => {
    const date = shiftDay(today, day - 2);
    for (let i = 0; i < count; i++) {
      const patient = patients[i + Math.abs(day - 2) * 21];
      appointments.push({
        id: 'A-' + day + '-' + i,
        date,
        patientId: patient.id,
        dentistId: staff[1 + (i % 3)].id,
        type: demoVisitTypes[i % demoVisitTypes.length],
        roomId: 'R' + (1 + (i % 3)),
        ...(day === 2 && [1, 2].includes(i)
          ? {
              planId: i === 1 ? 'PL-0103' : 'PL-0104',
              procedureIds: [i === 1 ? 'PL-0103-01' : 'PL-0104-01'],
            }
          : {}),
        ...(day < 2 && i !== 6 && i !== 9
          ? {
              actualStart: new Date(
                +new Date(date + 'T' + starts[i]) + 60000 * (i % 6),
              ).toISOString(),
              actualEnd: new Date(
                +new Date(date + 'T' + starts[i]) + 60000 * (25 + (i % 13) + (i % 6)),
              ).toISOString(),
              startedBy: 'salma',
              endedBy: 'salma',
            }
          : {}),
        start: starts[i],
        minutes: 30,
        status:
          day < 2
            ? i === 6
              ? AppointmentStatus.Cancelled
              : i === 9
                ? AppointmentStatus.NoShow
                : AppointmentStatus.Completed
            : i % 5 === 2
              ? AppointmentStatus.Pending
              : AppointmentStatus.Confirmed,
        notes: '',
      });
    }
  });
  const amounts = [
    [100, 40, 30],
    [260, 40, 150],
    [220, 40, 130],
    [320, 60, 180],
    [290, 50, 150],
  ];
  const invoices: Invoice[] = amounts.map(([total, insurer, paid], i) => ({
    id: 'INV-0' + (248 + i),
    patientId: patients[i].id,
    date: today,
    planId: i === 0 ? 'PL-0102' : null,
    items:
      i === 0
        ? [
            { label: 'Consultation', tooth: null, fee: 20000 },
            { label: 'Composite filling', tooth: 16, fee: 80000 },
          ]
        : [
            {
              label: [
                'Restoration',
                'Crown placement',
                'Dental treatment',
                'Restorative care',
                'Treatment session',
              ][i],
              tooth: null,
              fee: total * 1000,
            },
          ],
    policyId: 'POL-' + (6402 + i),
    insurerShare: insurer * 1000,
    discount: 0,
    payments: [
      {
        id: 'RC-0' + (650 + i),
        date: today,
        payer: 'Patient',
        amount: paid * 1000,
        method: i % 2 ? 'Cash' : 'Card',
      },
    ],
  }));
  const claims: Claim[] = invoices.map((invoice, i) => ({
    id: 'CL-0' + (320 + i),
    invoiceId: invoice.id,
    provider: ['Horizon Health', 'Cedar Assurance'][i % 2],
    policyId: 'POL-' + (6402 + i),
    member: 'POL-' + (6402 + i),
    requested: invoice.insurerShare,
    approved: i === 0 ? 40000 : 0,
    status: i === 0 ? 'Approved' : i % 2 ? 'Submitted' : 'Under Review',
  }));
  const materials: [string, string, string, number, number, number][] = [
    ['Composite resin A2', 'Restorative', 'syringes', 4, 6, 18],
    ['Procedure masks', 'PPE', 'boxes', 3, 5, 4],
    ['Nitrile gloves', 'PPE', 'boxes', 22, 8, 6],
    ['Cotton rolls', 'Consumables', 'packs', 15, 5, 3],
    ['Etching gel', 'Restorative', 'syringes', 10, 4, 8],
    ['Sterilisation pouches', 'Sterilisation', 'boxes', 9, 3, 11],
  ];
  const inventory: StockItem[] = materials.map(
    ([name, category, unit, onHand, minimum, cost], i) => ({
      id: 'MAT-00' + (41 + i),
      name,
      category,
      unit,
      onHand,
      minimum,
      unitCost: cost * 1000,
      supplier: i % 2 ? 'Cedar Medical Supply' : 'Amman Dental Supply',
      batch: 'B-' + (610 + i),
      expiry: shiftDay(today, i === 4 ? 20 : 120 + i * 42),
      movements: [
        { id: 'MOV-' + i, date: shiftDay(today, -7), delta: onHand, note: 'Opening stock' },
      ],
    }),
  );
  return {
    ...demoAccounts(today),
    rooms: [1, 2, 3].map((n) => ({ id: 'R' + n, name: 'Room ' + n, active: true })),
    patients,
    staff,
    appointments,
    inventory,
    invoices,
    claims,
    laboratories: [
      {
        id: 'LAB-0001',
        name: 'Petra Dental Studio',
        contact: 'Rana Khalil',
        phone: '+962 6 000 0201',
        email: 'cases@petra.example',
        address: 'Amman',
        services: ['Dental crown', 'Dental bridge', 'Implant crown', 'Custom abutment', 'Veneer'],
        notes: '',
        attachments: [],
      },
      {
        id: 'LAB-0002',
        name: 'Atlas Digital Dental Lab',
        contact: 'Tariq Ali',
        phone: '+962 6 000 0202',
        email: 'orders@atlas.example',
        address: 'Amman',
        services: ['Denture', 'Orthodontic appliance', 'Surgical guide', 'Implant crown'],
        notes: '',
        attachments: [],
      },
    ],
    labOrders: [
      {
        id: 'LO-0100',
        laboratoryId: 'LAB-0001',
        patientId: patients[1].id,
        planId: 'PL-0103',
        workType: 'Dental crown',
        teeth: [26],
        material: 'Zirconia',
        shade: 'A2',
        quantity: 1,
        implant: '',
        instructions: '',
        createdDate: shiftDay(today, -3),
        dueDate: shiftDay(today, 1),
        deliveredDate: '',
        status: 'In Progress',
        cost: 65000,
        attachments: [],
        history: (['Draft', 'Sent to laboratory', 'Accepted', 'In Progress'] as const).map(
          (action, i) => ({
            id: 'LH-demo-' + i,
            action,
            at: new Date(shiftDay(today, -3 + i) + 'T08:00:00').toISOString(),
            author: staff[2].name,
            note: '',
            ...(i === 0 ? { costChange: 65000 } : {}),
          }),
        ),
        payments: [
          {
            id: 'LP-demo-1',
            date: shiftDay(today, -1),
            amount: 20000,
            method: 'Bank transfer',
            author: staff[0].name,
          },
        ],
      },
    ],
    providers: [
      {
        id: 'horizon',
        name: 'Horizon Health',
        email: 'claims@horizon.example',
        phone: '+962 6 000 0101',
      },
      {
        id: 'cedar',
        name: 'Cedar Assurance',
        email: 'claims@cedar.example',
        phone: '+962 6 000 0102',
      },
    ],
    policies: [
      {
        id: 'POL-6407',
        patientId: patients[0].id,
        providerId: 'cedar',
        member: 'C-8450',
        start: shiftDay(today, -30),
        end: shiftDay(today, 160),
        percent: 35,
        limit: 800000,
      },
      ...claims.map((claim, i) => ({
        id: 'POL-' + (6402 + i),
        patientId: patients[i].id,
        providerId: i % 2 ? 'cedar' : 'horizon',
        member: claim.member,
        start: shiftDay(today, -90),
        end: shiftDay(today, 275),
        percent: 60,
        limit: 1500000,
      })),
    ],
    waiting: [6, 7, 8].map((i) => ({
      id: 'W-' + i,
      patientId: patients[i].id,
      dentistId: staff[1 + (i % 3)].id,
      type: VisitType.Consultation,
      date: today,
    })),
    findings: [
      {
        id: 'F-1',
        patientId: patients[0].id,
        tooth: 16,
        condition: ToothProblem.Filling,
        note: 'Composite restoration recorded.',
        at: new Date(shiftDay(today, -1) + 'T09:30:00').toISOString(),
        author: 'Dr. Lina Saleh',
      },
    ],
    notes: [],
    medicalHistory: [
      {
        historyId: 1,
        patientId: patients[0].id,
        type: MedicalHistoryType.ClinicalNote,
        description: 'Medical history reviewed at the visit.',
        recordedAt: new Date(shiftDay(today, -1) + 'T09:00:00').toISOString(),
        resolvedAt: null,
        author: 'Dr. Lina Saleh',
      },
    ],
    plans: [
      {
        id: 'PL-0102',
        patientId: patients[0].id,
        dentistId: 'lina',
        title: 'Restorative care',
        status: PlanStatus.Completed,
        date: today,
        procedures: invoices[0].items,
        sessions: [],
      },
      {
        id: 'PL-0103',
        patientId: patients[1].id,
        dentistId: 'omar',
        title: 'Crown restoration',
        status: PlanStatus.InProgress,
        date: shiftDay(today, -3),
        procedures: [
          { label: 'Crown preparation', tooth: 26, fee: 100000, expectedSessions: 2 },
          { label: 'Crown placement', tooth: 26, fee: 160000, expectedSessions: 1 },
        ],
        sessions: [],
      },
      {
        id: 'PL-0104',
        patientId: patients[2].id,
        dentistId: 'noor',
        title: 'Preventive care',
        status: PlanStatus.InProgress,
        date: today,
        procedures: [{ label: 'Cleaning', tooth: null, fee: 35000, expectedSessions: 2 }],
        sessions: [],
      },
    ],
  };
}
