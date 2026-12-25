import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LEANSCOPE_CONFIG, type LeanScopeConfig } from '@leanscope/app-kit-angular';
import { LsChatComposer } from './chat-composer';
import { LsChatExamples, type ChatExample } from './chat-examples';
import { LsChatExamplesDrawer } from './chat-examples-drawer';

@Component({
  imports: [LsChatComposer, LsChatExamples, LsChatExamplesDrawer],
  template: `
    <ls-chat-composer [(text)]="draft" [enabled]="enabled()" [max]="30" (ask)="asked.push($event)" />
    <ls-chat-examples [examples]="examples()" (pick)="draft.set($event)" />
    <ls-chat-examples-drawer [examples]="examples()" (pick)="draft.set($event)" (closed)="closed = true" />
  `,
})
class Host {
  readonly draft = signal('');
  readonly enabled = signal(true);
  readonly examples = signal<(string | ChatExample)[]>(['How many?', { text: 'Who said so?', icon: 'user' }]);
  readonly composer = viewChild.required(LsChatComposer);
  asked: string[] = [];
  closed = false;
}

async function setup(locale?: string) {
  TestBed.configureTestingModule({
    providers: locale ? [{ provide: LEANSCOPE_CONFIG, useValue: { locale } as LeanScopeConfig }] : [],
  });
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el: HTMLElement = fixture.nativeElement;
  return { fixture, host: fixture.componentInstance, el };
}

function type(el: HTMLElement, text: string): void {
  const field = el.querySelector('textarea')!;
  field.value = text;
  field.dispatchEvent(new Event('input'));
}

describe('chat composer', () => {
  it('sends the trimmed question on Enter and empties the field', async () => {
    const { fixture, host, el } = await setup();
    type(el, '  How many?  ');
    await fixture.whenStable();
    el.querySelector('textarea')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await fixture.whenStable();
    expect(host.asked).toEqual(['How many?']);
    expect(host.draft()).toBe('');
  });

  it('keeps Shift+Enter for a new line', async () => {
    const { fixture, host, el } = await setup();
    type(el, 'First line');
    await fixture.whenStable();
    el.querySelector('textarea')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true }));
    await fixture.whenStable();
    expect(host.asked).toEqual([]);
  });

  it('sends nothing while empty or disabled, and shows the characters left', async () => {
    const { fixture, host, el } = await setup();
    const button = el.querySelector<HTMLButtonElement>('ls-chat-composer button[type=submit]')!;
    expect(button.disabled).toBe(true);
    type(el, 'Ten chars!');
    await fixture.whenStable();
    expect(el.querySelector('.count')!.textContent).toBe('20');
    expect(button.disabled).toBe(false);
    host.enabled.set(false);
    await fixture.whenStable();
    expect(button.disabled).toBe(true);
    expect(el.querySelector('textarea')!.placeholder).toBe('One moment …');
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    expect(host.asked).toEqual([]);
  });

  it('labels its field, in German for a de locale', async () => {
    const { el } = await setup('de-DE');
    const field = el.querySelector('textarea')!;
    expect(el.querySelector(`label[for="${field.id}"]`)!.textContent).toBe('Deine Frage');
    expect(el.querySelector('ls-chat-composer button[type=submit]')!.getAttribute('aria-label')).toBe('Frage senden');
  });
});

describe('chat examples', () => {
  it('shows plain texts and texts with an icon, and emits the picked text', async () => {
    const { fixture, host, el } = await setup();
    const cards = el.querySelectorAll<HTMLButtonElement>('ls-chat-examples:not(ls-chat-examples-drawer *) .card');
    expect([...cards].map((card) => card.textContent!.trim())).toEqual(['How many?', 'Who said so?']);
    cards[1].click();
    await fixture.whenStable();
    expect(host.draft()).toBe('Who said so?');
    expect(el.querySelector('textarea')!.value).toBe('Who said so?');
  });

  it('the drawer shows the same cards under a heading and can be closed', async () => {
    const { fixture, host, el } = await setup();
    const drawer = el.querySelector('ls-chat-examples-drawer')!;
    expect(drawer.querySelector('h2')!.textContent!.trim()).toBe('Example questions');
    drawer.querySelector<HTMLButtonElement>('.card')!.click();
    await fixture.whenStable();
    expect(host.draft()).toBe('How many?');
    drawer.querySelector<HTMLButtonElement>('header button')!.click();
    expect(host.closed).toBe(true);
  });
});

@Component({
  imports: [LsChatComposer],
  template: `
    <ls-chat-composer
      [(text)]="draft"
      [context]="context()"
      [dropActive]="dragging()"
      dropType="application/x-test"
      dropHint="Drop here"
      (clearContext)="context.set(null)"
      (dropped)="drops = drops + 1"
    />
  `,
})
class DropHost {
  readonly draft = signal('Why?');
  readonly context = signal<string | null>('Refers to: chart 1');
  readonly dragging = signal(false);
  readonly composer = viewChild.required(LsChatComposer);
  drops = 0;
}

describe('chat composer, context and drop target', () => {
  async function setupDrop() {
    TestBed.configureTestingModule({});
    const fixture = TestBed.createComponent(DropHost);
    await fixture.whenStable();
    return { fixture, host: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  it('shows what the question refers to and lets the user remove it', async () => {
    const { fixture, host, el } = await setupDrop();
    expect(el.querySelector('.context')!.textContent).toContain('Refers to: chart 1');
    el.querySelector<HTMLButtonElement>('.context button')!.click();
    await fixture.whenStable();
    expect(host.context()).toBeNull();
    expect(el.querySelector('.context')).toBeNull();
  });

  it('offers itself while something is dragged, and reports the drop', async () => {
    const { fixture, host, el } = await setupDrop();
    const form = el.querySelector('form')!;
    expect(form.classList).not.toContain('drop-ready');
    host.dragging.set(true);
    await fixture.whenStable();
    expect(form.classList).toContain('drop-ready');
    expect(el.querySelector('.drop-label')!.textContent).toContain('Drop here');
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    form.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);
    expect(host.drops).toBe(1);
  });

  it('ignores a drop while nothing it takes is dragged, and shakes on reject', async () => {
    const { fixture, host, el } = await setupDrop();
    const form = el.querySelector('form')!;
    form.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    expect(host.drops).toBe(0);
    host.composer().reject('Already there.');
    await fixture.whenStable();
    expect(form.classList).toContain('rejected');
    expect(el.querySelector('[aria-live=polite].sr-only')!.textContent).toBe('Already there.');
  });
});
