import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { LeanScopeLaunch, appAddressParams } from '@leanscope/app-kit-angular';
import { BrandService, DsIcon } from '@leanscope/app-kit-angular/design-system';
import { AccountMenu } from './account-menu';
import { SessionLight } from './session-light';
import { ShellContext } from './shell-context';

/**
 * The application shell: a header with the brand's logo, a breadcrumb, the session's light, the
 * LeanScope logo and the account, and the page below it.
 *
 * It is one parent route; its children are the pages:
 *
 *   { path: '', loadComponent: () => import('@leanscope/app-kit-angular/ui').then((m) => m.AppShell), children: [ … ] }
 *
 * Pages never import it. They only write to `ShellContext` (`crumbs`, `status`), and in embedded
 * mode (inside an iframe, or `?embedded`) it renders nothing but the page. A page fills the shell
 * with `height: 100%`. The header does not print, and the page then takes the height it needs.
 *
 * The LeanScope logo is the app's own file, `public/leanscope-logo.svg`.
 */
@Component({
  selector: 'ls-app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AccountMenu, DsIcon, RouterLink, RouterOutlet, SessionLight],
  host: { '[class.embedded]': 'shell.embedded' },
  template: `
    @if (!shell.embedded) {
      <header class="header">
        <a routerLink="/" [queryParams]="start()" (click)="home($event)" class="logo" [attr.aria-label]="brand().name + ' – Start'">
          @if (brand().wordmark; as wordmark) {
            <img [src]="wordmark" [alt]="brand().name" />
          } @else {
            <img class="mark" [src]="brand().logo" alt="" />
            <span class="name">{{ brand().name }}</span>
          }
        </a>
        <nav class="breadcrumb" aria-label="Breadcrumb">
          <a routerLink="/" [queryParams]="start()" (click)="home($event)">Home</a>
          @for (crumb of shell.crumbs(); track $index; let last = $last) {
            <span class="separator" aria-hidden="true">
              <svg viewBox="0 0 16 16"><path d="M6.94 3.15l4.5 4.5a.5.5 0 0 1 0 .7l-4.5 4.5a.5.5 0 0 1-.71-.7L10.38 8 6.23 3.85a.5.5 0 0 1 .71-.7z" /></svg>
            </span>
            @if (crumb.action && !last) {
              <button type="button" class="crumb-action" [title]="crumb.label" (click)="crumb.action()">{{ crumb.label }}</button>
            } @else if (last) {
              <span class="current" [title]="crumb.label" aria-current="page">{{ crumb.label }}</span>
            } @else if (!crumb.link) {
              <span class="crumb-text" [title]="crumb.label">{{ crumb.label }}</span>
            } @else {
              <a [routerLink]="crumb.link" [queryParams]="crumb.link === '/' ? start() : null" [title]="crumb.label">{{ crumb.label }}</a>
            }
            @if (crumb.remove; as remove) {
              <button
                type="button"
                class="crumb-remove"
                [attr.aria-label]="remove.label"
                [title]="remove.label"
                (click)="remove.action()"
              >
                <ds-icon name="close" />
              </button>
            }
          }
        </nav>
        <div class="end">
          @if (shell.status(); as status) {
            <ls-session-light
              [state]="status.state"
              [label]="status.label"
              [title]="status.title"
              [session]="status.session"
              [appName]="status.appName ?? 'App'"
              [appVersion]="status.appVersion ?? null"
            />
          }
          <a class="leanscope" href="https://www.leanscope.ai" target="_blank" rel="noopener" title="Built on LeanScope">
            <img src="leanscope-logo.svg" alt="LeanScope" />
          </a>
          <ls-account-menu />
        </div>
      </header>
    }
    <main class="content">
      <router-outlet />
    </main>
  `,
  styles: `
    :host {
      display: grid;
      /* One column, never wider than the window: an implicit column would grow to the page's
         widest content and push the header's and the page's right edge out of the window. */
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr);
      height: 100dvh;
      background: var(--page-background);
    }
    :host(.embedded) {
      grid-template-rows: minmax(0, 1fr);
    }
    .header {
      display: flex;
      gap: var(--space-5);
      align-items: center;
      height: 4.5rem;
      padding: 0 var(--space-6);
      background: var(--color-surface);
      box-shadow: var(--elevation-2);
      position: relative;
      z-index: 40;
    }
    .logo {
      display: inline-flex;
      flex: none;
      gap: var(--space-2);
      align-items: center;
      min-width: 12rem;
      height: 2.3rem;
      color: var(--color-text);
      text-decoration: none;
    }
    .logo img {
      width: auto;
      height: 100%;
    }
    .logo .mark {
      height: 1.75rem;
    }
    .logo .name {
      font-size: var(--text-lg);
      font-weight: 700;
    }
    .breadcrumb {
      display: flex;
      flex: 1 1 auto;
      gap: var(--space-2);
      align-items: center;
      min-width: 0;
      font-size: var(--text-sm);
      white-space: nowrap;
    }
    .breadcrumb a,
    .crumb-action,
    .crumb-text,
    .current {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .breadcrumb a,
    .crumb-action,
    .crumb-text {
      /* The crumbs before the page's own give way first. Both factors are 1 or more: with a sum
         below 1 the browser shrinks by that fraction only, and the last crumb would run out. */
      flex: 0 1000 auto;
      min-width: 2em;
      color: var(--color-muted);
      text-decoration: none;
    }
    .crumb-action {
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      white-space: nowrap;
      cursor: pointer;
    }
    .breadcrumb a:hover,
    .crumb-action:hover {
      text-decoration: underline;
    }
    /* The "×" that takes the crumb before it away: a round icon button right after its label. */
    .crumb-remove {
      display: inline-flex;
      flex: none;
      align-items: center;
      justify-content: center;
      width: 1.75rem;
      height: 1.75rem;
      padding: 0;
      border: 0;
      border-radius: var(--radius-pill);
      background: none;
      color: var(--color-muted);
      cursor: pointer;
    }
    .crumb-remove:hover {
      background: var(--color-surface-sunken);
      color: var(--color-text);
    }
    .current {
      flex: 0 1 auto;
      min-width: 0;
      color: var(--color-text);
      font-weight: 600;
    }
    .separator {
      display: inline-flex;
      flex: none;
      color: var(--color-border);
    }
    .separator svg {
      width: 0.75rem;
      height: 0.75rem;
      fill: currentColor;
    }
    .end {
      display: flex;
      flex: none;
      gap: var(--space-3);
      align-items: center;
    }
    .leanscope {
      display: inline-flex;
      margin-left: var(--space-2);
      border-radius: var(--radius-sm);
    }
    .leanscope img {
      width: auto;
      height: 2rem;
    }
    .content {
      min-width: 0;
      min-height: 0;
    }
    @media (max-width: 48rem) {
      .header {
        gap: var(--space-3);
        padding: 0 var(--space-4);
      }
      .logo {
        min-width: 0;
        height: 1.4rem;
      }
      .end {
        gap: var(--space-1);
      }
      .leanscope img {
        height: 1.5rem;
      }
    }
    /* On a phone the logo, the same link, stands in for "Home": the page's name gets the room. */
    @media (max-width: 30rem) {
      .breadcrumb {
        overflow: clip;
      }
      .breadcrumb > a:first-child,
      .breadcrumb > a:first-child + .separator {
        display: none;
      }
    }
    @media print {
      :host {
        display: block;
        height: auto;
        background: none;
      }
      .header {
        display: none;
      }
    }
  `,
})
export class AppShell {
  protected readonly shell = inject(ShellContext);
  protected readonly brand = inject(BrandService).brand;
  private readonly launch = inject(LeanScopeLaunch);
  /** The open app's address (without it, the app would forget its session), minus the running choreo. */
  protected readonly start = computed(() => {
    const address = this.launch.address();
    return address ? appAddressParams({ ...address, choreo: undefined }) : {};
  });

  protected home(event: MouseEvent): void {
    // A click that opens a new tab leaves this page as it is.
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    this.shell.home()?.();
  }
}
