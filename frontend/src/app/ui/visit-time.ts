import { AppointmentStatus, Appointment } from '../core/models';
import { Component, computed, inject, input, signal, effect } from '@angular/core';
import { LanguageService } from '../core/i18n/language';
import { elapsedMinutes, timeOf } from '../core/visit-timing';
import { timestampDate } from '../core/date';

@Component({
  selector: 'ui-visit-time',
  template: `@if (visit(); as v) {
    @if (
      compact() &&
      !showSchedule() &&
      v.actualStart &&
      v.actualEnd &&
      day(v.actualStart) === day(v.actualEnd)
    ) {
      @let start = i18n.time(timeOf(v.actualStart));
      @let end = i18n.time(timeOf(v.actualEnd));
      <span class="stamp range" dir="ltr">
        <time
          [attr.datetime]="v.actualStart"
          [title]="i18n.t('Entry')"
          [attr.aria-label]="i18n.t('Entry') + ' ' + start"
          ><bdi>{{ start }}</bdi></time
        >
        <span aria-hidden="true">–</span>
        <time
          [attr.datetime]="v.actualEnd"
          [title]="i18n.t('Exit')"
          [attr.aria-label]="i18n.t('Exit') + ' ' + end"
          ><bdi>{{ end }}</bdi></time
        >
      </span>
    } @else if (showSchedule() || v.actualStart) {
      <span class="stamp" [class.schedule]="showSchedule()">
        @if (showSchedule()) {
          <span
            >{{ i18n.t('Appointment time') }} <bdi dir="ltr">{{ i18n.time(v.start) }}</bdi></span
          >
        }
        @if (v.actualStart) {
          <span
            >{{ i18n.t('Entry') }} <bdi dir="ltr">{{ i18n.time(timeOf(v.actualStart)) }}</bdi></span
          >
          @if (v.actualEnd) {
            <span
              >{{ i18n.t('Exit') }}
              @if (day(v.actualStart) !== day(v.actualEnd)) {
                {{ i18n.date(day(v.actualEnd)) }}
              }
              <bdi dir="ltr">{{ i18n.time(timeOf(v.actualEnd)) }}</bdi>
            </span>
          }
        }
      </span>
    }
    @if (v.actualStart && !showSchedule()) {
      <b class="duration" [class.live]="!v.actualEnd"
        >{{ i18n.t(v.actualEnd ? 'Actual duration' : 'With dentist') }} ·
        <bdi>{{ i18n.duration(duration()) }}</bdi></b
      >
    } @else if (!v.actualStart && v.status === AppointmentStatus.Completed) {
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
    .schedule {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(6rem, 100%), 1fr));
      gap: 8px;
      text-align: center;
    }
    .schedule bdi {
      display: block;
      color: var(--ink);
      font-size: 0.91rem;
      font-weight: 600;
    }
    .duration {
      font-size: 0.86rem;
      white-space: nowrap;
    }
    .live {
      color: var(--positive);
    }
    .range {
      flex-wrap: nowrap;
      gap: 4px;
    }
    @container schedule (min-width: 0px) {
      .stamp {
        justify-content: center;
        font-size: 0.75rem;
      }
      .duration {
        font-size: 0.77rem;
        white-space: normal;
      }
    }
  `,
})
export class VisitTime {
  readonly AppointmentStatus = AppointmentStatus;
  readonly i18n = inject(LanguageService);
  readonly visit = input.required<Appointment>();
  readonly showSchedule = input(false);
  readonly compact = input(false);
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
