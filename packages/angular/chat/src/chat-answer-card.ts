import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { DsIcon } from '@leanscope/app-kit-angular/design-system';

/**
 * One answer of the session as a card: the question it answers on top, the answer below. The
 * answer is the card's content, so each app shows what its session answers with (text, a chart,
 * quotes). An element with `lsChatQuestion` replaces the plain question text.
 *
 * Usage: `<ls-chat-answer-card [question]="turn.question"><ds-markdown [text]="turn.answer" /></ls-chat-answer-card>`
 */
@Component({
  selector: 'ls-chat-answer-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DsIcon],
  template: `
    <p class="q">
      <ds-icon name="spark" /> <ng-content select="[lsChatQuestion]">{{ question() }}</ng-content>
    </p>
    <ng-content />
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-3);
      min-width: 0;
      padding: var(--space-5);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-lg);
      background: var(--color-surface);
      box-shadow: var(--elevation-1);
      scroll-margin-top: var(--space-5);
      transition:
        box-shadow var(--motion-base) var(--ease-standard),
        border-color var(--motion-base) var(--ease-standard);
    }
    :host(.focused) {
      border-color: color-mix(in oklch, var(--color-accent) 40%, var(--color-border));
      box-shadow: var(--elevation-2);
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
    @media (prefers-reduced-motion: reduce) {
      :host {
        transition: none;
      }
    }
  `,
  host: { '[class.focused]': 'focused()' },
})
export class LsChatAnswerCard {
  /** The question this card answers. */
  readonly question = input('');
  /** Set off from the other cards, e.g. while the next question refers to this answer. */
  readonly focused = input(false);
}
