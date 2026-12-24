import { Component, inject, input, OnInit, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { subtotal } from '../../core/finance';
import { Procedure } from '../../core/models';
import { Dialog } from '../../ui/dialog';
import { PatientPicker } from '../../ui/patient-picker';
import { ProcedureEditor, blankProcedure, validRows } from '../../ui/procedure-editor';
import { Feedback } from '../../ui/feedback';
@Component({
  selector: 'plan-editor',
  imports: [ReactiveFormsModule, Dialog, PatientPicker, ProcedureEditor],
  templateUrl: './plan-editor.html',
})
export class PlanEditor implements OnInit {
  readonly i18n = inject(LanguageService);
  private saving = false;
  readonly patientId = input('');
  readonly tooth = input<number | null>(null);
  readonly dismissed = output<void>();
  readonly saved = output<string>();
  readonly store = inject(ClinicStore);
  private readonly feedback = inject(Feedback);
  readonly items = signal<Procedure[]>([]);
  readonly error = signal('');
  readonly total = subtotal;
  readonly form = inject(FormBuilder).nonNullable.group({
    patientId: ['', Validators.required],
    title: ['', Validators.required],
    dentistId: ['', Validators.required],
    expectedSessions: [
      1,
      [Validators.required, Validators.min(1), Validators.max(999), Validators.pattern(/^\d+$/)],
    ],
  });
  ngOnInit(): void {
    this.form.patchValue({
      patientId: this.patientId(),
      dentistId: this.store.role() === 'Dentist' ? this.store.profile().id : '',
    });
    this.items.set([blankProcedure(this.tooth())]);
  }
  async save(): Promise<void> {
    const value = this.form.getRawValue();
    if (this.form.controls.expectedSessions.invalid) {
      this.error.set('Enter a whole number of sessions from 1 to 999.');
      return;
    }
    if (this.form.invalid || !value.title.trim() || !validRows(this.items())) {
      this.error.set(
        'Select a patient and dentist, name the plan, and enter a procedure. Use a valid FDI number when a tooth is specified.',
      );
      return;
    }
    if (this.saving) return;
    this.saving = true;
    try {
      const id = await this.store.savePlan({
        ...value,
        title: value.title.trim(),
        id: '',
        status: 'Planned',
        date: this.store.today(),
        procedures: this.items(),
        sessions: [],
      });
      this.feedback.show('Treatment plan created.');
      this.saved.emit(id);
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving = false;
    }
  }
}
