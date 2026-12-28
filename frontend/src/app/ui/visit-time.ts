import { AppointmentStatus, Appointment } from '../core/models';
import { Component, computed, inject, input, signal, effect } from '@angular/core';
import { LanguageService } from '../core/i18n/language';
import { elapsedMinutes, timeOf } from '../core/visit-timing';
import { timestampDate } from '../core/date';

@Component({
  selector: 'ui-visit-time',
  template: `@if (visit(); as v) {
    @if (v.actualStart) {
      <span class="stamp"
        ><span
          >{{ i18n.t('Entry') }} <bdi dir="ltr">{{ i18n.time(timeOf(v.actualStart)) }}</bdi></span
        >
        @if (v.actualEnd) {
          <span
            >{{ i18n.t('Exit') }}
            @if (day(v.actualStart) !== day(v.actualEnd)) {
              {{ i18n.date(day(v.actualEnd)) }}
            }
            <bdi dir="ltr">{{ i18n.time(timeOf(v.actualEnd)) }}</bdi></span
          >
        }
      </span>
      <b class="duration" [class.live]="!v.actualEnd"
        >{{ i18n.t(v.actualEnd ? 'Actual duration' : 'With dentist') }} ·
        <bdi>{{ i18n.duration(duration()) }}</bdi></b
      >
    } @else if (v.status === AppointmentStatus.Completed) {
      <small>{{ i18n.t('Time not recorded') }}</small>
    }
  }`,
  styles: `
    :host {
      display: block;
      font-variant-numeric: tabular-nums;
    }
    :host:empty {
      display: none;
    }
    .stamp {
      display: flex;
      flex-wrap: wrap;
      gap: 2px 10px;
      font-size: 0.82rem;
      color: var(--muted);
    }
    .stamp bdi {
      white-space: nowrap;
    }
    .duration {
      font-size: 0.86rem;
      white-space: nowrap;
    }
    .live {
      color: var(--positive);
    }
  `,
})
export class VisitTime {
  readonly AppointmentStatus = AppointmentStatus;
  readonly i18n = inject(LanguageService);
  readonly visit = input.required<Appointment>();
  readonly timeOf = timeOf;
  readonly day = timestampDate;
  private readonly now = signal(Date.now());
  readonly duration = computed(() =>
    elapsedMinutes(this.visit(), this.visit().actualEnd ? 0 : this.now()),
  );
  constructor() {
    effect((cleanup) => {
      const v = this.visit();
      if (v.actualStart && !v.actualEnd) {
        const start = Date.parse(v.actualStart);
        if (!Number.isFinite(start)) return;
        // The rounded minute changes at 0:30, 1:30, 2:30, … from this visit's start.
        let timer: number;
        const refresh = () => {
          const now = Date.now();
          this.now.set(now);
          const age = Math.max(0, now - start);
          const delay = 60_000 - ((age + 30_000) % 60_000);
          timer = window.setTimeout(refresh, delay);
        };
        refresh();
        cleanup(() => window.clearTimeout(timer));
      }
    });
  }
}
