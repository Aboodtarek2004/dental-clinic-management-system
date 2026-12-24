import { TestBed } from '@angular/core/testing';
import { firstOpening } from './scheduling';
import { ClinicStore } from './clinic-store';
import { dateKey, shiftDay } from './date';
import { changeVisitClock, elapsed, timings, isPast } from './visit-timing';
import { allergyAlerts, validateAllergies } from './allergies';
import { AllergySeverity, AllergyType, AllergyStatus, Appointment } from './models';
import { toothArches, toothSymbol, isFdiTooth } from './dentition';
import { createDemo } from './seed';
import { policiesOn } from './policies';
import { RecordCorrections } from './record-corrections';
import { validRows } from '../ui/procedure-editor';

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
      type: 'Cleaning',
      date: shiftDay(store.today(), 7),
      patientId: 'P-1042',
      roomId: 'R1',
      dentistId: 'lina',
      status: 'Pending',
      start: '11:00',
      minutes: 60,
      notes: '',
      ...overrides,
    };
  }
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
    await store.savePatient({ ...person, phone: '000' });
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
    await store.saveAppointment(visit({ status: 'Cancelled' }));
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
    expect(store.running()[0].status).toBe('With dentist');
    expect(store.plans().find((p) => p.id === v.planId)?.status).toBe('In Progress');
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
    expect(ended.status).toBe('Completed');
    expect(ended.start).toBe(v.start);
    expect(ended.minutes).toBe(v.minutes);
    expect(Date.parse(ended.actualEnd!)).toBeGreaterThanOrEqual(Date.parse(ended.actualStart!));
    const sessions = reopened.plans().find((p) => p.id === v.planId)!.sessions;
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ appointmentId: v.id, note: 'Review' });
    expect(reopened.running()).toHaveLength(0);
  });
  it('keeps real sessions independent across rooms, including sessions ending after midnight', () => {
    const day = '2026-11-02';
    const at = new Date(day + 'T23:55:00');
    const s = createDemo(day);
    const a = changeVisitClock(s, 'A-2-0', 'start', 'dina', at);
    const b = changeVisitClock(a, 'A-2-1', 'start', 'salma', at);
    const next = changeVisitClock(b, 'A-2-0', 'end', 'lina', new Date('2026-11-03T00:20:30'));
    const finished = next.appointments.find((v) => v.id === 'A-2-0')!;
    expect(elapsed(finished, 0)).toBe('00:25:30');
    expect(isPast(finished, +at)).toBe(true);
    expect(timings([finished, ...next.appointments.filter((v) => v.id === 'A-2-1')])).toMatchObject(
      { count: 1, planned: 30, duration: 25.5 },
    );
    expect(() => changeVisitClock(b, 'A-2-0', 'end', 'lina', new Date(+at - 1000))).toThrow(
      'clock',
    );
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
    await expect(store.saveAppointment(visit({ id: 'y', status: 'Completed' }))).rejects.toThrow();
    await expect(
      store.saveAppointment(visit({ id: 'z', actualStart: new Date().toISOString() })),
    ).rejects.toThrow();
    const past = store.visits().find((a) => a.date < store.today() && a.status === 'Cancelled')!;
    await expect(store.saveAppointment({ ...past, date: dateKey() })).rejects.toThrow('read-only');
    await expect(store.visitClock('A-3-1', 'start')).rejects.toThrow();
    store.switchProfile('rana');
    await expect(store.visitClock(active.id, 'end')).rejects.toThrow('unavailable');
  });
  it('permits general treatments without fabricating a tooth, rejects invalid FDI numbers', async () => {
    const procedures = [
      { label: 'Cleaning', tooth: null, fee: 5000 },
      { label: 'Orthodontics', tooth: null, fee: 20000 },
    ];
    expect(validRows(procedures)).toBe(true);
    const draft = {
      id: '',
      patientId: 'P-1044',
      dentistId: 'lina',
      date: dateKey(),
      expectedSessions: 6,
      procedures,
      sessions: [],
      title: 'Test',
      status: 'Planned' as const,
    };
    const planId = await store.savePlan(draft);
    await expect(
      store.savePlan({ ...draft, procedures: [{ ...procedures[0], tooth: 56 }] }),
    ).rejects.toThrow('FDI');
    const plan = store.plans().find((p) => p.id === planId)!;
    await store.saveAppointment(
      visit({ patientId: draft.patientId, planId, procedureId: plan.procedures[0].id }),
    );
    await expect(
      store.saveAppointment(
        visit({ id: 'bad', patientId: draft.patientId, planId, procedureId: 'unknown' }),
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
