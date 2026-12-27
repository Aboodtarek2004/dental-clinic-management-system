import { signal } from '@angular/core';
import * as contracts from './contracts';
import { DemoWorkspace } from './demo-workspace';
import type { ClinicData } from './models';
import { appointmentLabel, undoVisitStart } from './visit-timing';

describe('DentalClinicOS byte contracts', () => {
  it('matches enAppointmentStatus', () => {
    const actual = Object.fromEntries(
      Object.entries(contracts.enAppointmentStatus).filter(([, v]) => typeof v === 'number'),
    );
    expect(actual).toEqual({ Pending: 1, Confirmed: 2, Completed: 3, Cancelled: 4, NoShow: 5 });
  });
  it('matches enVisitType', () => {
    const actual = Object.fromEntries(
      Object.entries(contracts.enVisitType).filter(([, v]) => typeof v === 'number'),
    );
    expect(actual).toEqual({ Consultation: 1, FollowUp: 2, Treatment: 3 });
  });
  it('matches enMedicalHistoryType', () => {
    const numeric = Object.fromEntries(
      Object.entries(contracts.enMedicalHistoryType).filter(([, v]) => typeof v === 'number'),
    );
    expect(numeric).toEqual({ Disease: 1, Medication: 2, Surgery: 3, ClinicalNote: 4, Other: 5 });
    expect(contracts.medicalHistoryTypes).toEqual([1, 2, 3, 4, 5]);
  });
  it('matches enAllergyType', () => {
    const actual = Object.fromEntries(
      Object.entries(contracts.enAllergyType).filter(([, v]) => typeof v === 'number'),
    );
    expect(actual).toEqual({ Drug: 1, Food: 2, Material: 3, Environmental: 4, Other: 5 });
  });
  it('matches enAllergySeverity', () => {
    const actual = Object.fromEntries(
      Object.entries(contracts.enAllergySeverity).filter(([, v]) => typeof v === 'number'),
    );
    expect(actual).toEqual({ Unknown: 0, Mild: 1, Moderate: 2, Severe: 3 });
  });
  it('matches enAllergyStatus', () => {
    const actual = Object.fromEntries(
      Object.entries(contracts.enAllergyStatus).filter(([, v]) => typeof v === 'number'),
    );
    expect(actual).toEqual({ Unknown: 0, Active: 1, Inactive: 2, Resolved: 3 });
  });
  it('matches enToothProblemType', () => {
    const actual = Object.fromEntries(
      Object.entries(contracts.enToothProblemType).filter(([, v]) => typeof v === 'number'),
    );
    expect(actual).toEqual({
      Caries: 1,
      Pulpitis: 2,
      Fracture: 3,
      NonRestorableTooth: 4,
      Calculus: 5,
      Filling: 6,
      Crown: 7,
      RootCanal: 8,
      Missing: 9,
      Implant: 10,
      Bridge: 11,
      Impacted: 12,
      Unerupted: 13,
      Extracted: 14,
      Other: 15,
    });
  });
  it('matches enToothSurface', () => {
    const actual = Object.fromEntries(
      Object.entries(contracts.enToothSurface).filter(([, v]) => typeof v === 'number'),
    );
    expect(actual).toEqual({
      Mesial: 1,
      Distal: 2,
      Buccal: 3,
      Lingual: 4,
      Occlusal: 5,
      Incisal: 6,
      Facial: 7,
      Palatal: 8,
    });
  });
  it('matches TreatmentPlanStatus', () => {
    const actual = Object.fromEntries(
      Object.entries(contracts.TreatmentPlanStatus).filter(([, v]) => typeof v === 'number'),
    );
    expect(actual).toEqual({ InProgress: 1, Completed: 2, Cancelled: 3 });
  });
  it('keeps labels out of the wire values', () => {
    expect(contracts.appointmentStatuses).toEqual([1, 2, 3, 4, 5]);
    expect(contracts.visitTypes).toEqual([1, 2, 3]);
    expect(contracts.planStatuses).toEqual([1, 2, 3]);
    expect(contracts.conditions).toHaveLength(15);
    expect(contracts.toothSurfaces).toHaveLength(8);
    expect(contracts.conditionName(null)).toBe('Sound');
  });
  it('opens a version 4 workspace and upgrades only the affected records, including a running session', async () => {
    const key = 'dental-clinic-os.v2';
    const changes = {
      appointments: [
        {
          id: 'a',
          status: 'With dentist',
          type: 'Cleaning',
          actualStart: '2026-01-02T08:00:00Z',
          startedBy: 'salma',
          activeEntry: { id: 'start', previousStatus: 'Pending' },
          notes: 'old',
        },
        ...['Pending', 'Confirmed', 'Completed', 'Cancelled', 'No-Show'].map((status, i) => ({
          status,
          type: ['Consultation', 'Checkup', 'Restoration', 'Crown review', 'Orthodontics'][i],
        })),
      ],
      waiting: [{ type: 'Follow-up' }],
      findings: ['Sound', 'Decay', 'Filling', 'Crown', 'Root canal', 'Missing'].map(
        (condition) => ({ condition, note: 'unchanged' }),
      ),
      plans: ['Planned', 'In Progress', 'Completed', 'Cancelled'].map((status) => ({
        status,
        sessions: [],
        procedures: [{ status: 'Planned' }],
      })),
      labOrders: [{ status: 'In Progress' }],
    };
    localStorage.setItem(key, JSON.stringify({ version: 4, anchor: '2026-01-02', changes }));
    let data!: ClinicData;
    const workspace = new DemoWorkspace(signal(''), (current) => (data = current));
    try {
      expect(data.appointments.map((v) => v.status)).toEqual([1, 1, 2, 3, 4, 5]);
      expect(data.appointments.map((v) => v.type)).toEqual([3, 1, 1, 3, 2, 3]);
      expect(data.waiting[0].type).toBe(2);
      expect(data.appointments[0].legacyVisitType).toBe('Cleaning');
      expect(data.findings.map((f) => f.condition)).toEqual([null, 1, 6, 7, 8, 9]);
      expect(data.findings[0].note).toBe('unchanged');
      expect(data.plans.map((p) => p.status)).toEqual([1, 1, 2, 3]);
      expect(data.plans[0].procedures[0].status).toBe('Planned');
      expect(data.labOrders).toEqual(changes.labOrders);
      const visit = data.appointments[0];
      expect(appointmentLabel(visit)).toBe('With dentist');
      expect(visit.activeEntry?.previousStatus).toBe(1);
      await workspace.mutate((current) => undoVisitStart(current, visit, 'salma'));
      expect(data.appointments[0]).toMatchObject({ notes: 'old', status: 1, type: 3 });
      expect(data.appointments[0].actualStart).toBeUndefined();
      const stored = JSON.parse(localStorage.getItem(key)!);
      expect(stored.version).toBe(6);
      expect(stored.changes.findings[1].condition).toBe(1);
      expect(stored.changes.appointments[0].status).toBe(1);
      expect(stored.changes.patients).toBeUndefined();
    } finally {
      workspace.destroy();
      localStorage.removeItem(key);
    }
  });
});
