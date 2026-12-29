import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { LeanScopeSessionService } from '@leanscope/app-kit-angular';
import type { DsStatusState } from '@leanscope/app-kit-angular/design-system';
import { SessionLed } from './session-led';

/**
 * The session's connection light: an LED without a text. What its colour means is read out, and
 * stands in the hover tip, above what `[lsSessionLed]` shows there (time left, QR code; Shift:
 * versions and server log).
 *
 * Usage: `<ls-session-light state="ready" label="Bereit" appName="Dashboard" [appVersion]="version" />`
 */
@Component({
  selector: 'ls-session-light',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SessionLed],
  template: `
    <span
      class="light"
      lsSessionLed
      [attr.data-state]="state()"
      [session]="session()"
      [note]="title() || label()"
      [appName]="appName()"
      [appVersion]="appVersion()"
      ><span class="led"></span><span class="sr-only" role="status">{{ label() }}</span></span
    >
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
    /* Larger than the dot, so it is easy to hit; as large as the icon buttons next to it. */
    .light {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 2.25rem;
      height: 2.25rem;
    }
    .led {
      width: 0.625rem;
      height: 0.625rem;
      border-radius: var(--radius-pill);
      background: var(--color-muted);
    }
    [data-state='ready'] .led {
      background: var(--color-success);
    }
    [data-state='thinking'] .led {
      background: var(--color-accent);
      animation: pulse 1s var(--ease-standard) infinite alternate;
    }
    [data-state='error'] .led {
      background: var(--color-danger);
    }
    [data-state='demo'] .led {
      background: var(--color-warning);
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    @keyframes pulse {
      from {
        opacity: 0.4;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .led {
        animation: none !important;
      }
    }
  `,
})
export class SessionLight {
  readonly state = input.required<DsStatusState>();
  /** What the state means, in a word or two. */
  readonly label = input.required<string>();
  /** A longer explanation for the hover tip, instead of the label. */
  readonly title = input<string | null | undefined>(null);
  /** The session it is about; without one, the app's own. */
  readonly session = input<LeanScopeSessionService | null>();
  readonly appName = input('App');
  readonly appVersion = input<string | null>(null);
}
