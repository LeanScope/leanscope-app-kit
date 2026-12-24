import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LeanScopeSessionBinding, type SessionStuck } from '@leanscope/app-kit-angular/binding';

/** The default wording: where the session still is. */
export function stuckMessage(stuck: SessionStuck): string {
  const where = stuck.sessionArea ? `The session is still in "${stuck.sessionArea}"` : 'The session did not follow';
  const why = stuck.reason === 'unavailable' && stuck.detail ? ` (missing: ${stuck.detail})` : '';
  return `${where} and did not get to "${stuck.wanted.area}"${why}.`;
}

/**
 * Says that the session did not get to where the user wanted it (`binding.stuck()`), and offers
 * to try again. The screen itself is back where the session is; this is why.
 *
 *   <ls-sync-notice [message]="toGerman" retryLabel="Nochmal versuchen" dismissLabel="Schließen" />
 *
 * It brings no box of its own: style the host like the page's other notices (it is hidden while
 * there is nothing to say), or set `--ls-notice-bg`, `--ls-notice-fg`, `--ls-notice-border`,
 * `--ls-notice-radius`, `--ls-notice-padding`.
 */
@Component({
  selector: 'ls-sync-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (text(); as message) {
      <div class="ls-sync-notice">
        <span class="ls-sync-notice-text">{{ message }}</span>
        <button type="button" class="ls-sync-notice-retry" (click)="binding.retry()">{{ retryLabel() }}</button>
        <button type="button" class="ls-sync-notice-dismiss" [attr.aria-label]="dismissLabel()" (click)="binding.dismiss()">×</button>
      </div>
    }
  `,
  host: { '[style.display]': "text() ? null : 'none'", role: 'status' },
  styles: `
    .ls-sync-notice {
      display: flex;
      flex: 1;
      align-items: center;
      gap: 0.75rem;
      padding: var(--ls-notice-padding, 0);
      border: var(--ls-notice-border, none);
      border-radius: var(--ls-notice-radius, 0);
      background: var(--ls-notice-bg, none);
      color: var(--ls-notice-fg, inherit);
    }
    .ls-sync-notice-text {
      flex: 1;
    }
    button {
      font: inherit;
      color: inherit;
      background: none;
      border: 1px solid currentColor;
      border-radius: 0.375rem;
      padding: 0.25rem 0.625rem;
      cursor: pointer;
    }
    .ls-sync-notice-dismiss {
      border-color: transparent;
    }
  `,
})
export class LsSyncNotice {
  protected readonly binding = inject(LeanScopeSessionBinding);
  /** The wording, from what the binding knows. Default: English (`stuckMessage`). */
  readonly message = input<(stuck: SessionStuck) => string>(stuckMessage);
  readonly retryLabel = input('Try again');
  readonly dismissLabel = input('Dismiss');

  /** Nothing to say once the session is over: the page offers to start it over. */
  protected readonly text = computed(() => {
    const stuck = this.binding.stuck();
    return stuck && !this.binding.over() ? this.message()(stuck) : null;
  });
}
