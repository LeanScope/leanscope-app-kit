import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DsButton, DsIcon } from '@leanscope/app-kit-angular/design-system';
import { LsChatExamples, type ChatExample } from './chat-examples';
import { chatText } from './chat-text';

/**
 * The example questions again, as a panel above the composer, once the welcome screen is gone.
 * The app shows and hides it; `closed` is its close button.
 */
@Component({
  selector: 'ls-chat-examples-drawer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DsButton, DsIcon, LsChatExamples],
  template: `
    <header class="head">
      <h2><ds-icon name="spark" /> {{ heading() }}</h2>
      <button ds-button variant="ghost" size="icon" type="button" [attr.aria-label]="closeLabel()" (click)="closed.emit()">
        <ds-icon name="close" />
      </button>
    </header>
    <ls-chat-examples [examples]="examples()" [enabled]="enabled()" (pick)="pick.emit($event)" />
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-3);
      max-height: 22rem;
      overflow: auto;
      padding: var(--space-4) var(--space-5) var(--space-5);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-lg);
      background: var(--color-surface);
      box-shadow: var(--elevation-2);
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    h2 {
      display: flex;
      gap: var(--space-2);
      align-items: center;
      margin: 0;
      font-size: var(--text-sm);
    }
    h2 ds-icon {
      color: var(--color-accent);
    }
  `,
})
export class LsChatExamplesDrawer {
  private readonly texts = chatText();

  readonly examples = input.required<readonly (string | ChatExample)[]>();
  readonly enabled = input(true);
  readonly heading = input(this.texts.examples);
  readonly closeLabel = input(this.texts.close);
  /** The text of the picked question. */
  readonly pick = output<string>();
  readonly closed = output<void>();
}
