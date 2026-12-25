import { parseBusyLine } from '../brand.service';
import { buildLoadingLineShape } from './loading-line-shape';

/** A brand pack's busy-line.svg, as an app's default pack has it. */
const wave = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 8 52 24">
  <path fill="none" stroke="currentColor" stroke-width="2.64"
    d="M 2,20 C 6,12 10,12 14,20 C 18,28 22,28 26,20 C 30,12 34,12 38,20 C 42,28 46,28 50,20" />
</svg>`;

describe('brand busy line', () => {
  for (const [brand, svg] of [['a wave', wave]]) {
    it(`${brand}: a busy-line.svg builds a seamless morph`, () => {
      const line = parseBusyLine(svg);
      expect(line).not.toBeNull();
      const shape = buildLoadingLineShape(line!.path, line!.strokeWidth);
      const frames = shape.values.split(';');
      expect(frames.length).toBe(shape.keyTimes.split(';').length);
      expect(frames[0]).toBe(shape.rest);
      expect(shape.viewBox.split(' ').map(Number).every(Number.isFinite)).toBe(true);
    });
  }

  it('reads no line from an SVG without a path', () => {
    expect(parseBusyLine('<svg xmlns="http://www.w3.org/2000/svg"></svg>')).toBeNull();
  });
});
