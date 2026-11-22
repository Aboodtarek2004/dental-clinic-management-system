import { Component, computed, inject, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ClinicStore } from '../core/clinic-store';
import { LanguageService } from '../core/i18n/language';
import { patientMatcher, searchText } from '../core/i18n/search';
import type { MessageKey } from '../core/i18n/arabic';
import { Dialog } from './dialog';
import { Icon } from './icon';

interface SearchResult {
  title: string;
  detail: string;
  path: string[];
  params?: Record<string, string>;
}
interface SearchGroup {
  label: MessageKey;
  icon: string;
  records: SearchResult[];
}

function matching<T>(
  rows: readonly T[],
  matchesQuery: (row: T) => boolean,
  result: (row: T) => SearchResult,
): SearchResult[] {
  const matches: SearchResult[] = [];
  for (const row of rows) {
    if (matchesQuery(row)) matches.push(result(row));
    if (matches.length === 4) break;
  }
  return matches;
}

@Component({
  selector: 'ui-workspace-search',
  imports: [Dialog, Icon, RouterLink],
  templateUrl: './workspace-search.html',
  styleUrl: './workspace-search.css',
})
export class WorkspaceSearch {
  readonly i18n = inject(LanguageService);
  readonly store = inject(ClinicStore);
  readonly dismissed = output<void>();
  readonly query = signal('');
  readonly term = computed(() => searchText(this.query()));
  readonly groups = computed(() => {
    const groups: SearchGroup[] = [];
    const q = this.term();
    if (!q) return groups;
    const contains = (fields: string) => searchText(fields).includes(q);
    if (this.store.role() !== 'Accountant') {
      groups.push({
        label: 'Patients',
        icon: 'users',
        records: matching(this.store.patients(), patientMatcher(q), (p) => ({
          title: p.name,
          detail: p.id,
          path: ['/patients', p.id],
        })),
      });
      groups.push({
        label: 'Appointments',
        icon: 'calendar',
        records: matching(
          this.store.visits(),
          (v) =>
            contains(
              [
                v.id,
                this.store.patientName(v.patientId),
                v.date,
                v.type,
                this.i18n.label(v.type),
                this.i18n.label(v.status),
              ].join(' '),
            ),
          (v) => ({
            title: this.store.patientName(v.patientId),
            detail: [this.i18n.date(v.date), this.i18n.time(v.start), this.i18n.label(v.type)].join(
              ' · ',
            ),
            path: ['/appointments'],
            params: { visit: v.id, date: v.date },
          }),
        ),
      });
    }
    if (this.store.finance()) {
      groups.push({
        label: 'Invoices',
        icon: 'file',
        records: matching(
          this.store.data().invoices,
          (i) => contains([i.id, this.store.patientName(i.patientId)].join(' ')),
          (i) => ({
            title: i.id,
            detail: this.store.patientName(i.patientId),
            path: ['/billing', i.id],
          }),
        ),
      });
    }
    groups.push({
      label: 'Laboratory orders',
      icon: 'laboratory',
      records: matching(
        this.store.labOrders(),
        (o) =>
          contains(
            [
              o.id,
              o.planId,
              this.store.patientName(o.patientId),
              this.store.laboratoryMap().get(o.laboratoryId)?.name,
              this.i18n.label(o.workType),
            ].join(' '),
          ),
        (o) => ({
          title: o.id,
          detail: [this.store.patientName(o.patientId), this.i18n.label(o.workType)].join(' · '),
          path: ['/laboratories/orders', o.id],
        }),
      ),
    });
    return groups.filter((group) => group.records.length);
  });
}
