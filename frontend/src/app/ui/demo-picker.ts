import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ClinicStore } from '../core/clinic-store';
import { switchDemo } from '../core/demo-mode';
import { LanguageService } from '../core/i18n/language';
import { Icon } from './icon';
import { Dialog } from './dialog';

@Component({
  selector: 'ui-demo-picker',
  imports: [Icon, Dialog, RouterLink],
  templateUrl: './demo-picker.html',
  styleUrl: './demo-picker.css',
})
export class DemoPicker {
  readonly store = inject(ClinicStore);
  readonly i = inject(LanguageService);
  readonly open = signal(false);
  readonly error = signal(false);
  readonly samples = computed(() => {
    const s = this.store,
      data = s.data();
    const preview = !s.sampleMode;
    return [
      {
        icon: 'users',
        title: 'Patient history, allergies and files',
        ref: 'P-1042',
        link: '/patients/P-1042',
        visible: s.clinical() && (preview || s.canOpenPatient('P-1042')),
      },
      {
        icon: 'card',
        title: 'Two insurers on one invoice',
        ref: 'INV-0248',
        link: '/billing/INV-0248',
        visible: s.finance() && (preview || data.invoices.some((r) => r.id === 'INV-0248')),
      },
      {
        icon: 'plan',
        title: 'An extra treatment session',
        ref: 'PL-0106',
        link: '/plans',
        params: { plan: 'PL-0106' },
        visible: s.canViewPlans() && (preview || s.plans().some((r) => r.id === 'PL-0106')),
      },
      {
        icon: 'chart',
        title: 'Patient reviews',
        ref: '',
        link: '/reports/reviews',
        visible: s.role() === 'Clinic administrator',
      },
      {
        icon: 'laboratory',
        title: 'Lab orders at different stages',
        ref: '',
        link: '/laboratories',
        visible: true,
      },
      {
        icon: 'calendar',
        title: 'Past and upcoming visits',
        ref: '',
        link: '/appointments',
        visible: s.role() !== 'Accountant',
      },
    ].filter((row) => row.visible);
  });
  change() {
    try {
      switchDemo();
    } catch {
      this.error.set(true);
    }
  }
}
