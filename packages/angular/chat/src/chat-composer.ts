import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { DsButton, DsChip, DsIcon } from '@leanscope/app-kit-angular/design-system';
import { chatText } from './chat-text';

let nextId = 0;

/**
 * The question field of a chat: one growing line, the characters left, a send button. Enter
 * sends, Shift+Enter makes a new line. It only emits the question (`ask`); the app decides how
 * the session gets it.
 *
 * Usage: `<ls-chat-composer [(text)]="draft" [enabled]="canAsk()" (ask)="send($event)" />`
 *
 * Two optional parts:
 * - `context`: a chip above the field that says what the question refers to; its "x" emits
 *   `clearContext`.
 * - a drop target: while `dropActive` (the app says something it takes is being dragged) the
 *   field offers itself with `dropHint`, and a drop of `dropType` emits `dropped`. What a drop
 *   does to the draft is the app's: it sets `text`, or calls `reject()` when the drop adds nothing.
 */
@Component({
  selector: 'ls-chat-composer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DsButton, DsChip, DsIcon],
  template: `
    @if (context()) {
      <div class="context">
        <ds-chip [removable]="true" [removeLabel]="clearContextLabel()" (removed)="clearContext.emit()">{{ context() }}</ds-chip>
      </div>
    }
    <form
      #bar
      class="bar"
      [class.drop-ready]="dropReady()"
      [class.drop-over]="dropReady() && over()"
      [class.rejected]="rejected()"
      (animationend)="rejected.set(false)"
      (submit)="$event.preventDefault(); send()"
      (dragenter)="onDragOver($event)"
      (dragover)="onDragOver($event)"
      (dragleave)="onDragLeave($event, bar)"
      (drop)="onDrop($event)"
    >
      @if (dropReady() && dropHint()) {
        <span class="drop-label" aria-hidden="true"><ds-icon name="plus" /> {{ dropHint() }}</span>
      }
      <label class="sr-only" [for]="id">{{ label() }}</label>
      <textarea
        #field
        [id]="id"
        rows="1"
        [value]="text()"
        (input)="text.set(field.value)"
        (keydown.enter)="onEnter($event)"
        [attr.maxlength]="max()"
        [disabled]="!enabled()"
        [placeholder]="enabled() ? placeholder() : busyPlaceholder()"
      ></textarea>
      <span class="count" [class.over]="left() < 20" aria-live="polite">{{ left() }}</span>
      <button ds-button size="icon" type="submit" class="send" [disabled]="!canSend()" [attr.aria-label]="sendLabel()">
        <ds-icon name="send" />
      </button>
    </form>
    <span class="sr-only" aria-live="polite">{{ announced() }}</span>
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-2);
    }
    .context {
      display: flex;
    }
    .bar {
      display: flex;
      gap: var(--space-2);
      align-items: flex-end;
      padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-lg);
      background: var(--color-surface);
      box-shadow: var(--elevation-2);
      position: relative;
      transition:
        border-color var(--motion-fast) var(--ease-standard),
        background-color var(--motion-fast) var(--ease-standard),
        box-shadow var(--motion-fast) var(--ease-standard);
    }
    .bar:focus-within {
      border-color: var(--color-accent);
    }
    .bar.drop-ready {
      border: 1px dashed var(--color-accent);
      background: var(--color-accent-soft);
      outline: 3px solid color-mix(in oklch, var(--color-accent) 18%, transparent);
    }
    .bar.drop-over {
      border-style: solid;
      box-shadow: var(--elevation-3);
      outline-color: color-mix(in oklch, var(--color-accent) 35%, transparent);
    }
    .drop-label {
      position: absolute;
      top: 0;
      left: var(--space-4);
      display: inline-flex;
      gap: var(--space-1);
      align-items: center;
      padding: 0 var(--space-2);
      border-radius: var(--radius-lg);
      background: var(--color-accent);
      color: var(--color-accent-contrast);
      font-size: var(--text-xs);
      font-weight: 600;
      line-height: 1.6;
      transform: translateY(-55%);
      pointer-events: none;
    }
    .bar.rejected {
      animation: ls-chat-shake 320ms var(--ease-standard);
    }
    @keyframes ls-chat-shake {
      25% {
        transform: translateX(-4px);
      }
      50% {
        transform: translateX(4px);
      }
      75% {
        transform: translateX(-2px);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .bar {
        transition: none;
      }
      .bar.rejected {
        animation: none;
      }
    }
    textarea {
      flex: 1;
      min-height: 2.25rem;
      max-height: 9rem;
      padding: var(--space-2) 0;
      border: 0;
      outline: none;
      background: transparent;
      color: var(--color-text);
      font: inherit;
      resize: none;
      field-sizing: content;
    }
    .send {
      flex: none;
      border-radius: var(--radius-pill);
    }
    /* The plane's weight lies left of its box: set it right in the circle. */
    .send ds-icon {
      transform: translate(-0.06em, 0.06em);
    }
    .count {
      align-self: center;
      color: var(--color-muted);
      font-size: var(--text-xs);
      font-variant-numeric: tabular-nums;
    }
    .count.over {
      color: var(--color-danger);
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
export class LsChatComposer {
  private readonly texts = chatText();

  /** The draft; two-way, so the app can fill it (an example question) and keep it across views. */
  readonly text = model('');
  /** Whether a question can be sent now. While not, the field is disabled and shows `busyPlaceholder`. */
  readonly enabled = input(true);
  /** The longest question, in characters. */
  readonly max = input(200);
  readonly placeholder = input(this.texts.placeholder);
  readonly busyPlaceholder = input(this.texts.busy);
  /** The field's label for screen readers. */
  readonly label = input(this.texts.fieldLabel);
  /** The send button's label for screen readers. */
  readonly sendLabel = input(this.texts.send);
  /** What the question refers to, as a chip above the field; none without it. */
  readonly context = input<string | null>(null);
  /** What the chip's "x" removes, for screen readers. */
  readonly clearContextLabel = input(this.texts.context);
  /** Something the app takes is being dragged: the field offers itself as the drop target. */
  readonly dropActive = input(false);
  /** The drag type (`DataTransfer.types`) the field takes; without it, it takes no drop. */
  readonly dropType = input<string | null>(null);
  /** The label on the field while it offers itself. */
  readonly dropHint = input('');
  /** The question to ask, trimmed. The field empties itself. */
  readonly ask = output<string>();
  /** The context chip's "x". */
  readonly clearContext = output<void>();
  /** A drop of `dropType` on the field. */
  readonly dropped = output<DataTransfer | null>();

  protected readonly id = `ls-chat-question-${nextId++}`;
  private readonly injector = inject(Injector);
  private readonly field = viewChild.required<ElementRef<HTMLTextAreaElement>>('field');
  protected readonly left = computed(() => this.max() - this.text().length);
  protected readonly canSend = computed(() => this.enabled() && this.text().trim().length > 0 && this.left() >= 0);

  protected readonly dropReady = computed(() => this.dropActive() && this.enabled() && !!this.dropType());
  protected readonly over = signal(false);
  protected readonly rejected = signal(false);
  protected readonly announced = signal('');

  constructor() {
    // A drag cancelled over the field leaves no dragleave behind.
    effect(() => {
      if (!this.dropActive()) this.over.set(false);
    });
  }

  /** Says `message` to screen readers (what a drop did to the draft). */
  announce(message: string): void {
    this.announced.set(message);
  }

  /** Shakes the field: what was dropped adds nothing. `message` says why, to screen readers. */
  reject(message = ''): void {
    this.rejected.set(true);
    if (message) this.announced.set(message);
  }

  protected onDragOver(event: DragEvent): void {
    const type = this.dropType();
    if (!this.dropReady() || !type || !event.dataTransfer?.types.includes(type)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    this.over.set(true);
  }

  protected onDragLeave(event: DragEvent, bar: HTMLElement): void {
    if (!bar.contains(event.relatedTarget as Node | null)) this.over.set(false);
  }

  protected onDrop(event: DragEvent): void {
    if (!this.dropType()) return;
    // Always stop the textarea from inserting the plain-text fallback.
    event.preventDefault();
    this.over.set(false);
    if (this.dropReady()) this.dropped.emit(event.dataTransfer ?? null);
  }

  /** Focuses the field after the next render, with the caret at the end of the text. */
  focus(): void {
    afterNextRender(
      () => {
        const el = this.field().nativeElement;
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      },
      { injector: this.injector },
    );
  }

  protected onEnter(event: Event): void {
    if ((event as KeyboardEvent).shiftKey) return;
    event.preventDefault();
    this.send();
  }

  protected send(): void {
    if (!this.canSend()) return;
    this.ask.emit(this.text().trim());
    this.text.set('');
  }
}
