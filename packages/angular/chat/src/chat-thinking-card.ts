import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { DsIcon, DsLoadingLine, DsSkeleton } from '@leanscope/app-kit-angular/design-system';
import { chatText } from './chat-text';

/**
 * The card shown while the session works on a question: the question, what the session is doing
 * right now (`activity`), the seconds since it began, and a skeleton where the answer will be.
 * The seconds count from when `question` was set and start over when it changes.
 *
 * Usage: `<ls-chat-thinking-card [question]="pending" [activity]="session.activity()" />`
 */
@Component({
  selector: 'ls-chat-thinking-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DsIcon, DsLoadingLine, DsSkeleton],
  template: `
    <p class="q">
      <ds-icon name="spark" /> <ng-content select="[lsChatQuestion]">{{ question() }}</ng-content>
    </p>
    <p class="activity">
      <ds-loading-line /> {{ activity() || text.working }} …
      <span class="elapsed" aria-hidden="true">{{ elapsed() }} s</span>
    </p>
    <ds-skeleton />
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-3);
      min-width: 0;
      padding: var(--space-5);
      border: 1px dashed var(--color-border);
      border-radius: var(--radius-lg);
      scroll-margin-top: var(--space-5);
    }
    .q {
      display: flex;
      gap: var(--space-2);
      align-items: center;
      margin: 0;
      color: var(--color-muted);
      font-size: var(--text-sm);
    }
    .q ds-icon {
      flex: none;
      color: var(--color-accent);
    }
    .activity {
      display: flex;
      gap: var(--space-2);
      align-items: center;
      margin: 0;
      color: var(--color-accent);
      font-size: var(--text-sm);
      font-weight: 600;
    }
    .activity ds-loading-line {
      height: 1em;
    }
    .elapsed {
      margin-left: auto;
      color: var(--color-muted);
      font-variant-numeric: tabular-nums;
      font-weight: 400;
    }
  `,
  host: { 'aria-live': 'polite' },
})
export class LsChatThinkingCard {
  protected readonly text = chatText();

  /** The question the session works on. */
  readonly question = input('');
  /** What the session is doing right now; the card's own "working" text when empty. */
  readonly activity = input<string | null | undefined>(null);

  /** Seconds since the session began to work on the question. */
  protected readonly elapsed = signal(0);

  constructor() {
    let timer: ReturnType<typeof setInterval> | undefined;
    const stop = () => {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    };
    effect(() => {
      this.question();
      untracked(() => {
        stop();
        this.elapsed.set(0);
        const start = Date.now();
        timer = setInterval(() => this.elapsed.set(Math.round((Date.now() - start) / 1000)), 1000);
      });
    });
    inject(DestroyRef).onDestroy(stop);
  }
}
