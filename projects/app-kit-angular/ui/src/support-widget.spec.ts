import { TestBed } from '@angular/core/testing';
import { LEANSCOPE_CONFIG, type LeanScopeConfig } from '@leanscope/app-kit-angular';
import { SupportWidget, isParked, type WidgetState } from './support-widget';

const ORIGIN = 'https://agents-ui.example';

describe('isParked', () => {
  it('is the pill: minimized, or with a quick message', () => {
    expect(isParked('minimized')).toBe(true);
    expect(isParked('hint')).toBe(true);
    expect(isParked('modal')).toBe(false);
    expect(isParked('fullscreen')).toBe(false);
    expect(isParked(undefined)).toBe(false);
  });
});

describe('SupportWidget', () => {
  let iframe: HTMLIFrameElement;
  let anchor: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: LEANSCOPE_CONFIG, useValue: { agentUiUrl: ORIGIN } as LeanScopeConfig }],
    });
    // The loader's iframe, as if the loader had installed it already.
    iframe = document.createElement('iframe');
    iframe.title = 'Support widget';
    document.body.appendChild(iframe);
    anchor = document.createElement('div');
    anchor.getBoundingClientRect = () => ({ left: 100, top: 200, right: 140, bottom: 240, width: 40, height: 40 }) as DOMRect;
    document.body.appendChild(anchor);
  });
  afterEach(() => {
    iframe.remove();
    anchor.remove();
    document.querySelectorAll('script').forEach((s) => s.remove());
  });

  /** The widget reports its geometry, the way the loader receives it. */
  const report = (state: WidgetState) =>
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: ORIGIN,
        source: iframe.contentWindow,
        data: { type: 'lsa/support/geometry', state, left: 900, top: 700, width: 220, height: 56 },
      }),
    );

  it('anchors the widget with a quick message like the minimized one', () => {
    const widget = TestBed.inject(SupportWidget);
    widget.show('tok');
    widget.anchorTo(anchor);

    report('hint');
    // Right of the anchor, centred on it: 140 + 12, 220 - 56 / 2.
    expect(iframe.style.left).toBe('152px');
    expect(iframe.style.top).toBe('192px');

    iframe.style.left = '';
    report('minimized');
    expect(iframe.style.left).toBe('152px');
  });

  it('leaves the open widget where it put itself', () => {
    const widget = TestBed.inject(SupportWidget);
    widget.show('tok');
    widget.anchorTo(anchor);
    report('modal');
    expect(iframe.style.left).toBe('');
  });

  it('puts the support mode and the host slots on the widget URL', () => {
    const widget = TestBed.inject(SupportWidget);
    widget.show('tok', { supportMode: 'reactive', hostSlots: ['selectedNeed', 'back'] });
    const url = new URL(iframe.src);
    expect(url.origin).toBe(ORIGIN);
    expect(url.searchParams.get('sessionToken')).toBe('tok');
    expect(url.searchParams.get('appShell')).toBe('widget');
    expect(url.searchParams.get('supportMode')).toBe('reactive');
    expect(url.searchParams.get('hostSlots')).toBe('selectedNeed,back');
  });

  it('puts nothing on the URL for off, as for every enduser', () => {
    const widget = TestBed.inject(SupportWidget);
    widget.show('tok', { supportMode: 'off' });
    const url = new URL(iframe.src);
    expect(url.searchParams.has('supportMode')).toBe(false);
    expect(url.searchParams.has('hostSlots')).toBe(false);
  });

  it('keeps the iframe for the same session and options (its chat stays)', () => {
    const widget = TestBed.inject(SupportWidget);
    widget.show('tok', { supportMode: 'dev' });
    const src = iframe.src;
    iframe.src = `${src}#kept`;
    widget.show('tok', { supportMode: 'dev' });
    expect(iframe.src).toBe(`${src}#kept`);
  });

  it('posts no anchor to a hidden widget', () => {
    const widget = TestBed.inject(SupportWidget);
    const post = vi.spyOn(iframe.contentWindow!, 'postMessage').mockImplementation(() => undefined);
    widget.show('tok');
    widget.hide();
    post.mockClear();
    widget.anchorTo(anchor);
    expect(post).not.toHaveBeenCalled();
  });
});
