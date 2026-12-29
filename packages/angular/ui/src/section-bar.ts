import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * The bar under the app shell with the app's sections as tabs in its middle:
 *
 *   <ls-section-bar>
 *     <ls-panel-toggle lsBarStart side="left" … />
 *     <nav lsNavTabs aria-label="Ansicht">…</nav>
 *     <ls-session-light lsBarEnd … />
 *   </ls-section-bar>
 *
 * The tabs never move: both sides always keep room for three icon buttons, and the bar keeps its
 * height, whatever a view puts into it. In a view transition only its live image shows (see
 * `styles/_tokens.scss`). It does not print.
 */
@Component({
  selector: 'ls-section-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="side"><ng-content select="[lsBarStart]" /></div>
    <div class="middle"><ng-content /></div>
    <div class="side end"><ng-content select="[lsBarEnd]" /></div>
  `,
  styles: `
    :host {
      --side: calc(3 * 2.25rem + 2 * var(--space-2));
      display: grid;
      flex: none;
      grid-template-columns: minmax(var(--side), 1fr) auto minmax(var(--side), 1fr);
      gap: var(--space-4);
      align-items: center;
      box-sizing: border-box;
      height: 3.875rem;
      padding: 0 var(--space-5);
      border-bottom: 1px solid var(--color-border);
      background: var(--color-surface);
      /* A stacking context of its own, above the page's sticky cards: the hover tips open over them. */
      position: relative;
      z-index: 30;
      view-transition-name: ls-section-bar;
    }
    .side {
      display: flex;
      gap: var(--space-2);
      align-items: center;
      min-width: 0;
    }
    .end {
      justify-content: flex-end;
    }
    @media (max-width: 36rem) {
      :host {
        --side: calc(2 * 2.25rem + var(--space-1));
        gap: var(--space-2);
        padding: 0 var(--space-3);
      }
      .side {
        gap: var(--space-1);
      }
    }
    @media print {
      :host {
        display: none;
      }
    }
  `,
})
export class SectionBar {}
