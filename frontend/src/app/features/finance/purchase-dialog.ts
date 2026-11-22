import { Component, computed, inject, input, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { PurchaseInvoice, lineTotal, received } from '../../core/accounts';
import { toFils } from '../../core/finance';
import { newId } from '../../core/date';
import { Dialog } from '../../ui/dialog';
import { PostingActions, PostingDialog } from './account-ui';

@Component({
  selector: 'purchase-dialog',
  imports: [ReactiveFormsModule, Dialog, PostingActions],
  templateUrl: './purchase-dialog.html',
})
export class PurchaseDialog extends PostingDialog implements OnInit {
  readonly purchase = input<PurchaseInvoice>();
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly id = newId();
  readonly lines = this.fb.array([this.line()]);
  readonly form = this.fb.group({
    supplier: [''],
    number: [''],
    date: [this.store.today(), Validators.required],
    lines: this.lines,
  });
  readonly values = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  readonly lineTotal = lineTotal;
  readonly items = computed(() =>
    (this.values().lines ?? []).map((l) => ({
      materialId: l.material ?? '',
      quantity: l.quantity ?? 0,
      unitCost: toFils(l.cost ?? 0),
    })),
  );
  readonly total = computed(() => this.items().reduce((n, l) => n + lineTotal(l), 0));
  line(material = '', cost = 0, quantity = 1, previous = 0, remaining = 0) {
    return this.fb.group({
      material: [material, Validators.required],
      cost: [cost, [Validators.required, Validators.min(0)]],
      quantity: [quantity, [Validators.required, Validators.min(0)]],
      batch: [''],
      expiry: [''],
      previous,
      remaining,
    });
  }
  ngOnInit() {
    const p = this.purchase();
    if (!p) return;
    this.lines.clear();
    for (const l of p.lines) {
      const prior = received(this.store.data(), p.id, l.materialId),
        left = l.quantity - prior;
      if (left > 0) this.lines.push(this.line(l.materialId, l.unitCost / 1000, 0, prior, left));
    }
  }
  chooseMaterial(index: number) {
    const row = this.lines.at(index);
    row.controls.cost.setValue(
      (this.store.data().inventory.find((i) => i.id === row.controls.material.value)?.unitCost ??
        0) / 1000,
    );
  }
  save() {
    const p = this.purchase(),
      v = this.form.getRawValue();
    if (p) {
      const lines = v.lines
        .filter((l) => l.quantity > 0)
        .map((l) => ({
          materialId: l.material,
          quantity: l.quantity,
          batch: l.batch,
          expiry: l.expiry,
          previous: l.previous,
        }));
      void this.submit(
        this.form.valid &&
          lines.length > 0 &&
          v.date >= p.date &&
          lines.every((l) => l.batch.trim() && l.expiry) &&
          v.lines.every((l) => Number.isInteger(l.quantity) && l.quantity <= l.remaining),
        () => this.accounts.receive(this.id, p.id, v.date, lines),
        'Goods received.',
      );
    } else {
      const lines = this.items();
      void this.submit(
        this.form.valid &&
          !!v.supplier &&
          !!v.number.trim() &&
          lines.length > 0 &&
          lines.every((l) => Number.isInteger(l.quantity) && l.quantity > 0),
        () =>
          this.accounts.purchase({
            id: this.id,
            supplierId: v.supplier,
            number: v.number,
            date: v.date,
            lines,
          }),
        'Purchase invoice created.',
      );
    }
  }
}
