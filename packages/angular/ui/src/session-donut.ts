import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * A small countdown ring: the share of the session's lifetime that is left (`fraction`, 0..1)
 * drains clockwise from the top. Same geometry as the agent server's `DriveDonut`.
 */
@Component({
  selector: 'ls-session-donut',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg [attr.width]="size()" [attr.height]="size()" [attr.viewBox]="viewBox()" aria-hidden="true">
      <circle class="track" [attr.cx]="center()" [attr.cy]="center()" [attr.r]="radius()" [attr.stroke-width]="stroke()" />
      <circle
        class="progress"
        [attr.cx]="center()"
        [attr.cy]="center()"
        [attr.r]="radius()"
        [attr.stroke-width]="stroke()"
        [attr.stroke-dasharray]="circumference()"
        [attr.stroke-dashoffset]="dashOffset()"
        [attr.transform]="rotate()"
      />
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
    circle {
      fill: none;
    }
    .track {
      stroke: var(--color-border);
    }
    .progress {
      stroke: var(--color-accent);
      stroke-linecap: round;
      transition: stroke-dashoffset 0.9s linear;
    }
  `,
})
export class SessionDonut {
  /** Share of the lifetime left: 1 full, 0 empty. */
  readonly fraction = input.required<number>();
  /** Edge length in px. */
  readonly size = input(18);

  protected readonly stroke = computed(() => Math.max(2.5, Math.round(this.size() * 0.16)));
  protected readonly center = computed(() => this.size() / 2);
  protected readonly radius = computed(() => (this.size() - this.stroke()) / 2);
  protected readonly circumference = computed(() => 2 * Math.PI * this.radius());
  protected readonly dashOffset = computed(
    () => this.circumference() * (1 - Math.max(0, Math.min(1, this.fraction()))),
  );
  protected readonly viewBox = computed(() => `0 0 ${this.size()} ${this.size()}`);
  protected readonly rotate = computed(() => `rotate(-90 ${this.center()} ${this.center()})`);
}
