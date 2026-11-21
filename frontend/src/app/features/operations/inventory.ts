import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { searchText } from '../../core/i18n/search';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { newId, nextId, shiftDay } from '../../core/date';
import { toFils } from '../../core/finance';
import { StockItem } from '../../core/models';
import { Badge } from '../../ui/badge';
import { Dialog } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { Feedback } from '../../ui/feedback';
@Component({
  selector: 'app-inventory',
  imports: [FormsModule, ReactiveFormsModule, Badge, Dialog, Icon],
  templateUrl: './inventory.html',
})
export class Inventory {
  readonly i18n = inject(LanguageService);
  private saving = false;
  readonly store = inject(ClinicStore);
  private readonly feedback = inject(Feedback);
  readonly query = signal('');
  private readonly searchTerm = computed(() => searchText(this.query()));
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly filter = signal('');
  readonly selected = signal('');
  readonly editing = signal(false);
  readonly error = signal('');
  readonly kind = signal('Stock in');
  readonly quantity = signal<number | null>(1);
  readonly note = signal('');
  readonly item = computed(() => this.store.data().inventory.find((i) => i.id === this.selected()));
  readonly rows = computed(() =>
    this.store
      .data()
      .inventory.filter(
        (i) =>
          searchText(i.name + ' ' + i.supplier + ' ' + i.batch).includes(this.searchTerm()) &&
          (!this.filter() ||
            (this.filter() === 'low' && i.onHand <= i.minimum) ||
            (this.filter() === 'expiry' &&
              i.expiry &&
              i.expiry <= shiftDay(this.store.today(), 30))),
      ),
  );
  readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', Validators.required],
    category: ['Consumables', Validators.required],
    unit: ['boxes', Validators.required],
    supplier: ['', Validators.required],
    batch: ['', Validators.required],
    expiry: ['', Validators.required],
    minimum: [0, [Validators.required, Validators.min(0)]],
    opening: [0, [Validators.required, Validators.min(0)]],
    cost: [0, [Validators.required, Validators.min(0)]],
  });
  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.filter.set(params.get('filter') ?? '');
      const item = params.get('item');
      if (item) this.open(item);
      else this.selected.set('');
    });
  }
  closeItem(): void {
    this.selected.set('');
    if (this.route.snapshot.queryParamMap.has('item')) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { item: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }
  expiry(item: StockItem): string {
    return item.expiry < this.store.today()
      ? 'Expired'
      : item.expiry <= shiftDay(this.store.today(), 30)
        ? 'Expiring soon'
        : '';
  }
  open(id: string): void {
    this.selected.set(id);
    this.note.set('');
    this.quantity.set(1);
    this.kind.set('Stock in');
    this.error.set('');
  }
  add(): void {
    this.form.reset({ category: this.i18n.t('Consumables'), unit: this.i18n.t('boxes') });
    this.error.set('');
    this.editing.set(true);
  }
  async saveItem(): Promise<void> {
    const v = this.form.getRawValue();
    if (
      this.form.invalid ||
      !v.name.trim() ||
      !Number.isInteger(v.opening) ||
      !Number.isInteger(v.minimum)
    ) {
      this.error.set('Complete all material details and use whole quantities.');
      return;
    }
    if (this.saving) return;
    this.saving = true;
    try {
      await this.store.mutate((s) => {
        const item: StockItem = {
          id: nextId('MAT-', s.inventory, 41),
          name: v.name.trim(),
          category: v.category,
          unit: v.unit,
          supplier: v.supplier,
          batch: v.batch,
          expiry: v.expiry,
          onHand: v.opening,
          minimum: v.minimum,
          unitCost: toFils(v.cost),
          movements: [
            { id: newId(), date: this.store.today(), delta: v.opening, note: 'Opening stock' },
          ],
        };
        return { ...s, inventory: [item, ...s.inventory] };
      });
      this.editing.set(false);
      this.feedback.show('Inventory item added.');
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving = false;
    }
  }
  async move(): Promise<void> {
    const qty = this.quantity() ?? 0;
    if (!Number.isInteger(qty) || qty <= 0 || !this.note().trim()) {
      this.error.set('Enter a positive whole quantity and a movement reason.');
      return;
    }
    if (this.saving) return;
    this.saving = true;
    try {
      await this.store.mutate((s) => {
        const current = s.inventory.find((i) => i.id === this.selected());
        if (!current) throw new Error('Item unavailable.');
        const delta = this.kind() === 'Stock in' ? qty : -qty;
        if (current.onHand + delta < 0)
          throw new Error('Stock out cannot exceed the available quantity.');
        const item = {
          ...current,
          onHand: current.onHand + delta,
          movements: [
            { id: newId(), date: this.store.today(), delta, note: this.note().trim() },
            ...current.movements,
          ],
        };
        return { ...s, inventory: s.inventory.map((i) => (i.id === item.id ? item : i)) };
      });
      this.note.set('');
      this.quantity.set(1);
      this.error.set('');
      this.feedback.show('Stock movement recorded.');
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.saving = false;
    }
  }
}
