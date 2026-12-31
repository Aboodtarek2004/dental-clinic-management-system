import { Component, inject, input, resource } from '@angular/core';
import { LanguageService } from '../../core/i18n/language';

export async function qrPaths(text: string) {
  const { qrcodegen } = await import('../../vendor/qrcodegen');
  const code = qrcodegen.QrCode.encodeText(text, qrcodegen.QrCode.Ecc.MEDIUM);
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
      <p role="alert">
        {{
          i.t(
            source() === 'demo'
              ? 'Unable to display the test code.'
              : 'Unable to display the code. Copy the link instead.'
          )
        }}
      </p>
    } @else if (image.value(); as code) {
      <svg
        role="img"
        [attr.aria-label]="
          i.t(source() === 'demo' ? 'Test QR code' : 'Scan to review this session')
        "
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
      grid-template-columns: minmax(0, 1fr);
      place-items: center;
    }
    svg {
      width: min(100%, 18rem);
      height: auto;
      aspect-ratio: 1;
      forced-color-adjust: none;
      border: 1px solid var(--line);
      border-radius: 14px;
    }
  `,
})
export class ReviewQr {
  readonly source = input.required<'demo' | { url: string }>();
  readonly i = inject(LanguageService);
  readonly image = resource({
    params: () => {
      const source = this.source();
      // Only the explicit offline preview encodes text. Never substitute a demo for a failed issuance.
      return source === 'demo'
        ? this.i.t(
            'Dental Clinic OS · Test scan successful. Try the review form on the clinic computer.',
          )
        : source.url;
    },
    loader: ({ params }) => qrPaths(params),
  });
}
