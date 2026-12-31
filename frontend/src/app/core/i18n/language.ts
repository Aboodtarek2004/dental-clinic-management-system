import { computed, DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { formatClock, localDay } from '../date';
import type { MessageKey } from './arabic';

export type Language = 'en' | 'ar';
const preferenceKey = 'dental-clinic.language';
const arabicLocale = 'ar-JO-u-ca-gregory-nu-latn';

function createFormats(locale: string) {
  return {
    plurals: new Intl.PluralRules(locale),
    number: new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }),
    percent: new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 }),
    short: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }),
    long: new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
    month: new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }),
    weekday: new Intl.DateTimeFormat(locale, { weekday: 'short' }),
    dayMonth: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }),
  };
}

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly document = inject(DOCUMENT);
  private readonly current = signal<Language>('en');
  readonly language = this.current.asReadonly();
  private requested: Language = 'en';
  private catalog?: typeof import('./arabic');
  readonly loadFailed = signal(false);
  private readonly formats = computed(() =>
    createFormats(this.current() === 'ar' ? arabicLocale : 'en-GB'),
  );

  initialize(): Promise<void> {
    const view = this.document.defaultView;
    let preferred: string | null | undefined;
    try {
      preferred = view?.localStorage.getItem(preferenceKey);
    } catch {
      // The browser's language still works when storage is disabled.
    }
    if (preferred !== 'ar' && preferred !== 'en') {
      preferred = view?.navigator.languages
        .map((locale) => locale.split('-')[0].toLowerCase())
        .find((language) => language === 'ar' || language === 'en');
    }
    return this.apply(preferred === 'ar' ? 'ar' : 'en', false);
  }

  setLanguage(language: Language): Promise<void> {
    return this.apply(language, true);
  }

  private async apply(language: Language, remember: boolean): Promise<void> {
    this.requested = language;
    if (language === 'ar' && !this.catalog) {
      try {
        this.catalog = await import('./arabic');
      } catch {
        if (this.requested === language) this.loadFailed.set(true);
        return;
      }
    }
    if (this.requested !== language) return;
    this.loadFailed.set(false);
    this.document.documentElement.lang = language === 'ar' ? arabicLocale : language;
    this.document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    this.current.set(language);
    if (remember) {
      try {
        this.document.defaultView?.localStorage.setItem(preferenceKey, language);
      } catch {
        // The selection remains active for this session.
      }
    }
  }

  t(key: MessageKey, values?: Readonly<Record<string, string | number>>): string {
    const text = this.label(key);
    return values
      ? text.replace(/\{(\w+)\}/g, (token, name: string) => String(values[name] ?? token))
      : text;
  }

  // Enum values and application messages stay stable in stored records.
  label(key: string): string {
    const labels = this.current() === 'ar' ? this.catalog?.arabic : undefined;
    return labels && Object.hasOwn(labels, key) ? labels[key as MessageKey] : key;
  }

  number(value: number): string {
    return this.formats().number.format(value);
  }
  visits(count: number): string {
    const pattern =
      this.current() === 'ar' && this.catalog
        ? this.catalog.visitCounts[this.formats().plurals.select(count)]
        : count === 1
          ? '{count} visit'
          : '{count} visits';
    return pattern.replace('{count}', this.number(count));
  }
  policies(count: number): string {
    const pattern =
      this.current() === 'ar' && this.catalog
        ? this.catalog.policyCounts[this.formats().plurals.select(count)]
        : count === 1
          ? '{count} policy'
          : '{count} policies';
    return pattern.replace('{count}', this.number(count));
  }
  percent(value: number): string {
    return this.formats().percent.format(value / 100);
  }
  money(fils: number): string {
    return this.number(fils / 1000);
  }
  date(key: string, style: 'short' | 'long' | 'month' | 'weekday' | 'dayMonth' = 'short'): string {
    return this.formats()[style].format(localDay(key));
  }
  readonly time = formatClock;

  duration(totalMinutes: number | null): string {
    if (totalMinutes === null) return '—';
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (!hours) return this.t('{minutes} min', { minutes });
    return minutes
      ? this.t('{hours}h {minutes}m', { hours, minutes })
      : this.t('{hours}h', { hours });
  }
}
