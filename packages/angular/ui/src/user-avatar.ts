import { ChangeDetectionStrategy, Component, computed, effect, input, signal } from '@angular/core';

/** Twice the largest size shown, for dense screens. */
const PICTURE_SIZE = 72;

/**
 * A person's round picture, by e-mail address: their Gravatar, or else (none, no network) their
 * initials. The browser asks gravatar.com for it with a hash of the address.
 *
 * Purely visual, hidden from screen readers: the button or link around it says whose it is.
 * `--avatar-size` sets its size (2.25rem by default).
 */
@Component({
  selector: 'ls-user-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    <span class="initials">{{ initials() }}</span>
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
  `,
  styles: `
    :host {
      position: relative;
      display: inline-flex;
      flex: none;
      align-items: center;
      justify-content: center;
      box-sizing: border-box;
      overflow: hidden;
      width: var(--avatar-size, 2.25rem);
      height: var(--avatar-size, 2.25rem);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-pill);
      background: var(--color-accent-soft);
      color: var(--color-text);
      /* Two letters fit whatever the size. */
      font-size: calc(var(--avatar-size, 2.25rem) / 3);
      font-weight: 700;
      line-height: 1;
    }
    img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      opacity: 0;
    }
    img.loaded {
      opacity: 1;
    }
  `,
})
export class UserAvatar {
  readonly email = input.required<string>();

  /** The Gravatar's address; null while it is worked out, and when there is none. */
  protected readonly picture = signal<string | null>(null);
  protected readonly loaded = signal<string | null>(null);
  protected readonly initials = computed(() => initialsOf(this.email()));

  constructor() {
    effect(() => {
      const email = this.email();
      this.picture.set(null);
      void gravatarUrl(email).then((url) => {
        if (email === this.email()) this.picture.set(url);
      });
    });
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
