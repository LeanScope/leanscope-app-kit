import type { PendingQuestion } from './agent-server.types';
import {
  answersOfSteps,
  choiceOptionsOf,
  enteringOptionsOf,
  fieldAskOf,
  leaveAnswerOf,
  openPreconditionsOf,
  prefillOf,
  refNames,
  sameValue,
} from './session-model';

const question = (properties: Record<string, unknown>, extra: Partial<PendingQuestion> = {}): PendingQuestion => ({
  guid: 'step-1',
  fieldKeys: Object.keys(properties),
  required: [],
  schema: { type: 'object', properties: properties as never },
  ...extra,
});

const hub = question({
  selectedNeed: {
    type: 'string',
    oneOf: [
      { const: 'n-browse', title: 'Aufnahme wählen', 'x-choreo': { scenarioGuid: 'g-pick', scenarioCustomId: 'pick-recording' } },
      {
        const: 'n-ask',
        title: 'Gewählte Aufnahme befragen',
        disabled: true,
        'x-choreo': { scenarioGuid: 'g-ask', scenarioCustomId: 'ask-recording' },
        'x-disabledBy': [{ label: 'Aufnahme gewählt', answerKeys: ['selectedRecording'] }],
      },
      { const: 'n-other', title: 'Etwas anderes' },
      { const: '', title: 'leer' },
    ],
  },
});

const taskChoice = question({
  selectedNeed: {
    type: 'string',
    oneOf: [
      { const: 'n-q', title: 'Frage stellen', inputSchema: { type: 'object', properties: { message: { type: 'string', maxLength: 200 } } } },
      { const: 'n-b', title: 'Zurück', inputSchema: { type: 'object', properties: { back: { type: 'boolean' } } } },
    ],
  },
});

describe('choiceOptionsOf', () => {
  it('reads the options with what the server says about them', () => {
    const options = choiceOptionsOf(hub);
    expect(options.map((o) => o.value)).toEqual(['n-browse', 'n-ask', 'n-other']);
    expect(options[1]).toMatchObject({
      disabled: true,
      choreo: { scenarioCustomId: 'ask-recording' },
      disabledBy: [{ label: 'Aufnahme gewählt', answerKeys: ['selectedRecording'] }],
    });
    expect(options[2].choreo).toBeUndefined();
    expect(choiceOptionsOf(question({ message: { type: 'string' } }))).toEqual([]);
    expect(choiceOptionsOf(null)).toEqual([]);
  });
});

describe('enteringOptionsOf', () => {
  const targets = { analysis: { ref: 'ask-recording', legacyTitle: /befrag/i }, browse: { ref: 'g-pick', legacyTitle: /wähl/i } };

  it('matches an option to its area by the choreo it names, by customId or guid', () => {
    const { byTarget, legacy } = enteringOptionsOf(choiceOptionsOf(hub), targets);
    expect(byTarget.browse?.value).toBe('n-browse');
    expect(byTarget.analysis?.value).toBe('n-ask');
    expect(legacy).toBe(false);
  });

  it('falls back to titles only when no option names a choreo, the first area declared winning', () => {
    const old = question({
      selectedNeed: {
        oneOf: [
          { const: 'a', title: 'Aufnahme wählen' },
          { const: 'b', title: 'Gewählte Aufnahme befragen' },
        ],
      },
    });
    const { byTarget, legacy } = enteringOptionsOf(choiceOptionsOf(old), targets);
    expect(legacy).toBe(true);
    // "Gewählte … befragen" matches both patterns: analysis is declared first.
    expect(byTarget.analysis?.value).toBe('b');
    expect(byTarget.browse?.value).toBe('a');
    // A task's own choice names no choreo and matches no title: nothing, and no legacy.
    expect(enteringOptionsOf(choiceOptionsOf(taskChoice), { play: { ref: 'play-recording' } })).toEqual({ byTarget: {}, legacy: false });
  });
});

describe('refNames', () => {
  it('compares a ref with a choreo by customId, else guid', () => {
    expect(refNames('pick-recording', { scenarioGuid: 'g', scenarioCustomId: 'pick-recording' })).toBe(true);
    expect(refNames('g', { scenarioGuid: 'g' })).toBe(true);
    expect(refNames('', { scenarioGuid: '' })).toBe(false);
    expect(refNames('x', undefined)).toBe(false);
  });
});

describe('fieldAskOf', () => {
  it('finds a field of the form itself', () => {
    const ask = fieldAskOf(question({ selectedRecording: { type: 'string' } }), 'selectedRecording');
    expect(ask).toMatchObject({ via: 'field', alone: true });
    expect(ask?.answer('rec-1')).toEqual({ selectedRecording: 'rec-1' });
    expect(fieldAskOf(question({ a: {}, b: {} }), 'a')?.alone).toBe(false);
    // A question that names its field without a schema for it still asks for it.
    expect(fieldAskOf({ guid: 'q', fieldKeys: ['moderator'], required: [] }, 'moderator')).toMatchObject({ via: 'field', alone: true });
  });

  it('finds a field in the form of an enabled option, answered with the option in one go', () => {
    const ask = fieldAskOf(taskChoice, 'message');
    expect(ask).toMatchObject({ via: 'option', alone: false, field: { maxLength: 200 } });
    expect(ask?.answer('Warum?')).toEqual({ selectedNeed: 'n-q', needInput: { message: 'Warum?' } });
  });

  it('is null when nothing asks for the key', () => {
    expect(fieldAskOf(hub, 'message')).toBeNull();
    expect(fieldAskOf(null, 'message')).toBeNull();
  });
});

describe('leaveAnswerOf', () => {
  it('answers the leave facet with a value its schema takes', () => {
    expect(leaveAnswerOf(question({ back: { type: 'boolean' } }))).toEqual({ back: true });
    expect(leaveAnswerOf(question({ back: { enum: ['ja'] } }))).toEqual({ back: 'ja' });
    expect(leaveAnswerOf(taskChoice)).toEqual({ selectedNeed: 'n-b', needInput: { back: true } });
    expect(leaveAnswerOf(question({ done: { type: 'boolean' } }), 'done')).toEqual({ done: true });
  });

  it('is null when the question offers no way out: never guessed from a title', () => {
    const bare = question({ selectedNeed: { oneOf: [{ const: 'x', title: 'Zurück zur Übersicht' }] } });
    expect(leaveAnswerOf(bare)).toBeNull();
    expect(leaveAnswerOf(hub)).toBeNull();
  });
});

describe('prefillOf', () => {
  it('is the prefill, else the default', () => {
    const q = question({ selectedRecording: { type: 'string', default: 'rec-d' } });
    expect(prefillOf(q, 'selectedRecording')).toBe('rec-d');
    expect(prefillOf({ ...q, prefill: { selectedRecording: 'rec-p' } }, 'selectedRecording')).toBe('rec-p');
    expect(prefillOf(q, 'other')).toBeUndefined();
  });
});

describe('openPreconditionsOf', () => {
  const [, ask] = choiceOptionsOf(hub);

  it('is what is still missing, given what the session holds', () => {
    expect(openPreconditionsOf(ask, {})).toEqual([{ label: 'Aufnahme gewählt', answerKeys: ['selectedRecording'] }]);
    expect(openPreconditionsOf(ask, { selectedRecording: 'rec-1' })).toEqual([]);
    expect(openPreconditionsOf({ disabled: false, disabledBy: [] }, {})).toEqual([]);
  });

  it('keeps an option closed that the server disabled without saying why', () => {
    expect(openPreconditionsOf({ disabled: true, disabledBy: [] }, { selectedRecording: 'rec-1' })).toHaveLength(1);
  });
});

describe('answersOfSteps', () => {
  it('reads the latest answer per key from the human steps', () => {
    const steps = [
      { actorSymbolRef: 'human', line: JSON.stringify({ kind: 'review', data: { selectedRecording: 'rec-1' } }) },
      { actorSymbolRef: 'agent', line: '{"selectedRecording":"never"}' },
      { actorSymbolRef: 'human', line: 'Hallo' },
      { actorSymbolRef: 'human', line: '{broken' },
      { actorSymbolRef: 'human', line: JSON.stringify({ selectedNeed: 'n', needInput: { message: 'Warum?' } }) },
      { actorSymbolRef: 'human', line: JSON.stringify({ selectedRecording: 'rec-2' }) },
      { actorSymbolRef: 'human', line: JSON.stringify({ selectedRecording: 'rec-3' }), pending: true },
    ];
    expect(answersOfSteps(steps)).toEqual({ selectedRecording: 'rec-2', selectedNeed: 'n', message: 'Warum?' });
  });
});

describe('sameValue', () => {
  it('compares by content', () => {
    expect(sameValue(['a'], ['a'])).toBe(true);
    expect(sameValue({ a: 1 }, { a: 2 })).toBe(false);
    expect(sameValue(undefined, null)).toBe(false);
  });
});
