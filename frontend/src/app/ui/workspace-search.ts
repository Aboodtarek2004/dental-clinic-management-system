import { appointmentLabel } from '../core/visit-timing';
import { visitNames } from '../core/contracts';
import { QueryStatus } from './query-status';
import { Component, computed, inject, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ClinicStore } from '../core/clinic-store';
import { LanguageService } from '../core/i18n/language';
import { patientMatcher, searchText } from '../core/i18n/search';
import { searchQuery, type SearchGroup } from '../features/search/search.api';
type SearchResult = SearchGroup['records'][number];
import { Dialog } from './dialog';
import { Icon } from './icon';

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
  imports: [QueryStatus, Dialog, Icon, RouterLink],
  templateUrl: './workspace-search.html',
  styleUrl: './workspace-search.css',
})
export class WorkspaceSearch {
  readonly i18n = inject(LanguageService);
  readonly store = inject(ClinicStore);
  readonly dismissed = output<void>();
  readonly query = signal('');
  readonly term = computed(() => searchText(this.query()));
  readonly remote = searchQuery(this.term, this.i18n.language);
  // The search endpoint supplies an already assembled appointment description.
  // Isolate each clock so AM/PM stays after the digits inside Arabic text.
  private appointmentDetail(text: string): string {
    return text.replace(
      /\b(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?![\d:])(?:\s?[AP]M\b)?/gi,
      (value) => {
        const time = this.i18n.time(value);
        return this.i18n.language() === 'ar' ? '\u2066' + time + '\u2069' : time;
      },
    );
  }
  readonly groups = computed(() => {
    if (this.remote) {
      if (!this.remote.hasValue()) return [];
      return this.remote.value().map((group) =>
        group.label !== 'Appointments'
          ? group
          : {
              ...group,
              records: group.records.map((record) => ({
                ...record,
                detail: this.appointmentDetail(record.detail),
              })),
            },
      );
    }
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
                this.i18n.time(v.start),
                visitNames[v.type],
                this.store.roomName(v.roomId),
                this.store.staffName(v.dentistId),
                v.planId,
                this.i18n.label(visitNames[v.type]),
                this.i18n.label(appointmentLabel(v)),
              ].join(' '),
            ),
          (v) => ({
            title: this.store.patientName(v.patientId),
            detail: [
              this.i18n.date(v.date),
              this.appointmentDetail(v.start),
              this.i18n.label(visitNames[v.type]),
              this.store.roomName(v.roomId),
            ].join(' · '),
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
