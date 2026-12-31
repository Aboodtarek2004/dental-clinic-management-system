import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { routes } from '../../app.routes';
import { ClinicStore } from '../../core/clinic-store';
import { createSampleClinic } from '../../core/sample-clinic';
import { LanguageService } from '../../core/i18n/language';
import { Dialog } from '../../ui/dialog';
import { AppointmentEditor } from '../appointments/appointment-editor';
import { ReviewBuilder, restoreQuestions, removeQuestion } from './review-builder';
import { ReviewService } from './review-service';
import { SessionReview } from './session-review';
import { qrPaths } from './qr-code';
import { ReviewDashboard } from './review-dashboard';
import { defaultQuestions } from './demo-questions';
import { DemoReviews } from './demo-reviews';
import {
  emptyFilters,
  validSubmission,
  questionnaire,
  average,
  settingsIssue,
  type Questionnaire,
  type ReviewQuery,
} from './review-models';

const reply = (f: Questionnaire, rating = 4) => ({
  answers: f.questions.filter((q) => q.required).map((q) => ({ questionId: q.id, rating })),
});
describe('administrative review workflow', () => {
  let store: ClinicStore, service: ReviewService;
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withComponentInputBinding())],
    });
    // jsdom lacks showModal and close. Keep the shared dialog template and projected content.
    vi.spyOn(Dialog.prototype, 'ngAfterViewInit').mockImplementation(() => {});
    vi.spyOn(Dialog.prototype, 'ngOnDestroy').mockImplementation(() => {});
    store = TestBed.inject(ClinicStore);
    await store.mutate(() => createSampleClinic(store.today()));
    service = TestBed.inject(ReviewService);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
    localStorage.clear();
    sessionStorage.clear();
  });
  it('keeps five sample reviews isolated from the clinic and leaves a test session available', async () => {
    const sampleStore = Object.create(store) as ClinicStore;
    Object.defineProperty(sampleStore, 'sampleMode', { value: true });
    const examples = new DemoReviews(sampleStore);
    const stats = examples.statistics(emptyFilters());
    expect(stats.total).toBe(5);
    expect(stats.low).toBe(1);
    expect(stats.trend.length).toBeGreaterThan(1);
    expect(examples.states(['PL-0106-s3'], true)[0].state).toBe('new');
    expect((await service.statistics(emptyFilters())).total).toBe(0);
  });
  it('uses bilingual editable defaults, an optional cost rating and no fixed limit', async () => {
    const f = TestBed.createComponent(ReviewBuilder);
    f.detectChanges();
    await f.whenStable();
    const b = f.componentInstance;
    expect(b.active()).toBe(7);
    expect(b.visible().at(-1)?.required).toBe(false);
    b.add();
    b.add();
    expect(b.issue()).toBeTruthy();
    b.update(b.visible()[7], { text: 'New prompt', required: true });
    b.update(b.visible()[8], { textAr: 'موعد مناسب' });
    b.dragging.set(8);
    b.drop(0);
    b.remove(b.visible()[3]);
    await f.whenStable();
    expect(b.issue()).toBe('');
    expect(b.preview().questions.length).toBe(8);
    expect(f.nativeElement.textContent).toContain('Short forms');
    b.update(b.visible()[1], { active: false });
    b.patch({ limit: 2, comments: false });
    expect(b.preview().questions[0].textAr).toBe('موعد مناسب');
    expect(b.preview().questions[1].text).toBe(defaultQuestions().questions[1].text);
    await b.save();
    const doc = await service.settings();
    expect(doc.settings.comments).toBe(false);
    expect(questionnaire(doc.settings).questions).toHaveLength(2);
    expect(settingsIssue({ ...doc.settings, questions: [] })).toBeTruthy();
    await expect(service.save(doc.settings, 'stale')).rejects.toThrow();
    b.add();
    b.finished.emit(false);
    expect((await service.settings()).settings.questions).toHaveLength(8);
  });
  it('freezes a link before edits and preserves historical wording, flags and order after restore', async () => {
    const id = 'PL-0102-s2',
      plan = 'PL-0102';
    const link = await service.issue(plan, id, false);
    expect(link.url).toBeUndefined();
    const before = await service.preview(plan, id);
    const doc = await service.settings();
    expect(doc.settings.questions[0].used).toBe(true);
    const changed = removeQuestion(doc.settings, 0);
    expect(changed.questions[0].archived).toBe(true);
    changed.questions[1].text = 'Replacement';
    changed.limit = 3;
    changed.comments = false;
    await service.save(changed, doc.revision);
    expect(await service.preview(plan, id)).toEqual(before);
    const score = reply(before);
    score.answers[0].rating = 1;
    await service.simulate(plan, id, link.expiresAt, { ...score, comment: 'On time' });
    await expect(service.simulate(plan, id, link.expiresAt, score)).rejects.toThrow();
    await expect(service.issue(plan, id, true)).rejects.toThrow();
    const updated = await service.settings();
    await service.save(restoreQuestions(updated.settings, updated.defaults), updated.revision);
    const detail = await service.detail(id);
    expect(detail.average).toBe(3.5);
    expect(detail.snapshot.questions).toEqual(before.questions);
    expect(detail.snapshot.comments).toBe(true);
    expect(detail.comment).toBe('On time');
    expect(detail.answers).toHaveLength(6);
    expect((await service.settings()).settings.questions.some((q) => q.archived)).toBe(true);
  });
  it('guards the demo against expired, stale and duplicated submissions', async () => {
    const id = 'PL-0103-s1',
      plan = 'PL-0103';
    const now = vi.spyOn(Date, 'now').mockReturnValue(new Date().getTime());
    const first = await service.issue(plan, id, false);
    const response = reply(await service.preview(plan, id));
    now.mockReturnValue(Date.parse(first.expiresAt) + 100);
    expect((await service.status(plan, id)).state).toBe('expired');
    await expect(service.simulate(plan, id, first.expiresAt, response)).rejects.toThrow();
    const after = await service.issue(plan, id, true);
    await expect(service.simulate(plan, id, first.expiresAt, response)).rejects.toThrow();
    await service.simulate(plan, id, after.expiresAt, response);
    expect((await service.status(plan, id)).state).toBe('reviewed');
    await expect(service.issue(plan, 'not-a-session', false)).rejects.toThrow();
  });
  it('validates all ratings and comments without assigning zero to missing answers', () => {
    const f = questionnaire(defaultQuestions());
    const r = reply(f);
    expect(validSubmission(f, r)).toBe(true);
    expect(validSubmission(f, { answers: r.answers.slice(1) })).toBe(false);
    for (const rating of [0, -1, 6, 2.5]) expect(validSubmission(f, reply(f, rating))).toBe(false);
    expect(validSubmission(f, { answers: [...r.answers, r.answers[0]] })).toBe(false);
    expect(validSubmission(f, { ...r, comment: 'a'.repeat(501) })).toBe(false);
    expect(validSubmission({ ...f, comments: false }, { ...r, comment: 'no' })).toBe(false);
    expect(average(r.answers)).toBe(4);
    expect(average([])).toBeNull();
  });
  it('keeps the eligible denominator independent of pagination and filters by patient, provider, date, rating and notes', async () => {
    const source = new DemoReviews(store);
    for (const [n, id] of ['PL-0102-s1', 'PL-0102-s2', 'PL-0103-s1'].entries()) {
      const link = source.begin(id, false);
      source.submit(id, link.expiresAt, {
        ...reply(source.preview(id), [2, 4, 5][n]),
        comment: n === 1 ? 'yes' : undefined,
      });
    }
    const query: ReviewQuery = { ...emptyFilters(), page: 1, pageSize: 1, sort: 'highest' };
    const stats = source.statistics(query);
    expect(stats.total).toBe(3);
    expect(stats.rated).toBe(3);
    expect(stats.eligible).toBeGreaterThan(3);
    expect(stats.low).toBe(1);
    expect(stats.average).toBeCloseTo(11 / 3);
    expect(stats.questions.at(-1)?.count).toBe(0);
    expect(stats.distribution).toEqual([0, 6, 0, 6, 6]);
    expect(source.page(query).items[0].dentistId).toBe('omar');
    expect(source.page({ ...query, page: 2 }).items[0].average).toBe(4);
    expect(source.page({ ...query, sort: 'lowest' }).items[0].average).toBe(2);
    expect(source.page({ ...query, search: 'mAya' }).total).toBe(2);
    expect(source.page({ ...query, dentistId: 'omar' }).total).toBe(1);
    expect(source.page({ ...query, from: store.today() }).total).toBe(0);
    expect(source.page({ ...query, rating: 'low' }).total).toBe(1);
    expect(source.page({ ...query, notes: 'with' }).items[0].average).toBe(4);
    expect(source.statistics({ ...query, notes: 'with' }).eligible).toBeNull();
    const doc = source.settings();
    doc.settings.questions[0].text = 'Different question';
    source.save(doc.settings, doc.revision);
    const id = 'PL-0104-s1';
    source.submit(id, source.begin(id, false).expiresAt, reply(source.preview(id)));
    expect(source.statistics(query).mixedForms).toBe(true);
    expect(source.statistics(query).questions.length).toBe(8);
  });
  it('exposes a completed session inside the appointment editor for reception and ignores other visits', async () => {
    store.switchProfile('dina');
    const visit = store.visits().find((v) => v.id === 'A-PL-0102-s2')!;
    const fixture = TestBed.createComponent(AppointmentEditor);
    fixture.componentRef.setInput('date', visit.date);
    fixture.componentRef.setInput('visit', { ...visit, notes: 'Front desk reminder' });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('session-review')?.textContent).toContain(
      'Generate session review QR code',
    );
    expect(fixture.nativeElement.textContent).not.toContain('اكتملت الحشوة.');
    fixture.componentRef.setInput('visit', { ...visit, planId: undefined });
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('session-review')).toBeNull();
  });
  it('renders only a generic test QR for pending desktop trials, including after reopening in Arabic', async () => {
    const plan = store.plans().find((p) => p.id === 'PL-0102')!;
    const fixture = TestBed.createComponent(SessionReview);
    fixture.componentRef.setInput('planId', plan.id);
    fixture.componentRef.setInput('session', plan.sessions[0]);
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const code = () => root.querySelector('review-qr svg');
    expect(code()).toBeNull();
    root.querySelector('button')!.click();
    await fixture.whenStable();
    const expected = await qrPaths(
      'Dental Clinic OS · Test scan successful. Try the review form on the clinic computer.',
    );
    expect(code()?.querySelector('path')?.getAttribute('d')).toBe(expected.path);
    expect(root.textContent).not.toContain('Copy review link');
    expect(fixture.componentInstance.link()).toBe('');

    fixture.componentInstance.close();
    await fixture.whenStable();
    expect(code()).toBeNull();
    await TestBed.inject(LanguageService).setLanguage('ar');
    root.querySelector('button')!.click();
    await fixture.whenStable();
    expect(code()?.getAttribute('aria-label')).toBe('رمز QR تجريبي');
    expect(code()?.querySelector('path')?.getAttribute('d')).toBe(
      (await qrPaths('نظام عيادة الأسنان · تم المسح بنجاح. جرّب نموذج التقييم على كمبيوتر العيادة.'))
        .path,
    );
    expect(root.textContent).toContain('تجربة نموذج المريض');
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 31 * 60_000);
    store.now.set(Date.now());
    await fixture.whenStable();
    expect(code()).toBeNull();
    expect(fixture.componentInstance.current()?.state).toBe('expired');
    fixture.componentInstance.close();
    await fixture.whenStable();
    expect(root.querySelector('button')?.textContent).toContain('إعادة التجربة');
    root.querySelector('button')!.click();
    await fixture.whenStable();
    expect(code()).toBeTruthy();
    expect(fixture.componentInstance.current()?.state).toBe('pending');
  });
  it('opens a plan for reception without edit rights and lets the manager read the submitted review', async () => {
    const app = await RouterTestingHarness.create();
    const settle = async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      app.detectChanges();
      await app.fixture.whenStable();
      app.detectChanges();
    };
    const screen = () => app.routeNativeElement!;
    store.switchProfile('dina');
    await app.navigateByUrl('/plans?plan=PL-0102&new=1');
    await settle();
    expect(screen().querySelector('plan-editor')).toBeNull();
    expect(screen().textContent).not.toContain('New treatment plan');
    expect(screen().textContent).not.toContain('Complete procedure');
    expect(screen().querySelectorAll('session-review')).toHaveLength(2);
    await expect(service.settings()).rejects.toThrow();
    await expect(service.statistics(emptyFilters())).rejects.toThrow();
    const session = screen().querySelector('session-review')!;
    session.querySelector<HTMLButtonElement>('button')!.click();
    await settle();
    expect(session.textContent).toContain('Local demo');
    expect(session.querySelector('review-qr svg path')).toBeTruthy();
    const title = session.querySelector('.dialog-heading h2')!;
    expect(title.querySelector('review-brand .brand-mark [data-mark="tooth"]')).toBeTruthy();
    expect(title.textContent?.match(/Session review/g)).toHaveLength(1);
    expect(session.querySelector('dialog')?.getAttribute('aria-labelledby')).toBe(title.id);
    session.querySelector<HTMLButtonElement>('.primary')!.click();
    await settle();
    session
      .querySelectorAll('fieldset')
      .forEach((row) => row.querySelector<HTMLInputElement>('input')?.click());
    session.querySelector<HTMLButtonElement>('[type=submit]')!.click();
    await settle();
    expect(session.textContent).toContain('Reviewed');
    expect(session.querySelector('review-qr')).toBeNull();
    expect(session.textContent).not.toContain('Review details');
    await expect(service.detail('PL-0102-s2')).rejects.toThrow();
    await app.navigateByUrl('/reports/reviews');
    await settle();
    expect(TestBed.inject(Router).url).not.toContain('reports/reviews');
    store.switchProfile('salma');
    await TestBed.inject(LanguageService).setLanguage('ar');
    await app.navigateByUrl('/reports/reviews', ReviewDashboard);
    await settle();
    expect(screen().textContent).toContain('تقييمات المرضى');
    expect(screen().querySelectorAll('tbody tr')).toHaveLength(1);
    const filters = screen().querySelector('form')!;
    const rating = filters.querySelector<HTMLSelectElement>('[name=rating]')!;
    rating.value = 'high';
    rating.dispatchEvent(new Event('change'));
    filters.querySelector<HTMLButtonElement>('[type=submit]')!.click();
    await settle();
    expect(screen().querySelectorAll('tbody tr')).toHaveLength(0);
    filters.querySelector<HTMLButtonElement>('[type=button]')!.click();
    await settle();
    expect(rating.value).toBe('all');
    expect(screen().querySelectorAll('tbody tr')).toHaveLength(1);
    screen().querySelector<HTMLButtonElement>('tbody button')!.click();
    await settle();
    expect(screen().querySelector('review-detail .dialog-heading h2')?.textContent).toBe(
      'تفاصيل التقييم',
    );
    expect(screen().querySelector('review-detail')?.textContent).toContain('التعامل مع الطبيب');
    expect(screen().querySelector('review-detail input')).toBeNull();
  });
});
