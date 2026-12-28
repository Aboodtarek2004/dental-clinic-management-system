import { Component } from '@angular/core';

// The same translucent folds are tinted by the active palette. No images or animation loop.
@Component({
  selector: 'ui-glass-backdrop',
  templateUrl: './glass-backdrop.html',
  styles: `
    :host {
      display: none;
    }
    @media screen {
      :host {
        display: block;
        position: fixed;
        inset: 0;
        z-index: -1;
        pointer-events: none;
        background:
          radial-gradient(
            ellipse at 92% -12%,
            color-mix(in srgb, var(--theme-accent) 24%, transparent),
            transparent 60%
          ),
          radial-gradient(
            ellipse at 6% 40%,
            color-mix(in srgb, var(--chart-3) 25%, transparent),
            transparent 54%
          ),
          radial-gradient(
            ellipse at 84% 103%,
            color-mix(in srgb, var(--chart-2) 21%, transparent),
            transparent 58%
          ),
          var(--canvas);
      }
      svg {
        display: block;
        width: 100%;
        height: 100%;
        opacity: var(--wallpaper-strength, 0.67);
      }
    }
    @media (forced-colors: active) {
      :host {
        display: none;
      }
    }
  `,
})
export class GlassBackdrop {}
