import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { DsButton, DsIcon } from '@leanscope/app-kit-angular/design-system';

/**
 * The button that folds a side panel away and back:
 * `<ls-panel-toggle side="left" [(open)]="guideOpen" controls="guide" showLabel="Leitfaden einblenden" hideLabel="Leitfaden ausblenden" />`
 *
 * Where a view has no such panel, set `available` to false: the button is then invisible and out
 * of reach, but keeps its place, so nothing next to it moves.
 */
@Component({
  selector: 'ls-panel-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DsButton, DsIcon],
  host: {
    '[style.visibility]': "available() ? null : 'hidden'",
    '[attr.inert]': "available() ? null : ''",
  },
  template: `
    <button
      ds-button
      variant="ghost"
      size="icon"
      type="button"
      [attr.aria-controls]="controls()"
      [attr.aria-expanded]="open()"
      [attr.aria-label]="label()"
      [title]="label()"
      (click)="open.set(!open())"
    >
      <ds-icon [name]="icon()" />
    </button>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
  `,
})
export class PanelToggle {
  /** The side of the page the panel folds to. */
  readonly side = input.required<'left' | 'right' | 'top'>();
  readonly open = model.required<boolean>();
  /** The panel's element id. */
  readonly controls = input.required<string>();
  readonly showLabel = input.required<string>();
  readonly hideLabel = input.required<string>();
  /** Whether the view has the panel at all. */
  readonly available = input(true);

  protected readonly label = computed(() => (this.open() ? this.hideLabel() : this.showLabel()));
  protected readonly icon = computed(() => `panel-${this.side()}-${this.open() ? 'close' : 'open'}`);
}
