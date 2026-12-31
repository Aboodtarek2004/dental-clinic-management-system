import { Component, computed, inject, resource, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LanguageService } from '../../core/i18n/language';
import { timestampDate } from '../../core/date';
import { timeOf } from '../../core/visit-timing';
import { Icon } from '../../ui/icon';
import { ReviewService } from './review-service';
import { ReviewCharts } from './review-charts';
import { ReviewBuilder } from './review-builder';
import { ReviewDetailDialog } from './review-detail';
import { emptyFilters, scoreText, type ReviewSort } from './review-models';

@Component({
  selector: 'review-dashboard',
  imports: [FormsModule, RouterLink, Icon, ReviewBuilder, ReviewCharts, ReviewDetailDialog],
  templateUrl: './review-dashboard.html',
  styleUrl: './review-dashboard.css',
})
export class ReviewDashboard {
  readonly service = inject(ReviewService);
  readonly i = inject(LanguageService);
  patient = '';
  readonly dentists = computed(() =>
    this.service.store.data().staff.filter((s) => s.role === 'Dentist'),
  );
  draft = emptyFilters();
  readonly filters = signal({ ...this.draft });
  readonly page = signal(1);
  readonly size = 10;
  readonly sort = signal<ReviewSort>('newest');
  readonly settings = signal(false);
  readonly saved = signal(false);
  readonly invalid = signal(false);
  readonly selected = signal('');
  readonly stats = resource({
    params: () => (this.service.owner() ? this.filters() : undefined),
    loader: ({ params }) => this.service.statistics(params),
  });
  readonly rows = resource({
    params: () =>
      this.service.owner()
        ? { ...this.filters(), page: this.page(), pageSize: this.size, sort: this.sort() }
        : undefined,
    loader: ({ params }) => this.service.page(params),
  });
  readonly score = scoreText;
  readonly day = timestampDate;
  readonly time = timeOf;
  readonly pages = computed(() =>
    this.rows.hasValue() ? Math.ceil(this.rows.value().total / this.size) : 0,
  );
  constructor() {
    // Angular reuses this page when switching between a patient and the full review list.
    inject(ActivatedRoute)
      .queryParamMap.pipe(takeUntilDestroyed())
      .subscribe((params) => {
        const patient = params.get('patient') ?? '';
        if (patient === this.patient) return;
        this.patient = patient;
        this.selected.set('');
        this.reset();
      });
  }
  apply() {
    this.invalid.set(!!this.draft.from && !!this.draft.to && this.draft.from > this.draft.to);
    if (this.invalid()) return;
    this.saved.set(false);
    const next = { ...this.draft, search: this.draft.search.trim() };
    if (JSON.stringify(next) !== JSON.stringify(this.filters())) this.filters.set(next);
    this.page.set(1);
  }
  reset() {
    this.draft = emptyFilters(this.patient);
    this.sort.set('newest');
    this.apply();
  }
  byDoctor(id: string) {
    this.draft = { ...this.filters(), dentistId: id };
    this.apply();
  }
  refresh() {
    this.stats.reload();
    this.rows.reload();
  }
}
