import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { ClinicStore } from './core/clinic-store';
import { AppearanceService } from './core/appearance';
import { WorkspaceSearch } from './ui/workspace-search';

describe('workspace navigation', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({ imports: [App], providers: [provideRouter([])] });
  });
  it('shows the administrator’s approved navigation and switches to the receptionist workspace', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const nav = fixture.nativeElement.querySelector('.sidebar nav') as HTMLElement;
    expect(nav.textContent).toContain('Inventory');
    TestBed.inject(ClinicStore).switchProfile('dina');
    await fixture.whenStable();
    expect(nav.textContent).toContain('Appointments');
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
