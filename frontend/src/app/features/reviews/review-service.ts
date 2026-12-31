import { computed, inject, Injectable, InjectionToken, Injector } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE, ApiClient, apiError, revision } from '../../core/api/api-client';
import { ClinicStore } from '../../core/clinic-store';
import { unavailable } from '../../core/records/guards';
import {
  settingsIssue,
  type IssuedLink,
  type ReviewDetail,
  type ReviewFilters,
  type ReviewPage,
  type ReviewQuery,
  type ReviewSettings,
  type ReviewStats,
  type ReviewStatus,
  type SettingsDocument,
  type Submission,
} from './review-models';
import type { DemoReviews } from './demo-reviews';

export const REVIEW_ORIGIN = new InjectionToken<string>('Clinic review origin', {
  providedIn: 'root',
  factory: () => location.origin,
});

/** Staff endpoints only. The form has its own ETag, independent of the clinical workspace. */
@Injectable({ providedIn: 'root' })
export class ReviewService {
  readonly store = inject(ClinicStore);
  readonly owner = computed(() => this.store.role() === 'Clinic administrator');
  private readonly injector = inject(Injector);
  private readonly base = inject(API_BASE);
  private readonly origin = inject(REVIEW_ORIGIN);
  readonly offline = this.base === null;
  private get http() {
    return this.injector.get(ApiClient).http;
  }
  private demoSource?: Promise<DemoReviews>;
  private demo() {
    if (!this.offline) throw new Error(unavailable);
    return (this.demoSource ??= import('./demo-reviews').then(
      (m) => new m.DemoReviews(this.store),
    ));
  }
  private admin() {
    if (!this.owner()) throw new Error(unavailable);
  }
  private plan(id: string) {
    const plan = this.store.plans().find((p) => p.id === id);
    if (!plan || !this.store.canViewPlans()) throw new Error(unavailable);
    return plan;
  }
  private session(planId: string, id: string) {
    if (!this.plan(planId).sessions.some((s) => s.id === id && !s.labOrderId))
      throw new Error(unavailable);
  }
  private request<T>(method: 'GET' | 'POST', path: string, body?: unknown) {
    return firstValueFrom(
      this.http.request<T>(method, this.base + path, { body, cache: 'no-store', timeout: 30000 }),
    ).catch((e) => {
      throw apiError(e);
    });
  }
  async settings(): Promise<SettingsDocument> {
    this.admin();
    if (this.offline) return (await this.demo()).settings();
    try {
      const reply = await firstValueFrom(
        this.http.get<Omit<SettingsDocument, 'revision'>>(this.base + '/review-form', {
          observe: 'response',
          cache: 'no-store',
          timeout: 30000,
        }),
      );
      if (!reply.body) throw new Error('Could not load review settings.');
      return { ...reply.body, revision: revision(reply) };
    } catch (e) {
      throw apiError(e);
    }
  }
  async save(settings: ReviewSettings, etag: string) {
    this.admin();
    const issue = settingsIssue(settings);
    if (issue) throw new Error(issue);
    if (this.offline) return (await this.demo()).save(settings, etag);
    // One ordered replacement: no partial updates if a reorder or archive fails.
    const questions = settings.questions.map(
      ({ id, text, textAr, required, active, archived }, index) => ({
        id,
        text: text.trim(),
        textAr: textAr?.trim(),
        required,
        active,
        archived,
        displayOrder: index + 1,
      }),
    );
    try {
      await firstValueFrom(
        this.http.put<void>(
          this.base + '/review-form',
          { ...settings, questions },
          { headers: { 'If-Match': etag }, timeout: 30000 },
        ),
      );
    } catch (e) {
      throw apiError(e);
    }
  }

  // Sibling session rows share one request per open plan, never cache a bearer link.
  private readonly reading = new Map<string, Promise<ReviewStatus[]>>();
  async status(planId: string, id: string): Promise<ReviewStatus> {
    this.session(planId, id);
    const key = this.store.profile().id + '/' + planId;
    let result = this.reading.get(key);
    if (!result) {
      const ids = this.plan(planId).sessions.map((s) => s.id);
      const load = this.offline
        ? this.demo().then((d) => d.states(ids, this.owner()))
        : this.request<ReviewStatus[]>(
            'GET',
            '/session-reviews/status?planId=' + encodeURIComponent(planId),
          );
      result = load.finally(() => this.reading.delete(key));
      this.reading.set(key, result);
    }
    const row = (await result).find((r) => r.sessionId === id);
    if (!row) throw new Error('Review status unavailable.');
    return !this.owner() && row.state === 'reviewed'
      ? { state: 'reviewed', sessionId: row.sessionId }
      : row;
  }
  async issue(
    planId: string,
    id: string,
    regenerate: boolean,
  ): Promise<{ expiresAt: string; url?: string }> {
    this.session(planId, id);
    if (this.offline) return (await this.demo()).begin(id, regenerate);
    const path =
      '/plan-sessions/' +
      encodeURIComponent(id) +
      '/review-link' +
      (regenerate ? '/regenerate' : '');
    const result = await this.request<IssuedLink>('POST', path, {});
    if (!trustedLink(result.url, this.origin) || !(Date.parse(result.expiresAt) > Date.now()))
      throw new Error('Invalid review link returned by the clinic.');
    return result;
  }
  async preview(planId: string, id: string) {
    this.session(planId, id);
    return (await this.demo()).preview(id);
  }
  async simulate(planId: string, id: string, expiresAt: string, reply: Submission) {
    this.session(planId, id);
    (await this.demo()).submit(id, expiresAt, reply);
  }
  async page(query: ReviewQuery): Promise<ReviewPage> {
    this.admin();
    if (this.offline) return (await this.demo()).page(query);
    const prefix = query.patientId ? '/patients/' + encodeURIComponent(query.patientId) : '';
    return this.request('POST', prefix + '/session-reviews/search', query);
  }
  async statistics(filters: ReviewFilters): Promise<ReviewStats> {
    this.admin();
    if (this.offline) return (await this.demo()).statistics(filters);
    return this.request('POST', '/session-reviews/statistics', filters);
  }
  async detail(id: string): Promise<ReviewDetail> {
    this.admin();
    if (this.offline) return (await this.demo()).detail(id);
    return this.request('GET', '/session-reviews/' + encodeURIComponent(id));
  }
}

export function trustedLink(value: string, origin = location.origin): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.origin === origin &&
      !url.username &&
      !url.password &&
      url.pathname === '/review' &&
      !url.search &&
      /^#[A-Za-z0-9_-]{22,512}$/.test(url.hash) &&
      value === origin + '/review' + url.hash
    );
  } catch {
    return false;
  }
}
