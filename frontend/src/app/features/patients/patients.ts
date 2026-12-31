import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ClinicStore } from '../../core/clinic-store';
import type { MessageKey } from '../../core/i18n/arabic';
import { LanguageService } from '../../core/i18n/language';
import { patientMatcher } from '../../core/i18n/search';
import { AppointmentStatus, type Appointment, type Patient } from '../../core/models';
import { DeletedRecords } from '../../ui/deleted-records';
import { Icon } from '../../ui/icon';
import { PagedTable } from '../../ui/paged-table';
import { Initials, RecordTools } from '../../ui/record-tools';
import { PatientEditor } from './patient-editor';

interface PatientGroup {
  key: 'all' | 'new' | 'today' | 'insured';
  label: MessageKey;
  icon: string;
  rows: Patient[];
}

@Component({
  selector: 'app-patients',
  imports: [RecordTools, Initials, PagedTable, RouterLink, Icon, PatientEditor, DeletedRecords],
  templateUrl: './patients.html',
  styleUrl: './patients.css',
})
export class Patients {
  readonly i18n = inject(LanguageService);
  readonly store = inject(ClinicStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly adding = signal(this.store.intake() && this.route.snapshot.queryParamMap.has('new'));
  readonly query = signal('');
  readonly group = signal<PatientGroup['key']>('all');
  readonly policyCounts = computed(() => {
    const counts = new Map<string, number>();
    if (!this.store.intake()) return counts;
    const today = this.store.today();
    for (const p of this.store.data().policies) {
      if (p.start <= today && p.end >= today)
        counts.set(p.patientId, (counts.get(p.patientId) ?? 0) + 1);
    }
    return counts;
  });
  readonly visitsToday = computed(() => {
    const today = this.store.today();
    const byPatient = new Map<string, Appointment[]>();
    for (const visit of this.store.visits()) {
      if (
        visit.date !== today ||
        visit.status === AppointmentStatus.Cancelled ||
        visit.status === AppointmentStatus.NoShow
      )
        continue;
      const visits = byPatient.get(visit.patientId);
      if (visits) visits.push(visit);
      else byPatient.set(visit.patientId, [visit]);
    }
    for (const visits of byPatient.values()) visits.sort((a, b) => a.start.localeCompare(b.start));
    return byPatient;
  });
  readonly groups = computed(() => {
    const patients = this.store.patients();
    const today = this.store.today();
    const month = today.slice(0, 7);
    const visits = this.visitsToday();
    const groups: PatientGroup[] = [
      { key: 'all', label: 'All patients', icon: 'users', rows: patients },
      {
        key: 'new',
        label: 'New this month',
        icon: 'user-plus',
        rows: patients
          .filter((p) => p.registered.startsWith(month) && p.registered <= today)
          .sort((a, b) => b.registered.localeCompare(a.registered)),
      },
      {
        key: 'today',
        label: 'Today’s patients',
        icon: 'calendar',
        rows: patients
          .filter((p) => visits.has(p.id))
          .sort((a, b) => visits.get(a.id)![0].start.localeCompare(visits.get(b.id)![0].start)),
      },
    ];
    if (this.store.intake()) {
      const insured = this.policyCounts();
      groups.push({
        key: 'insured',
        label: 'With active insurance',
        icon: 'shield',
        rows: patients.filter((p) => insured.has(p.id)),
      });
    }
    return groups;
  });
  readonly selected = computed(
    () => this.groups().find((g) => g.key === this.group()) ?? this.groups()[0],
  );
  readonly filtered = computed(() => {
    const rows = this.selected().rows;
    return this.query() ? rows.filter(patientMatcher(this.query())) : rows;
  });

  reset(): void {
    this.query.set('');
    this.group.set('all');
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
