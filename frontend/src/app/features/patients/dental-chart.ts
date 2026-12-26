import { ToothSurface, Condition, conditions } from '../../core/models';
import { conditionName, surfaceNames, toothSurfaces } from '../../core/contracts';
import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { newId, timestampDate } from '../../core/date';
import { Badge } from '../../ui/badge';
import { Dialog } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { Feedback } from '../../ui/feedback';

import { ToothChart } from '../../ui/tooth-chart';
@Component({
  selector: 'dental-chart',
  imports: [FormsModule, RouterLink, Badge, Dialog, Icon, ToothChart],
  templateUrl: './dental-chart.html',
  styleUrl: './dental-chart.css',
})
export class DentalChart {
  readonly conditionName = conditionName;
  readonly surfaceNames = surfaceNames;
  readonly i18n = inject(LanguageService);
  private saving = false;
  readonly patientId = input.required<string>();
  readonly store = inject(ClinicStore);
  private readonly feedback = inject(Feedback);
  readonly primary = signal(false);
  readonly tooth = signal(16);
  readonly editing = signal(false);
  readonly condition = signal<Condition>(null);
  readonly surface = signal<ToothSurface | null>(null);
  readonly surfaces = toothSurfaces;
  readonly note = signal('');
  readonly error = signal('');
  readonly conditions = conditions;
  readonly short = (stamp: string) => this.i18n.date(timestampDate(stamp));
  readonly history = computed(() =>
    this.store.data().findings.filter((f) => f.patientId === this.patientId()),
  );
  readonly current = computed(() => {
    const map = new Map<number, Condition>();
    for (const f of this.history()) {
      if (!map.has(f.tooth)) map.set(f.tooth, f.condition);
    }
    return map;
  });
  readonly toothHistory = computed(() => this.history().filter((f) => f.tooth === this.tooth()));
  readonly title = computed(() => {
    const q = Math.floor(this.tooth() / 10);
    const side = ['Upper right', 'Upper left', 'Lower left', 'Lower right'][(q - 1) % 4];
    const names = this.primary()
      ? ['central incisor', 'lateral incisor', 'canine', 'first molar', 'second molar']
      : [
          'central incisor',
          'lateral incisor',
          'canine',
          'first premolar',
          'second premolar',
          'first molar',
          'second molar',
          'third molar',
        ];
    return this.i18n.t('{side} {name}', {
      side: this.i18n.label(side),
      name: this.i18n.label(names[(this.tooth() % 10) - 1]),
    });
  });
  dentition(primary: boolean): void {
    this.primary.set(primary);
    this.tooth.set(primary ? 55 : 16);
  }
  edit(): void {
    this.condition.set(this.current().get(this.tooth()) ?? null);
    this.surface.set(null);
    this.note.set('');
    this.error.set('');
    this.editing.set(true);
  }
  async save(): Promise<void> {
    if (this.saving) return;
    const condition = this.condition(),
      surface = this.surface();
    if (
      condition === null ||
      !conditions.includes(condition) ||
      (surface !== null && !toothSurfaces.includes(surface))
    ) {
      this.error.set('Choose a valid tooth problem and surface.');
      return;
    }
    this.saving = true;
    try {
      await this.store.mutate(
        (s) => ({
          ...s,
          findings: [
            {
              id: newId(),
              patientId: this.patientId(),
              tooth: this.tooth(),
              condition,
              surface,
              note: this.note().trim(),
              author: this.store.profile().name,
              at: new Date().toISOString(),
            },
            ...s.findings,
          ],
        }),
        (api, next) => api.patients.addFinding(next.findings[0]),
      );
      this.editing.set(false);
      this.feedback.show('Tooth finding recorded.');
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving = false;
    }
  }
}
