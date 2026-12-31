import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { ClinicStore } from './core/clinic-store';
import { AppearanceService, palettes } from './core/appearance';
import { AppearancePicker } from './ui/appearance-picker';
import { Dialog } from './ui/dialog';
import { LanguageService } from './core/i18n/language';
import { WorkspaceSearch } from './ui/workspace-search';

describe('workspace navigation', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({ imports: [App], providers: [provideRouter([])] });
  });
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('updates both finance menus for the clinic, independently of the employee profile', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(ClinicStore);
    fixture.componentInstance.financeExpanded.set(true);
    await fixture.whenStable();
    const count = () => fixture.nativeElement.querySelectorAll('nav .finance-links a').length;
    expect(count()).toBe(12);
    await store.setDoctorCommissions(false);
    await fixture.whenStable();
    expect(count()).toBe(8);
    expect(
      fixture.nativeElement.querySelector(
        'a[href="/finance/compensation"],a[href="/finance/doctor-payments"]',
      ),
    ).toBeNull();
    store.switchProfile('rana');
    expect(store.commissions()).toBe(false);
    await expect(store.setDoctorCommissions(true)).rejects.toThrow('unavailable');
    store.switchProfile('salma');
    await store.setDoctorCommissions(true);
    await fixture.whenStable();
    expect(count()).toBe(12);
  });

  it('uses the same two-tone symbols for the sidebar and mobile menu', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const sections = ['.sidebar', '.nav-drawer'].map((rail) => {
      const icons = root.querySelectorAll(rail + ' nav ui-icon[data-art="duotone"]');
      const sources = Array.from(icons, (icon) => icon.querySelector('use')?.getAttribute('href'));
      expect(sources).toHaveLength(13);
      expect(new Set(sources).size).toBe(13);
      expect(sources).toContain('clinic-marks.svg#star');
      expect(sources.every((src) => src?.startsWith('clinic-marks.svg#'))).toBe(true);
      expect(root.querySelector(rail + ' nav .branch-arrow')?.hasAttribute('data-art')).toBe(false);
      return sources;
    });
    expect(sections[1]).toEqual(sections[0]);
  });

  it('opens reviews directly and highlights only reviews, including patient-filtered links', async () => {
    const router = TestBed.inject(Router);
    router.resetConfig(routes);
    const fixture = TestBed.createComponent(App);
    const root = fixture.nativeElement as HTMLElement;
    const language = TestBed.inject(LanguageService);
    await fixture.whenStable();
    const reviews = root.querySelectorAll<HTMLAnchorElement>('nav a[href="/reports/reviews"]');
    expect(reviews).toHaveLength(2);
    for (const link of reviews) {
      expect(link.textContent).toContain('Patient reviews');
      expect(link.previousElementSibling?.getAttribute('href')).toBe('/plans');
      expect(link.querySelector('ui-icon')?.getAttribute('data-mark')).toBe('star');
    }
    reviews[0].click();
    await fixture.whenStable();
    expect(router.url).toBe('/reports/reviews');
    expect(root.querySelector('review-dashboard')).toBeTruthy();
    expect(root.querySelector('.page-title')?.textContent).toBe('Patient reviews');
    await language.setLanguage('ar');
    await router.navigateByUrl('/reports/reviews?patient=P-1042');
    await fixture.whenStable();
    expect(root.querySelector('.page-title')?.textContent).toBe('تقييمات المرضى');
    expect(root.querySelector('review-dashboard a[href^="/patients/P-1042"]')).toBeTruthy();
    expect(root.querySelector('review-dashboard input[name=patient]')).toBeNull();
    expect(root.querySelectorAll('nav a.active')).toHaveLength(2);
    for (const link of reviews) {
      expect(link.textContent).toContain('تقييمات المرضى');
      expect(link.getAttribute('aria-current')).toBe('page');
    }
    reviews[1].click();
    await fixture.whenStable();
    expect(router.url).toBe('/reports/reviews');
    expect(root.querySelector('review-dashboard input[name=patient]')).toBeTruthy();
    await language.setLanguage('en');
    await router.navigateByUrl('/reports');
    await fixture.whenStable();
    expect(root.querySelector('.sidebar nav a.active')?.getAttribute('href')).toBe('/reports');
    expect(root.querySelector('nav a.active[href="/reports/reviews"]')).toBeNull();
  });

  it('keeps both review shortcuts exclusive to clinic administrators', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(ClinicStore);
    const root = fixture.nativeElement as HTMLElement;
    for (const profile of ['lina', 'dina', 'rana']) {
      store.switchProfile(profile);
      await fixture.whenStable();
      expect(root.querySelector('nav a[href="/reports/reviews"]')).toBeNull();
    }
    expect(root.querySelector('.sidebar nav a[href="/reports"]')).toBeTruthy();
  });

  it('switches icons across the app while keeping both picker previews and other profiles independent', async () => {
    TestBed.overrideComponent(Dialog, { set: { template: '<ng-content/>', imports: [] } });
    const fixture = TestBed.createComponent(App);
    const app = fixture.nativeElement as HTMLElement;
    const appearance = TestBed.inject(AppearanceService);
    const clinic = TestBed.inject(ClinicStore);
    const checkStyle = (style: string) => {
      expect(document.documentElement.dataset['icons']).toBe(style);
      for (const area of ['.sidebar nav', '.nav-drawer nav', '.topbar', '.preferences']) {
        const icons = app.querySelectorAll(area + ' ui-icon');
        expect(icons.length).toBeGreaterThan(0);
        for (const icon of icons) {
          expect(icon.closest('[data-icons]')).toBe(document.documentElement);
          expect(icon.getAttribute('data-mark')).toBe(
            icon.querySelector('use')!.getAttribute('href')!.split('#')[1],
          );
        }
      }
    };
    await fixture.whenStable();
    checkStyle('colorful');
    app.querySelector<HTMLButtonElement>('.sidebar .appearance-trigger')!.click();
    await fixture.whenStable();
    const select = (id: string) =>
      app.querySelector<HTMLInputElement>('input[name="icons"][value="' + id + '"]')!;
    expect(select('colorful').checked).toBe(true);
    select('theme').click();
    await fixture.whenStable();
    checkStyle('theme');
    const previews = [...app.querySelectorAll('.icon-sample')];
    expect(previews.map((el) => el.getAttribute('data-icons'))).toEqual(['colorful', 'theme']);
    expect(app.querySelector('.display-bar ui-icon')!.closest('[data-icons]')).toBe(
      document.documentElement,
    );
    expect(appearance.current()).toBe('blue');
    appearance.choose('ice');
    appearance.selectMode('midnight');
    appearance.toggleGlass();
    await fixture.whenStable();
    checkStyle('theme');
    clinic.switchProfile('dina');
    await fixture.whenStable();
    checkStyle('colorful');
    clinic.switchProfile('salma');
    await fixture.whenStable();
    checkStyle('theme');
    expect(select('theme').checked).toBe(true);
    select('colorful').click();
    await fixture.whenStable();
    checkStyle('colorful');
    expect(appearance.settings()).toMatchObject({ theme: 'ice', dark: true, glass: true });
  });

  it('previews examples without navigating into matching original records and respects the staff role', async () => {
    TestBed.overrideComponent(Dialog, { set: { template: '<ng-content/>', imports: [] } });
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const picker = fixture.nativeElement.querySelector('ui-demo-picker') as HTMLElement;
    picker.querySelector<HTMLButtonElement>('.picker')!.click();
    await fixture.whenStable();
    expect(picker.querySelectorAll('.samples a')).toHaveLength(6);
    expect(picker.textContent).toContain('Patient reviews');
    expect(picker.querySelector('.samples a[href]')).toBeNull();
    expect(picker.textContent).toContain('INV-0248');
    expect(picker.textContent).toContain('PL-0106');
    TestBed.inject(ClinicStore).switchProfile('dina');
    await fixture.whenStable();
    expect(picker.textContent).not.toContain('INV-0248');
    expect(picker.textContent).not.toContain('Patient reviews');
    expect(picker.textContent).toContain('PL-0106');
    expect(picker.textContent).not.toContain('P-1042');
    expect(picker.textContent).toContain('Past and upcoming visits');
    expect(localStorage.getItem('dental-clinic-os.v2.workspace')).toBeNull();
  });

  it('shows the administrator’s approved navigation and switches to the receptionist workspace', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const nav = fixture.nativeElement.querySelector('.sidebar nav') as HTMLElement;
    expect(nav.textContent).toContain('Inventory');
    TestBed.inject(ClinicStore).switchProfile('dina');
    await fixture.whenStable();
    expect(nav.textContent).toContain('Appointments');
    expect(nav.textContent).toContain('Treatment plans');
    expect(nav.textContent).not.toContain('Reports');
    expect(nav.textContent).not.toContain('Billing');
    expect(nav.textContent).not.toContain('Inventory');
  });

  it('remembers each staff member’s appearance when switching profiles and reopening the app', () => {
    const appearance = TestBed.inject(AppearanceService);
    const store = TestBed.inject(ClinicStore);
    expect(appearance.current()).toBe('blue');
    appearance.choose('ice');
    TestBed.tick();
    expect(document.documentElement.dataset['appearance']).toBe('ice');
    store.switchProfile('dina');
    expect(appearance.current()).toBe('blue');
    store.switchProfile('salma');
    expect(appearance.current()).toBe('ice');
    TestBed.resetTestingModule();
    const reopened = TestBed.inject(AppearanceService);
    expect(reopened.current()).toBe('ice');
    reopened.choose('blue');
    TestBed.tick();
    expect(document.documentElement.dataset['appearance']).toBe('blue');
  });

  it('applies the Arabic picker immediately, preserves earlier choices and resets one profile only', async () => {
    localStorage.setItem('dental-clinic.appearance.salma', 'ice');
    TestBed.overrideComponent(Dialog, { set: { template: '<ng-content/>', imports: [] } });
    const fixture = TestBed.createComponent(AppearancePicker);
    const store = TestBed.inject(ClinicStore);
    const i18n = TestBed.inject(LanguageService);
    await i18n.setLanguage('ar');
    const root = fixture.nativeElement as HTMLElement;
    const settings = document.documentElement.dataset;
    const pick = (group: string, id: string) => {
      root
        .querySelector<HTMLInputElement>('input[name="' + group + '"][value="' + id + '"]')!
        .click();
      fixture.detectChanges();
      TestBed.tick();
    };
    try {
      await fixture.whenStable();
      expect(root.textContent).toContain('نقشة القائمة الجانبية');
      expect(root.textContent).toContain('أيقونات البرنامج');
      expect(root.textContent).toContain('ملوّنة');
      expect(root.textContent).toContain('بلون الثيم');
      expect(
        root.querySelector<HTMLInputElement>('input[name="icons"][value="colorful"]')!.checked,
      ).toBe(true);
      expect(settings['appearance']).toBe('ice');
      expect(settings['sidebar']).toBe('light');
      for (const option of palettes) {
        pick('appearance', option.id);
        expect(document.documentElement.style.getPropertyValue('--theme-accent')).toBe(
          option.accent,
        );
        const live = option.chart.map((_, n) =>
          document.documentElement.style.getPropertyValue('--chart-' + (n + 1)),
        );
        expect(live).toEqual(option.chart);
        expect(new Set(live).size).toBe(6);
        expect(settings['sidebar']).toBe(option.sidebar);
      }
      pick('sidebar', 'gradient');
      pick('pattern', 'grid');
      pick('density', 'compact');
      pick('appearance', 'rose');
      expect(settings).toMatchObject({
        appearance: 'rose',
        sidebar: 'gradient',
        pattern: 'grid',
        density: 'compact',
      });
      store.switchProfile('dina');
      TestBed.tick();
      expect(settings).toMatchObject({ appearance: 'blue', pattern: 'plain', density: 'regular' });
      pick('appearance', 'forest');
      store.switchProfile('salma');
      TestBed.tick();
      expect(settings['pattern']).toBe('grid');
      root.querySelector<HTMLButtonElement>('.row-link')!.click();
      TestBed.tick();
      expect(settings).toMatchObject({
        appearance: 'blue',
        sidebar: 'gradient',
        pattern: 'plain',
        density: 'regular',
      });
      store.switchProfile('dina');
      TestBed.tick();
      expect(settings['appearance']).toBe('forest');
    } finally {
      await i18n.setLanguage('en');
    }
  });
  it('keeps the glass switch independent of both night modes and every chart palette', () => {
    TestBed.overrideComponent(Dialog, { set: { template: '<ng-content/>', imports: [] } });
    const fixture = TestBed.createComponent(AppearancePicker);
    const ui = fixture.nativeElement as HTMLElement;
    const root = document.documentElement;
    const click = (selector: string) => {
      ui.querySelector<HTMLElement>(selector)!.click();
      fixture.detectChanges();
      TestBed.tick();
    };
    fixture.detectChanges();
    click('[role="switch"]');
    expect(root.dataset).toMatchObject({ mode: 'light', glass: 'true' });
    for (const mode of ['dark', 'midnight']) {
      click('[data-choice="' + mode + '"]');
      for (const p of palettes) {
        click('input[name="appearance"][value="' + p.id + '"]');
        expect(root.dataset).toMatchObject({ mode, glass: 'true', appearance: p.id });
        const nightColors = p.chart.map((_, k) =>
          root.style.getPropertyValue('--night-' + (k + 1)),
        );
        expect(nightColors).toEqual(p.nightChart);
        expect(new Set(nightColors).size).toBe(6);
      }
    }
    click('[role="switch"]');
    expect(root.dataset).toMatchObject({ mode: 'midnight', glass: 'false' });
    click('.row-link');
    expect(root.dataset).toMatchObject({ mode: 'light', glass: 'false', appearance: 'blue' });
  });

  it('restores the last night mode from the header and remembers glass for the active profile', async () => {
    const fixture = TestBed.createComponent(App);
    const appearance = TestBed.inject(AppearanceService);
    appearance.selectMode('midnight');
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const material = root.querySelector<HTMLButtonElement>('ui-workspace-header [role="switch"]')!;
    const scheme = root.querySelector<HTMLButtonElement>('.scheme')!;
    material.click();
    scheme.click();
    await fixture.whenStable();
    expect(material.getAttribute('aria-checked')).toBe('true');
    expect(root.querySelector('ui-glass-backdrop')).toBeTruthy();
    expect(appearance.mode()).toBe('light');
    scheme.click();
    await fixture.whenStable();
    expect(appearance.mode()).toBe('midnight');
    const store = TestBed.inject(ClinicStore);
    store.switchProfile('dina');
    await fixture.whenStable();
    expect(material.getAttribute('aria-checked')).toBe('false');
    expect(root.querySelector('ui-glass-backdrop')).toBeNull();
    expect(appearance.mode()).toBe('light');
    store.switchProfile('salma');
    TestBed.resetTestingModule();
    const reopened = TestBed.inject(AppearanceService);
    expect(reopened.settings()).toMatchObject({ night: 'midnight', dark: true, glass: true });
  });

  it('persists the combined appearance on reload and ignores invalid saved choices', () => {
    const appearance = TestBed.inject(AppearanceService);
    appearance.update({
      theme: 'sand',
      pattern: 'dots',
      density: 'compact',
      sidebar: 'solid',
      icons: 'theme',
    });
    TestBed.resetTestingModule();
    const saved = TestBed.inject(AppearanceService);
    expect(saved.settings()).toEqual({
      theme: 'sand',
      icons: 'theme',
      dark: false,
      night: 'dark',
      glass: false,
      pattern: 'dots',
      density: 'compact',
      sidebar: 'solid',
    });
    localStorage.setItem(
      'dental-clinic.appearance.dina',
      '{"theme":"invalid","icons":"invalid","pattern":"xyz","sidebar":"unknown","night":"unknown","glass":"true","dark":1}',
    );
    TestBed.inject(ClinicStore).switchProfile('dina');
    expect(saved.current()).toBe('blue');
    expect(saved.settings().icons).toBe('colorful');
    expect(saved.settings()).toMatchObject({ night: 'dark', dark: false, glass: false });
    expect(saved.settings().pattern).toBe('plain');
    expect(saved.sidebar()).toBe('gradient');
  });
  it('limits clinic search to records available to the active staff member', () => {
    const search = TestBed.runInInjectionContext(() => new WorkspaceSearch());
    const store = TestBed.inject(ClinicStore);
    search.query.set('Maya Haddad');
    expect(search.groups().map((group) => group.label)).toEqual([
      'Patients',
      'Appointments',
      'Invoices',
    ]);
    store.switchProfile('rana');
    expect(search.groups().map((group) => group.label)).toEqual(['Invoices']);
    store.switchProfile('dina');
    expect(search.groups().map((group) => group.label)).toEqual(['Patients', 'Appointments']);
  });
});
