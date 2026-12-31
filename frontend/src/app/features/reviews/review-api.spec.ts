import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SessionReview } from './session-review';
import { qrPaths } from './qr-code';
import { Dialog } from '../../ui/dialog';
import { signal } from '@angular/core';
import { API_BASE } from '../../core/api/api-client';
import { ClinicStore } from '../../core/clinic-store';
import { ReviewService, REVIEW_ORIGIN } from './review-service';
import { defaultQuestions } from './demo-questions';
import { emptyFilters } from './review-models';
import { createSampleClinic } from '../../core/sample-clinic';

describe('connected review resources', () => {
  let service: ReviewService, http: HttpTestingController;
  const sample = createSampleClinic('2026-12-30');
  const role = signal('Clinic administrator');
  beforeEach(() => {
    role.set('Clinic administrator');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE, useValue: '/api' },
        { provide: REVIEW_ORIGIN, useValue: 'https://clinic.test' },
        {
          provide: ClinicStore,
          useValue: {
            role,
            profile: () => ({ id: 'salma' }),
            plans: () => sample.plans,
            visits: () => sample.appointments,
            staffName: () => 'Dr. Test',
            patientName: () => 'Sample',
            now: () => Date.now(),
            canViewPlans: () => role() !== 'Accountant',
          },
        },
      ],
    });
    TestBed.overrideComponent(Dialog, { set: { template: '<ng-content/>', imports: [] } });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(ReviewService);
  });
  afterEach(() => http.verify());

  it('loads the API defaults and saves the ordered form without conditional headers', async () => {
    const load = service.settings();
    const initial = defaultQuestions();
    initial.questions = initial.questions.slice(0, 2);
    const req = http.expectOne('/api/review-form');
    expect(req.request.headers.has('If-Match')).toBe(false);
    req.flush({ settings: initial, defaults: initial });
    const doc = await load;
    expect(doc.defaults.questions).toHaveLength(2);
    doc.settings.questions.reverse();
    const save = service.save(doc.settings);
    const write = http.expectOne('/api/review-form');
    expect(write.request.method).toBe('PUT');
    expect(write.request.headers.has('If-Match')).toBe(false);
    expect(write.request.body.questions[0]).toMatchObject({
      displayOrder: 1,
      text: 'Quality of service and treatment',
    });
    write.flush(null, { status: 204, statusText: 'No Content' });
    await save;
  });
  it('shares one status request across a plan and sends only the session key for issuance and replacement', async () => {
    role.set('Receptionist');
    const first = service.status('PL-0102', 'PL-0102-s1');
    const second = service.status('PL-0102', 'PL-0102-s2');
    http.expectOne('/api/session-reviews/status?planId=PL-0102').flush([
      { state: 'new', sessionId: 'PL-0102-s1' },
      { state: 'reviewed', sessionId: 'PL-0102-s2' },
    ]);
    expect((await first).state).toBe('new');
    expect((await second).state).toBe('reviewed');
    for (const regenerate of [false, true]) {
      const issuance = service.issue('PL-0102', 'PL-0102-s1', regenerate);
      const req = http.expectOne(
        '/api/plan-sessions/PL-0102-s1/review-link' + (regenerate ? '/regenerate' : ''),
      );
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({});
      req.flush({
        url: 'https://untrusted.test/review#invalid_for_current_origin',
        expiresAt: '2035-01-01T00:00:00Z',
      });
      await expect(issuance).rejects.toThrow('Invalid review link');
    }
    await expect(service.settings()).rejects.toThrow();
    await expect(service.detail('r1')).rejects.toThrow();
  });
  it('presents a server link, then hides all issuance and copy controls after completion', async () => {
    const fixture = TestBed.createComponent(SessionReview);
    const plan = sample.plans.find((p) => p.id === 'PL-0102')!;
    const session = plan.sessions[0];
    fixture.componentRef.setInput('planId', plan.id);
    fixture.componentRef.setInput('session', session);
    fixture.detectChanges();
    const endpoint = '/api/session-reviews/status?planId=' + plan.id;
    const root = fixture.nativeElement as HTMLElement;
    const tick = async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
    };
    await tick();
    http.expectOne(endpoint).flush([{ sessionId: session.id, state: 'new' }]);
    await fixture.whenStable();
    root.querySelector('button')!.click();
    const issue = http.expectOne('/api/plan-sessions/' + session.id + '/review-link');
    const url = 'https://clinic.test/review#fixture_for_angular_http_tests_only';
    const expiresAt = new Date(Date.now() + 60000).toISOString();
    issue.flush({ url, expiresAt });
    await tick();
    await fixture.whenStable();
    expect(root.textContent).toContain('Copy review link');
    expect(root.textContent).not.toContain('fixture_for_angular');
    expect(root.textContent).not.toContain('Local demo');
    expect(root.querySelector('review-qr svg path')?.getAttribute('d')).toBe(
      (await qrPaths(url)).path,
    );
    fixture.componentInstance.close();
    await fixture.whenStable();
    fixture.componentInstance.show();
    await tick();
    http.expectOne(endpoint).flush([{ sessionId: session.id, state: 'pending', expiresAt }]);
    await fixture.whenStable();
    expect(root.textContent).toContain('The previous link is still active');
    expect(root.querySelector('review-qr')).toBeNull();
    expect(root.textContent).not.toContain('Copy review link');
    fixture.componentInstance.refresh();
    await tick();
    http
      .expectOne(endpoint)
      .flush([{ sessionId: session.id, state: 'reviewed', reviewId: 'review1', average: 4.25 }]);
    await fixture.whenStable();
    expect(root.textContent).toContain('4.25');
    expect(root.textContent).not.toContain('Regenerate code');
    expect(root.textContent).not.toContain('Copy review link');
    expect(root.querySelector('review-qr')).toBeNull();
    await fixture.componentInstance.generate();
  });
  it('accepts the server invitation without deriving or persisting a token', async () => {
    const issuance = service.issue('PL-0102', 'PL-0102-s1', false);
    const url = 'https://clinic.test/review#fixture_for_angular_http_tests_only';
    const result = { url, expiresAt: '2099-01-01T08:00:00Z' };
    http.expectOne('/api/plan-sessions/PL-0102-s1/review-link').flush(result);
    expect(await issuance).toEqual(result);
    expect(JSON.stringify(localStorage)).not.toContain(url);
    expect(JSON.stringify(sessionStorage)).not.toContain(url);
  });
  it('keeps the patient name out of URLs and requests a single page independent of aggregates', async () => {
    const filters = { ...emptyFilters('P-1042'), search: 'Maya' };
    const results = service.page({ ...filters, page: 3, pageSize: 10, sort: 'highest' });
    const req = http.expectOne('/api/patients/P-1042/session-reviews/search');
    expect(req.request.body).toMatchObject({ page: 3, pageSize: 10, search: 'Maya' });
    req.flush({ items: [], total: 20 });
    expect((await results).total).toBe(20);
    const stats = service.statistics(filters);
    const aggregate = http.expectOne('/api/session-reviews/statistics');
    expect(aggregate.request.body).toEqual(filters);
    aggregate.flush({ total: 20 });
    expect((await stats).total).toBe(20);
    const review = service.detail('r1');
    http.expectOne('/api/session-reviews/r1').flush({ id: 'r1' });
    expect((await review).id).toBe('r1');
  });
});
