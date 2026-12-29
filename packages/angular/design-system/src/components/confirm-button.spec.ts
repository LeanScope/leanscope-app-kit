import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DsConfirmButton } from './confirm-button';
import { DsSearchField } from './search-field';

@Component({
  imports: [DsConfirmButton],
  template: `<div (keydown.escape)="escaped.set(true)">
    <button id="other">x</button>
    <ds-confirm-button label="Kommentar löschen" [disabled]="off()" (confirmed)="count.set(count() + 1)" />
  </div>`,
})
class Host {
  readonly count = signal(0);
  readonly escaped = signal(false);
  readonly off = signal(false);
}

describe('ds-confirm-button', () => {
  async function setup() {
    const fixture = TestBed.createComponent(Host);
    const root = fixture.nativeElement as HTMLElement;
    document.body.append(root);
    await fixture.whenStable();
    const find = (selector: string) => root.querySelector<HTMLButtonElement>(selector);
    const click = async (selector: string) => {
      find(selector)!.click();
      await fixture.whenStable();
    };
    const settled = async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      await fixture.whenStable();
    };
    return { host: fixture.componentInstance, find, click, settled };
  }

  it('asks first, with the focus on cancel, and deletes only when confirmed', async () => {
    const { host, find, click, settled } = await setup();
    find('.ask-first')!.focus();
    await click('.ask-first');
    await settled();
    expect(find('.ask-first')).toBeNull();
    expect(document.activeElement).toBe(find('.cancel'));
    // Cancel is last: it sits where the trash was.
    expect(find('.ask')!.lastElementChild).toBe(find('.cancel'));
    expect(host.count()).toBe(0);
    await click('.confirm');
    expect(host.count()).toBe(1);
    expect(document.activeElement).toBe(find('.ask-first'));
  });

  it('goes back on cancel', async () => {
    const { host, find, click } = await setup();
    await click('.ask-first');
    await click('.cancel');
    expect(host.count()).toBe(0);
    expect(find('.ask-first')!.getAttribute('aria-label')).toBe('Kommentar löschen');
  });

  it('goes back on Esc, which the page around it hears only when there was nothing to go back from', async () => {
    const { host, find, click, settled } = await setup();
    await click('.ask-first');
    const esc = () => new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
    find('.cancel')!.dispatchEvent(esc());
    await settled();
    expect(find('.ask-first')).not.toBeNull();
    expect(host.escaped()).toBe(false);
    find('.ask-first')!.dispatchEvent(esc());
    expect(host.escaped()).toBe(true);
  });

  it('goes back when the focus leaves it, and leaves the focus where it went', async () => {
    const { find, click, settled } = await setup();
    await click('.ask-first');
    find('#other')!.focus();
    await settled();
    expect(find('.ask-first')).not.toBeNull();
    expect(document.activeElement).toBe(find('#other'));
  });
});

describe('ds-search-field', () => {
  it('has a label and hands on what is typed', async () => {
    const fixture = TestBed.createComponent(DsSearchField);
    fixture.componentRef.setInput('label', 'Leitfaden durchsuchen');
    await fixture.whenStable();
    const field = (fixture.nativeElement as HTMLElement).querySelector('input')!;
    expect(field.labels![0].textContent).toContain('Leitfaden durchsuchen');
    field.value = 'Preis';
    field.dispatchEvent(new Event('input'));
    expect(fixture.componentInstance.text()).toBe('Preis');
  });
});
