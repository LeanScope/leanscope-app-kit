import { ChangeDetectionStrategy, Component, DestroyRef, Injector, computed, inject, input, signal } from '@angular/core';
import {
  LEANSCOPE_CONFIG,
  LeanScopeSessionService,
  formatSessionCountdown,
  isLoopbackUrl,
  sessionHandoffUrl,
  sessionRemainingFraction,
} from '@leanscope/app-kit-angular';
import { SessionDonut } from './session-donut';

/**
 * Adds a hover tip to the element that shows the session's connection LED (as in the agent server UI):
 * - hover: how long the session still runs (countdown ring + live countdown) and a QR code that
 *   opens this page with the same session on a phone; `note` goes above them;
 * - Shift + hover: the app's and the agent server's version;
 * - Shift + click: opens this session's server log in a new tab (needs `agentUiUrl`).
 *
 * Usage: `<span lsSessionLed appName="Dashboard" [appVersion]="version">Ready</span>`; the host
 * keeps its own LED styling. The texts are German for a `de` locale (LEANSCOPE_CONFIG), else English.
 * The QR code needs the optional peer dependency `qrcode`; without it the tip shows no code.
 */
@Component({
  selector: '[lsSessionLed]',
  imports: [SessionDonut],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.ls-led-armed]': 'armed()',
    '(mouseenter)': 'enter($event)',
    '(mousemove)': 'shift.set($event.shiftKey)',
    '(mouseleave)': 'leave()',
    '(click)': 'click($event)',
    '(window:keydown)': 'key($event)',
    '(window:keyup)': 'key($event)',
    // A release outside the page is never seen, so leaving the page disarms.
    '(window:blur)': 'shift.set(false)',
  },
  template: `
    <ng-content />
    @if (versions(); as versions) {
      <span class="ls-led-tip" role="tooltip">
        <span>{{ versions }}</span>
        @if (armed()) {
          <span class="hint">{{ text.openLog }}</span>
        }
      </span>
    } @else if (hovered() && !shift() && (note() || countdown())) {
      <span class="ls-led-tip" role="tooltip">
        @if (note()) {
          <span class="note">{{ note() }}</span>
        }
        @if (countdown(); as countdown) {
          <span class="countdown">
            @if (fraction() !== null) {
              <ls-session-donut [fraction]="fraction()!" />
            }
            <span>{{ countdown }}</span>
          </span>
        }
        @if (!qrFailed() && handoff(); as handoff) {
          <span class="handoff">
            @if (qr()?.url === handoff.url) {
              <img class="qr" [src]="qr()!.src" width="132" height="132" [alt]="text.qrAlt" />
            } @else {
              <span class="qr qr-pending"></span>
            }
            <span class="hint">{{ text.scan }}</span>
            @if (handoff.loopback) {
              <span class="hint warn">{{ text.loopback }}</span>
            }
          </span>
        }
      </span>
    }
  `,
  styles: `
    :host {
      position: relative;
    }
    :host(.ls-led-armed) {
      cursor: pointer;
    }
    .ls-led-tip {
      position: absolute;
      top: calc(100% + 0.5rem);
      right: 0;
      z-index: 20;
      display: grid;
      gap: 0.125rem;
      padding: 0.375rem 0.625rem;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      background: var(--color-surface);
      color: var(--color-text);
      box-shadow: var(--elevation-2);
      font-size: var(--text-xs);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      width: max-content;
      white-space: nowrap;
      pointer-events: none;
    }
    .note {
      max-width: 18rem;
      white-space: normal;
    }
    .countdown {
      display: inline-flex;
      gap: 0.375rem;
      align-items: center;
    }
    .handoff {
      display: grid;
      justify-items: center;
      gap: 0.25rem;
      margin-top: 0.25rem;
      padding-top: 0.5rem;
      border-top: 1px solid var(--color-border);
      white-space: normal;
      text-align: center;
      max-width: 11rem;
    }
    .qr {
      display: block;
      width: 132px;
      height: 132px;
      border-radius: var(--radius-sm);
      /* Phones read dark-on-light codes best, also in dark mode. */
      background: #fff; /* brand-ok: a QR code needs a light ground to scan */
    }
    .qr-pending {
      background: var(--color-surface-sunken);
    }
    .hint {
      color: var(--color-muted);
      font-weight: 400;
    }
    .warn {
      color: var(--color-danger);
    }
  `,
})
export class SessionLed {
  private readonly injector = inject(Injector);
  protected readonly text = inject(LEANSCOPE_CONFIG, { optional: true })?.locale?.toLowerCase().startsWith('de') ? TEXT.de : TEXT.en;

  /** The session the LED is about; without one, the app's own (`LeanScopeSessionService` in root). */
  readonly session = input<LeanScopeSessionService | null>();
  /** What the LED's colour means, as the tip's first line (an LED without a text of its own). */
  readonly note = input<string | null>(null);
  /** This app's name, shown on Shift-hover before its version. */
  readonly appName = input('App');
  /** This app's version, shown on Shift-hover next to the server's. */
  readonly appVersion = input<string | null>(null);

  private readonly shown = computed(() => this.session() ?? this.injector.get(LeanScopeSessionService));
  protected readonly hovered = signal(false);
  protected readonly shift = signal(false);
  private readonly now = signal(Date.now());
  private timer: ReturnType<typeof setInterval> | undefined;

  /** Shift held over the LED, with a log to open. */
  protected readonly armed = computed(
    () => this.hovered() && this.shift() && this.shown().diagnosticsUrl() !== null,
  );

  /** Shift-hover: the app's and the server's version. */
  protected readonly versions = computed(() => {
    if (!this.hovered() || !this.shift()) return null;
    const app = this.appVersion();
    const server = this.shown().serverVersion();
    return [app && `${this.appName()} v${app}`, `Agent Server ${server ? `v${server}` : this.text.versionUnknown}`]
      .filter(Boolean)
      .join(' · ');
  });

  /** Hover: how long the session still runs; nothing once it is over, or while that is unknown. */
  protected readonly countdown = computed(() => {
    const shown = this.shown();
    if (!this.hovered() || this.shift() || !shown.session() || !shown.deadlineKnown()) return null;
    if (shown.state() === 'ended' || shown.state() === 'error') return null;
    const left = formatSessionCountdown(this.shown().expiresAt(), this.now());
    return left === null ? this.text.noLimit : `${this.text.endsIn} ${left}`;
  });

  /** Share of the session's lifetime left, for the ring; null without a deadline. */
  protected readonly fraction = computed(() =>
    sessionRemainingFraction(this.shown().expiresAt(), this.shown().startedAt(), this.now()),
  );

  /** The link that opens this page with the same session on another device. */
  protected readonly handoff = computed(() => {
    const url = sessionHandoffUrl(this.shown().session()?.sessionToken ?? '');
    return url ? { url, loopback: isLoopbackUrl(url) } : null;
  });

  /** The QR code of the last handoff link, as an image source; drawn once per link. */
  protected readonly qr = signal<{ url: string; src: string } | null>(null);

  /** The code could not be drawn (e.g. no `qrcode` installed): the tip leaves it out. */
  protected readonly qrFailed = signal(false);

  constructor() {
    inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
  }

  protected enter(event: MouseEvent): void {
    // Seeded from the mouse event, so arriving with Shift already down arms at once.
    this.shift.set(event.shiftKey);
    this.hovered.set(true);
    this.now.set(Date.now());
    void this.drawQr();
    clearInterval(this.timer);
    this.timer = setInterval(() => this.now.set(Date.now()), 1000);
  }

  /** Draws the QR code for the current handoff link, unless it is drawn already. */
  private async drawQr(): Promise<void> {
    const url = this.handoff()?.url;
    if (!url || this.qr()?.url === url) return;
    try {
      // Loaded on first hover, so the QR library stays out of the initial bundle.
      const { toString } = qrLibraryOf(await import('qrcode'));
      const svg = await toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
      if (this.handoff()?.url === url) {
        this.qr.set({ url, src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` });
      }
    } catch (error) {
      // No QR code; the countdown still shows.
      this.qrFailed.set(true);
      console.warn('[ls-session-led] The QR code could not be drawn.', error);
    }
  }

  protected leave(): void {
    this.hovered.set(false);
    this.shift.set(false);
    clearInterval(this.timer);
  }

  protected key(event: KeyboardEvent): void {
    if (this.hovered()) this.shift.set(event.shiftKey);
  }

  protected click(event: MouseEvent): void {
    const url = this.shown().diagnosticsUrl();
    if (!event.shiftKey || !url) return;
    event.preventDefault();
    openInNewTab(url);
  }
}

const TEXT = {
  en: {
    openLog: 'Shift-click opens the server log in a new tab',
    qrAlt: 'QR code with the link to this session',
    scan: 'Scan to continue on your phone',
    loopback: 'Runs on localhost: a phone cannot reach this address.',
    versionUnknown: 'version unknown',
    noLimit: 'Session without a time limit',
    endsIn: 'Session ends in',
  },
  de: {
    openLog: 'Shift-Klick öffnet das Server-Log in einem neuen Tab',
    qrAlt: 'QR-Code mit dem Link zu dieser Sitzung',
    scan: 'Scannen, um auf dem Handy weiterzumachen',
    loopback: 'Läuft auf localhost: ein Handy erreicht diese Adresse nicht.',
    versionUnknown: 'Version unbekannt',
    noLimit: 'Sitzung ohne Zeitlimit',
    endsIn: 'Sitzung endet in',
  },
} as const;

/**
 * `qrcode` is a CommonJS package: depending on the bundler, `import()` has its functions as named
 * exports, or (Angular's production build) only on `default`.
 */
export function qrLibraryOf(module: QrLibrary | { default: QrLibrary }): QrLibrary {
  return 'default' in module ? module.default : module;
}

type QrLibrary = Pick<typeof import('qrcode'), 'toString'>;

/**
 * Shift+click means "new window" to the browser, and a `window.open()` from that click inherits
 * the Shift. A fresh synthetic click on a `_blank` link carries no modifiers, so it opens a tab,
 * and it still runs inside the real click's user gesture, so popup blockers let it through.
 */
function openInNewTab(url: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener';
  link.click();
}
