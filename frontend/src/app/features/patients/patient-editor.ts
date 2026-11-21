import { Component, inject, input, OnInit, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { Patient } from '../../core/models';
import { Dialog } from '../../ui/dialog';
import { Feedback } from '../../ui/feedback';
@Component({
  selector: 'patient-editor',
  imports: [ReactiveFormsModule, Dialog],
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
  readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(100)]],
    phone: ['', Validators.required],
    email: ['', Validators.email],
    birthDate: [''],
    dentistId: ['', Validators.required],
    allergies: [''],
    medications: [''],
    history: [''],
  });
  ngOnInit(): void {
    this.form.patchValue({ dentistId: this.store.dentists()[0]?.id ?? '', ...this.patient() });
  }
  async save(): Promise<void> {
    const v = this.form.getRawValue();
    if (
      this.form.invalid ||
      !v.name.trim() ||
      !v.phone.trim() ||
      v.birthDate > this.store.today()
    ) {
      this.error.set('Enter a name, phone, valid contact details and an assigned dentist.');
      return;
    }
    if (this.saving) return;
    this.saving = true;
    try {
      const id = await this.store.savePatient({
        ...v,
        name: v.name.trim(),
        id: this.patient()?.id ?? '',
        registered: this.patient()?.registered ?? this.store.today(),
      });
      this.feedback.show(this.patient() ? 'Patient updated.' : 'Patient registered.');
      this.saved.emit(id);
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving = false;
    }
  }
}
