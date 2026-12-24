import { Directive, computed, inject, input } from '@angular/core';
import { LeanScopeSessionBinding } from '@leanscope/app-kit-angular/binding';

/**
 * Binds a control (a tab, a button) to an area of the session binding:
 *
 *   <button lsArea="analysis">Analyse</button>
 *
 * - `aria-current="page"` while the screen shows the area,
 * - `aria-busy` while the session is on its way to it,
 * - `aria-disabled` while the session offers no open way to it (`title`: what is missing),
 * - a click makes the area the session's destination.
 *
 * `lsAreaAlso` names areas that also show under this control (a "Discussion" tab that stays
 * marked while its player or comments run); a click then changes nothing.
 *
 * Without a session area (no `choreo` frame yet, or a page that runs without a session) it does
 * nothing, so the control's own handlers keep working.
 */
@Directive({
  selector: '[lsArea]',
  exportAs: 'lsArea',
  host: {
    '[attr.aria-current]': "active() ? 'page' : null",
    '[attr.aria-busy]': "entering() ? 'true' : null",
    '[attr.aria-disabled]': "closed() ? 'true' : null",
    '[attr.title]': 'missing()',
    '(click)': 'enter($event)',
  },
})
export class LsArea {
  private readonly binding = inject(LeanScopeSessionBinding);
  /** The area's id, as declared with `provideSessionBinding()`. */
  readonly lsArea = input.required<string>();
  readonly lsAreaAlso = input<readonly string[]>([]);

  private readonly area = computed(() => this.binding.area(this.lsArea()));
  /** The session reported where it is: the control follows it. */
  readonly bound = computed(() => this.binding.screenArea() !== null);
  readonly active = computed(() => {
    const shown = this.binding.screenArea();
    return shown !== null && (shown === this.lsArea() || this.lsAreaAlso().includes(shown));
  });
  readonly entering = computed(() => this.bound() && this.area().entering());
  /** The way to the area is not open. */
  readonly closed = computed(() => this.bound() && !this.active() && !this.area().available());
  /** What is missing while it is closed, when the server named it. */
  readonly missing = computed(() => (this.closed() ? this.area().unavailableBecause() || null : null));

  protected enter(event: Event): void {
    if (!this.bound() || this.active()) return;
    if (this.closed()) return event.preventDefault();
    void this.area().enter();
  }
}
