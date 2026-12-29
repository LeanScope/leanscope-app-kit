import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { DsIcon } from './icon';

/** A search field: `<ds-search-field [(text)]="query" label="Search the guide" placeholder="…" />`. */
@Component({
  selector: 'ds-search-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DsIcon],
  template: `
    <label class="field">
      <ds-icon name="search" />
      <span class="sr-only">{{ label() }}</span>
      <input #field type="search" [placeholder]="placeholder()" [value]="text()" (input)="text.set(field.value)" />
    </label>
  `,
  styles: `
    :host {
      display: block;
    }
    .field {
      display: flex;
      gap: var(--space-2);
      align-items: center;
      padding: 0 var(--space-3);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      background: var(--color-surface);
      color: var(--color-muted);
    }
    .field:focus-within {
      border-color: var(--color-accent);
    }
    input {
      flex: 1;
      min-width: 0;
      height: 2.25rem;
      padding: 0;
      border: 0;
      outline: none;
      background: transparent;
      color: var(--color-text);
      font: inherit;
      font-size: var(--text-sm);
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
  `,
})
export class DsSearchField {
  readonly text = model('');
  /** What the field searches, for screen readers. */
  readonly label = input.required<string>();
  readonly placeholder = input('');
}
