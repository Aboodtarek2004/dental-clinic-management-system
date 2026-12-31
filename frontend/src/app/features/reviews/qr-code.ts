import { Component, inject, input, resource } from '@angular/core';
import { LanguageService } from '../../core/i18n/language';

export async function qrPaths(link: string) {
  const { qrcodegen } = await import('../../vendor/qrcodegen');
  const code = qrcodegen.QrCode.encodeText(link, qrcodegen.QrCode.Ecc.MEDIUM);
  const side = code.size + 8;
  let path = '';
  for (let y = 0; y < code.size; y++) {
    for (let x = 0; x < code.size; x++) {
      if (code.getModule(x, y)) path += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z';
    }
  }
  return { path, viewBox: '0 0 ' + side + ' ' + side };
}

@Component({
  selector: 'review-qr',
  template: `@if (image.error()) {
      <p role="alert">{{ i.t('Unable to display the code. Copy the link instead.') }}</p>
    } @else if (image.value(); as code) {
      <svg
        role="img"
        [attr.aria-label]="i.t('Scan to review this session')"
        [attr.viewBox]="code.viewBox"
        shape-rendering="crispEdges"
      >
        <rect width="100%" height="100%" fill="white" />
        <path [attr.d]="code.path" fill="#07152c" />
      </svg>
    } @else {
      <p role="status">{{ i.t('Preparing code…') }}</p>
    }`,
  styles: `
    :host {
      display: grid;
      justify-items: center;
    }
    svg {
      width: min(100%, 18rem);
      aspect-ratio: 1;
      border: 1px solid var(--line);
      border-radius: 14px;
    }
  `,
})
export class ReviewQr {
  readonly link = input.required<string>();
  readonly i = inject(LanguageService);
  readonly image = resource({ params: () => this.link(), loader: ({ params }) => qrPaths(params) });
}
