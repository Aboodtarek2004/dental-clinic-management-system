import {
  Component,
  computed,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import {
  PRIMARY_OUTLET,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { AppearanceService } from './core/appearance';
import { LanguageService } from './core/i18n/language';
import { ClinicStore } from './core/clinic-store';
import { initials } from './core/date';
import { activePage, financeNavigation, homeFor, navigation } from './core/navigation';
import { GlassBackdrop } from './ui/glass-backdrop';
import { AppearancePicker } from './ui/appearance-picker';
import { Dialog } from './ui/dialog';
import { Icon } from './ui/icon';
import { LanguageSwitch } from './ui/language-switch';
import { PatientPicker } from './ui/patient-picker';
import { WorkspaceHeader } from './ui/workspace-header';
import { Feedback } from './ui/feedback';

@Component({
  selector: 'app-root',
  imports: [
    NgTemplateOutlet,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    Dialog,
    Icon,
    LanguageSwitch,
    WorkspaceHeader,
    AppearancePicker,
    GlassBackdrop,
    PatientPicker,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  readonly i18n = inject(LanguageService);
  readonly store = inject(ClinicStore);
  readonly appearance = inject(AppearanceService);
  readonly feedback = inject(Feedback);
  private readonly router = inject(Router);
  readonly links = computed(() =>
    navigation.filter((item) => item.roles.includes(this.store.role())),
  );
  readonly loading = computed(() => !!this.router.currentNavigation());
  readonly financeLinks = computed(() => financeNavigation(this.store.commissions()));
  readonly activePage = activePage;
  readonly financeExpanded = linkedSignal(() => this.title() === 'Finance');
  readonly title = computed(() => {
    const segments =
      this.router.lastSuccessfulNavigation()?.finalUrl?.root.children[PRIMARY_OUTLET]?.segments ??
      [];
    const path = segments.map((segment) => segment.path).join('/');
    const links = this.links();
    return (
      links.find((item) => item.path === path) ??
      links.find((item) => item.path === segments[0]?.path) ??
      links[0]
    ).title;
  });
  readonly activeStaff = computed(() => this.store.data().staff.filter((staff) => staff.active));
  readonly dialog = signal<'appearance' | 'profiles' | 'chart' | null>(null);
  readonly initials = initials;
  readonly drawer = viewChild.required<ElementRef<HTMLDialogElement>>('drawer');
  closeDrawer(): void {
    const drawer = this.drawer().nativeElement;
    if (drawer.open) drawer.close();
  }
  openPanel(panel: 'appearance' | 'profiles' | 'chart'): void {
    this.closeDrawer();
    this.dialog.set(panel);
  }
  switchProfile(id: string): void {
    this.store.switchProfile(id);
    this.dialog.set(null);
    void this.router.navigate(['/', homeFor(this.store.role())]);
  }
  openChart(id: string): void {
    if (!this.store.clinical() || !this.store.canOpenPatient(id)) return;
    this.dialog.set(null);
    void this.router.navigate(['/patients', id], { queryParams: { section: 'chart' } });
  }
}
