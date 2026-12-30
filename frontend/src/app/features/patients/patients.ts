import { RecordTools, Initials } from '../../ui/record-tools';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { patientMatcher } from '../../core/i18n/search';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore } from '../../core/clinic-store';
import { Icon } from '../../ui/icon';
import { PatientEditor } from './patient-editor';
import { DeletedRecords } from '../../ui/deleted-records';
@Component({
  selector: 'app-patients',
  imports: [RecordTools, Initials, RouterLink, Icon, PatientEditor, DeletedRecords],
  templateUrl: './patients.html',
})
export class Patients {
  readonly i18n = inject(LanguageService);
  readonly store = inject(ClinicStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly query = signal('');
  readonly policyCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const p of this.store.data().policies) {
      if (p.start <= this.store.today() && p.end >= this.store.today())
        counts.set(p.patientId, (counts.get(p.patientId) ?? 0) + 1);
    }
    return counts;
  });
  readonly current = signal(1);
  readonly adding = signal(this.store.intake() && this.route.snapshot.queryParamMap.has('new'));
  readonly size = 12;
  readonly filtered = computed(() => {
    const matches = patientMatcher(this.query());
    return this.store.patients().filter(matches);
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
  changePage(value: number, panel: HTMLElement): void {
    this.current.set(value);
    panel.focus({ preventScroll: true });
    panel.scrollIntoView?.({ block: 'start' });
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
