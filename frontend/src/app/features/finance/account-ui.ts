import { Component, computed, Directive, inject, input, output, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AccountStore } from '../../core/account-store';
import { ClinicStore, errorText } from '../../core/clinic-store';
import { LanguageService } from '../../core/i18n/language';
import { Icon } from '../../ui/icon';
import { Feedback } from '../../ui/feedback';

import { activePage, financeNavigation } from '../../core/navigation';
const inventoryLinks = [
  ['Materials', '/inventory', 'box'],
  ['Stock movements', '/inventory/movements', 'activity'],
  ['Purchases', '/inventory/purchases', 'receipt'],
  ['Suppliers', '/inventory/suppliers', 'users'],
  ['Supplier payments', '/inventory/payments', 'wallet'],
];
@Component({
  selector: 'account-nav',
  imports: [Icon, RouterLink, RouterLinkActive],
  template: ` <nav class="account-tabs no-print" [attr.aria-label]="i18n.label(area())">
    @for (link of links(); track link[1]) {
      <a
        [routerLink]="link[1]"
        routerLinkActive="active"
        [routerLinkActiveOptions]="activePage"
        ariaCurrentWhenActive="page"
        ><ui-icon art="accent" [name]="link[2]" />{{ i18n.label(link[0]) }}</a
      >
    }
  </nav>`,
})
export class AccountNav {
  readonly activePage = activePage;
  readonly i18n = inject(LanguageService);
  readonly area = input<'Finance' | 'Inventory'>('Finance');
  private readonly store = inject(ClinicStore);
  readonly links = computed(() =>
    this.area() === 'Finance' ? financeNavigation(this.store.commissions()) : inventoryLinks,
  );
}
@Directive()
export abstract class AccountView {
  readonly accounts = inject(AccountStore);
  readonly store = this.accounts.clinic;
  readonly i18n = inject(LanguageService);
  money(n: number) {
    return this.i18n.money(n) + ' ' + this.i18n.t('JOD');
  }
  ref(id: string) {
    return id.length > 20 ? id.slice(0, 8).toUpperCase() : id;
  }
  material(id: string) {
    return this.store.data().inventory.find((i) => i.id === id)?.name ?? id;
  }
  supplier(id: string) {
    return this.store.data().suppliers.find((i) => i.id === id)?.name ?? id;
  }
}
@Directive()
export abstract class PostingDialog extends AccountView {
  readonly dismissed = output<void>();
  readonly busy = signal(false);
  readonly reviewing = signal(false);
  readonly error = signal('');
  private readonly feedback = inject(Feedback);
  async submit(valid: boolean, action: () => Promise<void>, success: string) {
    if (this.busy()) return;
    this.error.set('');
    if (!valid) {
      this.error.set('Check the required fields and amounts.');
      return;
    }
    if (!this.reviewing()) {
      this.reviewing.set(true);
      return;
    }
    this.busy.set(true);
    try {
      await action();
      this.feedback.show(success);
      this.dismissed.emit();
    } catch (e) {
      this.error.set(errorText(e));
      this.reviewing.set(false);
    } finally {
      this.busy.set(false);
    }
  }
}
@Component({
  selector: 'posting-actions',
  template: ` @if (error()) {
      <p class="message error" role="alert">{{ i18n.label(error()) }}</p>
    }
    @if (reviewing()) {
      <p class="message" role="status">{{ i18n.label('Review the details before confirming.') }}</p>
    }
    <div class="form-actions">
      <button type="button" class="btn" [disabled]="busy()" (click)="back.emit()">
        {{ i18n.label(reviewing() ? 'Back' : 'Cancel') }}
      </button>
      <button type="submit" class="btn primary" [disabled]="busy()">
        {{ i18n.label(busy() ? 'Saving…' : reviewing() ? confirm() : 'Review') }}
      </button>
    </div>`,
})
export class PostingActions {
  readonly i18n = inject(LanguageService);
  readonly reviewing = input.required<boolean>();
  readonly busy = input.required<boolean>();
  readonly error = input.required<string>();
  readonly confirm = input.required<string>();
  readonly back = output<void>();
}
