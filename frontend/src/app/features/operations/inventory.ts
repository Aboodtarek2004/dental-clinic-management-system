import { PagedTable } from '../../ui/paged-table';
import { ListFilters } from '../../ui/list-filters';
import { RecordTools } from '../../ui/record-tools';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AccountNav } from '../finance/account-ui';
import { lineTotal, stockValue } from '../../core/accounts';
import { applyMovement } from '../../core/inventory-accounting';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { searchText } from '../../core/i18n/search';
import { categoryLabel, CategoryList, validCategory, withCategory } from '../../core/categories';
import { CategoryField } from '../../ui/category-field';
import { LanguageService } from '../../core/i18n/language';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { newId, nextId, shiftDay } from '../../core/date';
import { toFils } from '../../core/finance';
import { StockItem } from '../../core/models';
import { Badge } from '../../ui/badge';
import { Dialog } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { Feedback } from '../../ui/feedback';

const stockTabs = [
  { status: '', label: 'All', icon: 'layers' },
  { status: 'available', label: 'In stock', icon: 'check-ring' },
  { status: 'low', label: 'Low stock', icon: 'box' },
  { status: 'expiry', label: 'Expiry alerts', icon: 'clock' },
] as const;

@Component({
  selector: 'app-inventory',
  imports: [
    RecordTools,
    ListFilters,
    PagedTable,
    CategoryField,
    FormsModule,
    ReactiveFormsModule,
    Badge,
    Dialog,
    Icon,
    AccountNav,
    RouterLink,
  ],
  templateUrl: './inventory.html',
  styleUrls: [
    '../../ui/financial-filters.css',
    '../../ui/financial-summary.css',
    './inventory.css',
  ],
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
  readonly category = signal('');
  readonly supplier = signal('');
  readonly categories = computed(() => new CategoryList(this.store.data(), 'inventory'));
  readonly categoryLabel = (name: string) => categoryLabel('inventory', name, this.i18n.language());
  readonly suppliers = computed(() =>
    [
      ...new Set(
        this.store
          .data()
          .inventory.map((i) => i.supplier)
          .filter(Boolean),
      ),
    ].sort((a, b) => a.localeCompare(b)),
  );
  readonly filtered = computed(
    () => !!(this.filter() || this.searchTerm() || this.supplier() || this.category()),
  );
  readonly selected = signal('');
  readonly editing = signal(false);
  readonly detailTab = signal('Details');
  readonly stockValue = stockValue;
  readonly movesPage = inject(ActivatedRoute).snapshot.data['movements'] === true;
  readonly movements = computed(() =>
    this.rows()
      .flatMap((i) =>
        i.movements.map((m) => ({ ...m, material: i.name, unit: i.unit, itemId: i.id })),
      )
      .sort((a, b) => b.date.localeCompare(a.date)),
  );
  readonly history = computed(() =>
    this.store.data().purchases.flatMap((p) =>
      p.lines
        .filter((l) => l.materialId === this.selected())
        .map((l) => ({
          id: p.id,
          number: p.number,
          date: p.date,
          quantity: l.quantity,
          amount: lineTotal(l),
        })),
    ),
  );
  readonly error = signal('');
  readonly kind = signal('Stock in');
  readonly quantity = signal<number | null>(1);
  readonly note = signal('');
  readonly item = computed(() => this.store.data().inventory.find((i) => i.id === this.selected()));
  private readonly expiryLimit = computed(() => shiftDay(this.store.today(), 30));
  private readonly matches = computed(() => {
    const term = this.searchTerm();
    const category = this.category();
    const supplier = this.supplier();
    return this.store
      .data()
      .inventory.filter(
        (i) =>
          (!category || this.categories().resolve(i.category) === category) &&
          (!supplier || i.supplier === supplier) &&
          (!term ||
            searchText(
              [
                i.name,
                this.categoryLabel(i.category),
                i.supplier,
                i.batch,
                ...(i.lots ?? []).map((l) => l.batch),
              ].join(' '),
            ).includes(term)),
      );
  });
  readonly tabs = computed(() =>
    stockTabs.map((tab) => ({
      ...tab,
      count: this.matches().filter((i) => this.matchesStatus(i, tab.status)).length,
    })),
  );
  readonly rows = computed(() =>
    this.matches().filter((i) => this.matchesStatus(i, this.filter())),
  );
  readonly summary = computed(() => {
    const rows = this.rows();
    let value = 0,
      low = 0,
      soon = 0,
      expired = 0;
    for (const item of rows) {
      value += stockValue(item);
      if (item.onHand <= item.minimum) low++;
      const expiry = this.expiry(item);
      if (expiry === 'Expired') expired++;
      if (expiry === 'Expiring soon') soon++;
    }
    return { value, low, soon, expired, total: rows.length };
  });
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
  private matchesStatus(item: StockItem, status: string) {
    switch (status) {
      case 'low':
        return item.onHand <= item.minimum;
      case 'available':
        return item.onHand > item.minimum;
      case 'expiry':
        return !!this.expiry(item);
      default:
        return true;
    }
  }
  clearFilters() {
    this.filter.set('');
    this.query.set('');
    this.category.set('');
    this.supplier.set('');
  }
  expiry(item: StockItem) {
    if (!item.onHand || !item.expiry) return '';
    return item.expiry < this.store.today()
      ? 'Expired'
      : item.expiry <= this.expiryLimit()
        ? 'Expiring soon'
        : '';
  }
  open(id: string): void {
    this.selected.set(id);
    this.detailTab.set('Details');
    this.note.set('');
    this.quantity.set(1);
    this.kind.set('Stock in');
    this.error.set('');
  }
  add(): void {
    this.form.reset({ category: 'Consumables', unit: this.i18n.t('boxes') });
    this.error.set('');
    this.editing.set(true);
  }
  async saveItem(): Promise<void> {
    const v = this.form.getRawValue();
    if (!validCategory(v.category)) {
      this.form.controls.category.markAsTouched();
      return;
    }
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
      await this.store.mutate(
        (s) => {
          const item: StockItem = {
            id: nextId('MAT-', s.inventory, 41),
            name: v.name.trim(),
            category: new CategoryList(s, 'inventory').resolve(v.category),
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
          return {
            ...withCategory(s, 'inventory', item.category),
            inventory: [item, ...s.inventory],
          };
        },
        (api, next) => api.inventory.create(next.inventory[0]),
      );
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
      await this.store.mutate(
        (s) => {
          const current = s.inventory.find((i) => i.id === this.selected());
          if (!current) throw new Error('Item unavailable.');
          const delta = this.kind() === 'Stock in' ? qty : -qty;
          if (current.onHand + delta < 0)
            throw new Error('Stock out cannot exceed the available quantity.');
          const item = applyMovement(current, {
            id: newId(),
            date: this.store.today(),
            delta,
            note: this.note().trim(),
          });
          return { ...s, inventory: s.inventory.map((i) => (i.id === item.id ? item : i)) };
        },
        (api, next) => {
          const row = next.inventory.find((i) => i.id === this.selected())!;
          return api.inventory.move(row.id, row.movements[0]);
        },
      );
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
