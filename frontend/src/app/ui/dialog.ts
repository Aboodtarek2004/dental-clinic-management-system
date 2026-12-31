import {
  AfterViewInit,
  Component,
  inject,
  ElementRef,
  input,
  OnDestroy,
  output,
  viewChild,
} from '@angular/core';
import { LanguageService } from '../core/i18n/language';
import { Icon } from './icon';
let nextDialog = 0;
@Component({
  selector: 'ui-dialog',
  imports: [Icon],
  template: `<dialog
    #surface
    class="dialog"
    [class.wide]="wide()"
    [attr.aria-labelledby]="titleId"
    (cancel)="$event.preventDefault(); dismissed.emit()"
    (click)="backdrop($event)"
  >
    <div class="dialog-body">
      <div class="dialog-heading">
        <h2 [id]="titleId">
          <ng-content select="[dialogTitle]">{{ heading() }}</ng-content>
        </h2>
        <button
          class="icon-button"
          type="button"
          [attr.aria-label]="i18n.t('Close dialog')"
          (click)="dismissed.emit()"
        >
          <ui-icon name="close" />
        </button>
      </div>
      <ng-content />
    </div>
  </dialog>`,
})
export class Dialog implements AfterViewInit, OnDestroy {
  readonly i18n = inject(LanguageService);
  readonly heading = input.required<string>();
  readonly wide = input(false);
  readonly dismissed = output<void>();
  readonly titleId = 'dialog-title-' + ++nextDialog;
  private readonly surface = viewChild<ElementRef<HTMLDialogElement>>('surface');
  ngAfterViewInit(): void {
    this.surface()?.nativeElement.showModal();
  }
  ngOnDestroy(): void {
    this.surface()?.nativeElement.close();
  }
  backdrop(event: MouseEvent): void {
    if (event.target === this.surface()?.nativeElement) this.dismissed.emit();
  }
}
