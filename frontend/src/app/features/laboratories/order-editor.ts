import { PlanStatus, Condition } from '../../core/models';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ClinicFiles, PendingLabFile } from '../../core/attachments';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { shiftDay } from '../../core/date';
import { isFdiTooth } from '../../core/dentition';
import { toFils } from '../../core/finance';
import { LanguageService } from '../../core/i18n/language';
import { LabOrder, LabOrderSpecs, LabWorkType, openLabOrder } from '../../core/laboratory';
import { LaboratoryStore, canReassignLab, canCorrectLabPatient } from '../../core/laboratory-store';
import { Feedback } from '../../ui/feedback';
import { Icon } from '../../ui/icon';
import { PatientPicker } from '../../ui/patient-picker';
import { ToothChart } from '../../ui/tooth-chart';
import { LabFiles } from './lab-files';

@Component({
  selector: 'app-lab-order-editor',
  imports: [FormsModule, RouterLink, Icon, PatientPicker, ToothChart, LabFiles],
  templateUrl: './order-editor.html',
  styles: '.editor{max-width:1000px}.panel-head .seg{font-size:.9rem}.teeth-label{margin-top:10px}',
})
export class LabOrderEditor {
  readonly store = inject(ClinicStore);
  private readonly fileStorage = inject(ClinicFiles);
  readonly i18n = inject(LanguageService);
  private readonly labs = inject(LaboratoryStore);
  private readonly feedback = inject(Feedback);
  private readonly router = inject(Router);
  readonly id = input<string>();
  readonly patient = input<string>();
  readonly plan = input<string>();
  readonly laboratory = input<string>();
  readonly existing = computed(() => this.store.labOrders().find((o) => o.id === this.id()));
  readonly available = computed(
    () => !this.id() || (!!this.existing() && openLabOrder(this.existing()!)),
  );
  readonly previous = signal<LabOrder | undefined>(undefined);
  readonly patientId = signal('');
  readonly planId = signal('');
  readonly labId = signal('');
  readonly work = signal<LabWorkType | ''>('');
  readonly teeth = signal<number[]>([]);
  readonly primary = signal(false);
  readonly pending = signal<PendingLabFile[]>([]);
  readonly error = signal('');
  readonly busy = signal(false);
  readonly canReassign = canReassignLab;
  readonly patientLocked = computed(
    () => !!this.previous() && !canCorrectLabPatient(this.previous()!),
  );
  readonly plans = computed(() =>
    this.store
      .plans()
      .filter(
        (p) =>
          p.patientId === this.patientId() &&
          (p.status !== PlanStatus.Cancelled || p.id === this.previous()?.planId),
      ),
  );
  readonly types = computed(() => {
    const types = this.store.laboratoryMap().get(this.labId())?.services ?? [];
    const previous = this.previous();
    return previous?.laboratoryId === this.labId() && !types.includes(previous.workType)
      ? [...types, previous.workType]
      : types;
  });
  readonly findings = computed(() => {
    const map = new Map<number, Condition>();
    for (const f of this.store.data().findings)
      if (f.patientId === this.patientId() && !map.has(f.tooth)) map.set(f.tooth, f.condition);
    return map;
  });
  quantity: number | null = 1;
  cost: number | null = 0;
  material = '';
  shade = '';
  implant = '';
  instructions = '';
  dueDate = '';
  constructor() {
    effect(() => {
      const id = this.id(),
        patient = this.patient(),
        plan = this.plan(),
        lab = this.laboratory();
      untracked(() => this.initialize(id, patient, plan, lab));
    });
  }
  private initialize(id?: string, patient?: string, plan?: string, lab?: string): void {
    const order = id ? this.existing() : undefined;
    this.previous.set(order);
    const linked = this.store
      .plans()
      .find(
        (p) =>
          p.id === plan &&
          (!patient || p.patientId === patient) &&
          p.status !== PlanStatus.Cancelled,
      );
    this.patientId.set(
      order?.patientId ??
        linked?.patientId ??
        (patient && this.store.canOpenPatient(patient) ? patient : ''),
    );
    this.choosePlan(order?.planId ?? linked?.id ?? '');
    this.chooseLab(order?.laboratoryId ?? lab ?? '');
    if (order) {
      this.work.set(order.workType);
      this.teeth.set([...order.teeth]);
    }
    this.primary.set(this.teeth().length > 0 && this.teeth().every((t) => t > 50));
    this.quantity = order?.quantity ?? 1;
    this.cost = (order?.cost ?? 0) / 1000;
    this.material = order?.material ?? '';
    this.shade = order?.shade ?? '';
    this.implant = order?.implant ?? '';
    this.instructions = order?.instructions ?? '';
    this.dueDate = order?.dueDate ?? shiftDay(this.store.today(), 7);
    this.pending.set([]);
    this.error.set('');
  }
  choosePatient(id: string): void {
    this.patientId.set(id);
    this.choosePlan('');
  }
  choosePlan(id: string): void {
    this.planId.set(id);
    const plan = this.plans().find((p) => p.id === id);
    const teeth =
      plan?.procedures
        .map((p) => p.tooth)
        .filter((t): t is number => t !== null && isFdiTooth(t)) ?? [];
    this.teeth.set([...new Set(teeth)]);
    this.primary.set(teeth.length > 0 && teeth.every((t) => t > 50));
  }
  chooseLab(id: string): void {
    this.labId.set(id);
    const types = this.types();
    if (!this.work() || !types.includes(this.work() as LabWorkType))
      this.work.set(types.length === 1 ? types[0] : '');
  }
  toggleTooth(tooth: number): void {
    this.teeth.update((current) =>
      current.includes(tooth)
        ? current.filter((t) => t !== tooth)
        : [...current, tooth].sort((a, b) => a - b),
    );
  }
  async save(): Promise<void> {
    if (this.busy() || !this.available()) return;
    const workType = this.work();
    if (!workType) {
      this.error.set('Select a laboratory that offers this service.');
      return;
    }
    const specs: LabOrderSpecs = {
      patientId: this.patientId(),
      planId: this.planId(),
      laboratoryId: this.labId(),
      workType,
      teeth: this.teeth(),
      quantity: this.quantity ?? 0,
      material: this.material.trim(),
      shade: this.shade.trim(),
      implant: this.implant.trim(),
      instructions: this.instructions.trim(),
      dueDate: this.dueDate,
    };
    this.busy.set(true);
    this.error.set('');
    try {
      const id = await this.fileStorage.withLabFiles(this.pending(), (files) =>
        this.labs.saveOrder(specs, toFils(this.cost ?? 0), files, this.previous()),
      );
      this.feedback.show('Laboratory order saved.');
      await this.router.navigate(['/laboratories/orders', id]);
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
}
