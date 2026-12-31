import {
  afterNextRender,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { ControlContainer, FormGroupDirective, ReactiveFormsModule } from '@angular/forms';
import { categoryLabel, categoryLimit, CategoryList, validCategory } from '../core/categories';
import { LanguageService } from '../core/i18n/language';
import { Icon } from './icon';

@Component({
  selector: 'ui-category-field',
  imports: [ReactiveFormsModule, Icon],
  viewProviders: [{ provide: ControlContainer, useExisting: FormGroupDirective }],
  template: `
    @let list = categories();
    @let id = list.kind + '-category';
    <div class="field">
      <div class="heading">
        <label [for]="id">{{ i.t('Category') }}</label>
        <button class="row-link" type="button" [attr.aria-expanded]="adding()" (click)="toggle()">
          <ui-icon [name]="adding() ? 'list' : 'plus'" />
          {{ i.t(adding() ? 'Choose from list' : 'Add category') }}
        </button>
      </div>
      @if (adding()) {
        <input
          #field
          [id]="id"
          formControlName="category"
          dir="auto"
          required
          [maxLength]="limit"
          [placeholder]="i.t('New category name')"
          [attr.aria-describedby]="id + '-hint'"
          autocomplete="off"
        />
        <small [id]="id + '-hint'" aria-live="polite">
          @if (!valid(control.value) && (control.touched || control.dirty)) {
            <span class="invalid">{{ i.t('Enter a category name.') }}</span>
          } @else if (list.find(control.value); as existing) {
            {{
              i.t('Using the existing category “{name}”.', {
                name: label(list.kind, existing, i.language()),
              })
            }}
          } @else {
            {{
              i.t(
                list.kind === 'inventory' ? 'Saved with this material.' : 'Saved with this expense.'
              )
            }}
          }
        </small>
      } @else {
        <select #field [id]="id" formControlName="category" required>
          @for (name of list.options; track name) {
            <option [value]="name" dir="auto">{{ label(list.kind, name, i.language()) }}</option>
          }
        </select>
      }
    </div>
  `,
  styles: `
    :host,
    input,
    select {
      min-width: 0;
    }
    .heading,
    button {
      display: flex;
      align-items: center;
      gap: 0.25rem;
    }
    .heading {
      justify-content: space-between;
      flex-wrap: wrap;
    }
    button {
      font-size: 0.83rem;
      line-height: 1.4;
    }
    button:disabled {
      display: none;
    }
    small {
      font-size: 0.8rem;
      font-weight: 500;
      line-height: 1.5;
      overflow-wrap: anywhere;
    }
    .invalid {
      color: var(--negative);
    }
  `,
})
export class CategoryField {
  readonly i = inject(LanguageService);
  readonly categories = input.required<CategoryList>();
  readonly adding = signal(false);
  readonly label = categoryLabel;
  readonly limit = categoryLimit;
  readonly valid = validCategory;
  private readonly form = inject(FormGroupDirective);
  private readonly injector = inject(Injector);
  private readonly field = viewChild.required<ElementRef<HTMLElement>>('field');
  private previous = '';

  get control() {
    return this.form.control.controls['category'];
  }
  toggle() {
    if (!this.adding()) this.previous = this.control.value;
    this.adding.update((value) => !value);
    this.control.reset(this.adding() ? '' : this.previous);
    afterNextRender(() => this.field().nativeElement.focus(), { injector: this.injector });
  }
}
