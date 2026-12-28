import { Component, computed, forwardRef, inject, input, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { bookingTime, clockParts, DayPeriod, pad } from '../core/date';
import { LanguageService } from '../core/i18n/language';

@Component({
  selector: 'ui-time-input',
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => TimeInput), multi: true },
  ],
  template: `
    <div class="field" role="group" [attr.aria-label]="label()">
      <span>{{ label() }}</span>
      <div class="clock" dir="ltr">
        <select
          #hoursField
          class="hour"
          [disabled]="disabled()"
          required
          [attr.aria-label]="label() + ' · ' + i18n.t('Hour')"
          (change)="hour.set(+hoursField.value); commit()"
          (blur)="touched()"
        >
          @if (hour() === null) {
            <option value="" disabled selected>--</option>
          }
          @for (h of hours; track h) {
            <option [value]="h" [selected]="h === hour()">{{ pad(h) }}</option>
          }
        </select>
        <span aria-hidden="true">:</span>
        <select
          #minutesField
          class="minute"
          [disabled]="disabled()"
          required
          [attr.aria-label]="label() + ' · ' + i18n.t('Minute')"
          (change)="minute.set(+minutesField.value); commit()"
          (blur)="touched()"
        >
          @if (minute() === null) {
            <option value="" disabled selected>--</option>
          }
          @for (m of minutes(); track m) {
            <option [value]="m" [selected]="m === minute()">{{ pad(m) }}</option>
          }
        </select>
        <div class="period">
          @for (p of periods; track p) {
            <button
              type="button"
              [disabled]="disabled()"
              [attr.aria-pressed]="p === period()"
              (click)="choose(p)"
              (blur)="touched()"
            >
              {{ p }}
            </button>
          }
        </div>
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .clock {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto;
      align-items: center;
      padding: 3px;
      min-height: 41px;
      border: 1px solid var(--field-edge);
      border-radius: 7px;
      background: var(--surface);
      font-variant-numeric: tabular-nums;
    }
    .clock:focus-within {
      border-color: var(--blue);
    }
    .clock select {
      min-width: 0;
      min-height: 33px;
      padding: 1px 2px;
      text-align: center;
      border: 0;
      cursor: pointer;
    }
    .period {
      display: flex;
      gap: 2px;
      margin-left: 3px;
      padding: 2px;
      background: var(--canvas);
      border-radius: 6px;
    }
    .period button {
      border: 0;
      border-radius: 5px;
      padding: 0 6px;
      min-height: 29px;
      font-size: 0.82rem;
      font-weight: 650;
      background: transparent;
      color: var(--muted);
    }
    .period button:hover {
      background: var(--blue-wash);
    }
    .period button[aria-pressed='true'] {
      background: var(--theme-accent);
      color: white;
    }
    .clock :focus-visible {
      outline-offset: 0;
    }
  `,
})
export class TimeInput implements ControlValueAccessor {
  readonly label = input.required<string>();
  readonly minuteStep = input<1 | 5>(1);
  readonly i18n = inject(LanguageService);
  readonly pad = pad;
  readonly disabled = signal(false);
  readonly hour = signal<number | null>(null);
  readonly minute = signal<number | null>(null);
  readonly period = signal<DayPeriod>('AM');
  readonly periods = ['AM', 'PM'] as const;
  readonly hours = Array.from({ length: 12 }, (_, i) => i + 1);
  readonly minutes = computed(() => {
    const step = this.minuteStep();
    const current = this.minute();
    // Keep an existing off-grid booking exact when editing or suggesting a time.
    return Array.from({ length: 60 }, (_, i) => i).filter((m) => m % step === 0 || m === current);
  });
  private changed: (value: string) => void = () => {};
  touched: () => void = () => {};

  writeValue(value: string | null): void {
    const parts = clockParts(value ?? '');
    this.hour.set(parts?.hour ?? null);
    this.minute.set(parts?.minute ?? null);
    this.period.set(parts?.period ?? 'AM');
  }
  registerOnChange(fn: (value: string) => void): void {
    this.changed = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.touched = fn;
  }
  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }
  choose(period: DayPeriod): void {
    if (this.period() === period) return;
    this.period.set(period);
    this.commit();
  }
  commit(): void {
    const hour = this.hour(),
      minute = this.minute();
    this.changed(hour === null || minute === null ? '' : bookingTime(hour, minute, this.period()));
  }
}
