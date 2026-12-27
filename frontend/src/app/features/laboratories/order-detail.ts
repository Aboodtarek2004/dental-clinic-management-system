import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ClinicStore } from '../../core/clinic-store';
import { pad, timestampDate } from '../../core/date';
import { LanguageService } from '../../core/i18n/language';
import {
  labDeadline,
  labCorrectionTargets,
  isLabStep,
  labStatusPath,
  labPaid,
  nextLabStatuses,
  openLabOrder,
  labStages,
  labActionLabels,
} from '../../core/laboratory';
import { Badge } from '../../ui/badge';
import { Icon } from '../../ui/icon';
import { LabFiles } from './lab-files';
import { LabAction, LabOrderAction } from './order-action';
import { DeleteRecord } from '../../ui/delete-record';
@Component({
  selector: 'app-lab-order-detail',
  imports: [RouterLink, Badge, Icon, LabFiles, LabOrderAction, DeleteRecord],
  templateUrl: './order-detail.html',
  styles:
    '.facts dd,.note-list p{overflow-wrap:anywhere}.note-list p,.instructions{white-space:pre-line}.lab-event{border-inline-start:3px solid var(--blue-soft);padding-inline-start:14px}.lab-event:first-child{border-color:var(--blue)}',
})
export class LabOrderDetail {
  readonly id = input.required<string>();
  readonly store = inject(ClinicStore);
  readonly i18n = inject(LanguageService);
  readonly order = computed(() => this.store.labOrders().find((o) => o.id === this.id()));
  readonly canCorrect = computed(() => {
    const order = this.order();
    return !!order && labCorrectionTargets(order, this.store.role()).length > 0;
  });
  readonly correctedIds = computed(() => {
    const order = this.order();
    if (!order?.history.some((event) => event.correction)) return new Set<string>();
    const current = new Set(labStatusPath(order).map((event) => event.id));
    return new Set(
      order.history
        .filter((event) => isLabStep(event) && !current.has(event.id))
        .map((event) => event.id),
    );
  });
  readonly plan = computed(() => this.store.plans().find((p) => p.id === this.order()?.planId));
  readonly emailDraft = computed(() => {
    const o = this.order();
    if (!o || !this.store.clinical()) return '';
    const email = this.store.laboratoryMap().get(o.laboratoryId)?.email.trim();
    if (!email) return '';
    const i = this.i18n;
    const subject = [i.t('Laboratory order'), o.id, i.label(o.workType)].join(' · ');
    const fields = [
      [i.t('Patient'), this.store.patientName(o.patientId) + ' · ' + o.patientId],
      [i.t('Work type'), i.label(o.workType)],
      [i.t('Teeth (FDI)'), o.teeth.join(', ')],
      [i.t('Quantity'), i.number(o.quantity)],
      [i.t('Material'), o.material],
      [i.t('Tooth shade'), o.shade],
      [i.t('Implant specifications'), o.implant],
      [i.t('Expected delivery'), i.date(o.dueDate)],
      [i.t('Special instructions'), o.instructions],
      [i.t('Attachments'), o.attachments.map((f) => f.name).join(', ')],
    ];
    const body = fields
      .filter(([, value]) => value)
      .map((field) => field.join(' · '))
      .join('\r\n');
    return (
      'mailto:' +
      encodeURIComponent(email).replace('%40', '@') +
      '?subject=' +
      encodeURIComponent(subject) +
      '&body=' +
      encodeURIComponent(body)
    );
  });
  readonly history = computed(() =>
    (this.order()?.history ?? [])
      .filter((e) => {
        if (e.action === 'Lab cost updated') return this.store.finance();
        if (e.action === 'Order note' || e.action === 'Specifications updated')
          return this.store.clinical();
        return true;
      })
      .slice()
      .reverse(),
  );
  readonly action = signal<LabAction | null>(null);
  readonly paid = labPaid;
  readonly deadline = labDeadline;
  readonly nextStatuses = nextLabStatuses;
  readonly stages = labStages;
  readonly labels = labActionLabels;
  readonly open = openLabOrder;
  readonly day = timestampDate;
  print(): void {
    window.print();
  }
  time(stamp: string): string {
    const date = new Date(stamp);
    return this.i18n.time(pad(date.getHours()) + ':' + pad(date.getMinutes()));
  }
}
