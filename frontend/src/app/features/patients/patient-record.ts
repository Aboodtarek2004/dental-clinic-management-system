import { appointmentLabel } from '../../core/visit-timing';
import {
  visitNames,
  conditionName,
  planNames,
  surfaceNames,
  historyTypeNames,
} from '../../core/contracts';
import { MedicalHistoryType } from '../../core/models';
import {
  Component,
  computed,
  inject,
  input,
  signal,
  OnChanges,
  SimpleChanges,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LanguageService } from '../../core/i18n/language';
import { labStatusPath } from '../../core/laboratory';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { initials, timestampDate } from '../../core/date';
import { netInvoiceTotal } from '../../core/finance';
import { Badge } from '../../ui/badge';
import { Icon } from '../../ui/icon';
import { Feedback } from '../../ui/feedback';
import { Dialog } from '../../ui/dialog';
import { DentalChart } from './dental-chart';
import { PatientFiles } from './files';
import { MedicalHistory } from './medical-history';
import { AllergyList } from './allergy-list';
import { AllergyAlert } from '../../ui/allergy-alert';
import { Coverage } from '../operations/coverage';
import { VisitTime } from '../../ui/visit-time';
import { ReminderButton } from '../../ui/appointment-reminder';
import { PatientEditor } from './patient-editor';
import { LabOrderTable } from '../laboratories/lab-order-table';
import { LabFiles } from '../laboratories/lab-files';
import { DeleteRecord } from '../../ui/delete-record';
const recordSections: Record<string, string> = {
  overview: 'Overview',
  history: 'Medical history',
  allergies: 'Allergies',
  appointments: 'Appointments',
  insurance: 'Insurance',
  chart: 'Dental chart',
  plans: 'Treatment plans',
  laboratories: 'Laboratory orders',
  files: 'Files',
};
@Component({
  selector: 'app-patient-record',
  imports: [
    FormsModule,
    RouterLink,
    Badge,
    Icon,
    Dialog,
    PatientEditor,
    AllergyList,
    AllergyAlert,
    Coverage,
    VisitTime,
    ReminderButton,
    DeleteRecord,
    DentalChart,
    PatientFiles,
    MedicalHistory,
    LabOrderTable,
    LabFiles,
  ],
  templateUrl: './patient-record.html',
})
export class PatientRecord implements OnChanges {
  readonly tabIcons: Record<string, string> = {
    Overview: 'home',
    'Medical history': 'activity',
    Allergies: 'alert',
    Appointments: 'calendar',
    Insurance: 'shield',
    'Dental chart': 'tooth',
    'Treatment plans': 'plan',
    'Laboratory orders': 'laboratory',
    Files: 'paperclip',
  };
  readonly visitNames = visitNames;
  readonly planNames = planNames;
  readonly historyLabels = historyTypeNames;
  readonly appointmentLabel = appointmentLabel;
  readonly i18n = inject(LanguageService);
  private saving = false;
  readonly id = input.required<string>();
  readonly store = inject(ClinicStore);
  private readonly feedback = inject(Feedback);
  readonly patient = computed(() =>
    this.store.canOpenPatient(this.id()) ? this.store.patient(this.id()) : undefined,
  );
  readonly history = computed(() => this.store.medicalHistoryFor(this.id()));
  readonly openHistory = computed(() => this.history().filter((row) => !row.resolvedAt));
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly section = input<string>();
  readonly tab = computed(() => {
    const key = recordSections[this.section() ?? 'overview'];
    return this.tabs().includes(key) ? key : 'Overview';
  });
  readonly editing = signal(false);
  readonly addingNote = signal(false);
  readonly note = signal('');
  readonly error = signal('');
  readonly tabs = computed(() =>
    Object.values(recordSections).filter(
      (t) =>
        t === 'Overview' ||
        t === 'Appointments' ||
        (t === 'Treatment plans' && this.store.canViewPlans()) ||
        (t === 'Insurance' ? this.store.intake() : this.store.clinical()),
    ),
  );
  readonly visits = computed(() =>
    this.store
      .visits()
      .filter((a) => a.patientId === this.id())
      .sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start)),
  );
  readonly plans = computed(() => this.store.plans().filter((p) => p.patientId === this.id()));
  readonly labOrders = computed(() =>
    this.store.labOrders().filter((o) => o.patientId === this.id()),
  );
  readonly ordersWithFiles = computed(() => this.labOrders().filter((o) => o.attachments.length));
  readonly invoices = computed(() => {
    const patientId = this.id();
    return this.store
      .invoices()
      .filter((invoice) => invoice.patientId === patientId)
      .map((invoice) => ({ id: invoice.id, total: netInvoiceTotal(invoice) }));
  });
  readonly activity = computed(() => {
    const result: { id: string; at: string; title: string; note: string; hideDate?: boolean }[] =
      this.visits().map((v) => ({
        id: v.id,
        at: v.date + 'T' + v.start,
        title: this.i18n.label(visitNames[v.type]) + ' · ' + this.i18n.label(appointmentLabel(v)),
        note: [
          this.i18n.time(v.start),
          this.store.staffName(v.dentistId),
          this.store.roomName(v.roomId),
        ].join(' · '),
      }));
    if (this.store.clinical()) {
      for (const order of this.labOrders()) {
        if (order.status !== 'Fitted / completed') continue;
        const event = labStatusPath(order).at(-1);
        if (event) {
          result.push({
            id: event.id,
            at: event.at,
            title: this.i18n.label(order.workType) + ' · ' + this.i18n.label(event.action),
            note: [order.id, order.planId, order.teeth.join(', '), event.author, event.note]
              .filter(Boolean)
              .join(' · '),
          });
        }
      }
      for (const entry of this.history()) {
        if (!entry.recordedAt) continue;
        result.push({
          id: 'history-' + entry.historyId,
          at: entry.recordedAt,
          hideDate: true,
          title: [
            this.i18n.label(historyTypeNames[entry.type]),
            entry.resolvedAt ? this.i18n.t('Resolved entry') : '',
          ]
            .filter(Boolean)
            .join(' · '),
          note: entry.description,
        });
      }
      for (const n of this.store.data().notes.filter((n) => n.patientId === this.id()))
        result.push({
          id: n.id,
          at: n.at,
          hideDate: true,
          title: this.i18n.t('Clinical note'),
          note: n.text,
        });
      for (const f of this.store.data().findings.filter((f) => f.patientId === this.id()))
        result.push({
          id: f.id,
          at: f.at,
          title:
            this.i18n.t('Tooth {tooth}', { tooth: f.tooth }) +
            ' · ' +
            this.i18n.label(conditionName(f.condition)) +
            (f.surface ? ' · ' + this.i18n.label(surfaceNames[f.surface]) : ''),
          note: f.note,
        });
      for (const p of this.plans())
        result.push({
          id: p.id,
          at: p.date,
          title: this.i18n.t('Treatment plan') + ' · ' + p.title,
          note: this.i18n.label(planNames[p.status]),
        });
    }
    return result.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  });
  readonly dateOf = timestampDate;
  readonly initials = initials;
  ngOnChanges(changes: SimpleChanges) {
    if (changes['id']) {
      this.addingNote.set(false);
      this.editing.set(false);
      this.note.set('');
      this.error.set('');
    }
  }
  selectTab(title: string): void {
    const section = Object.keys(recordSections).find((key) => recordSections[key] === title);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { section: section === 'overview' ? null : section },
      queryParamsHandling: 'merge',
    });
  }
  async saveNote(): Promise<void> {
    if (!this.note().trim()) {
      this.error.set('Enter the clinical note.');
      return;
    }
    if (this.saving) return;
    this.saving = true;
    const patientId = this.id();
    try {
      await this.store.saveMedicalHistory(patientId, {
        type: MedicalHistoryType.ClinicalNote,
        description: this.note(),
      });
      if (this.id() !== patientId) return;
      this.note.set('');
      this.error.set('');
      this.addingNote.set(false);
      this.feedback.show('Clinical note added.');
    } catch (e) {
      if (this.id() === patientId) this.error.set(errorText(e));
    } finally {
      this.saving = false;
    }
  }
}
