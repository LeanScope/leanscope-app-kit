import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ChoreoStackFrame, PendingQuestion } from '@leanscope/app-kit-angular';
import type { LeanScopeSessionService } from '@leanscope/app-kit-angular';
import { LeanScopeSessionBinding, provideSessionBinding } from '@leanscope/app-kit-angular/binding';
import { LsArea } from './area.directive';
import { LsSyncNotice } from './sync-notice';

const HUB: ChoreoStackFrame = { scenarioGuid: 'g-hub', scenarioCustomId: 'main' };
const ASK: ChoreoStackFrame = { scenarioGuid: 'g-ask', scenarioCustomId: 'ask-recording' };
const gatedHub: PendingQuestion = {
  guid: 'hub-step',
  fieldKeys: ['selectedNeed'],
  required: [],
  schema: {
    type: 'object',
    properties: {
      selectedNeed: {
        oneOf: [
          {
            const: 'n-ask',
            title: 'Befragen',
            disabled: true,
            'x-choreo': { scenarioGuid: 'g-ask', scenarioCustomId: 'ask-recording' },
            'x-disabledBy': [{ label: 'Aufnahme gewählt', answerKeys: ['selectedRecording'] }],
          },
        ],
      },
    },
  },
};

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LsArea, LsSyncNotice],
  template: `
    <button id="home" lsArea="home" [lsAreaAlso]="['play']" (click)="clicks.update((n) => n + 1)">Diskussion</button>
    <button id="analysis" lsArea="analysis">Analyse</button>
    <ls-sync-notice retryLabel="Nochmal" />
  `,
})
class Host {
  readonly clicks = signal(0);
}

describe('[lsArea] and <ls-sync-notice>', () => {
  const stack = signal<readonly ChoreoStackFrame[]>([]);
  const pendingQuestion = signal<PendingQuestion | null>(null);
  const state = signal('working');
  const session = {
    choreoStack: stack,
    pendingQuestion,
    state,
    error: signal<string | null>(null),
    values: signal<Record<string, unknown>>({}),
    moveSupported: signal<boolean | null>(false),
    addressChoreo: signal<string | null>(null),
    takeAddressChoreo: () => null,
    submit: vi.fn(async () => true),
    moveTo: vi.fn(),
  };

  function setup() {
    stack.set([]);
    pendingQuestion.set(null);
    state.set('working');
    TestBed.configureTestingModule({
      providers: [
        provideSessionBinding({
          session: () => session as unknown as LeanScopeSessionService,
          areas: { analysis: 'ask-recording', play: 'play-recording' },
        }),
      ],
    });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const button = (id: string) => fixture.nativeElement.querySelector(`#${id}`) as HTMLButtonElement;
    return { fixture, button, binding: TestBed.inject(LeanScopeSessionBinding) };
  }

  it('does nothing before the session said where it is: the control keeps its own handler', () => {
    const { fixture, button, binding } = setup();
    button('home').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.clicks()).toBe(1);
    expect(binding.wanted()).toBeNull();
    expect(button('home').getAttribute('aria-current')).toBeNull();
  });

  it('marks the area on screen, also for the areas shown under the same control', () => {
    const { fixture, button } = setup();
    stack.set([HUB]);
    fixture.detectChanges();
    expect(button('home').getAttribute('aria-current')).toBe('page');
    expect(button('analysis').getAttribute('aria-current')).toBeNull();
    stack.set([HUB, { scenarioGuid: 'g-play', scenarioCustomId: 'play-recording' }]);
    fixture.detectChanges();
    expect(button('home').getAttribute('aria-current')).toBe('page');
  });

  it('makes its area the destination on a click, and says it is on its way', () => {
    const { fixture, button, binding } = setup();
    stack.set([HUB]);
    fixture.detectChanges();
    button('analysis').click();
    fixture.detectChanges();
    expect(binding.wanted()).toEqual({ area: 'analysis' });
    expect(button('analysis').getAttribute('aria-current')).toBe('page');
    expect(button('analysis').getAttribute('aria-busy')).toBe('true');
    // Back from the analysis: the home control leaves it.
    stack.set([HUB, ASK]);
    fixture.detectChanges();
    button('home').click();
    expect(binding.wanted()).toEqual({ area: 'home' });
  });

  it('is closed while the server offers no open way, with what is missing', () => {
    const { fixture, button, binding } = setup();
    stack.set([HUB]);
    pendingQuestion.set(gatedHub);
    state.set('asking');
    fixture.detectChanges();
    expect(button('analysis').getAttribute('aria-disabled')).toBe('true');
    expect(button('analysis').getAttribute('title')).toBe('Aufnahme gewählt');
    button('analysis').click();
    expect(binding.wanted()).toBeNull();
  });

  it('says where the session still is when it did not follow, and offers to try again', () => {
    const { fixture, binding } = setup();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    stack.set([HUB]);
    pendingQuestion.set(gatedHub);
    state.set('asking');
    fixture.detectChanges();
    void binding.area('analysis').enter();
    TestBed.tick();
    fixture.detectChanges();
    const notice = fixture.nativeElement.querySelector('.ls-sync-notice') as HTMLElement;
    expect(notice.textContent).toContain('The session is still in "home"');
    expect(notice.textContent).toContain('missing: Aufnahme gewählt');
    expect(notice.querySelector('.ls-sync-notice-retry')?.textContent).toBe('Nochmal');
    (notice.querySelector('.ls-sync-notice-dismiss') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ls-sync-notice')).toBeNull();
    vi.restoreAllMocks();
  });
});
