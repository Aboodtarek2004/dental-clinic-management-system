import { Component, computed, inject, model, signal } from '@angular/core';
import { searchText } from '../core/i18n/search';
import { LanguageService } from '../core/i18n/language';
import { ClinicStore } from '../core/clinic-store';
import { Icon } from './icon';
@Component({
  selector: 'ui-patient-picker',
  imports: [Icon],
  templateUrl: './patient-picker.html',
})
export class PatientPicker {
  readonly i18n = inject(LanguageService);
  readonly store = inject(ClinicStore);
  readonly value = model('');
  readonly editing = signal(false);
  readonly query = signal('');
  readonly matches = computed(() => {
    const query = searchText(this.query());
    const matches = [];
    for (const p of this.store.patients()) {
      if (!query || searchText(p.name + ' ' + p.id).includes(query)) matches.push(p);
      if (matches.length === 6) break;
    }
    return matches;
  });
  choose(id: string): void {
    this.value.set(id);
    this.editing.set(false);
  }
}
