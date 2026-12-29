import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import {
  LEANSCOPE_CONFIG,
  LEANSCOPE_REDIRECT,
  LeanScopeAuthService,
  LeanScopeLaunch,
} from '@leanscope/app-kit-angular';

const TEXT = {
  en: { account: 'Account', signOut: 'Sign out' },
  de: { account: 'Konto', signOut: 'Abmelden' },
} as const;

/** Twice the shown size, for dense screens. */
const PICTURE_SIZE = 72;
let nextId = 0;

/**
 * Who is signed in: a round picture that opens a small menu with the e-mail address and "Sign out".
 * Nothing shows while nobody is signed in.
 *
 * The picture is the user's Gravatar: the browser asks gravatar.com for it with a hash of the
 * e-mail address. Without one (or without network) the initials show.
 *
 * Signing out also leaves the session, and loads the app anew at its login (`/?variant=login`), so
 * nothing of the session stays in the page.
 */
@Component({
  selector: 'ls-account-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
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
        <span class="initials" aria-hidden="true">{{ initials() }}</span>
        @if (picture(); as src) {
          <img
            [src]="src"
            alt=""
            referrerpolicy="no-referrer"
            [class.loaded]="loaded() === src"
            (load)="loaded.set(src)"
            (error)="picture.set(null)"
          />
        }
      </button>
      <div class="menu" [id]="id" [hidden]="!open()">
        <span class="email">{{ auth.email() }}</span>
        <button type="button" class="sign-out" (click)="signOut()">{{ text.signOut }}</button>
      </div>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: inline-flex;
      flex: none;
    }
    .avatar {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      width: 2.25rem;
      height: 2.25rem;
      padding: 0;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-pill);
      background: var(--color-accent-soft);
      color: var(--color-text);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 700;
      cursor: pointer;
    }
    .avatar:hover,
    .avatar[aria-expanded='true'] {
      border-color: var(--color-accent);
    }
    .avatar img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      opacity: 0;
    }
    .avatar img.loaded {
      opacity: 1;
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
  /** The Gravatar's address; null while it is worked out, and when there is none. */
  protected readonly picture = signal<string | null>(null);
  protected readonly loaded = signal<string | null>(null);
  protected readonly initials = computed(() => initialsOf(this.auth.email()));

  constructor() {
    effect(() => {
      const email = this.auth.signedIn() ? this.auth.email() : '';
      this.picture.set(null);
      void gravatarUrl(email).then((url) => {
        if (email === this.auth.email()) this.picture.set(url);
      });
    });
  }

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

/** Up to two letters for an e-mail address: `anna.berg@…` → `AB`, `anna@…` → `A`. */
export function initialsOf(email: string): string {
  const parts = email.split('@')[0].split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return (parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts)
    .map((part) => [...part][0].toLocaleUpperCase())
    .join('');
}

/**
 * The address of an e-mail address's Gravatar, which answers 404 when there is none. Null without
 * an address, and where the browser offers no hashing (a page over plain http).
 */
export async function gravatarUrl(email: string): Promise<string | null> {
  const address = email.trim().toLowerCase();
  const subtle = globalThis.crypto?.subtle;
  if (!address || !subtle) return null;
  try {
    const digest = await subtle.digest('SHA-256', new TextEncoder().encode(address));
    const hash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    return `https://gravatar.com/avatar/${hash}?d=404&s=${PICTURE_SIZE}`;
  } catch {
    return null;
  }
}
