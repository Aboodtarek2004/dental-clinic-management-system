import { Component, inject, input, OnInit, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { Patient, HistoryDraft } from '../../core/models';
import { MedicalHistory } from './medical-history';
import { AllergyList } from './allergy-list';
import { Dialog } from '../../ui/dialog';
import { Feedback } from '../../ui/feedback';
@Component({
  selector: 'patient-editor',
  imports: [ReactiveFormsModule, Dialog, AllergyList, MedicalHistory],
  templateUrl: './patient-editor.html',
})
export class PatientEditor implements OnInit {
  readonly i18n = inject(LanguageService);
  private saving = false;
  readonly store = inject(ClinicStore);
  private readonly feedback = inject(Feedback);
  readonly patient = input<Patient>();
  readonly dismissed = output<void>();
  readonly saved = output<string>();
  readonly error = signal('');
  readonly allergies = signal<Patient['allergies']>([]);
  readonly historyDrafts = signal<HistoryDraft[]>([]);
  readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(100)]],
    phone: ['', Validators.required],
    email: ['', Validators.email],
    birthDate: [''],
  });
  ngOnInit(): void {
    this.form.patchValue(this.patient() ?? {});
  }
  async save(): Promise<void> {
    const v = this.form.getRawValue();
    if (
      this.form.invalid ||
      !v.name.trim() ||
      !v.phone.trim() ||
      v.birthDate > this.store.today()
    ) {
      this.error.set('Enter the patient name, phone and valid contact details.');
      return;
    }
    if (this.saving) return;
    this.saving = true;
    try {
      const id = await this.store.savePatient(
        {
          ...v,
          medications: this.patient()?.medications ?? '',
          history: this.patient()?.history ?? '',
          allergies: this.patient()?.allergies ?? this.allergies(),
          name: v.name.trim(),
          id: this.patient()?.id ?? '',
          registered: this.patient()?.registered ?? this.store.today(),
        },
        this.historyDrafts(),
      );
      this.feedback.show(this.patient() ? 'Patient updated.' : 'Patient registered.');
      this.saved.emit(id);
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving = false;
    }
  }
}
