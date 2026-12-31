import { Component, inject, computed, input } from '@angular/core';
import { LanguageService } from '../core/i18n/language';
@Component({
  selector: 'ui-badge',
  template: `<span class="badge" [attr.data-tone]="tone()"
    ><i aria-hidden="true"></i>{{ i18n.label(value()) }}</span
  >`,
})
export class Badge {
  readonly i18n = inject(LanguageService);
  readonly value = input.required<string>();
  readonly tone = computed(() => {
    const value = this.value();
    if (
      [
        'Reviewed',
        'With dentist',
        'In stock',
        'Received in full',
        'Active',
        'Paid',
        'Completed',
        'Ready for delivery',
        'Fitted / completed',
        'Delivered to clinic',
      ].includes(value)
    )
      return 'mint';
    if (
      [
        'Awaiting patient review',
        'Pending',
        'Unpaid',
        'Partially paid',
        'Partially received',
        'Not received',
        'Low stock',
        'Expiring soon',
        'Under Review',
        'Due within 7 days',
        'Revision required',
        'Partially Approved',
        'Caries',
        'Calculus',
      ].includes(value)
    )
      return 'amber';
    if (
      [
        'Overdue',
        'Cancelled',
        'No-Show',
        'Rejected',
        'Expired',
        'Inactive',
        'Missing',
        'Extracted',
        'Pulpitis',
        'Fracture',
        'Non-restorable tooth',
      ].includes(value)
    )
      return 'rose';
    if (['Planned', 'Draft', 'In Progress', 'Submitted', 'Crown', 'Root canal'].includes(value))
      return 'violet';
    return 'blue';
  });
}
