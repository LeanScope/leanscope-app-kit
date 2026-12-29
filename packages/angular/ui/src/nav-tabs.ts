import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  afterNextRender,
  inject,
  viewChild,
} from '@angular/core';

/**
 * Tabs in a rounded track, with one white pill that slides to the tab marked `aria-current="page"`:
 *
 *   <nav lsNavTabs aria-label="Ansicht">
 *     <button type="button" lsArea="home"><ds-icon name="users" /> <span class="tab-label">Diskussion</span></button>
 *     …
 *   </nav>
 *
 * It watches the mark, so it does not matter who sets it (`lsArea`, a router link, the page). The
 * pill does not slide on the first paint, on a resize, or with reduced motion. On small screens a
 * `.tab-label` stays for screen readers only.
 */
@Component({
  selector: 'nav[lsNavTabs]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The tabs are the page's own elements, which scoped styles would not reach.
  encapsulation: ViewEncapsulation.None,
  host: { class: 'ls-nav-tabs' },
  template: `<span #pill class="ls-nav-pill" aria-hidden="true"></span><ng-content />`,
  styles: `
    .ls-nav-tabs {
      position: relative;
      display: flex;
      gap: var(--space-1);
      padding: var(--space-1);
      border-radius: var(--radius-pill);
      background: var(--color-surface-sunken);
    }
    .ls-nav-tabs > :not(.ls-nav-pill) {
      position: relative;
      display: inline-flex;
      gap: var(--space-2);
      align-items: center;
      min-height: 1.875rem;
      padding: var(--space-1) var(--space-4);
      border: 0;
      border-radius: var(--radius-pill);
      background: transparent;
      color: var(--color-muted);
      font: inherit;
      font-size: var(--text-sm);
      font-weight: 600;
      text-decoration: none;
      white-space: nowrap;
      cursor: pointer;
      transition: color var(--motion-fast) var(--ease-standard);
    }
    .ls-nav-tabs > [aria-current='page'] {
      color: var(--color-text);
    }
    .ls-nav-tabs > [aria-disabled='true'] {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .ls-nav-pill {
      position: absolute;
      top: var(--space-1);
      bottom: var(--space-1);
      left: 0;
      border-radius: var(--radius-pill);
      background: var(--color-surface);
      box-shadow: var(--elevation-1);
      opacity: 0;
    }
    .ls-nav-pill.placed {
      opacity: 1;
    }
    .ls-nav-pill.slides {
      transition:
        transform var(--motion-base) var(--ease-standard),
        width var(--motion-base) var(--ease-standard);
    }
    @media (max-width: 36rem) {
      .ls-nav-tabs > :not(.ls-nav-pill) {
        padding-inline: var(--space-3);
      }
      .ls-nav-tabs .tab-label {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
      }
    }
  `,
})
export class NavTabs {
  private readonly nav = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly pill = viewChild.required<ElementRef<HTMLElement>>('pill');
  /** Where the pill is, as `left/width`; empty while no tab is marked. */
  private at = '';

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.place(false);
      const marks = new MutationObserver(() => this.place(true));
      marks.observe(this.nav, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-current'] });
      destroyRef.onDestroy(() => marks.disconnect());
      if (typeof ResizeObserver === 'undefined') return;
      const sizes = new ResizeObserver(() => this.place(false));
      sizes.observe(this.nav);
      destroyRef.onDestroy(() => sizes.disconnect());
    });
  }

  private place(slide: boolean): void {
    const pill = this.pill().nativeElement;
    const tab = this.nav.querySelector<HTMLElement>(':scope > [aria-current="page"]');
    const at = tab ? `${tab.offsetLeft}/${tab.offsetWidth}` : '';
    // Already there, or on its way there.
    if (at === this.at) return;
    pill.classList.toggle('slides', slide && !!this.at && !!at);
    pill.classList.toggle('placed', !!at);
    this.at = at;
    if (!tab) return;
    pill.style.transform = `translateX(${tab.offsetLeft}px)`;
    pill.style.width = `${tab.offsetWidth}px`;
  }
}
