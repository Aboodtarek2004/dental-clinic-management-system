import { Component, computed, inject, input, output, resource } from '@angular/core';
import { Icon } from '../../ui/icon';
import { Dialog } from '../../ui/dialog';
import { LanguageService } from '../../core/i18n/language';
import { timestampDate } from '../../core/date';
import { timeOf } from '../../core/visit-timing';
import { ReviewService } from './review-service';
import { questionLabel, scoreText } from './review-models';

@Component({
  selector: 'review-detail',
  imports: [Dialog, Icon],
  template: ` @if (service.owner()) {
    <ui-dialog [heading]="i.t('Review details')" (dismissed)="dismissed.emit()">
      @if (review.error()) {
        <p role="alert">{{ i.t('Could not load this review.') }}</p>
        <button class="btn" (click)="review.reload()">{{ i.t('Try again') }}</button>
      } @else if (review.value(); as r) {
        <div class="stack">
          <div class="inline">
            <strong dir="auto">{{ r.patient }}</strong><span dir="auto">{{ r.dentist }}</span
            ><strong class="push score" dir="ltr"
              ><ui-icon name="star" /> {{ score(r.average) }} / 5</strong
            >
          </div>
          <div class="inline">
            <small>{{ i.t('Session date') }} · {{ i.date(r.sessionDate) }}</small>
            <small
              >{{ i.t('Submitted on') }} · {{ i.date(day(r.submittedAt)) }}
              <bdi>{{ i.time(time(r.submittedAt)) }}</bdi></small
            >
          </div>
          <ol class="note-list">
            @for (q of r.snapshot.questions; track q.id) {
              <li>
                <div>
                  <bdi>{{ label(q, i.language()) }}</bdi>
                  @if (!q.required) {
                    <small> · {{ i.t('Optional') }}</small>
                  }
                </div>
                @if (answers().get(q.id); as n) {
                  <strong class="score" dir="ltr"><ui-icon name="star" /> {{ n }} / 5</strong>
                } @else {
                  <small>{{ i.t('Skipped') }}</small>
                }
              </li>
            }
          </ol>
          @if (r.comment) {
            <div>
              <strong>{{ i.t('Patient comment') }}</strong>
              <p dir="auto">{{ r.comment }}</p>
            </div>
          }
        </div>
      } @else {
        <p role="status">{{ i.t('Loading review…') }}</p>
      }
    </ui-dialog>
  }`,
  styles: `
    .score {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      color: var(--ink);
      white-space: nowrap;
    }
    li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      overflow-wrap: anywhere;
    }
    p {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
  `,
})
export class ReviewDetailDialog {
  readonly id = input.required<string>();
  readonly dismissed = output<void>();
  readonly i = inject(LanguageService);
  readonly service = inject(ReviewService);
  readonly review = resource({
    params: () => (this.service.owner() ? this.id() : undefined),
    loader: ({ params }) => this.service.detail(params),
  });
  readonly answers = computed(
    () => new Map(this.review.value()?.answers.map((a) => [a.questionId, a.rating])),
  );
  readonly label = questionLabel;
  readonly score = scoreText;
  readonly day = timestampDate;
  readonly time = timeOf;
}
