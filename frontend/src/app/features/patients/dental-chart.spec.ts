import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { ClinicStore } from '../../core/clinic-store';
import { DentalChart } from './dental-chart';

describe('FDI dental chart', () => {
  it('opens the chart from a patient deep link and removes it when returning to the overview', async () => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withComponentInputBinding())],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/patients/P-1042?section=chart');
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement!.querySelectorAll('dental-chart .arch button')).toHaveLength(
      32,
    );
    await harness.navigateByUrl('/patients/P-1042');
    expect(harness.routeNativeElement!.querySelector('dental-chart')).toBeNull();
    expect(harness.routeNativeElement!.textContent).toContain('Patient details');
  });
  it('shows the latest entered finding even when an older demo record has a later timestamp', async () => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({ imports: [DentalChart], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(DentalChart);
    fixture.componentRef.setInput('patientId', 'P-1042');
    const store = TestBed.inject(ClinicStore);
    await store.mutate((s) => ({
      ...s,
      findings: [
        {
          id: 'new',
          patientId: 'P-1042',
          tooth: 16,
          condition: 'Crown',
          note: '',
          at: '2026-11-20T23:05:00Z',
          author: 'Test dentist',
        },
        {
          id: 'prior',
          patientId: 'P-1042',
          tooth: 16,
          condition: 'Filling',
          note: '',
          at: '2026-11-21T09:30:00',
          author: 'Test dentist',
        },
      ],
    }));
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[aria-label="Tooth 16, Crown"]')).toBeTruthy();
    expect(root.querySelectorAll('.arch button')).toHaveLength(32);
    fixture.componentInstance.dentition(true);
    await fixture.whenStable();
    expect(root.querySelectorAll('.arch button')).toHaveLength(20);
    expect(root.querySelector('[aria-label="Tooth 55, Sound"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    );
  });
});
