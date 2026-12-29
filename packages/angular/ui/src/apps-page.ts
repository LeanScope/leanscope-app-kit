import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  AppsError,
  LEANSCOPE_CONFIG,
  LeanScopeAppsService,
  LeanScopeAuthService,
  LeanScopeLaunch,
  appAddressParams,
  opensAt,
  supportModeOf,
  type AppSummary,
} from '@leanscope/app-kit-angular';
import { BrandService, DsButton, DsLoadingLine } from '@leanscope/app-kit-angular/design-system';
import { AccountMenu } from './account-menu';

const TEXT = {
  en: {
    title: 'What would you like to open?',
    here: 'Apps that open at',
    loading: 'Reading your repositories. This can take a moment …',
    noneHere:
      'None of your apps opens at this address. In LeanScope, set it as `uiBaseUrl` on the theme of an app resource of its own for this address, and reload this page.',
    none: 'No app is set up in any of your repositories. In LeanScope, create a resource of the type “Custom Agentic Session App”.',
    showAll: 'Show all apps',
    connect: 'Connect to a running session',
    noApps: 'This agent server does not know apps yet (GET /api/v1/apps is missing).',
    failed: 'The apps could not be read.',
  },
  de: {
    title: 'Was möchten Sie öffnen?',
    here: 'Apps an der Adresse',
    loading: 'Ihre Repositories werden gelesen. Das kann einen Moment dauern …',
    noneHere:
      'Keine Ihrer Apps öffnet sich an dieser Adresse. Legen Sie in LeanScope eine eigene App-Ressource für diese Adresse an, tragen Sie sie als `uiBaseUrl` im Theme der App ein und laden Sie diese Seite neu.',
    none: 'In keinem Ihrer Repositories ist eine App eingerichtet. Legen Sie in LeanScope eine Ressource vom Typ „Custom Agentic Session App“ an.',
    showAll: 'Alle Apps zeigen',
    connect: 'Mit laufender Session verbinden',
    noApps: 'Dieser Agent-Server kennt noch keine Apps (GET /api/v1/apps fehlt).',
    failed: 'Die Apps konnten nicht gelesen werden.',
  },
} as const;

/** The app resources of one repository. */
interface RepositoryGroup {
  repositoryId: number;
  name: string;
  apps: AppSummary[];
}

/**
 * The apps to start here, after the login: one tile per app resource (Custom Agentic Session App)
 * whose theme names the address this app runs at as its `uiBaseUrl`, in every repository the user
 * reaches. A tile opens the app's address (`/?repo=<repositoryId>&app=<_guid>`), which launches that
 * app's session, so the page knows its app just as when LeanScope opens it.
 *
 * It suits as the start page of an app opened directly, in local development above all:
 *
 *   { path: '', pathMatch: 'full', canMatch: [entryVariantGuard('apps')], canActivate: [authGuard],
 *     loadComponent: () => import('@leanscope/app-kit-angular/ui').then((m) => m.AppsPage) }
 *
 * Inputs, also as the route's `data` (with `withComponentInputBinding()`): `scope: 'all'` lists the
 * apps of every address and opens an only one right away; `connectLink: true` links to the page for
 * a session token (`/?variant=token`); `language` overrides the locale's (German for `de`, else
 * English).
 */
@Component({
  selector: 'ls-apps-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AccountMenu, DsButton, DsLoadingLine, RouterLink],
  template: `
    <main>
      <header>
        <img class="logo" [src]="brand().wordmark ?? brand().logo" [alt]="brand().name" />
        <ls-account-menu />
      </header>

      <h1>{{ text().title }}</h1>
      @if (!all()) {
        <p class="here">{{ text().here }} {{ address }}</p>
      }

      @if (error(); as message) {
        <p class="error" role="alert">{{ message }}</p>
      } @else if (groups() === null) {
        <p class="hint busy" aria-live="polite"><ds-loading-line />{{ text().loading }}</p>
      } @else if (groups()!.length === 0) {
        <p class="hint">{{ list()!.length ? text().noneHere : text().none }}</p>
        @if (list()!.length) {
          <button ds-button type="button" class="show-all" (click)="widened.set(true)">{{ text().showAll }}</button>
        }
      } @else {
        @for (group of groups(); track group.repositoryId) {
          <section [attr.aria-label]="group.name">
            <h2>{{ group.name }}</h2>
            <ul>
              @for (app of group.apps; track app._guid) {
                <li>
                  <button type="button" class="tile" (click)="open(app)">
                    @if (app.imageUrl) {
                      <img [src]="app.imageUrl" alt="" />
                    }
                    <span class="title">{{ app.title }}</span>
                    @if (app.description) {
                      <span class="description">{{ app.description }}</span>
                    }
                  </button>
                </li>
              }
            </ul>
          </section>
        }
      }

      @if (connectLink()) {
        <p class="connect"><a routerLink="/" [queryParams]="{ variant: 'token' }">{{ text().connect }}</a></p>
      }
    </main>
  `,
  styles: `
    :host {
      display: block;
      background: var(--page-background);
      color: var(--color-text);
    }
    main {
      display: grid;
      align-content: start;
      gap: var(--space-4);
      box-sizing: border-box;
      max-width: 64rem;
      min-height: 100dvh;
      margin: 0 auto;
      padding: var(--space-6) var(--space-4);
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-3);
    }
    .logo {
      width: auto;
      height: 2rem;
    }
    h1 {
      margin: var(--space-4) 0 0;
      font-size: var(--text-lg);
    }
    h2 {
      margin: var(--space-2) 0;
      color: var(--color-muted);
      font-size: var(--text-sm);
      font-weight: 600;
    }
    ul {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
      gap: var(--space-3);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .tile {
      display: grid;
      align-content: start;
      gap: var(--space-2);
      width: 100%;
      height: 100%;
      padding: var(--space-4);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      background: var(--color-surface);
      color: var(--color-text);
      font: inherit;
      text-align: start;
      cursor: pointer;
      box-shadow: var(--elevation-1);
    }
    .tile:hover,
    .tile:focus-visible {
      box-shadow: var(--elevation-2);
    }
    .tile img {
      width: 100%;
      aspect-ratio: 16 / 9;
      object-fit: cover;
      border-radius: var(--radius-sm);
    }
    .title {
      font-weight: 600;
    }
    .description {
      color: var(--color-muted);
      font-size: var(--text-sm);
    }
    .connect {
      margin: 0;
      font-size: var(--text-sm);
    }
    .connect a {
      color: var(--color-text);
    }
    .here {
      margin: 0;
      color: var(--color-muted);
      font-size: var(--text-sm);
    }
    .show-all {
      justify-self: start;
    }
    .hint {
      margin: 0;
      color: var(--color-muted);
    }
    .busy {
      display: flex;
      align-items: center;
      gap: var(--space-3);
    }
    .busy ds-loading-line {
      --loading-line-height: 1.5em;
      flex: none;
      color: var(--color-accent);
    }
    .error {
      margin: 0;
      color: var(--color-danger);
    }
  `,
})
export class AppsPage implements OnInit {
  private readonly auth = inject(LeanScopeAuthService);
  private readonly apps = inject(LeanScopeAppsService);
  private readonly launch = inject(LeanScopeLaunch);
  private readonly router = inject(Router);
  private readonly locale = inject(LEANSCOPE_CONFIG, { optional: true })?.locale;
  protected readonly brand = inject(BrandService).brand;
  /** Where this app runs. */
  protected readonly address = inject(DOCUMENT).baseURI;

  /** `all`: the apps of every address, not only of this one. */
  readonly scope = input<'here' | 'all' | undefined>();
  /** Link to the page that joins a running session. */
  readonly connectLink = input<boolean | undefined>();
  /** The page's language, when it is not the one of the app's locale. */
  readonly language = input<string | undefined>();

  protected readonly text = computed(() =>
    (this.language() || this.locale)?.toLowerCase().startsWith('de') ? TEXT.de : TEXT.en,
  );
  /** The user asked for all apps, as none opens here. */
  protected readonly widened = signal(false);
  protected readonly all = computed(() => this.scope() === 'all' || this.widened());
  /** Every app the user reaches; `null` while they are read. */
  protected readonly list = signal<AppSummary[] | null>(null);
  protected readonly error = signal<string | null>(null);
  /** The tiles by repository; `null` while they are read. */
  protected readonly groups = computed<RepositoryGroup[] | null>(() => {
    const list = this.list();
    if (list === null) return null;
    const groups = new Map<number, RepositoryGroup>();
    for (const app of this.all() ? list : list.filter((a) => opensAt(a, this.address))) {
      const group = groups.get(app.repositoryId) ?? {
        repositoryId: app.repositoryId,
        name: app.repositoryName?.trim() || `Repository ${app.repositoryId}`,
        apps: [],
      };
      group.apps.push(app);
      groups.set(app.repositoryId, group);
    }
    return [...groups.values()];
  });

  ngOnInit(): void {
    // A session opened earlier in this tab is not the one picked here.
    this.launch.forget();
    void this.load();
  }

  protected open(app: AppSummary): void {
    // The list keeps the support mode it was opened with (`?supportMode=…`).
    const supportMode = supportModeOf(this.router.url.split('#')[0].split('?')[1] ?? '');
    void this.router.navigate(['/'], {
      queryParams: appAddressParams({ repositoryId: app.repositoryId, app: app._guid, supportMode }),
    });
  }

  private async load(): Promise<void> {
    try {
      const apps = await this.apps.list();
      // Among all apps, an only one leaves nothing to pick.
      if (this.scope() === 'all' && apps.length === 1) return this.open(apps[0]);
      this.list.set(apps);
    } catch (err) {
      // The login ran out, and nothing here works without one.
      if (!this.auth.signedIn()) {
        void this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
        return;
      }
      this.error.set(
        err instanceof AppsError && err.status === 404
          ? this.text().noApps
          : `${this.text().failed} ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
