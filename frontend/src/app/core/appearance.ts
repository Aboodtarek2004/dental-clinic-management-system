import { computed, DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';
import { ClinicStore } from './clinic-store';

export type Appearance = 'blue' | 'ice';
const keyFor = (id: string) => 'dental-clinic.appearance.' + id;

@Injectable({ providedIn: 'root' })
export class AppearanceService {
  private readonly document = inject(DOCUMENT);
  private readonly store = inject(ClinicStore);
  private readonly profileId = computed(() => this.store.profile().id);
  private readonly selections = signal<ReadonlyMap<string, Appearance>>(new Map());
  readonly current = computed(() => {
    const id = this.profileId();
    return this.selections().get(id) ?? this.read(id);
  });

  constructor() {
    effect(() => {
      const theme = this.current();
      this.document.documentElement.dataset['appearance'] = theme;
      this.document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', theme === 'ice' ? '#eff6fd' : '#102e51');
    });
  }

  choose(value: Appearance): void {
    const id = this.profileId();
    this.selections.update((previous) => new Map(previous).set(id, value));
    try {
      this.document.defaultView?.localStorage.setItem(keyFor(id), value);
    } catch {
      // Keep the selected appearance in memory when browser storage is unavailable.
    }
  }

  private read(id: string): Appearance {
    try {
      return this.document.defaultView?.localStorage.getItem(keyFor(id)) === 'ice' ? 'ice' : 'blue';
    } catch {
      return 'blue';
    }
  }
}
