import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { BrandService } from '../brand.service';
import { DsButton } from './button';
import { DsIcon } from './icon';

const TEXT = {
  en: { label: 'Delete', confirm: 'Yes, delete', cancel: 'Cancel' },
  de: { label: 'Löschen', confirm: 'Ja, löschen', cancel: 'Abbrechen' },
} as const;

/**
 * A trash button that asks before it deletes, in its own place: a click turns it into "confirm" and
 * "cancel". Cancel, Esc or leaving it goes back. Cancel sits where the trash was and has the focus,
 * so a double click deletes nothing.
 *
 * Usage: `<ds-confirm-button label="Kommentar löschen" (confirmed)="remove()" />`
 *
 * The Esc that goes back does not reach the page, so a popover around the button stays open.
 */
@Component({
  selector: 'ds-confirm-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DsButton, DsIcon],
  host: { '(keydown.escape)': 'onEscape($event)', '(focusout)': 'onFocusOut()' },
  template: `
    @if (armed()) {
      <!-- mousedown: Safari would take the focus off on a click, and that alone goes back. -->
      <span class="ask" role="group" [attr.aria-label]="labelText()" (mousedown)="$event.preventDefault()">
        <button
          ds-button
          variant="ghost"
          size="icon"
          type="button"
          class="confirm"
          [disabled]="disabled()"
          [attr.aria-label]="confirmText()"
          [title]="confirmText()"
          (click)="confirm()"
        >
          <ds-icon name="check" />
        </button>
        <button
          ds-button
          variant="ghost"
          size="icon"
          type="button"
          class="cancel"
          [attr.aria-label]="cancelText()"
          [title]="cancelText()"
          (click)="back()"
        >
          <ds-icon name="close" />
        </button>
      </span>
    } @else {
      <button
        ds-button
        variant="ghost"
        size="icon"
        type="button"
        class="ask-first"
        [disabled]="disabled()"
        [attr.aria-label]="labelText()"
        [title]="labelText()"
        (click)="arm()"
      >
        <ds-icon name="trash" />
      </button>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
    .ask {
      display: inline-flex;
      gap: var(--space-1);
    }
    .confirm {
      color: var(--color-danger);
    }
  `,
})
export class DsConfirmButton {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly brand = inject(BrandService).brand;

  /** What the button does ("Delete the comment"). Texts default to the brand's language. */
  readonly label = input<string>();
  readonly confirmLabel = input<string>();
  readonly cancelLabel = input<string>();
  readonly disabled = input(false);
  /** The user confirmed. */
  readonly confirmed = output<void>();

  protected readonly armed = signal(false);
  private readonly text = computed(() => (this.brand().locale.toLowerCase().startsWith('de') ? TEXT.de : TEXT.en));
  protected readonly labelText = computed(() => this.label() ?? this.text().label);
  protected readonly confirmText = computed(() => this.confirmLabel() ?? this.text().confirm);
  protected readonly cancelText = computed(() => this.cancelLabel() ?? this.text().cancel);

  protected arm(): void {
    this.armed.set(true);
    this.focus('.cancel');
  }

  /** Back to the trash, which gets the focus. */
  protected back(): void {
    this.armed.set(false);
    this.focus('.ask-first');
  }

  protected confirm(): void {
    this.back();
    this.confirmed.emit();
  }

  protected onEscape(event: Event): void {
    if (!this.armed()) return;
    event.stopPropagation();
    this.back();
  }

  protected onFocusOut(): void {
    if (!this.armed()) return;
    // Asked later: swapping the buttons moves the focus too, from the trash to "cancel".
    setTimeout(() => {
      if (!this.host.contains(this.host.ownerDocument.activeElement)) this.armed.set(false);
    });
  }

  private focus(selector: string): void {
    afterNextRender(() => this.host.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
  }
}
