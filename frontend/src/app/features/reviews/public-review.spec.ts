import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE } from '../../core/api/api-client';
import { LanguageService } from '../../core/i18n/language';
import { PatientReview, REVIEW_TOKEN } from './patient-review';
import type { PublicForm } from './review-models';
import { ReviewForm } from './review-form';
import { qrPaths } from './qr-code';
import { trustedLink } from './review-service';
import { consumeInvitation } from './review-route';

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const fixtureToken = 'fixture_for_angular_http_tests_only';
const base = '/api/public/session-reviews';
const sample: PublicForm = {
  clinic: 'Example dental',
  firstName: 'Maya',
  dentist: 'Dr. D',
  sessionDate: '2026-11-11',
  comments: true,
  questions: [
    { id: 'q2', text: 'Comfort', textAr: 'الراحة', required: true },
    { id: 'q1', text: 'Price', textAr: 'التكلفة', required: false },
  ],
};
describe('isolated mobile review', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE, useValue: '/api' },
        { provide: REVIEW_TOKEN, useValue: fixtureToken },
      ],
    });
  });
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
    localStorage.removeItem('dental-clinic.language');
  });
  function open() {
    const app = TestBed.createComponent(PatientReview);
    app.detectChanges();
    const root = app.nativeElement as HTMLElement;
    const http = TestBed.inject(HttpTestingController);
    const req = http.expectOne(base + '/form');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ token: fixtureToken });
    expect(req.request.credentials).toBe('omit');
    expect(req.request.cache).toBe('no-store');
    expect(req.request.referrerPolicy).toBe('no-referrer');
    expect(root.textContent).not.toContain(fixtureToken);
    return { app, root, http, req };
  }
  it('takes only a fragment on the public route and clears the entire address before bootstrap', () => {
    let path = '';
    expect(
      consumeInvitation({ pathname: '/review', hash: '#' + fixtureToken }, (url) => (path = url)),
    ).toBe(fixtureToken);
    expect(path).toBe('/review');
    expect(consumeInvitation({ pathname: '/review/bad', hash: '#' + fixtureToken }, () => {})).toBe(
      '',
    );
    expect(consumeInvitation({ pathname: '/review', hash: '#23' }, () => {})).toBe('');
  });
  it('does not send an empty invitation or load the authenticated workspace', async () => {
    TestBed.overrideProvider(REVIEW_TOKEN, { useValue: '' });
    const app = TestBed.createComponent(PatientReview);
    await tick();
    await app.whenStable();
    expect(app.nativeElement.textContent).toContain('invalid');
    TestBed.inject(HttpTestingController).expectNone(() => true);
  });
  it('loads the frozen Arabic questionnaire with a required and optional rating and submits once', async () => {
    await TestBed.inject(LanguageService).setLanguage('ar');
    const { root, app, http, req } = open();
    expect(root.textContent).toContain('جارٍ تحميل');
    req.flush(sample);
    await tick();
    await app.whenStable();
    expect(document.documentElement.dir).toBe('rtl');
    expect(root.querySelector('nav,aside,.sidebar')).toBeNull();
    expect(root.textContent).toContain('مرتبط باسمك');
    expect(root.querySelectorAll('review-brand')).toHaveLength(1);
    expect(root.querySelector('review-brand img')?.getAttribute('src')).toBe('tooth-mark.svg');
    expect(root.querySelector('review-brand')?.textContent).toContain(sample.clinic);
    expect(root.querySelector('h1')?.textContent).toContain('Maya');
    expect(root.querySelector('legend')?.textContent).toContain('الراحة');
    const button = root.querySelector<HTMLButtonElement>('button[type=submit]')!;
    button.click();
    app.detectChanges();
    http.expectNone(base);
    expect(root.textContent).toContain('قيّم هذا السؤال');
    const radios = root.querySelectorAll<HTMLInputElement>('input[type=radio]');
    expect(radios.length).toBe(10);
    expect(root.querySelectorAll('.stars .lit')).toHaveLength(0);
    radios[1].click();
    app.detectChanges();
    expect(root.querySelectorAll('.stars .lit')).toHaveLength(2);
    radios[4].click();
    app.detectChanges();
    expect(root.querySelectorAll('.stars .lit')).toHaveLength(5);
    expect(root.querySelector('progress')?.value).toBe(1);
    const notes = root.querySelector('textarea')!;
    expect(notes.maxLength).toBe(500);
    notes.value = '  شكراً  ';
    notes.dispatchEvent(new Event('input'));
    app.detectChanges();
    button.click();
    button.click();
    app.detectChanges();
    expect(button.disabled).toBe(true);
    const sent = http.expectOne(base);
    expect(sent.request.body).toEqual({
      token: fixtureToken,
      answers: [{ questionId: 'q2', rating: 5 }],
      comment: 'شكراً',
    });
    sent.flush(null);
    await tick();
    await app.whenStable();
    expect(root.textContent).toContain('شكرًا');
    expect(root.querySelector('form')).toBeNull();
    expect(root.textContent).not.toContain('Maya');
  });
  for (const [status, state] of [
    [404, 'invalid'],
    [410, 'expired'],
    [409, 'used'],
    [429, 'slow'],
    [503, 'connection'],
  ] as const) {
    it('handles HTTP ' + status + ' without showing internal details', async () => {
      const { root, app, req } = open();
      req.flush({ detail: 'internal-only' }, { status, statusText: 'Error' });
      await tick();
      await app.whenStable();
      expect(app.componentInstance.state()).toBe(state);
      expect(root.textContent).not.toContain('internal-only');
      expect(root.querySelector('form')).toBeNull();
    });
  }
  it('omits disabled comments, preserves input on network failure and handles concurrent completion', async () => {
    const { app, root, http, req } = open();
    req.flush({ ...sample, comments: false, logoPath: 'https://third-party.test/pixel.png' });
    await tick();
    await app.whenStable();
    expect(root.querySelector('textarea')).toBeNull();
    expect(root.querySelector('img')?.getAttribute('src')).toBe('tooth-mark.svg');
    const button = root.querySelector<HTMLButtonElement>('button[type=submit]')!;
    const radio = root.querySelector<HTMLInputElement>('input')!;
    radio.click();
    button.click();
    http.expectOne(base).error(new ProgressEvent('error'));
    await tick();
    await app.whenStable();
    expect(radio.checked).toBe(true);
    expect(button.disabled).toBe(false);
    button.click();
    http.expectOne(base).flush({}, { status: 409, statusText: 'Used' });
    await tick();
    await app.whenStable();
    expect(app.componentInstance.state()).toBe('used');
  });
  it('does not allow submitting from a preview', async () => {
    const f = TestBed.createComponent(ReviewForm);
    f.componentRef.setInput('form', sample);
    f.componentRef.setInput('preview', true);
    await f.whenStable();
    expect(f.nativeElement.querySelector('review-brand .brand-mark')).toBeTruthy();
    expect(f.nativeElement.querySelector('[type=submit]').disabled).toBe(true);
  });
  it('renders a local QR with a four-module quiet zone for a trusted URL only', async () => {
    const host = 'https://clinic.test',
      link = host + '/review#' + fixtureToken;
    expect(trustedLink(link, host)).toBe(true);
    for (const url of [
      link.replace('https', 'http'),
      link.replace('clinic', 'external'),
      link.replace('#', '?token='),
      host + '/review#123',
      host + '/appointments#' + fixtureToken,
    ]) {
      expect(trustedLink(url, host)).toBe(false);
    }
    const qr = await qrPaths(link);
    const side = Number(qr.viewBox.split(' ')[2]);
    expect((side - 8 - 17) % 4).toBe(0);
    expect(qr.path.startsWith('M4 4h1v1h-1z')).toBe(true);
    expect(qr.path).toContain('M' + (side - 5) + ' 4h1v1h-1z');
    expect(qr.path).toContain('M4 ' + (side - 5) + 'h1v1h-1z');
    expect(qr.path).not.toContain(fixtureToken);
  });
});
