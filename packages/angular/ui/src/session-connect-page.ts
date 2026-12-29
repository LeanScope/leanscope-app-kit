import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import {
  LEANSCOPE_CONFIG,
  LEANSCOPE_REDIRECT,
  LeanScopeLaunch,
  type SessionConnectResult,
} from '@leanscope/app-kit-angular';
import { BrandService, DsButton, DsIcon } from '@leanscope/app-kit-angular/design-system';
import { AccountMenu } from './account-menu';

const TEXT = {
  en: {
    title: 'Connect to a running session',
    direct: 'You normally open this app from LeanScope. Here you can join a session that is already running.',
    hint: 'Paste the session token or the whole address of the running session. It is kept in this browser tab only.',
    label: 'Session token or session address',
    showLabel: 'Show the input',
    hideLabel: 'Hide the input',
    connect: 'Connect',
    busy: 'Connecting …',
    invalid: 'There is no session token in this input.',
    gone: 'Session not found. It may be over, or it runs on another server.',
    unreachable: 'The server could not be reached. Please try again.',
    blocked:
      'This browser blocks the storage of this tab, so the session cannot be kept. Allow site data for this page and try again.',
  },
  de: {
    title: 'Mit laufender Session verbinden',
    direct:
      'Normalerweise wird diese App aus LeanScope heraus geöffnet. Hier geht es direkt zu einer Session, die schon läuft.',
    hint: 'Session-Token oder ganze Adresse der laufenden Session einfügen. Die Eingabe bleibt nur in diesem Browser-Tab.',
    label: 'Session-Token oder Session-Adresse',
    showLabel: 'Eingabe zeigen',
    hideLabel: 'Eingabe verbergen',
    connect: 'Verbinden',
    busy: 'Wird verbunden …',
    invalid: 'Die Eingabe enthält keinen Session-Token.',
    gone: 'Session nicht gefunden. Sie ist vielleicht beendet oder läuft auf einem anderen Server.',
    unreachable: 'Der Server ist nicht erreichbar. Bitte noch einmal versuchen.',
    blocked:
      'Dieser Browser blockiert den Speicher dieses Tabs, die Session kann deshalb nicht gehalten werden. Bitte Websitedaten für diese Seite erlauben und noch einmal versuchen.',
  },
} as const;

/**
 * Joins a running session with its token, or with its whole address, pasted into a masked field.
 * The token never gets onto the app's address, into its history or into a web server's log.
 *
 *   { path: 'connect', loadComponent: () => import('@leanscope/app-kit-angular/ui').then((m) => m.SessionConnectPage) }
 *
 * The route needs no guard: the token is the authorization. An app with `loginRequired` puts
 * `authGuard` on it, so the login comes first and the session opens right away. Once the session is found, the page
 * loads the app's start page anew, which continues the session from the tab's storage
 * (`LeanScopeLaunch.capture()`), just as it does for `?sessionToken=`.
 *
 * It also serves as the start page of an app opened directly: it then says that apps are normally
 * opened from LeanScope. Whoever is signed in finds the account menu at the top right.
 *
 * German for a `de` locale (LEANSCOPE_CONFIG), else English; `language` overrides it, also as the
 * route's `data` (with `withComponentInputBinding()`).
 */
@Component({
  selector: 'ls-session-connect-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AccountMenu, DsButton, DsIcon],
  template: `
    <main>
      <ls-account-menu class="account" />
      <!-- The field has no name: even a submit without the app would not put it on the address. -->
      <form class="card" (submit)="connect($event)">
        <img class="logo" [src]="brand().wordmark ?? brand().logo" [alt]="brand().name" />
        <h1>{{ text().title }}</h1>
        @if (!launch.address()) {
          <p class="hint direct">{{ text().direct }}</p>
        }
        <p class="hint" id="ls-connect-hint">{{ text().hint }}</p>

        <label for="ls-connect-token">{{ text().label }}</label>
        <div class="field">
          <input
            #field
            id="ls-connect-token"
            [type]="shown() ? 'text' : 'password'"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            aria-describedby="ls-connect-hint"
            [attr.aria-invalid]="problem() === 'invalid' || problem() === 'gone' ? true : null"
            (input)="problem.set(null)"
          />
          <button
            ds-button
            variant="ghost"
            size="icon"
            type="button"
            class="toggle"
            aria-controls="ls-connect-token"
            [attr.aria-label]="shown() ? text().hideLabel : text().showLabel"
            [title]="shown() ? text().hideLabel : text().showLabel"
            (click)="shown.set(!shown())"
          >
            <ds-icon [name]="shown() ? 'eye-off' : 'eye'" />
          </button>
        </div>

        @if (problem(); as reason) {
          <p class="error" role="alert">{{ text()[reason] }}</p>
        }

        <button ds-button type="submit" class="submit" [disabled]="busy()">
          {{ busy() ? text().busy : text().connect }}
        </button>
      </form>
    </main>
  `,
  styles: `
    main {
      position: relative;
      display: grid;
      grid-template-columns: min(100%, 26rem);
      place-content: center;
      box-sizing: border-box;
      min-height: 100dvh;
      padding: var(--space-4);
      background: var(--page-background);
      color: var(--color-text);
    }
    .account {
      position: absolute;
      top: var(--space-4);
      right: var(--space-4);
    }
    .card {
      display: grid;
      gap: var(--space-2);
      padding: var(--space-6);
      border-radius: var(--radius-md);
      background: var(--color-surface);
      box-shadow: var(--elevation-2);
    }
    .logo {
      justify-self: start;
      max-width: 100%;
      height: 2rem;
      margin-bottom: var(--space-3);
    }
    h1 {
      margin: 0;
      font-size: var(--text-lg);
    }
    .hint {
      margin: 0 0 var(--space-3);
      color: var(--color-muted);
      font-size: var(--text-sm);
    }
    .hint.direct {
      margin-bottom: 0;
      color: var(--color-text);
    }
    label {
      font-size: var(--text-sm);
      font-weight: 600;
    }
    .field {
      position: relative;
      display: flex;
    }
    .toggle {
      position: absolute;
      top: 0.125rem;
      right: 0.125rem;
      color: var(--color-muted);
    }
    input {
      flex: 1;
      box-sizing: border-box;
      min-width: 0;
      min-height: 2.5rem;
      padding: 0 2.625rem 0 var(--space-3);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      background: var(--color-surface);
      color: var(--color-text);
      font: inherit;
    }
    input[aria-invalid] {
      border-color: var(--color-danger);
    }
    .error {
      margin: 0;
      color: var(--color-danger);
      font-size: var(--text-sm);
    }
    .submit {
      margin-top: var(--space-3);
    }
  `,
})
export class SessionConnectPage {
  private readonly doc = inject(DOCUMENT);
  protected readonly launch = inject(LeanScopeLaunch);
  private readonly redirect = inject(LEANSCOPE_REDIRECT);
  private readonly locale = inject(LEANSCOPE_CONFIG, { optional: true })?.locale;
  protected readonly brand = inject(BrandService).brand;

  /** The page's language, when it is not the one of the app's locale. */
  readonly language = input<string | undefined>();

  protected readonly text = computed(() =>
    (this.language() || this.locale)?.toLowerCase().startsWith('de') ? TEXT.de : TEXT.en,
  );
  protected readonly shown = signal(false);
  protected readonly busy = signal(false);
  /** Why the last try did not connect. */
  protected readonly problem = signal<Exclude<SessionConnectResult, 'connected'> | null>(null);
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  constructor() {
    afterNextRender(() => this.field().nativeElement.focus());
  }

  protected async connect(event: Event): Promise<void> {
    event.preventDefault();
    if (this.busy()) return;
    this.busy.set(true);
    this.problem.set(null);
    const result = await this.launch.connect(this.field().nativeElement.value);
    if (result === 'connected') {
      // Still busy: the page is about to go.
      this.redirect(this.doc.baseURI);
      return;
    }
    this.busy.set(false);
    this.problem.set(result);
    this.field().nativeElement.focus();
  }
}
