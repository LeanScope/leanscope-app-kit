import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LEANSCOPE_CONFIG, type LeanScopeConfig } from '@leanscope/app-kit-angular';
import { LsChatAnswerCard } from './chat-answer-card';
import { LsChatThinkingCard } from './chat-thinking-card';

@Component({
  imports: [LsChatAnswerCard, LsChatThinkingCard],
  template: `
    <ls-chat-answer-card class="plain" question="How many?" [focused]="focused()"><p class="body">Twelve.</p></ls-chat-answer-card>
    <ls-chat-answer-card class="own" question="ignored"><em lsChatQuestion>Who?</em></ls-chat-answer-card>
    <ls-chat-thinking-card [question]="pending()" [activity]="activity()" />
  `,
})
class Host {
  readonly focused = signal(false);
  readonly pending = signal('Why?');
  readonly activity = signal<string | null>(null);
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

describe('chat answer card', () => {
  it('shows the question above the content it is given', async () => {
    const { el } = await setup();
    const card = el.querySelector('.plain')!;
    expect(card.querySelector('.q')!.textContent).toContain('How many?');
    expect(card.querySelector('.body')!.textContent).toBe('Twelve.');
  });

  it("shows the app's own question element in place of the text", async () => {
    const { el } = await setup();
    const q = el.querySelector('.own .q')!;
    expect(q.querySelector('em')!.textContent).toBe('Who?');
    expect(q.textContent).not.toContain('ignored');
  });

  it('is set off while focused', async () => {
    const { fixture, host, el } = await setup();
    expect(el.querySelector('.plain')!.classList).not.toContain('focused');
    host.focused.set(true);
    await fixture.whenStable();
    expect(el.querySelector('.plain')!.classList).toContain('focused');
  });
});

describe('chat thinking card', () => {
  afterEach(() => vi.useRealTimers());

  it('shows the question and its own text while the session names no activity', async () => {
    const { el } = await setup();
    const card = el.querySelector('ls-chat-thinking-card')!;
    expect(card.querySelector('.q')!.textContent).toContain('Why?');
    expect(card.querySelector('.activity')!.textContent).toContain('Working on it');
  });

  it('shows what the session is doing, and German for a de locale', async () => {
    const { fixture, host, el } = await setup('de-DE');
    const activity = el.querySelector('ls-chat-thinking-card .activity')!;
    expect(activity.textContent).toContain('Wird bearbeitet');
    host.activity.set('Daten abfragen');
    await fixture.whenStable();
    expect(activity.textContent).toContain('Daten abfragen');
  });

  it('counts the seconds and starts over with the next question', async () => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({});
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const elapsed = () => fixture.nativeElement.querySelector('.elapsed').textContent;
    expect(elapsed()).toBe('0 s');
    vi.advanceTimersByTime(3000);
    fixture.detectChanges();
    expect(elapsed()).toBe('3 s');
    fixture.componentInstance.pending.set('And then?');
    fixture.detectChanges();
    expect(elapsed()).toBe('0 s');
    vi.advanceTimersByTime(1000);
    fixture.detectChanges();
    expect(elapsed()).toBe('1 s');
  });
});
