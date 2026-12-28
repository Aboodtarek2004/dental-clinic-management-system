import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { LanguageService } from '../../core/i18n/language';
import { pad, shiftDay, startOfWeek } from '../../core/date';
import { Appointment } from '../../core/models';
import { visitHours } from './report-activity';

@Component({
  selector: 'activity-map',
  template: ` @let heat = matrix();
    @if (heat.peak) {
      <section>
        <header>
          <h2>{{ i.t('Busiest booking hours') }}</h2>
          <div class="seg no-print" role="group" [attr.aria-label]="i.t('Busiest booking hours')">
            <button type="button" [attr.aria-pressed]="!actual()" (click)="actual.set(false)">
              {{ i.t('Scheduled visits') }}
            </button>
            <button
              type="button"
              [attr.aria-pressed]="actual()"
              [disabled]="!entries().peak"
              (click)="actual.set(true)"
            >
              {{ i.t('Recorded starts') }}
            </button>
          </div>
          <span
            >{{ i.t('Peak') }} <bdi>{{ heat.peak }}</bdi></span
          >
        </header>
        <p>
          {{
            i.t(
              actual()
                ? 'Recorded entry hours for visits scheduled in this period'
                : 'Scheduled starts by weekday and hour'
            )
          }}
        </p>
        <div class="table-scroll">
          <table [attr.aria-label]="i.t('Busiest booking hours')">
            <thead>
              <tr>
                <th></th>
                @for (h of heat.hours; track h) {
                  <th scope="col">
                    <bdi dir="ltr">{{ time(h) }}</bdi>
                  </th>
                }
              </tr>
            </thead>
            <tbody>
              @for (row of heat.counts; track $index; let d = $index) {
                <tr>
                  <th scope="row">{{ weekday(d) }}</th>
                  @for (h of heat.hours; track h) {
                    <td
                      [style.--share]="shade(row[h], heat.peak) + '%'"
                      [class.dark]="shade(row[h], heat.peak) >= 75"
                      [title]="weekday(d) + ' · ' + time(h) + ' · ' + i.visits(row[h])"
                    >
                      {{ row[h] || '–' }}
                    </td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }`,
  styles: `
    section {
      border-radius: var(--card-radius);
      background: var(--surface);
      box-shadow: var(--card-shadow);
      border: 1px solid var(--card-edge);
      padding: 20px;
      break-inside: avoid;
    }
    header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    h2 {
      font-size: 1.06rem;
      margin: 0;
      margin-inline-end: auto;
    }
    .seg button {
      font-size: 0.82rem;
      min-height: 30px;
    }
    span {
      background: var(--blue-wash);
      color: var(--blue);
      padding: 5px 12px;
      border-radius: 8px;
      font-size: 0.88rem;
      font-weight: 650;
    }
    p {
      margin: 4px 0 11px;
      font-size: 0.84rem;
      color: var(--muted);
    }
    table {
      width: 100%;
      font-size: 0.84rem;
      white-space: nowrap;
      border-spacing: 5px;
      print-color-adjust: exact;
    }
    th {
      color: var(--muted);
      font-weight: 550;
      font-size: 0.79rem;
      min-width: 50px;
      padding-block: 4px;
    }
    th[scope='row'] {
      text-align: start;
      width: 9%;
    }
    td {
      background: color-mix(in srgb, var(--theme-accent) var(--share), var(--canvas));
      border-radius: 6px;
      padding: 6px;
      text-align: center;
      font-weight: 600;
    }
    td.dark {
      color: white;
    }
    td:hover {
      outline: 2px solid var(--ink);
    }
    @media print {
      th {
        min-width: 0;
      }
      td,
      th {
        padding: 2px;
        font-size: 8pt;
      }
      table {
        border-spacing: 2px;
      }
    }
  `,
})
export class ActivityMap {
  readonly i = inject(LanguageService);
  readonly visits = input.required<Appointment[]>();
  readonly actual = linkedSignal({ source: this.visits, computation: (): boolean => false });
  readonly entries = computed(() => visitHours(this.visits(), true));
  readonly matrix = computed(() => (this.actual() ? this.entries() : visitHours(this.visits())));
  readonly week = computed(() => startOfWeek(this.visits()[0].date));
  shade(n: number, peak: number) {
    if (!n) return 0;
    const fraction = n / peak;
    return fraction < 0.6 ? 9 + 52 * fraction : 80 + 20 * fraction;
  }
  weekday(index: number) {
    return this.i.date(shiftDay(this.week(), index), 'weekday');
  }
  time(hour: number) {
    return this.i.time(pad(hour) + ':00').replace(':00', '');
  }
}
