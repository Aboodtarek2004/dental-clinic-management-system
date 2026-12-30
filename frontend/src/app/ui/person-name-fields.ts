import { Component, inject } from '@angular/core';
import {
  ControlContainer,
  FormControl,
  FormGroupDirective,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { LanguageService } from '../core/i18n/language';
import { namePartLimit } from '../core/person-name';

export function nameControls() {
  const part = () =>
    new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.pattern(/\S/),
        Validators.maxLength(namePartLimit),
      ],
    });
  return { firstName: part(), middleName: part(), lastName: part() };
}

@Component({
  selector: 'ui-person-name-fields',
  imports: [ReactiveFormsModule],
  viewProviders: [{ provide: ControlContainer, useExisting: FormGroupDirective }],
  template: `
    <label>
      <span>{{ i18n.t('First name') }}</span>
      <input
        dir="auto"
        formControlName="firstName"
        required
        [maxlength]="limit"
        autocomplete="off"
      />
    </label>
    <label>
      <span>{{ i18n.t('Middle name') }}</span>
      <input
        dir="auto"
        formControlName="middleName"
        required
        [maxlength]="limit"
        autocomplete="off"
      />
    </label>
    <label>
      <span>{{ i18n.t('Last name') }}</span>
      <input
        dir="auto"
        formControlName="lastName"
        required
        [maxlength]="limit"
        autocomplete="off"
      />
    </label>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
    }
    label,
    input {
      min-width: 0;
    }
    span::after {
      content: ' *';
      color: var(--negative);
    }
    label input.ng-invalid.ng-touched {
      border-color: var(--negative);
    }
    @media (max-width: 480px) {
      :host {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class PersonNameFields {
  readonly i18n = inject(LanguageService);
  readonly limit = namePartLimit;
}
