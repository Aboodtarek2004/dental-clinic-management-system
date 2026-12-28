import { Component, input } from '@angular/core';
@Component({
  selector: 'ui-icon',
  host: {
    'aria-hidden': 'true',
    '[attr.data-mark]': 'art() ? name() : null',
    '[attr.data-art]': 'art()',
  },
  template: `<svg viewBox="0 0 24 24" focusable="false">
    <use [attr.href]="(art() === 'duotone' ? 'clinic-marks.svg#' : 'interface.svg#') + name()" />
  </svg>`,
  styles:
    ':host{display:inline-flex;width:1.25em;height:1.25em;flex:none;vertical-align:middle}svg{display:block;width:100%;height:100%}',
})
export class Icon {
  readonly art = input<'duotone' | 'accent'>();
  readonly name = input.required<string>();
}
