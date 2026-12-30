import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import {
  LEANSCOPE_CONFIG,
  LEANSCOPE_REDIRECT,
  LeanScopeAuthService,
  LeanScopeLaunch,
} from '@leanscope/app-kit-angular';
import { UserAvatar } from './user-avatar';

const TEXT = {
  en: { account: 'Account', signOut: 'Sign out' },
  de: { account: 'Konto', signOut: 'Abmelden' },
} as const;

let nextId = 0;

/**
 * Who is signed in: a round picture that opens a small menu with the e-mail address and "Sign out".
 * Nothing shows while nobody is signed in.
 *
 * The picture is `ls-user-avatar`: the user's Gravatar, or else the initials.
 *
 * Signing out also leaves the session, and loads the app anew at its login (`/?variant=login`), so
 * nothing of the session stays in the page.
 */
@Component({
  selector: 'ls-account-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UserAvatar],
  host: {
    '(document:pointerdown)': 'closeOutside($event)',
    '(keydown.escape)': 'escape($event)',
    '(focusout)': 'closeOutside($event)',
  },
  template: `
    @if (auth.signedIn()) {
      <button
        type="button"
        class="avatar"
        [attr.aria-label]="text.account + ': ' + auth.email()"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="id"
        [title]="auth.email()"
        (click)="open.set(!open())"
      >
        <ls-user-avatar [email]="auth.email()" />
      </button>
      <div class="menu" [id]="id" [hidden]="!open()">
        <span class="email">{{ auth.email() }}</span>
        <button type="button" class="sign-out" (click)="signOut()">{{ text.signOut }}</button>
      </div>
    }
  `,
  styles: `
    :host {
      /* Smaller than the LeanScope logo beside it. */
      --avatar-size: 1.575rem;
      position: relative;
      display: inline-flex;
      flex: none;
    }
    .avatar {
      display: inline-flex;
      padding: 0;
      border: 0;
      border-radius: var(--radius-pill);
      background: none;
      cursor: pointer;
    }
    .avatar:hover ls-user-avatar,
    .avatar[aria-expanded='true'] ls-user-avatar {
      border-color: var(--color-accent);
    }
    .menu {
      position: absolute;
      top: calc(100% + var(--space-2));
      right: 0;
      z-index: 20;
      display: grid;
      gap: var(--space-1);
      width: max-content;
      max-width: min(20rem, 80vw);
      padding: var(--space-2);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      background: var(--color-surface);
      color: var(--color-text);
      box-shadow: var(--elevation-2);
      font-size: var(--text-sm);
    }
    .menu[hidden] {
      display: none;
    }
    .email {
      overflow: hidden;
      padding: var(--space-1) var(--space-2);
      color: var(--color-muted);
      font-size: var(--text-xs);
      text-overflow: ellipsis;
    }
    .sign-out {
      padding: var(--space-2);
      border: 0;
      border-radius: var(--radius-sm);
      background: none;
      color: var(--color-text);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .sign-out:hover {
      background: var(--color-surface-sunken);
    }
  `,
})
export class AccountMenu {
  private readonly doc = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly auth = inject(LeanScopeAuthService);
  private readonly launch = inject(LeanScopeLaunch);
  private readonly redirect = inject(LEANSCOPE_REDIRECT);
  protected readonly text = inject(LEANSCOPE_CONFIG, { optional: true })?.locale?.toLowerCase().startsWith('de')
    ? TEXT.de
    : TEXT.en;

  protected readonly id = `ls-account-menu-${nextId++}`;
  protected readonly open = signal(false);

  protected closeOutside(event: Event): void {
    if (!this.open()) return;
    const to = event instanceof FocusEvent ? event.relatedTarget : event.target;
    // The focus went nowhere: Safari does that on a click on a button, which is no leaving.
    if (to && !this.host.contains(to as Node)) this.open.set(false);
  }

  protected escape(event: Event): void {
    if (!this.open()) return;
    event.stopPropagation();
    this.open.set(false);
    this.host.querySelector<HTMLElement>('.avatar')?.focus();
  }

  protected signOut(): void {
    this.auth.signOut();
    this.launch.forget();
    this.redirect(new URL('?variant=login', this.doc.baseURI).toString());
  }
}
