import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { patientMatcher } from '../../core/i18n/search';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore } from '../../core/clinic-store';
import { initials } from '../../core/date';
import { Icon } from '../../ui/icon';
import { PatientEditor } from './patient-editor';
import { DeletedRecords } from '../../ui/deleted-records';
@Component({
  selector: 'app-patients',
  imports: [FormsModule, RouterLink, Icon, PatientEditor, DeletedRecords],
  templateUrl: './patients.html',
})
export class Patients {
  readonly i18n = inject(LanguageService);
  readonly store = inject(ClinicStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly query = signal('');
  readonly dentist = signal('');
  readonly current = signal(1);
  readonly adding = signal(this.store.intake() && this.route.snapshot.queryParamMap.has('new'));
  readonly initials = initials;
  readonly size = 12;
  readonly filtered = computed(() => {
    const matches = patientMatcher(this.query());
    return this.store
      .patients()
      .filter((p) => (!this.dentist() || p.dentistId === this.dentist()) && matches(p));
  });
  readonly pages = computed(() => Math.max(1, Math.ceil(this.filtered().length / this.size)));
  readonly page = computed(() => Math.min(this.current(), this.pages()));
  readonly visible = computed(() =>
    this.filtered().slice((this.page() - 1) * this.size, this.page() * this.size),
  );
  search(value: string): void {
    this.query.set(value);
    this.current.set(1);
  }
  saved(id: string): void {
    this.adding.set(false);
    void this.router.navigate(['/patients', id]);
  }
  closeEditor(): void {
    this.adding.set(false);
    if (this.route.snapshot.queryParamMap.has('new')) {
      void this.router.navigate(['/patients'], { replaceUrl: true });
    }
  }
}
