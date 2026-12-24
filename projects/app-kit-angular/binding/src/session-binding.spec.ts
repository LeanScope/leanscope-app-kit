import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ChoreoStackFrame, MoveResult, PendingQuestion } from '@leanscope/app-kit-angular';
import { LeanScopeSessionService } from '@leanscope/app-kit-angular';
import { LeanScopeSessionBinding, STUCK_TIMEOUT_MS, provideSessionBinding, type Outcome } from './session-binding';

const HUB: ChoreoStackFrame = { scenarioGuid: 'g-hub', scenarioCustomId: 'main' };
const task = (customId: string): ChoreoStackFrame => ({ scenarioGuid: `g-${customId}`, scenarioCustomId: customId });
const choreo = (customId: string) => ({ scenarioGuid: `g-${customId}`, scenarioCustomId: customId });

/** The hub's question; `gated`: the analysis waits for a recording. */
const hubQuestion = (gated = false): PendingQuestion => ({
  guid: 'hub-step',
  fieldKeys: ['selectedNeed'],
  required: ['selectedNeed'],
  schema: {
    type: 'object',
    properties: {
      selectedNeed: {
        type: 'string',
        oneOf: [
          { const: 'n-browse', title: 'Aufnahme wählen', 'x-choreo': choreo('pick-recording') },
          { const: 'n-play', title: 'Abspielen', 'x-choreo': choreo('play-recording') },
          {
            const: 'n-ask',
            title: 'Befragen',
            disabled: gated,
            'x-choreo': choreo('ask-recording'),
            ...(gated ? { 'x-disabledBy': [{ label: 'Aufnahme gewählt', answerKeys: ['selectedRecording'] }] } : {}),
          },
        ],
      },
    },
  },
});
const backQuestion: PendingQuestion = {
  guid: 'play-step',
  fieldKeys: ['back'],
  required: [],
  schema: { type: 'object', properties: { back: { type: 'boolean' } } },
};
const recordingQuestion: PendingQuestion = {
  guid: 'pick-step',
  fieldKeys: ['selectedRecording'],
  required: ['selectedRecording'],
  schema: { type: 'object', properties: { selectedRecording: { type: 'string' } } },
};
const analysisChoice: PendingQuestion = {
  guid: 'ask-step',
  fieldKeys: ['selectedNeed'],
  required: ['selectedNeed'],
  schema: {
    type: 'object',
    properties: {
      selectedNeed: {
        type: 'string',
        oneOf: [
          { const: 'n-q', title: 'Frage stellen', inputSchema: { type: 'object', properties: { message: { type: 'string' } } } },
          { const: 'n-b', title: 'Zurück', inputSchema: { type: 'object', properties: { back: { type: 'boolean' } } } },
        ],
      },
    },
  },
};
/** The task's choice on a server older than 0.211.0: its options name no form. */
const legacyAnalysisChoice: PendingQuestion = {
  guid: 'ask-step',
  fieldKeys: ['selectedNeed'],
  required: ['selectedNeed'],
  schema: {
    type: 'object',
    properties: {
      selectedNeed: {
        type: 'string',
        oneOf: [
          { const: 'n-q', title: 'Frage stellen' },
          { const: 'n-b', title: 'Zurück' },
        ],
      },
    },
  },
};
const messageQuestion: PendingQuestion = {
  guid: 'text-step',
  fieldKeys: ['message'],
  required: ['message'],
  schema: { type: 'object', properties: { message: { type: 'string' } } },
};
const briefQuestion: PendingQuestion = {
  guid: 'brief-step',
  fieldKeys: ['brief'],
  required: ['brief'],
  schema: { type: 'object', properties: { brief: { type: 'string', format: 'data-url' } } },
};

describe('LeanScopeSessionBinding', () => {
  const stack = signal<readonly ChoreoStackFrame[]>([]);
  const pendingQuestion = signal<PendingQuestion | null>(null);
  const state = signal<string>('asking');
  const error = signal<string | null>(null);
  const values = signal<Record<string, unknown>>({});
  const moveSupported = signal<boolean | null>(false);
  const submit = vi.fn(async (_answer: Record<string, unknown>, _options?: { submissionStep?: string }) => true);
  const moveTo = vi.fn(async (_ref: string): Promise<MoveResult> => ({ ok: true, applied: true }));
  const addressChoreo = signal<string | null>(null);
  const takeAddressChoreo = () => {
    const asked = addressChoreo();
    addressChoreo.set(null);
    return asked;
  };
  const session = {
    choreoStack: stack, pendingQuestion, state, error, values, moveSupported, submit, moveTo,
    addressChoreo, takeAddressChoreo,
  };
  let binding: LeanScopeSessionBinding;

  /** Lets the walk take its next steps (effects, then the answers they sent). */
  const walk = async () => {
    for (let i = 0; i < 5; i++) {
      TestBed.tick();
      await Promise.resolve();
      await Promise.resolve();
    }
    TestBed.tick();
  };
  /** The session takes answers as the real one does: the question is gone, and it works. */
  const takeAnswers = (then?: (answer: Record<string, unknown>) => void) =>
    submit.mockImplementation(async (answer) => {
      pendingQuestion.set(null);
      state.set('working');
      then?.(answer);
      return true;
    });
  const asks = (question: PendingQuestion) => {
    pendingQuestion.set(question);
    state.set('asking');
  };

  beforeEach(() => {
    vi.useFakeTimers();
    stack.set([HUB]);
    pendingQuestion.set(null);
    state.set('asking');
    error.set(null);
    values.set({});
    moveSupported.set(false);
    addressChoreo.set(null);
    submit.mockReset().mockResolvedValue(true);
    moveTo.mockReset().mockResolvedValue({ ok: true, applied: true });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    TestBed.configureTestingModule({
      providers: [
        provideSessionBinding({
          session: () => session as unknown as LeanScopeSessionService,
          areas: {
            browse: 'pick-recording',
            play: 'play-recording',
            analysis: { choreo: 'ask-recording', legacyTitle: /befrag/i },
          },
          slots: {
            recording: { key: 'selectedRecording', askedIn: 'browse' },
            question: { key: 'message', askedIn: 'analysis', host: false, legacyTitle: /frage/i },
            brief: { key: 'brief', host: false },
          },
        }),
      ],
    });
    binding = TestBed.inject(LeanScopeSessionBinding);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('reads', () => {
    it('knows where the session is from its choreo frames only', () => {
      stack.set([]);
      expect(binding.sessionArea()).toBeNull();
      expect(binding.screenArea()).toBeNull();
      stack.set([HUB]);
      expect(binding.sessionArea()).toBe('home');
      stack.set([HUB, task('ask-recording')]);
      expect(binding.sessionArea()).toBe('analysis');
      expect(binding.area('analysis').running()).toBe(true);
      expect(binding.area('analysis').active()).toBe(true);
      expect(binding.sync()).toBe('in-sync');
      // A task this app does not show is the home area, said once.
      stack.set([HUB, task('somewhere-else')]);
      expect(binding.sessionArea()).toBe('home');
    });

    it('follows a move it did not ask for (the widget answered)', () => {
      stack.set([HUB, task('ask-recording')]);
      expect(binding.screenArea()).toBe('analysis');
      stack.set([HUB, task('pick-recording')]);
      expect(binding.screenArea()).toBe('browse');
      expect(binding.sync()).toBe('in-sync');
      expect(submit).not.toHaveBeenCalled();
    });

    it("reads a slot's value from what the session holds, else from the question's prefill", () => {
      const recording = binding.slot('recording');
      expect(recording.value()).toBeNull();
      stack.set([HUB, task('pick-recording')]);
      asks({ ...recordingQuestion, prefill: { selectedRecording: 'rec-0' } });
      expect(recording.asked()).toBe(true);
      expect(recording.value()).toBe('rec-0');
      values.set({ selectedRecording: 'rec-1' });
      expect(recording.value()).toBe('rec-1');
      // A value set elsewhere (undo, the widget) is the value here.
      values.set({});
      pendingQuestion.set(null);
      expect(recording.value()).toBeNull();
    });

    it('counts a key only while the area that asks for it runs', () => {
      // A director's free-text question uses `message` too: not the analysis' slot.
      asks(messageQuestion);
      expect(binding.slot('question').asked()).toBe(false);
      expect(binding.understood()).toBe(false);
      stack.set([HUB, task('ask-recording')]);
      expect(binding.slot('question').asked()).toBe(true);
      expect(binding.understood()).toBe(true);
    });

    it('knows from the server whether the way to an area is open, also after the hub asked', async () => {
      const analysis = binding.area('analysis');
      expect(analysis.available()).toBe(true);
      asks(hubQuestion(true));
      await walk();
      expect(analysis.available()).toBe(false);
      expect(analysis.unavailableBecause()).toBe('Aufnahme gewählt');
      expect(binding.area('play').available()).toBe(true);
      // The session moved on; once it holds a recording, the precondition is met.
      stack.set([HUB, task('pick-recording')]);
      asks(recordingQuestion);
      await walk();
      expect(analysis.available()).toBe(false);
      values.set({ selectedRecording: 'rec-1' });
      expect(analysis.available()).toBe(true);
    });

    it('names the keys the page answers, for a widget on the same session', () => {
      expect(binding.hostSlots()).toEqual(['selectedNeed', 'needInput', 'back', 'selectedRecording']);
    });
  });

  describe('moves by answering (a server without the move route)', () => {
    it('enters an area with the option that names its choreo, and shows it at once', async () => {
      asks(hubQuestion());
      takeAnswers();
      const outcome = binding.area('play').enter();
      expect(binding.screenArea()).toBe('play');
      expect(binding.sessionArea()).toBe('home');
      expect(binding.sync()).toBe('syncing');
      expect(binding.area('play').entering()).toBe(true);
      await walk();
      expect(submit).toHaveBeenCalledWith({ selectedNeed: 'n-play' }, { submissionStep: 'hub-step' });
      // Still on its way: only the session's frame says it arrived.
      expect(binding.sync()).toBe('syncing');
      stack.set([HUB, task('play-recording')]);
      await walk();
      expect(binding.sync()).toBe('in-sync');
      expect(binding.area('play').entering()).toBe(false);
      await expect(outcome).resolves.toBe('taken');
    });

    it('leaves the running task first, then takes the option', async () => {
      stack.set([HUB, task('play-recording')]);
      asks(backQuestion);
      takeAnswers((answer) => {
        if ('back' in answer) {
          stack.set([HUB]);
          asks(hubQuestion());
        } else stack.set([HUB, task('ask-recording')]);
      });
      void binding.area('analysis').enter();
      await walk();
      expect(submit.mock.calls.map(([answer]) => answer)).toEqual([{ back: true }, { selectedNeed: 'n-ask' }]);
      expect(binding.sessionArea()).toBe('analysis');
      expect(binding.sync()).toBe('in-sync');
    });

    it('leaves a task whose way out is the form of an option', async () => {
      stack.set([HUB, task('ask-recording')]);
      asks(analysisChoice);
      takeAnswers(() => stack.set([HUB]));
      void binding.area('analysis').leave();
      expect(binding.screenArea()).toBe('home');
      await walk();
      expect(submit).toHaveBeenCalledWith({ selectedNeed: 'n-b', needInput: { back: true } }, { submissionStep: 'ask-step' });
      expect(binding.sync()).toBe('in-sync');
    });

    it('keeps one destination: the last one asked for wins', async () => {
      state.set('working');
      const first = binding.area('play').enter();
      const second = binding.area('analysis').enter();
      await expect(first).resolves.toBe('replaced');
      expect(binding.screenArea()).toBe('analysis');
      asks(hubQuestion());
      takeAnswers(() => stack.set([HUB, task('ask-recording')]));
      await walk();
      expect(submit).toHaveBeenCalledTimes(1);
      expect(submit).toHaveBeenCalledWith({ selectedNeed: 'n-ask' }, { submissionStep: 'hub-step' });
      await expect(second).resolves.toBe('taken');
    });

    it('waits without limit while the session works', async () => {
      stack.set([HUB, task('ask-recording')]);
      state.set('working');
      void binding.area('analysis').leave();
      await walk();
      vi.advanceTimersByTime(60_000);
      await walk();
      expect(binding.sync()).toBe('syncing');
      expect(submit).not.toHaveBeenCalled();
    });

    it('says so when the session asks something that leads nowhere, and is back where it is', async () => {
      stack.set([HUB, task('ask-recording')]);
      asks(messageQuestion);
      const outcome = binding.area('play').enter();
      await walk();
      expect(binding.sync()).toBe('syncing');
      vi.advanceTimersByTime(STUCK_TIMEOUT_MS);
      await walk();
      expect(binding.sync()).toBe('stuck');
      expect(binding.stuck()).toMatchObject({ wanted: { area: 'play' }, sessionArea: 'analysis', reason: 'blocked' });
      expect(binding.screenArea()).toBe('analysis');
      await expect(outcome).resolves.toBe('refused');

      // Trying again takes the way that opened meanwhile.
      asks(analysisChoice);
      takeAnswers(() => stack.set([HUB]));
      void binding.retry();
      expect(binding.stuck()).toBeNull();
      await walk();
      expect(submit).toHaveBeenCalledWith({ selectedNeed: 'n-b', needInput: { back: true } }, { submissionStep: 'ask-step' });
    });

    it('does not try a way the server closed, and says what is missing', async () => {
      asks(hubQuestion(true));
      void binding.area('analysis').enter();
      await walk();
      expect(submit).not.toHaveBeenCalled();
      expect(binding.stuck()).toMatchObject({ reason: 'unavailable', detail: 'Aufnahme gewählt', sessionArea: 'home' });
    });

    it('gives a destination up when the session does not take an answer', async () => {
      asks(hubQuestion());
      submit.mockResolvedValue(false);
      error.set('That question is no longer open.');
      void binding.area('play').enter();
      await walk();
      expect(submit).toHaveBeenCalledTimes(1);
      expect(binding.stuck()).toMatchObject({ reason: 'refused', detail: 'That question is no longer open.' });
    });

    it('clears what it said once the session moves', async () => {
      asks(hubQuestion(true));
      void binding.area('analysis').enter();
      await walk();
      expect(binding.sync()).toBe('stuck');
      stack.set([HUB, task('pick-recording')]);
      expect(binding.sync()).toBe('in-sync');
    });

    it('lets a destination go quietly when the session is over', async () => {
      state.set('ended');
      await expect(binding.area('play').enter()).resolves.toBe('dropped');
      state.set('working');
      const outcome = binding.area('play').enter();
      state.set('error');
      await walk();
      await expect(outcome).resolves.toBe('dropped');
      expect(binding.stuck()).toBeNull();
      expect(binding.sync()).toBe('in-sync');
    });

    it('only reads titles against an older server, and only in the hub', async () => {
      const old: PendingQuestion = {
        ...hubQuestion(),
        schema: { type: 'object', properties: { selectedNeed: { oneOf: [{ const: 'n-old', title: 'Aufnahme befragen' }] } } },
      };
      const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
      asks(old);
      takeAnswers();
      void binding.area('analysis').enter();
      await walk();
      expect(submit).toHaveBeenCalledWith({ selectedNeed: 'n-old' }, { submissionStep: 'hub-step' });
      expect(info).toHaveBeenCalledTimes(1);
    });
  });

  it('goes on when an answer was refused because another question is pending by now', async () => {
    stack.set([HUB, task('ask-recording')]);
    asks(backQuestion);
    // Someone else left the task meanwhile: the server refuses the answer and the hub asks.
    submit.mockImplementationOnce(async () => {
      stack.set([HUB]);
      asks(hubQuestion());
      return false;
    });
    takeAnswers(() => stack.set([HUB, task('play-recording')]));
    void binding.area('play').enter();
    await walk();
    expect(binding.stuck()).toBeNull();
    expect(submit).toHaveBeenLastCalledWith({ selectedNeed: 'n-play' }, { submissionStep: 'hub-step' });
    expect(binding.sync()).toBe('in-sync');
  });

  describe('moves by the server route', () => {
    beforeEach(() => moveSupported.set(null));

    it('takes a resumed session to the choreo the address named', async () => {
      stack.set([HUB, task('ask-recording')]);
      asks(messageQuestion);
      addressChoreo.set(HUB.scenarioCustomId ?? HUB.scenarioGuid);
      await walk();
      expect(moveTo).toHaveBeenCalledWith(HUB.scenarioCustomId ?? HUB.scenarioGuid);
      expect(binding.screenArea()).toBe('home');
      expect(binding.sync()).toBe('syncing');
      stack.set([HUB]);
      await walk();
      expect(binding.sync()).toBe('in-sync');
      expect(addressChoreo()).toBeNull();
    });

    it('takes it to a task the address named, and leaves a choreo that is no area alone', async () => {
      addressChoreo.set('play-recording');
      await walk();
      expect(moveTo).toHaveBeenCalledWith('play-recording');
      moveTo.mockClear();
      stack.set([HUB]);
      addressChoreo.set('some-other-choreo');
      await walk();
      expect(moveTo).not.toHaveBeenCalled();
      expect(addressChoreo()).toBeNull();
    });

    it('asks the server to move, from any question, and waits for its frame', async () => {
      stack.set([HUB, task('ask-recording')]);
      asks(messageQuestion);
      void binding.area('play').enter();
      await walk();
      expect(moveTo).toHaveBeenCalledWith('play-recording');
      expect(submit).not.toHaveBeenCalled();
      expect(binding.sync()).toBe('syncing');
      stack.set([HUB, task('play-recording')]);
      await walk();
      expect(binding.sync()).toBe('in-sync');
    });

    it('moves while the session works, and home by the root choreo', async () => {
      stack.set([HUB, task('ask-recording')]);
      state.set('working');
      moveTo.mockResolvedValue({ ok: true, applied: false });
      void binding.area('home').enter();
      await walk();
      expect(moveTo).toHaveBeenCalledWith('main');
      vi.advanceTimersByTime(60_000);
      await walk();
      expect(binding.sync()).toBe('syncing');
    });

    it('answers its way when the server has no such route', async () => {
      asks(hubQuestion());
      takeAnswers(() => stack.set([HUB, task('play-recording')]));
      moveTo.mockImplementation(async () => {
        moveSupported.set(false);
        return { ok: false, unsupported: true, status: 404, message: 'not found' };
      });
      void binding.area('play').enter();
      await walk();
      expect(moveTo).toHaveBeenCalledTimes(1);
      expect(submit).toHaveBeenCalledWith({ selectedNeed: 'n-play' }, { submissionStep: 'hub-step' });
      expect(binding.sync()).toBe('in-sync');
    });

    it('says why the server refused a move', async () => {
      moveTo.mockResolvedValue({ ok: false, unsupported: false, status: 409, code: 'precondition-open', message: 'no recording picked' });
      asks(hubQuestion());
      void binding.area('analysis').enter();
      await walk();
      expect(submit).not.toHaveBeenCalled();
      expect(binding.stuck()).toMatchObject({ reason: 'unavailable', detail: 'no recording picked' });
    });

    it('does not ask the server for a way the hub shows as closed', async () => {
      asks(hubQuestion(true));
      void binding.area('analysis').enter();
      await walk();
      expect(moveTo).not.toHaveBeenCalled();
      expect(submit).not.toHaveBeenCalled();
      expect(binding.stuck()).toMatchObject({ reason: 'unavailable', detail: 'Aufnahme gewählt' });
    });

    it('gives up when the frame does not follow a move that was taken', async () => {
      asks(hubQuestion());
      void binding.area('play').enter();
      await walk();
      vi.advanceTimersByTime(STUCK_TIMEOUT_MS);
      await walk();
      expect(binding.stuck()).toMatchObject({ reason: 'blocked', sessionArea: 'home' });
    });
  });

  describe('slots', () => {
    it('takes the session to the area that asks, gives it the value, and counts it at once', async () => {
      asks(hubQuestion());
      values.set({ selectedRecording: 'rec-0' });
      takeAnswers((answer) => {
        if ('selectedNeed' in answer) {
          stack.set([HUB, task('pick-recording')]);
          asks(recordingQuestion);
        }
      });
      const recording = binding.slot('recording');
      const outcome = recording.set('rec-1');
      expect(recording.value()).toBe('rec-1');
      expect(recording.pending()).toBe(true);
      expect(binding.screenArea()).toBe('browse');
      await walk();
      expect(submit.mock.calls.map(([answer]) => answer)).toEqual([{ selectedNeed: 'n-browse' }, { selectedRecording: 'rec-1' }]);
      await expect(outcome).resolves.toBe('taken');
      // The session works on it: still pending, the screen stays, and says it settles.
      expect(recording.pending()).toBe(true);
      expect(binding.settling()).toBe(true);
      // It is done once the session is ready for input again, wherever that is.
      stack.set([HUB]);
      values.set({ selectedRecording: 'rec-1' });
      asks(hubQuestion());
      await walk();
      expect(binding.sync()).toBe('in-sync');
      expect(recording.pending()).toBe(false);
      expect(recording.value()).toBe('rec-1');
      expect(submit).toHaveBeenCalledTimes(2);
    });

    it("is back at the session's value when the session does not take one", async () => {
      values.set({ selectedRecording: 'rec-0' });
      stack.set([HUB, task('ask-recording')]);
      asks(messageQuestion);
      const recording = binding.slot('recording');
      const outcome = recording.set('rec-1');
      expect(recording.value()).toBe('rec-1');
      await walk();
      vi.advanceTimersByTime(STUCK_TIMEOUT_MS);
      await walk();
      await expect(outcome).resolves.toBe('refused');
      expect(recording.value()).toBe('rec-0');
      expect(binding.stuck()?.wanted).toEqual({ area: 'browse', values: { recording: 'rec-1' } });
    });

    it('gives a value along with an option that names no form, and again when asked on its own', async () => {
      stack.set([HUB, task('ask-recording')]);
      asks(legacyAnalysisChoice);
      takeAnswers((answer) => {
        // The session took the option, and asks for its text on its own after all.
        if ('selectedNeed' in answer) asks(messageQuestion);
      });
      void binding.slot('question').set('Warum?');
      await walk();
      expect(submit.mock.calls.map(([answer]) => answer)).toEqual([
        { selectedNeed: 'n-q', needInput: { message: 'Warum?' } },
        { message: 'Warum?' },
      ]);
      expect(binding.settling()).toBe(true);
      asks(legacyAnalysisChoice);
      await walk();
      expect(binding.sync()).toBe('in-sync');
      expect(submit).toHaveBeenCalledTimes(2);
    });

    it('gives a value with the form of an option once: the field asked next is the next question', async () => {
      stack.set([HUB, task('ask-recording')]);
      asks(analysisChoice);
      takeAnswers();
      void binding.slot('question').set('Warum?');
      await walk();
      // The session works on the answer, then asks for the next question in the same task.
      asks(messageQuestion);
      await walk();
      expect(submit.mock.calls.map(([answer]) => answer)).toEqual([
        { selectedNeed: 'n-q', needInput: { message: 'Warum?' } },
      ]);
      expect(binding.slot('question').pending()).toBe(false);
      expect(binding.slot('question').handing()).toBe(false);
    });

    it('holds a value without an area until the session asks for it', async () => {
      state.set('working');
      const brief = binding.slot('brief');
      const encode = vi.fn((_ask: unknown, value: unknown) => `pending://${value}`);
      const outcome = brief.set('offer.pdf', encode);
      expect(brief.pending()).toBe(true);
      expect(brief.value()).toBe('offer.pdf');
      await walk();
      expect(submit).not.toHaveBeenCalled();
      // No destination: the screen stays where the session is.
      expect(binding.sync()).toBe('in-sync');

      takeAnswers();
      asks(briefQuestion);
      await walk();
      expect(encode).toHaveBeenCalledTimes(1);
      expect(submit).toHaveBeenCalledWith({ brief: 'pending://offer.pdf' }, { submissionStep: 'brief-step' });
      await expect(outcome).resolves.toBe('taken');
      expect(brief.pending()).toBe(false);
    });

    it('replaces and releases a held value', async () => {
      state.set('working');
      const brief = binding.slot('brief');
      const first = brief.set('a.pdf');
      const second = brief.set('b.pdf');
      await expect(first).resolves.toBe('replaced');
      brief.release();
      await expect(second).resolves.toBe('replaced');
      asks(briefQuestion);
      await walk();
      expect(submit).not.toHaveBeenCalled();
    });
  });

  it('refuses ids it was not given', () => {
    expect(() => binding.area('nowhere')).toThrow(/no area/);
    expect(() => binding.slot('nothing')).toThrow(/no slot/);
    expect(() => binding.goTo({ area: 'play', values: { nothing: 1 } })).toThrow(/no slot/);
  });
});

/** Keeps the type import used where a spec only awaits outcomes. */
export type _Outcome = Outcome;
