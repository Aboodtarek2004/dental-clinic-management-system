import {
  appointmentLabel,
  changeVisitClock,
  elapsedMinutes,
  timings,
  isPast,
  entryKey,
} from './visit-timing';
import {
  AppointmentStatus,
  VisitType,
  PlanStatus,
  AllergySeverity,
  AllergyType,
  AllergyStatus,
  Appointment,
} from './models';
import { TestBed } from '@angular/core/testing';
import { firstOpening } from './scheduling';
import { ClinicStore } from './clinic-store';
import { dateKey, shiftDay } from './date';
import { allergyAlerts, validateAllergies } from './allergies';
import { toothArches, toothSymbol, isFdiTooth } from './dentition';
import { createDemo } from './seed';
import { policiesOn } from './policies';
import { RecordCorrections } from './record-corrections';
import { validProcedures } from './procedures';
import { linkPreviousSessions, sessionProgress, sessionsFor } from './plan-sessions';
import { sessionPreview } from './session-outcome';

describe('Independent V2 clinic', () => {
  let store: ClinicStore;
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem('dental-clinic-os.v1', 'unrelated first demo');
    TestBed.configureTestingModule({});
    store = TestBed.inject(ClinicStore);
  });
  function visit(overrides: Partial<Appointment> = {}): Appointment {
    return {
      id: 'visit-X',
      type: VisitType.Treatment,
      date: shiftDay(store.today(), 7),
      patientId: 'P-1042',
      roomId: 'R1',
      dentistId: 'lina',
      status: AppointmentStatus.Pending,
      start: '11:00',
      minutes: 60,
      notes: '',
      ...overrides,
    };
  }
  it('loads older V2 names and retains exact compound parts after a patient edit and reload', async () => {
    const { firstName, middleName, lastName, ...legacy } = store.patient('P-1042')!;
    const key = 'dental-clinic-os.v2';
    const raw = JSON.stringify({
      version: 6,
      anchor: store.today(),
      changes: {
        patients: [legacy],
        removed: { patients: [{ ...legacy, id: 'old', name: 'Rana Ahmad' }] },
        staff: store.data().staff.map(({ firstName, middleName, lastName, ...person }) => person),
      },
    });
    localStorage.setItem(key, raw);
    TestBed.resetTestingModule();
    const upgraded = TestBed.inject(ClinicStore);
    expect(upgraded.patient(legacy.id)).toMatchObject({ firstName, middleName: '', lastName });
    expect(upgraded.data().removed?.patients?.[0]).toMatchObject({
      firstName: 'Rana',
      middleName: '',
      lastName: 'Ahmad',
    });
    expect(upgraded.data().staff.find((s) => s.id === 'lina')).toMatchObject({
      firstName: 'Lina',
      middleName: '',
      lastName: 'Saleh',
      name: 'Dr. Lina Saleh',
    });
    await expect(upgraded.savePatient(upgraded.patient(legacy.id)!)).rejects.toThrow(
      'first, middle and last',
    );
    expect(localStorage.getItem(key)).toBe(raw);
    const parts = { firstName: 'عبد الرحمن', middleName: 'خالد', lastName: 'أبو سعد' };
    await upgraded.savePatient({ ...legacy, ...parts });
    TestBed.resetTestingModule();
    expect(TestBed.inject(ClinicStore).patient(legacy.id)).toMatchObject({
      ...parts,
      name: 'عبد الرحمن خالد أبو سعد',
      phone: legacy.phone,
    });
  });
  it('allows a fifth session, counts a shared visit once and keeps prices and estimates unchanged', async () => {
    const day = store.today();
    const id = await store.savePlan({
      id: '',
      patientId: 'P-1042',
      dentistId: 'lina',
      title: 'Care',
      date: day,
      status: PlanStatus.InProgress,
      sessions: [],
      procedures: [
        { label: 'Cleaning', tooth: null, fee: 45000, expectedSessions: 4 },
        { label: 'Filling', tooth: 16, fee: 70000, expectedSessions: 2 },
      ],
    });
    const plan = () => store.plans().find((p) => p.id === id)!;
    const [clean, fill] = plan().procedures.map((p) => p.id!);
    const progress = (pid: string) => sessionProgress(plan(), pid, store.visits(), day);
    const before = store.data();
    for (let i = 1; i <= 4; i++) await store.recordSession(id, [clean], day, 'Session ' + i);
    expect(progress(clean)).toMatchObject({
      completed: 4,
      expected: 4,
      booked: 0,
      nextIsExtra: true,
    });
    const fifth = visit({
      date: day,
      start: '08:00',
      minutes: 30,
      planId: id,
    });
    await store.saveAppointment(fifth);
    expect(progress(clean)).toMatchObject({ completed: 4, booked: 0, additional: 0 });
    expect(progress(fill)).toMatchObject({ completed: 0, booked: 0 });
    await store.visitClock(fifth.id, 'start');
    const completed = [clean, fill];
    const source = {
      kind: 'exit' as const,
      visitId: fifth.id,
      entryId: entryKey(store.running()[0]),
      at: Date.now(),
    };
    const outcome = {
      planId: id,
      source,
      completed,
      note: 'Same visit',
      expected: sessionPreview(store.data(), plan(), completed).expected,
    };
    await expect(store.finishSession({ ...outcome, expected: 'out-of-date' })).rejects.toThrow(
      'preview',
    );
    expect(plan().sessions).toHaveLength(4);
    expect(store.running()[0].id).toBe(fifth.id);
    await store.finishSession(outcome);
    expect(plan().sessions).toHaveLength(5);
    expect(plan().status).toBe(PlanStatus.Completed);
    expect(progress(clean)).toMatchObject({ completed: 5, additional: 1 });
    expect(progress(fill)).toMatchObject({ completed: 1, additional: 0 });
    const shared = sessionsFor(plan(), fill)[0];
    expect(shared.note).toBe('Same visit');
    expect(sessionsFor(plan(), clean)[0].id).toBe(shared.id);
    expect(plan().procedures.map((r) => r.fee)).toEqual([45000, 70000]);
    expect(store.data().invoices).toEqual(before.invoices);
    expect(store.data().earnings).toEqual(before.earnings);
    expect(plan().procedures.map((r) => r.completedSessionId)).toEqual([shared.id, shared.id]);
    await expect(store.finishSession(outcome)).rejects.toThrow();
    expect(plan().sessions).toHaveLength(5);
    await expect(store.recordSession(id, [clean], day, 'Closed')).rejects.toThrow('procedure');
  });
  it('allows bookings without procedures and ignores old suggestions when recording outcomes', async () => {
    const planId = 'PL-0103',
      id = 'PL-0103-01';
    const draft = visit({ planId, patientId: 'P-1043', dentistId: 'omar' });
    await store.saveAppointment({ ...draft, procedureIds: [] });
    await store.saveAppointment(draft);
    for (const ids of [['PL-0104-01'], [id, id]]) {
      await expect(store.saveAppointment({ ...draft, procedureIds: ids })).rejects.toThrow(
        'procedure',
      );
      await expect(store.recordSession(planId, ids, store.today(), 'note')).rejects.toThrow(
        'procedure',
      );
    }
    await store.saveAppointment(visit());
    await store.mutate((s) => ({
      ...s,
      plans: s.plans.map((p) =>
        p.id === planId
          ? {
              ...p,
              procedures: p.procedures.map((r, i) =>
                i ? r : { ...r, status: 'Completed' as const },
              ),
            }
          : p,
      ),
    }));
    await store.visitClock('A-2-1', 'start');
    const source = {
      kind: 'exit' as const,
      visitId: 'A-2-1',
      entryId: entryKey(store.running()[0]),
      at: Date.now(),
    };
    for (const completed of [[id], ['PL-0104-01'], ['PL-0103-02', 'PL-0103-02']]) {
      await expect(
        store.finishSession({ planId, source, completed, note: '', expected: '' }),
      ).rejects.toThrow('procedure');
    }
    await store.finishSession({
      planId,
      source,
      completed: [],
      note: 'Continue next visit',
      expected: '',
    });
    const plan = store.plans().find((p) => p.id === planId)!;
    expect(plan.sessions[0].note).toBe('Continue next visit');
    expect(plan.sessions[0].procedureIds).toBeUndefined();
    expect(plan.procedures[1].completedSessionId).toBeUndefined();
    expect(plan.status).toBe(PlanStatus.InProgress);
    await expect(store.recordSession(planId, [id], store.today(), 'Closed')).rejects.toThrow(
      'procedure',
    );
  });
  it('posts only the checked procedure once and keeps the note and completion after reopening', async () => {
    const day = store.today();
    const id = await store.savePlan({
      id: '',
      date: day,
      patientId: 'P-1042',
      dentistId: 'lina',
      status: PlanStatus.InProgress,
      title: 'Care',
      sessions: [],
      procedures: [
        { label: 'Cleaning', fee: 40000, tooth: null },
        { label: 'Filling', fee: 60000, tooth: 26 },
      ],
    });
    const plan = () => store.plans().find((p) => p.id === id)!;
    const [a, b] = plan().procedures.map((p) => p.id!);
    const invoiceId = await store.issueInvoice({
      id: '',
      planId: id,
      patientId: 'P-1042',
      date: day,
      items: plan().procedures,
      discount: 0,
      insurerShare: 0,
      payments: [],
      doctorCommission: { doctorId: 'lina', percent: 25, standaloneCompleted: false },
    });
    const visitId = 'checkout';
    await store.saveAppointment(
      visit({ id: visitId, date: day, start: '08:00', minutes: 30, planId: id }),
    );
    await store.visitClock(visitId, 'start');
    const draft = {
      source: {
        kind: 'exit' as const,
        visitId,
        entryId: entryKey(store.running()[0]),
        at: Date.now(),
      },
      planId: id,
      completed: [a],
      note: 'Continue filling',
      expected: sessionPreview(store.data(), plan(), [a]).expected,
    };
    store.switchProfile('dina');
    await expect(store.finishSession(draft)).rejects.toThrow('unavailable');
    store.switchProfile('omar');
    await expect(store.finishSession(draft)).rejects.toThrow('unavailable');
    store.switchProfile('lina');
    const results = await Promise.allSettled([
      store.finishSession(draft),
      store.finishSession(draft),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    store = TestBed.inject(ClinicStore);
    expect(plan().sessions).toHaveLength(1);
    expect(plan().sessions[0]).toMatchObject({ appointmentId: visitId, note: 'Continue filling' });
    expect(plan().procedures[0].completedSessionId).toBe(plan().sessions[0].id);
    expect(plan().procedures[1].completedSessionId).toBeUndefined();
    expect(plan().status).toBe(PlanStatus.InProgress);
    expect(store.data().earnings.filter((e) => e.invoiceId === invoiceId)).toMatchObject([
      { procedureId: a, amount: 10000 },
    ]);
    expect(sessionsFor(plan(), b)).toHaveLength(0);
  });
  it('restores earlier V2 appointments without guessing a procedure on a mixed plan', () => {
    const data = createDemo(store.today());
    const v = data.appointments.find((a) => a.planId === 'PL-0103')!;
    delete v.procedureIds;
    Object.assign(v, { procedureId: 'PL-0103-02' });
    const entry = { id: 'old', at: store.today(), author: 'Test', note: 'Old note' };
    const multi = data.plans.find((p) => p.id === 'PL-0103')!;
    multi.sessions = [entry, { ...entry, id: 'old2', appointmentId: v.id }];
    const solo = data.plans.find((p) => p.id === 'PL-0104')!;
    solo.expectedSessions = 4;
    delete solo.procedures[0].expectedSessions;
    solo.sessions = [entry, { ...entry, id: 'fit', labOrderId: 'lab' }];
    const linked = linkPreviousSessions(data);
    const restored = linked.plans.find((p) => p.id === solo.id)!;
    expect(restored.procedures[0].expectedSessions).toBe(4);
    expect(sessionsFor(restored, 'PL-0104-01')).toHaveLength(1);
    const mixed = linked.plans.find((p) => p.id === multi.id)!;
    expect(mixed.sessions[0].procedureIds).toBeUndefined();
    expect(mixed.sessions[1].procedureIds).toEqual(['PL-0103-02']);
  });
  it('recovers a saved V2 plan without losing its historical note or multiplying a session on reload', async () => {
    const plan = store.plans().find((p) => p.id === 'PL-0104')!;
    const day = store.today();
    const earlier = {
      ...plan,
      expectedSessions: 4,
      procedures: [{ label: 'Cleaning', tooth: null, fee: 35000 }],
      sessions: [{ at: day, author: 'Dr', note: 'Existing note', id: 's-1' }],
    };
    TestBed.resetTestingModule();
    localStorage.setItem(
      'dental-clinic-os.v2',
      JSON.stringify({ version: 3, anchor: day, changes: { plans: [earlier] } }),
    );
    TestBed.configureTestingModule({});
    const upgraded = TestBed.inject(ClinicStore);
    expect(upgraded.plans()[0].procedures[0].expectedSessions).toBe(4);
    await upgraded.recordSession(plan.id, ['PL-0104-01'], day, 'Next');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const reopened = TestBed.inject(ClinicStore);
    expect(sessionsFor(reopened.plans()[0], 'PL-0104-01').map((s) => s.note)).toEqual([
      'Next',
      'Existing note',
    ]);
  });
  it('uses the requested numeric codes, including all unknown values', () => {
    expect([
      AllergyType.Drug,
      AllergyType.Food,
      AllergyType.Material,
      AllergyType.Environmental,
      AllergyType.Other,
    ]).toEqual([1, 2, 3, 4, 5]);
    expect([
      AllergySeverity.Unknown,
      AllergySeverity.Mild,
      AllergySeverity.Moderate,
      AllergySeverity.Severe,
    ]).toEqual([0, 1, 2, 3]);
    expect([
      AllergyStatus.Unknown,
      AllergyStatus.Active,
      AllergyStatus.Inactive,
      AllergyStatus.Resolved,
    ]).toEqual([0, 1, 2, 3]);
  });
  it('keeps independent allergies when a receptionist edits details, with no assigned dentist', async () => {
    const person = store.patient('P-1042')!;
    expect(person).not.toHaveProperty('dentistId');
    const first = person.allergies[0];
    const latex = {
      ...first,
      id: 'latex',
      allergen: 'Latex',
      type: AllergyType.Material,
      severity: AllergySeverity.Unknown,
      status: AllergyStatus.Unknown,
    };
    const drug = { ...first, status: AllergyStatus.Resolved };
    expect(() => validateAllergies([first, { ...first, allergen: ' PENICILLIN ' }])).toThrow(
      'already',
    );
    await store.saveAllergies(person.id, [latex, drug], person.allergies);
    await expect(store.saveAllergies(person.id, [], person.allergies)).rejects.toThrow('changed');
    store.switchProfile('dina');
    await store.savePatient({ ...person, middleName: 'Nour', phone: '000' });
    const saved = store.patient(person.id)!;
    expect(saved.allergies).toEqual([latex, drug]);
    expect(allergyAlerts(saved.allergies)).toEqual([latex]);
    await expect(store.saveAllergies(person.id, [], saved.allergies)).rejects.toThrow();
    expect(localStorage.getItem('dental-clinic-os.v1')).toBe('unrelated first demo');
    expect(
      JSON.parse(localStorage.getItem('dental-clinic-os.v2')!).changes.patients[0].allergies[0]
        .type,
    ).toBe(3);
  });
  it('finds an open room and shifts time only when necessary', () => {
    const draft = visit(),
      dentist = store.dentists()[0];
    const other = visit({ id: 'busy', patientId: 'P-1044', dentistId: 'omar' });
    expect(firstOpening(draft, [other], dentist, ['R1', 'R2'], new Date())).toEqual({
      start: '11:00',
      roomId: 'R2',
    });
    expect(firstOpening(draft, [other], dentist, ['R1'], new Date())).toEqual({
      start: '12:00',
      roomId: 'R1',
    });
    expect(firstOpening({ ...draft, start: '17:15' }, [], dentist, ['R1'], new Date())).toBeNull();
  });
  it('checks all three resources independently and frees cancelled slots', async () => {
    const other = visit({
      id: 'other',
      patientId: 'P-1043',
      dentistId: 'omar',
      start: '11:30',
      minutes: 30,
    });
    await store.saveAppointment(visit());
    await expect(store.saveAppointment(other)).rejects.toThrow('room');
    await expect(
      store.saveAppointment({ ...other, roomId: 'R2', dentistId: 'lina' }),
    ).rejects.toThrow('dentist');
    await expect(
      store.saveAppointment({ ...other, roomId: 'R2', patientId: 'P-1042' }),
    ).rejects.toThrow('patient');
    await store.saveAppointment({ ...other, roomId: 'R2' });
    await store.saveAppointment({
      ...other,
      id: 'adjacent',
      start: '12:00',
      dentistId: 'noor',
      patientId: 'P-1100',
    });
    await store.saveAppointment(visit({ status: AppointmentStatus.Cancelled }));
    await store.saveAppointment(other);
    expect(store.visits().filter((a) => a.date === other.date)).toHaveLength(3);
  });
  it('adds, renames and closes rooms without deleting booking history', async () => {
    await store.saveRoom('Blue');
    const id = store.rooms().find((r) => r.name === 'Blue')!.id;
    await expect(store.saveRoom(' blue ')).rejects.toThrow('unique');
    await store.saveRoom('Green', id);
    expect(store.roomName(id)).toBe('Green');
    await store.saveRoom('Green', id, false);
    await expect(store.saveAppointment(visit({ roomId: id }))).rejects.toThrow('room');
    await expect(store.saveRoom('Room 1', 'R1', false)).rejects.toThrow('reschedule');
    store.switchProfile('dina');
    await expect(store.saveRoom('Forbidden')).rejects.toThrow('unavailable');
  });
  it('writes entry, exit and the linked plan record once, even on concurrent exit', async () => {
    const v = store.visits().find((v) => v.planId === 'PL-0104')!;
    await store.visitClock(v.id, 'start');
    expect(store.running()[0].status).toBe(v.status);
    expect(appointmentLabel(store.running()[0])).toBe('With dentist');
    expect(store.plans().find((p) => p.id === v.planId)?.status).toBe(PlanStatus.InProgress);
    await expect(store.saveAppointment(v)).rejects.toThrow('session controls');
    await expect(store.visitClock(v.id, 'start')).rejects.toThrow();
    const attempted = await Promise.allSettled([
      store.visitClock(v.id, 'end', 'Review'),
      store.visitClock(v.id, 'end', 'Review'),
    ]);
    expect(attempted.filter((a) => a.status === 'fulfilled')).toHaveLength(1);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const reopened = TestBed.inject(ClinicStore);
    const ended = reopened.visits().find((a) => a.id === v.id)!;
    expect(ended.status).toBe(AppointmentStatus.Completed);
    expect(ended.start).toBe(v.start);
    expect(ended.minutes).toBe(v.minutes);
    expect(Date.parse(ended.actualEnd!)).toBeGreaterThanOrEqual(Date.parse(ended.actualStart!));
    const sessions = reopened.plans().find((p) => p.id === v.planId)!.sessions;
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ appointmentId: v.id, note: 'Review' });
    expect(reopened.running()).toHaveLength(0);
  });
  it('restores a pending appointment and preserves its open plan after reloading', async () => {
    const id = 'A-2-2';
    const original = store.visits().find((v) => v.id === id)!;
    const before = store.data();
    expect(original.status).toBe(AppointmentStatus.Pending);
    await store.visitClock(id, 'start');
    expect(store.plans().find((p) => p.id === original.planId)?.status).toBe(PlanStatus.InProgress);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    store = TestBed.inject(ClinicStore);
    const active = store.running()[0];
    await store.undoVisitStart(active);
    expect(store.running()).toHaveLength(0);
    expect(store.visits().find((v) => v.id === id)).toStrictEqual(original);
    expect(store.data().plans).toEqual(before.plans);
    expect(store.data().earnings).toEqual(before.earnings);
    expect(store.data().invoices).toEqual(before.invoices);
    expect(timings(store.visits())).toEqual(timings(before.appointments));
    await expect(store.undoVisitStart(active)).rejects.toThrow('changed');
    await store.visitClock(id, 'start');
    await expect(store.undoVisitStart(active)).rejects.toThrow('changed');
    await expect(
      store.finishSession({
        planId: original.planId!,
        source: { kind: 'exit', visitId: id, entryId: entryKey(active), at: Date.now() },
        completed: [],
        note: 'Old',
        expected: '',
      }),
    ).rejects.toThrow('changed');
    const second = store.running()[0];
    await store.visitClock(id, 'end', 'Real session');
    await expect(store.undoVisitStart(second)).rejects.toThrow('changed');
    expect(store.plans().find((p) => p.id === original.planId)?.sessions).toHaveLength(1);
    expect(store.visits().find((v) => v.id === id)?.activeEntry).toBeUndefined();
  });
  it('preserves prior treatment and other rooms, rejecting unauthorized and duplicate undos', async () => {
    const initial = store.data();
    await store.visitClock('A-2-0', 'start');
    await store.visitClock('A-2-1', 'start');
    const plain = store.running().find((v) => v.id === 'A-2-0')!;
    const linked = store.running().find((v) => v.id === 'A-2-1')!;
    expect(linked.activeEntry?.previousStatus).toBe(AppointmentStatus.Confirmed);
    for (const actor of ['lina', 'rana']) {
      store.switchProfile(actor);
      await expect(store.undoVisitStart(linked)).rejects.toThrow('unavailable');
    }
    store.switchProfile('dina');
    const attempts = await Promise.allSettled([
      store.undoVisitStart(linked),
      store.undoVisitStart(linked),
    ]);
    expect(attempts.filter((a) => a.status === 'fulfilled')).toHaveLength(1);
    expect(store.data().plans).toEqual(initial.plans);
    expect(store.running()).toEqual([plain]);
    await store.undoVisitStart(plain);
    expect(store.data().appointments).toEqual(initial.appointments);
  });
  it('keeps a separate manual session entered after the mistaken start', async () => {
    await store.visitClock('A-2-2', 'start');
    const original = store.running()[0];
    await store.recordSession('PL-0104', ['PL-0104-01'], store.today(), 'Separate note');
    await store.undoVisitStart(original);
    const plan = store.plans().find((p) => p.id === 'PL-0104')!;
    expect(plan.status).toBe(PlanStatus.InProgress);
    expect(plan.sessions.map((s) => s.note)).toEqual(['Separate note']);
  });
  it('keeps real sessions independent across rooms, including sessions ending after midnight', () => {
    const day = '2026-11-02';
    const at = new Date(day + 'T23:55:00');
    const s = createDemo(day);
    const a = changeVisitClock(s, 'A-2-0', 'start', 'dina', at);
    const b = changeVisitClock(a, 'A-2-1', 'start', 'salma', at);
    const next = changeVisitClock(b, 'A-2-0', 'end', 'lina', new Date('2026-11-03T00:20:30'));
    const finished = next.appointments.find((v) => v.id === 'A-2-0')!;
    expect(finished.actualEnd).toBe(new Date('2026-11-03T00:20:30').toISOString());
    expect(elapsedMinutes(finished, 0)).toBe(26);
    expect(isPast(finished, +at)).toBe(true);
    expect(timings([finished, ...next.appointments.filter((v) => v.id === 'A-2-1')])).toMatchObject(
      { count: 1, planned: 30, duration: 26 },
    );
    expect(() => changeVisitClock(b, 'A-2-0', 'end', 'lina', new Date(+at - 1000))).toThrow(
      'clock',
    );
  });
  it('rounds elapsed time and average minutes only after calculating with exact timestamps', () => {
    const start = new Date('2026-11-02T14:44:59.900');
    const running = visit({ actualStart: start.toISOString() });
    expect(elapsedMinutes(visit(), +start)).toBeNull();
    for (const [ms, minutes] of [
      [0, 0],
      [29999, 0],
      [30000, 1],
      [89999, 1],
      [90000, 2],
      [3570000, 60],
      [86400000, 1440],
    ]) {
      expect(elapsedMinutes(running, +start + ms)).toBe(minutes);
      expect(
        elapsedMinutes({ ...running, actualEnd: new Date(+start + ms).toISOString() }, 0),
      ).toBe(minutes);
    }
    const finished = (ms: number) => ({
      ...running,
      status: AppointmentStatus.Completed,
      actualEnd: new Date(+start + ms).toISOString(),
    });
    expect(timings([finished(29000), finished(30000)]).duration).toBe(0);
    expect(timings([finished(29000), finished(31000)]).duration).toBe(1);
  });
  it('blocks live room overruns, stale edits, cross-patient plans and forged clock values', async () => {
    const active = visit({ date: dateKey(), start: '08:00' });
    await store.saveAppointment(active);
    await store.visitClock(active.id, 'start');
    const conflict = visit({
      id: 'second',
      date: dateKey(),
      dentistId: 'omar',
      patientId: 'P-1100',
      start: '17:00',
      roomId: active.roomId,
    });
    await store.saveAppointment(conflict);
    await expect(store.visitClock(conflict.id, 'start')).rejects.toThrow('another session');
    await expect(store.saveAppointment(visit({ id: 'bad', planId: 'PL-0103' }))).rejects.toThrow(
      'open plan',
    );
    await expect(
      store.saveAppointment(visit({ id: 'y', status: AppointmentStatus.Completed })),
    ).rejects.toThrow();
    await expect(
      store.saveAppointment(visit({ id: 'z', actualStart: new Date().toISOString() })),
    ).rejects.toThrow();
    const past = store
      .visits()
      .find((a) => a.date < store.today() && a.status === AppointmentStatus.Cancelled)!;
    await expect(store.saveAppointment({ ...past, date: dateKey() })).rejects.toThrow('read-only');
    await expect(store.visitClock('A-3-1', 'start')).rejects.toThrow();
    store.switchProfile('rana');
    await expect(store.visitClock(active.id, 'end')).rejects.toThrow('unavailable');
  });
  it('permits general treatments without fabricating a tooth, rejects invalid FDI numbers', async () => {
    const procedures = [
      { label: 'Cleaning', tooth: null, fee: 5000, expectedSessions: 6 },
      { label: 'Orthodontics', tooth: null, fee: 20000 },
    ];
    expect(validProcedures(procedures)).toBe(true);
    const draft = {
      id: '',
      patientId: 'P-1044',
      dentistId: 'lina',
      date: dateKey(),
      procedures,
      sessions: [],
      title: 'Test',
      status: PlanStatus.InProgress,
    };
    const planId = await store.savePlan(draft);
    await expect(
      store.savePlan({ ...draft, procedures: [{ ...procedures[0], tooth: 56 }] }),
    ).rejects.toThrow('FDI');
    const plan = store.plans().find((p) => p.id === planId)!;
    await store.saveAppointment(
      visit({ patientId: draft.patientId, planId, procedureIds: [plan.procedures[0].id!] }),
    );
    await expect(
      store.saveAppointment(
        visit({ id: 'bad', patientId: draft.patientId, planId, procedureIds: ['unknown'] }),
      ),
    ).rejects.toThrow('procedure');
    const invoiceId = await store.issueInvoice({
      id: '',
      planId,
      patientId: draft.patientId,
      items: plan.procedures,
      date: draft.date,
      discount: 0,
      insurerShare: 0,
      payments: [],
      doctorCommission: { doctorId: 'lina', percent: 25, standaloneCompleted: false },
    });
    expect(
      store
        .invoices()
        .find((i) => i.id === invoiceId)!
        .items.every((i) => i.tooth === null),
    ).toBe(true);
  });
  it('has the exact FDI order for both dentitions, with separate arch designs', () => {
    expect(toothArches(false)).toEqual([
      [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28],
      [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38],
    ]);
    expect(toothArches(true)).toEqual([
      [55, 54, 53, 52, 51, 61, 62, 63, 64, 65],
      [85, 84, 83, 82, 81, 71, 72, 73, 74, 75],
    ]);
    const all = [...toothArches(true), ...toothArches(false)].flat();
    expect(new Set(all).size).toBe(52);
    for (let n = 0; n < 100; n++) expect(isFdiTooth(n)).toBe(all.includes(n));
    expect([14, 15, 24, 34, 45].map(toothSymbol)).toEqual([
      'premolar',
      'single-premolar',
      'premolar',
      'single-premolar',
      'single-premolar',
    ]);
    expect([16, 54, 65].every((t) => toothSymbol(t) === 'molar')).toBe(true);
    expect([36, 47, 74, 85].every((t) => toothSymbol(t) === 'lower-molar')).toBe(true);
  });
  it('uses only the selected policy and never an unrelated patient or expired policy', async () => {
    const policies = policiesOn(store.data(), 'P-1042', store.today());
    expect(policies).toHaveLength(2);
    expect(policiesOn(store.data(), 'P-1042', shiftDay(store.today(), 180))).toHaveLength(1);
    const id = await store.issueInvoice({
      id: '',
      patientId: 'P-1042',
      date: store.today(),
      planId: null,
      items: [{ label: 'Cleaning', tooth: null, fee: 20000 }],
      discount: 0,
      insurerShare: 5000,
      payments: [],
      doctorCommission: { doctorId: 'omar', percent: 10, standaloneCompleted: false },
    });
    const invoice = () => store.invoices().find((i) => i.id === id)!;
    const corrections = TestBed.inject(RecordCorrections);
    await expect(corrections.insurance(invoice(), 5000, 'POL-6403')).rejects.toThrow(
      'valid policy',
    );
    await corrections.insurance(invoice(), 5000, policies[0].id);
    const claim = {
      id: '',
      invoiceId: id,
      policyId: policies[0].id,
      provider: policies[0].provider,
      member: policies[0].member,
      requested: 5000,
      approved: 0,
      status: 'Draft' as const,
    };
    await expect(store.saveClaim({ ...claim, member: policies[1].member })).rejects.toThrow(
      'policy',
    );
    await store.saveClaim(claim);
    expect(store.data().claims[0].provider).toBe('Cedar Assurance');
    await expect(corrections.insurance(invoice(), 5000, policies[1].id)).rejects.toThrow('policy');
  });
});
