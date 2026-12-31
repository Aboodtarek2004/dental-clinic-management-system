import { Component, inject, InjectionToken, OnInit, signal } from '@angular/core';
import { LanguageService } from '../../core/i18n/language';
import { PublicReviewApi, failure, type ReviewFailure } from './public-api';
import { ReviewBrand } from './review-brand';
import { ReviewForm } from './review-form';
import type { PublicForm, Submission } from './review-models';

export const REVIEW_TOKEN = new InjectionToken<string>('Review invitation');

@Component({
  selector: 'app-root',
  imports: [ReviewForm, ReviewBrand],
  template: ` <main>
    <div class="brand">
      <review-brand [publicPage]="true" [title]="clinic() === 'Dental Clinic OS' ? '' : clinic()" />
      <button
        class="btn push"
        type="button"
        (click)="i.setLanguage(i.language() === 'ar' ? 'en' : 'ar')"
      >
        {{ i.language() === 'ar' ? 'English' : 'العربية' }}
      </button>
    </div>
    @if (state() === 'ready' && form(); as f) {
      @if (logo(); as clinicLogo) {
        <img class="clinic-logo" [src]="clinicLogo" [alt]="clinic()" />
      }
      <review-form
        class="panel pad"
        [form]="f"
        [busy]="busy()"
        [error]="message()"
        (submitted)="submit($event)"
      />
    } @else {
      <section class="panel pad stack" role="status">
        <h1>{{ i.label(messages[state()]) }}</h1>
        @if (state() === 'success') {
          <p>{{ i.t('Your review has been received. You can close this page.') }}</p>
        } @else if (state() === 'connection' || state() === 'slow') {
          <button class="btn primary" (click)="load()">{{ i.t('Try again') }}</button>
        } @else if (state() === 'expired' || state() === 'invalid') {
          <p>{{ i.t('Ask reception for a new QR code.') }}</p>
        }
      </section>
    }
  </main>`,
  styles: `
    :host {
      display: block;
      min-height: 100dvh;
      background: var(--canvas);
    }
    main {
      width: min(100%, 38rem);
      margin: auto;
      padding: 1rem clamp(0.75rem, 4vw, 1.5rem) 2rem;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 0.7rem;
      margin-block-end: 1.2rem;
      overflow-wrap: anywhere;
    }
    .brand button {
      flex: none;
      font-size: 0.875rem;
      padding-inline: 12px;
    }
    .clinic-logo {
      display: block;
      max-width: 9rem;
      max-height: 3rem;
      margin-block-end: 0.75rem;
      object-fit: contain;
    }
    h1 {
      font-size: 1.35rem;
    }
  `,
})
export class PatientReview implements OnInit {
  readonly i = inject(LanguageService);
  private readonly api = inject(PublicReviewApi);
  private readonly token = inject(REVIEW_TOKEN);
  readonly state = signal<'loading' | 'ready' | 'success' | ReviewFailure>('loading');
  readonly busy = signal(false);
  readonly form = signal<PublicForm | null>(null);
  readonly clinic = signal('');
  readonly message = signal('');
  readonly messages = {
    loading: 'Loading your review…',
    ready: 'Session review',
    invalid: 'This review link is invalid.',
    expired: 'This review link has expired.',
    used: 'This session has already been reviewed.',
    connection: 'Unable to reach the clinic. Check your connection and try again.',
    slow: 'Too many attempts. Please wait and try again.',
    success: 'Thank you for your feedback!',
    rejected: 'Check your answers and try again.',
  };
  logo() {
    const path = this.form()?.logoPath;
    return path && /^\/clinic-logos\/[a-zA-Z0-9_-]+\.(?:png|webp|jpg)$/.test(path) ? path : null;
  }
  ngOnInit() {
    void this.load();
  }
  async load() {
    if (!this.token) {
      this.state.set('invalid');
      return;
    }
    this.state.set('loading');
    try {
      const f = await this.api.form(this.token);
      this.form.set(f);
      this.clinic.set(f.clinic);
      this.state.set('ready');
    } catch (e) {
      const reason = failure(e);
      this.state.set(reason === 'rejected' ? 'invalid' : reason);
    }
  }
  async submit(reply: Submission) {
    if (this.busy() || this.state() !== 'ready') return;
    this.busy.set(true);
    this.message.set('');
    try {
      await this.api.send(this.token, reply);
      this.form.set(null);
      this.state.set('success');
    } catch (e) {
      const reason = failure(e);
      if (reason === 'connection' || reason === 'slow' || reason === 'rejected')
        this.message.set(this.messages[reason]);
      else {
        this.form.set(null);
        this.state.set(reason);
      }
    } finally {
      this.busy.set(false);
    }
  }
}
