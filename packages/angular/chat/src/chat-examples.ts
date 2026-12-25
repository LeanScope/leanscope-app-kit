import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DsIcon } from '@leanscope/app-kit-angular/design-system';

/** An example question, with the icon its card shows (a `ds-icon` name; `message` when left out). */
export interface ChatExample {
  text: string;
  icon?: string;
}

/**
 * Example questions as cards; a click emits the question (`pick`), for the app to put into the
 * composer. On a welcome screen and in the examples drawer.
 *
 * Usage: `<ls-chat-examples [examples]="examples()" (pick)="draft.set($event)" />`
 */
@Component({
  selector: 'ls-chat-examples',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DsIcon],
  template: `
    @for (example of cards(); track example.text) {
      <button type="button" class="card" [disabled]="!enabled()" (click)="pick.emit(example.text)">
        <ds-icon [name]="example.icon" /> <span>{{ example.text }}</span>
      </button>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
      gap: var(--space-3);
    }
    .card {
      display: flex;
      gap: var(--space-3);
      align-items: flex-start;
      padding: var(--space-4);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      background: var(--color-surface);
      color: var(--color-text);
      font: inherit;
      font-size: var(--text-sm);
      text-align: left;
      cursor: pointer;
      transition:
        transform var(--motion-fast) var(--ease-standard),
        box-shadow var(--motion-fast) var(--ease-standard),
        border-color var(--motion-fast) var(--ease-standard);
    }
    .card ds-icon {
      flex: none;
      color: var(--color-accent);
    }
    .card:hover:not(:disabled) {
      border-color: var(--color-accent);
      box-shadow: var(--elevation-2);
      transform: translateY(-2px);
    }
    .card:disabled {
      cursor: default;
      opacity: 0.6;
    }
    @media (prefers-reduced-motion: reduce) {
      .card {
        transition: none;
      }
    }
  `,
})
export class LsChatExamples {
  /** The questions: plain texts, or texts with an icon. */
  readonly examples = input.required<readonly (string | ChatExample)[]>();
  readonly enabled = input(true);
  /** The text of the picked question. */
  readonly pick = output<string>();

  protected readonly cards = computed(() =>
    this.examples().map((example) =>
      typeof example === 'string'
        ? { text: example, icon: 'message' }
        : { text: example.text, icon: example.icon ?? 'message' },
    ),
  );
}
