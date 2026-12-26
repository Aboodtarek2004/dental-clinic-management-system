import { Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClinicStore, errorText } from '../core/clinic-store';
import { LanguageService } from '../core/i18n/language';
import type { Plan } from '../core/models';
import { sessionPreview, type SessionSource } from '../core/session-outcome';
import { timeOf } from '../core/visit-timing';
import { timestampDate } from '../core/date';
import { Dialog } from './dialog';
import { Feedback } from './feedback';
import { SessionProcedures } from './session-procedures';

@Component({
  selector: 'session-finish',
  imports: [FormsModule, Dialog, SessionProcedures],
  templateUrl: './session-finish.html',
  styles: `
    .session-header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 8px 18px;
      padding: 12px 14px;
      border-radius: 10px;
      background: var(--canvas);
      overflow-wrap: anywhere;
    }
    .session-header small {
      display: block;
      font-weight: 400;
      margin-top: 2px;
    }
    textarea {
      resize: vertical;
      min-height: 92px;
    }
    .exit-time {
      font-weight: 600;
      color: var(--blue);
    }
    .stack {
      gap: 16px;
      text-align: start;
      white-space: normal;
      color: var(--navy);
      font-weight: 400;
    }
    .summary {
      margin: 0;
      font-size: 0.88rem;
      color: var(--muted);
    }
  `,
})
export class SessionFinish {
  readonly store = inject(ClinicStore);
  readonly i18n = inject(LanguageService);
  private readonly feedback = inject(Feedback);
  private readonly destroyRef = inject(DestroyRef);
  readonly plan = input.required<Plan>();
  readonly source = input.required<SessionSource>();
  readonly dismissed = output<void>();
  readonly saved = output<void>();
  readonly completed = signal<string[]>([]);
  readonly note = signal('');
  readonly day = signal(this.store.today());
  readonly busy = signal(false);
  readonly error = signal('');
  readonly clock = timeOf;
  readonly dateOf = timestampDate;
  readonly reviewed = computed(() => {
    const s = this.source();
    return s.kind === 'review' ? this.plan().sessions.find((e) => e.id === s.sessionId) : undefined;
  });
  private readonly snapshot = this.store.data();
  readonly preview = computed(() => {
    try {
      const { expected, quotes } = sessionPreview(this.snapshot, this.plan(), this.completed());
      return {
        expected,
        amount: quotes.filter((q) => q.post).reduce((n, q) => n + q.amount, 0),
        error: '',
      };
    } catch (e) {
      return { expected: '', amount: 0, error: errorText(e) };
    }
  });
  async save() {
    if (this.busy() || this.preview().error) return;
    const source = this.source();
    this.busy.set(true);
    this.error.set('');
    try {
      await this.store.finishSession({
        planId: this.plan().id,
        completed: this.completed(),
        note: this.note(),
        expected: this.preview().expected,
        source: source.kind === 'manual' ? { ...source, day: this.day() } : source,
      });
      this.feedback.show(source.kind === 'exit' ? 'Exit recorded.' : 'Session recorded.');
      if (!this.destroyRef.destroyed) this.saved.emit();
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
}
