import { procedureRef } from './procedures';
import { sampleHistoryId } from './sample-files';
import {
  AllergySeverity,
  AllergyStatus,
  AllergyType,
  AppointmentStatus as Status,
  type Appointment,
  type ClinicData,
  type Plan,
  type Procedure,
  MedicalHistoryType as History,
  PlanStatus,
  ToothProblem,
  ToothSurface,
  VisitType,
} from './models';
import { shiftDay, clockAt, minutesAt } from './date';

const historyExamples = [
  [History.Disease, 'ارتفاع ضغط الدم مسجّل في التاريخ الطبي.'],
  [History.Medication, 'أفاد المريض باستخدام بخاخ للحساسية الموسمية.'],
  [History.Surgery, 'خلع جراحي سابق لضرس العقل.'],
  [History.ClinicalNote, 'يفضّل المريض تقسيم الجلسات الطويلة على زيارتين.'],
  [History.Other, 'توجد سجلات سابقة لدى عيادة أخرى.'],
] as const;
const allergies = [
  [
    AllergyType.Material,
    'Latex',
    AllergySeverity.Moderate,
    AllergyStatus.Active,
    'تهيّج موضعي بعد استخدام القفازات.',
  ],
  [
    AllergyType.Food,
    'Walnuts',
    AllergySeverity.Mild,
    AllergyStatus.Active,
    'حكة خفيفة بحسب إفادة المريض.',
  ],
  [
    AllergyType.Environmental,
    'Pollen',
    AllergySeverity.Mild,
    AllergyStatus.Inactive,
    'أعراض موسمية في الربيع.',
  ],
  [
    AllergyType.Drug,
    'Ibuprofen',
    AllergySeverity.Severe,
    AllergyStatus.Active,
    'تورّم سابق أبلغ عنه المريض.',
  ],
  [
    AllergyType.Other,
    'Fragrances',
    AllergySeverity.Unknown,
    AllergyStatus.Resolved,
    'لم تتكرر الأعراض في الزيارات اللاحقة.',
  ],
] as const;
const chartExamples = [
  [26, ToothProblem.Crown, null, 'Zirconia crown'],
  [36, ToothProblem.Caries, ToothSurface.Occlusal, 'ملاحظة على السطح الطاحن.'],
  [11, ToothProblem.Fracture, ToothSurface.Incisal, 'Small chip recorded'],
  [46, ToothProblem.RootCanal, null, 'Previous treatment'],
  [31, ToothProblem.Calculus, ToothSurface.Lingual, 'تراكم جير.'],
  [15, ToothProblem.Filling, ToothSurface.Distal, 'Composite filling'],
  [48, ToothProblem.Missing, null, 'Previously missing'],
  [24, ToothProblem.Implant, null, 'Implant recorded'],
] as const;
const visitNotes = [
  'مراجعة الخطة ومناقشة موعد الجلسة التالية.',
  'استكمال الإجراء حسب ملاحظات الجلسة السابقة.',
  'فحص دوري ومراجعة ملف المريض.',
  'Follow-up requested for the afternoon.',
  'التأكد من وصول طلب المختبر قبل الزيارة.',
  'يرجى إرسال تذكير قبل الموعد بيوم.',
];

export function fillPatientExamples(s: ClinicData, today: string) {
  // Keep the existing roster and a mix of returning and newly registered patients.
  for (const [i, p] of s.patients.entries()) {
    p.birthDate =
      1971 +
      ((i * 7) % 34) +
      '-' +
      String((i % 12) + 1).padStart(2, '0') +
      '-' +
      String(((i * 11) % 28) + 1).padStart(2, '0');
    if (i >= 240) continue;
    const offset = 110 + ((i * 17) % 211);
    p.registered = shiftDay(today, -offset);
    const author = s.staff[1 + (i % 3)].name;
    const stamp = (days: number) => new Date(shiftDay(today, -days) + 'T10:15:00').toISOString();
    if (!i) p.allergies[0].reaction = 'طفح جلدي وتورم بحسب إفادة المريضة.';
    if (i < 10 || i % 6 === 0) {
      const [type, allergen, severity, status, reaction] = allergies[i % allergies.length];
      p.allergies.push({
        id: 'sample-allergy-' + i,
        type,
        allergen,
        severity,
        status,
        reaction,
        author,
        updatedAt: stamp(12),
      });
    }
    const count = i < 12 ? 2 : 1;
    for (let j = 0; j < count; j++) {
      const [type, description] = historyExamples[(i + j) % 5];
      s.medicalHistory.push({
        historyId: sampleHistoryId(i) + j,
        patientId: p.id,
        type,
        description,
        recordedAt: stamp(29 - j),
        resolvedAt: type === History.Surgery ? stamp(9) : null,
        author,
      });
    }
    s.notes.push({
      id: 'N-' + i,
      patientId: p.id,
      author,
      at: stamp(7 + (i % 12)),
      text: visitNotes[i % 4],
    });
    for (let j = 0; j < (i < 12 ? 4 : 1); j++) {
      const [tooth, condition, surface, note] = chartExamples[(i + j) % chartExamples.length];
      s.findings.push({
        id: 'F-S' + i + '-' + j,
        patientId: p.id,
        author,
        at: stamp(15 - j),
        tooth,
        condition,
        surface,
        note,
      });
    }
  }
}

function timed(visit: Appointment, index: number): Appointment {
  if (visit.status !== Status.Completed) return visit;
  const start = minutesAt(visit.start) + (index % 7);
  const end = start + [22, 29, 36, 24, 31, 39, 27, 35][index % 8];
  const stamp = (minute: number) =>
    new Date(visit.date + 'T' + clockAt(minute) + ':00').toISOString();
  return {
    ...visit,
    actualStart: stamp(start),
    actualEnd: stamp(end),
    startedBy: 'salma',
    endedBy: 'salma',
  };
}

export function fillVisits(s: ClinicData, today: string) {
  s.appointments.forEach((v, i) => {
    v.notes = visitNotes[i % visitNotes.length];
  });
  const types = [
    VisitType.Consultation,
    VisitType.FollowUp,
    VisitType.Treatment,
    VisitType.Treatment,
  ];
  for (let day = -91; day <= 14; day++) {
    if (Math.abs(day) <= 2) continue; // Preserve the original five demo days.
    const seed = day + 91;
    const count = 6 + ((seed * 23 + Math.floor(seed / 5)) % 10);
    for (let i = 0; i < count; i++) {
      const n = seed * 17 + i;
      const room = (seed + i) % 3;
      const status =
        day > 0
          ? n % 4
            ? Status.Confirmed
            : Status.Pending
          : n % 13 === 0
            ? Status.NoShow
            : n % 9 === 0
              ? Status.Cancelled
              : Status.Completed;
      const patient = s.patients[18 + (n % 222)];
      const visit: Appointment = {
        id: 'A-S' + n,
        patientId: patient.id,
        roomId: s.rooms[room].id,
        dentistId: s.staff[room + 1].id,
        date: shiftDay(today, day),
        start: clockAt(540 + Math.floor(i / 3) * 95 + ((seed + i) % 4) * 15),
        minutes: 30,
        type: types[n % 4],
        status,
        notes: visitNotes[n % visitNotes.length],
      };
      s.appointments.push(timed(visit, n));
    }
  }
  // Near-term visits for the first patients are useful for testing reminders and room filters.
  for (let i = 0; i < 12; i++) {
    const day = 1 + Math.floor(i / 3);
    const room = i % 3;
    s.appointments.push({
      id: 'A-N' + i,
      patientId: s.patients[i].id,
      roomId: s.rooms[room].id,
      dentistId: s.staff[room + 1].id,
      date: shiftDay(today, day),
      start: clockAt(480 + room * 15),
      minutes: 30,
      type: VisitType.FollowUp,
      status: i % 3 === 2 ? Status.Pending : Status.Confirmed,
      notes: visitNotes[i % visitNotes.length],
    });
  }
}

export function fillPlans(s: ClinicData, today: string) {
  const [done, crown, cleaning] = s.plans;
  done.date = shiftDay(today, -13);
  done.procedures = done.procedures.map((row) => ({ ...row, expectedSessions: 1 }));
  crown.date = shiftDay(today, -10);
  cleaning.date = shiftDay(today, -18);
  const add = (
    index: number,
    title: string,
    procedures: Procedure[],
    status = PlanStatus.InProgress,
  ) => {
    const plan: Plan = {
      id: 'PL-0' + (102 + s.plans.length),
      title,
      patientId: s.patients[index].id,
      dentistId: s.staff[1 + (index % 3)].id,
      date: shiftDay(today, -16),
      procedures,
      status,
      sessions: [],
    };
    s.plans.push(plan);
    return plan;
  };
  const fitting = add(0, 'ترميم ومتابعة', [
    { label: 'تنظيف الأسنان', tooth: null, expectedSessions: 1, fee: 30000 },
    { label: 'تجربة وتركيب تاج', tooth: 25, expectedSessions: 2, fee: 170000 },
  ]);
  const align = add(3, 'متابعة التقويم', [
    { label: 'ضبط جهاز التقويم', tooth: null, expectedSessions: 2, fee: 95000 },
  ]);
  add(4, 'تعويض سن مفقود', [
    { label: 'تاج على زرعة', tooth: 24, expectedSessions: 2, fee: 250000 },
  ]);
  add(
    5,
    'Whitening',
    [{ label: 'جلسة تبييض', tooth: null, expectedSessions: 1, fee: 110000, status: 'Cancelled' }],
    PlanStatus.Cancelled,
  );
  const completed = add(
    8,
    'تركيب قشرة تجميلية',
    [{ label: 'تركيب قشرة', tooth: 12, expectedSessions: 1, fee: 130000 }],
    PlanStatus.Completed,
  );
  for (const v of s.appointments) {
    if (v.id === 'A-2-0' || v.id === 'A-N0') v.planId = fitting.id;
    if (v.id === 'A-2-3' || v.id === 'A-N3') v.planId = align.id;
  }
  const record = (p: Plan, daysAgo: number, idx: number, note: string, finished = false) => {
    const id = p.id + '-s' + (p.sessions.length + 1);
    const doctor = s.staff.find((d) => d.id === p.dentistId)!;
    const visit = timed(
      {
        id: 'A-' + id,
        planId: p.id,
        patientId: p.patientId,
        dentistId: p.dentistId,
        roomId: s.rooms[s.staff.indexOf(doctor) - 1].id,
        date: shiftDay(today, -daysAgo),
        start: '08:00',
        minutes: 45,
        type: VisitType.Treatment,
        status: Status.Completed,
        notes: note,
      },
      daysAgo,
    );
    s.appointments.push(visit);
    p.sessions.unshift({
      id,
      appointmentId: visit.id,
      author: doctor.name,
      at: visit.actualEnd!,
      note,
      procedureIds: [procedureRef(p.id, idx)],
    });
    if (finished) Object.assign(p.procedures[idx], { status: 'Completed', completedSessionId: id });
  };
  record(done, 12, 0, 'انتهت الاستشارة وتم الاتفاق على الخطة.', true);
  record(done, 10, 1, 'اكتملت الحشوة.', true);
  record(crown, 5, 0, 'تم التحضير وأُرسل الطلب إلى المختبر.', true);
  record(cleaning, 5, 0, 'تم تنظيف الفك العلوي، بقي الفك السفلي.');
  record(fitting, 8, 0, 'اكتمل التنظيف، بانتظار وصول التاج.', true);
  record(align, 14, 0, 'تم تسجيل القياسات.');
  record(align, 9, 0, 'تمت تجربة الجهاز.');
  record(align, 4, 0, 'جلسة إضافية لضبط الجهاز. المتابعة مستمرة.');
  record(completed, 4, 0, 'تم التركيب ومراجعة النتيجة.', true);
  // A planned appointment must never retain an earlier, now completed procedure.
  for (const v of s.appointments) if (v.planId) delete v.procedureIds;
}
