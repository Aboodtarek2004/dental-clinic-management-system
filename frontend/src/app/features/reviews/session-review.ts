import { Component, computed, effect, inject, input, resource, signal } from '@angular/core';
import { LanguageService } from '../../core/i18n/language';
import { timestampDate } from '../../core/date';
import { timeOf } from '../../core/visit-timing';
import type { PlanSession } from '../../core/models';
import { Dialog } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { Badge } from '../../ui/badge';
import { ReviewService } from './review-service';
import { ReviewQr } from './qr-code';
import { ReviewBrand } from './review-brand';
import { ReviewForm } from './review-form';
import { ReviewDetailDialog } from './review-detail';
import { scoreText, type PublicForm, type ReviewStatus, type Submission } from './review-models';

@Component({
  selector: 'session-review',
  imports: [Dialog, Icon, ReviewBrand, Badge, ReviewQr, ReviewForm, ReviewDetailDialog],
  templateUrl: './session-review.html',
  styleUrl: './session-review.css',
  host: { class: 'no-print' },
})
export class SessionReview {
  readonly session = input.required<PlanSession>();
  readonly planId = input.required<string>();
  readonly i = inject(LanguageService);
  readonly service = inject(ReviewService);
  readonly store = this.service.store;
  readonly plan = computed(() => this.store.plans().find((p) => p.id === this.planId()));
  readonly visit = computed(() =>
    this.store.visits().find((v) => v.id === this.session().appointmentId),
  );
  readonly status = resource({
    params: () => ({ plan: this.planId(), id: this.session().id, user: this.store.profile().id }),
    loader: ({ params }) => this.service.status(params.plan, params.id),
  });
  // Use the existing clinic clock for the minute label and one local deadline for the badge.
  private readonly deadline = signal(0);
  constructor() {
    effect((onCleanup) => {
      const row = this.status.hasValue() ? this.status.value() : undefined;
      if (row?.state !== 'pending') return;
      const expires = Date.parse(row.expiresAt);
      const delay = expires - Date.now();
      if (delay > 0 && delay <= 2_147_483_647) {
        const timeout = setTimeout(() => this.deadline.set(expires), delay);
        onCleanup(() => clearTimeout(timeout));
      }
    });
  }
  readonly remaining = computed(() => {
    const row = this.current();
    if (row?.state !== 'pending') return 0;
    return Math.max(
      1,
      Math.ceil((Date.parse(row.expiresAt) - Math.max(Date.now(), this.store.now())) / 60000),
    );
  });
  readonly current = computed<ReviewStatus | undefined>(() => {
    if (this.status.error()) return;
    const r = this.status.value();
    if (
      r?.state === 'pending' &&
      !(Date.parse(r.expiresAt) > Math.max(this.store.now(), this.deadline(), Date.now()))
    )
      return { state: 'expired', sessionId: r.sessionId };
    return r;
  });
  readonly badges = {
    new: 'No review link yet',
    pending: 'Awaiting patient review',
    expired: 'Review link expired',
    reviewed: 'Reviewed',
    ineligible: 'Not eligible for review',
  };
  readonly open = signal(false);
  readonly details = signal('');
  private readonly issued = signal<{ url?: string; expiresAt: string } | null>(null);
  readonly link = computed(() => {
    const r = this.current(),
      issued = this.issued();
    return r?.state === 'pending' && issued?.expiresAt === r.expiresAt ? (issued?.url ?? '') : '';
  });
  readonly busy = signal(false);
  readonly confirm = signal(false);
  readonly preview = signal<PublicForm | null>(null);
  readonly message = signal('');
  readonly copied = signal(false);
  readonly success = signal(false);
  readonly triggerLabel = computed(() => {
    const state = this.current()?.state;
    if (state === 'new') return 'Generate session review QR code';
    if (!this.service.offline) return 'Review link';
    return state === 'expired' ? 'Restart demo' : 'Show test QR code';
  });
  readonly canIssue = computed(() => {
    const row = this.current();
    return (
      !!row &&
      row.state !== 'reviewed' &&
      row.state !== 'ineligible' &&
      !this.busy() &&
      !this.status.isLoading() &&
      !this.preview()
    );
  });
  readonly day = timestampDate;
  readonly time = timeOf;
  readonly score = scoreText;
  show() {
    const r = this.current();
    if (!r || this.busy()) return;
    this.open.set(true);
    if (r.state === 'new' || (this.service.offline && r.state === 'expired')) void this.generate();
    else this.refresh();
  }
  close() {
    this.open.set(false);
    this.preview.set(null);
    this.message.set('');
    this.issued.set(null);
    this.copied.set(false);
    this.confirm.set(false);
    this.success.set(false);
  }
  refresh() {
    this.message.set('');
    this.confirm.set(false);
    this.status.reload();
  }
  async generate() {
    const current = this.current();
    if (!current || !this.canIssue()) return;
    this.busy.set(true);
    this.confirm.set(false);
    this.copied.set(false);
    this.message.set('');
    this.issued.set(null);
    try {
      const result = await this.service.issue(
        this.planId(),
        current.sessionId,
        current.state !== 'new',
      );
      this.status.set({
        sessionId: current.sessionId,
        state: 'pending',
        expiresAt: result.expiresAt,
      });
      if (this.open()) this.issued.set(result);
    } catch {
      this.message.set('Could not issue the link. Check the session status and try again.');
      this.status.reload();
    } finally {
      this.busy.set(false);
    }
  }
  async copy() {
    if (!this.link() || this.current()?.state !== 'pending') return;
    try {
      await navigator.clipboard.writeText(this.link());
      this.copied.set(true);
      this.message.set('');
    } catch {
      this.message.set('Could not copy the link. Please scan the code.');
    }
  }
  async tryForm() {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const form = await this.service.preview(this.planId(), this.session().id);
      if (this.open()) this.preview.set(form);
    } catch {
      this.refresh();
    } finally {
      this.busy.set(false);
    }
  }
  async simulate(reply: Submission) {
    const r = this.current();
    if (!this.service.offline || this.busy() || r?.state !== 'pending') return;
    this.busy.set(true);
    try {
      await this.service.simulate(this.planId(), r.sessionId, r.expiresAt, reply);
      this.preview.set(null);
      this.success.set(true);
      this.refresh();
    } catch {
      this.preview.set(null);
      this.refresh();
      this.message.set('Check the session status and try again.');
    } finally {
      this.busy.set(false);
    }
  }
}
