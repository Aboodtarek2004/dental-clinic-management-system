import { Component, inject, input, OnInit, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClinicFiles, PendingLabFile } from '../../core/attachments';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { newId } from '../../core/date';
import { toFils } from '../../core/finance';
import { LanguageService } from '../../core/i18n/language';
import {
  LabOrder,
  LabStatus,
  LabStep,
  labCorrectionTargets,
  labStatusVersion,
  labPaid,
  nextLabStatuses,
  labActionLabels,
} from '../../core/laboratory';
import { LaboratoryStore } from '../../core/laboratory-store';
import { Dialog } from '../../ui/dialog';
import { Badge } from '../../ui/badge';
import { Feedback } from '../../ui/feedback';
import { LabFiles } from './lab-files';

export const labActions = {
  status: 'Update order status',
  correct: 'Correct order status',
  due: 'Reschedule delivery',
  payment: 'Record laboratory payment',
  cost: 'Edit laboratory cost',
  note: 'Add note or files',
} as const;
export type LabAction = keyof typeof labActions;
@Component({
  selector: 'lab-order-action',
  imports: [FormsModule, Dialog, Badge, LabFiles],
  templateUrl: './order-action.html',
})
export class LabOrderAction implements OnInit {
  readonly store = inject(ClinicStore);
  private readonly fileStorage = inject(ClinicFiles);
  readonly i18n = inject(LanguageService);
  private readonly labs = inject(LaboratoryStore);
  private readonly feedback = inject(Feedback);
  readonly order = input.required<LabOrder>();
  readonly action = input.required<LabAction>();
  readonly dismissed = output<void>();
  readonly labels = labActions;
  readonly steps = labActionLabels;
  readonly pending = signal<PendingLabFile[]>([]);
  readonly busy = signal(false);
  readonly error = signal('');
  private readonly requestId = newId();
  initial!: LabOrder;
  statuses: LabStatus[] = [];
  status: LabStatus | '' = '';
  targets: LabStep[] = [];
  restoreTo?: LabStep;
  note = '';
  amount: number | null = null;
  date = '';
  method = 'Bank transfer';
  balance = 0;
  ngOnInit(): void {
    this.initial = this.order();
    if (this.action() === 'correct') {
      this.targets = labCorrectionTargets(this.initial, this.store.role());
      this.restoreTo = this.targets[0];
    }
    this.statuses = nextLabStatuses(this.initial.status, this.store.role());
    this.status = this.statuses[0] ?? '';
    this.balance = (this.initial.cost - labPaid(this.initial)) / 1000;
    this.date = this.action() === 'due' ? this.initial.dueDate : this.store.today();
    this.amount = this.action() === 'cost' ? this.initial.cost / 1000 : this.balance;
  }
  async save(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const order = this.initial;
      switch (this.action()) {
        case 'status':
          if (!this.status) throw new Error('This status change is no longer available.');
          await this.labs.changeStatus(
            order.id,
            order.status,
            this.status,
            this.note,
            this.date,
            labStatusVersion(order),
          );
          break;
        case 'correct':
          if (!this.restoreTo) throw new Error('This status change is no longer available.');
          await this.labs.correctStatus(order, this.restoreTo.id, this.note);
          break;
        case 'due':
          await this.labs.reschedule(order.id, order.dueDate, this.date);
          break;
        case 'cost':
          await this.labs.changeCost(order.id, order.cost, toFils(this.amount ?? NaN));
          break;
        case 'payment':
          await this.labs.recordPayment(order.id, {
            id: this.requestId,
            amount: toFils(this.amount ?? NaN),
            date: this.date,
            method: this.method,
          });
          break;
        case 'note':
          await this.fileStorage.withLabFiles(this.pending(), (files) =>
            this.labs.addNote(order.id, this.note, files),
          );
          break;
      }
      this.feedback.show(
        this.action() === 'correct' ? 'Laboratory status corrected.' : 'Laboratory order updated.',
      );
      this.dismissed.emit();
    } catch (reason) {
      this.error.set(errorText(reason));
    } finally {
      this.busy.set(false);
    }
  }
}
