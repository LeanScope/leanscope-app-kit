import type {
  AnswerOption,
  AnswerPropertySchema,
  AnswerSchema,
  ChoreoRef,
  OptionPrecondition,
  PendingQuestion,
  Step,
} from './agent-server.types';

// What a session's frames and questions say, read without guessing. Pure functions: the session
// binding (`session-binding.ts`) is built on them, and an app may use them on their own.

/**
 * The field of a need choice: the session asks which of several needs to follow, answered with
 * `{ selectedNeed: <option const> }`. A hub asks its tasks this way.
 */
export const CHOICE_FIELD = 'selectedNeed';

/** Where a need choice takes the picked option's own form: beside `selectedNeed`, never inside it. */
export const NEED_INPUT_FIELD = 'needInput';

/** The facet a task is left with, by convention (`docs/apps-contract.md`). */
export const LEAVE_FIELD = 'back';

/** One option of a need choice, as the server offers it right now. */
export interface ChoiceOption {
  /** What to submit as `selectedNeed`. */
  value: string;
  title: string;
  description?: string;
  /** Offered, but not open yet: never submitted. */
  disabled: boolean;
  /** The preconditions still open, when the server names them. */
  disabledBy: readonly OptionPrecondition[];
  /** The choreo the session continues into with this option, when the server names it. */
  choreo?: ChoreoRef;
  /** The option's own form. */
  form?: AnswerSchema;
}

/** The options of the need choice `question` asks, in the server's order; none when it asks none. */
export function choiceOptionsOf(question: PendingQuestion | null | undefined): ChoiceOption[] {
  const entries = question?.schema?.properties?.[CHOICE_FIELD]?.oneOf;
  if (!Array.isArray(entries)) return [];
  return entries.filter((o) => typeof o?.const === 'string' && o.const.trim()).map(toOption);
}

function toOption(entry: AnswerOption): ChoiceOption {
  const value = entry.const as string;
  const choreo = entry['x-choreo'];
  const disabledBy = entry['x-disabledBy'];
  return {
    value,
    title: (typeof entry.title === 'string' && entry.title.trim()) || value,
    ...(typeof entry.description === 'string' && entry.description.trim()
      ? { description: entry.description.trim() }
      : {}),
    disabled: entry.disabled === true,
    disabledBy: Array.isArray(disabledBy)
      ? disabledBy.filter((p) => p && typeof p.label === 'string' && Array.isArray(p.answerKeys))
      : [],
    ...(choreo && typeof choreo.scenarioGuid === 'string' ? { choreo } : {}),
    ...(isSchema(entry.inputSchema) ? { form: entry.inputSchema } : {}),
  };
}

/** Whether `ref` (a choreo's `customId`, else its guid) names `choreo`. */
export function refNames(ref: string, choreo: ChoreoRef | null | undefined): boolean {
  const wanted = ref.trim();
  if (!wanted || !choreo) return false;
  return choreo.scenarioCustomId?.trim() === wanted || choreo.scenarioGuid === wanted;
}

/** A choreo an app shows, and how to recognise its option on a server that names no choreo. */
export interface ChoreoTarget {
  /** The choreo's ref: its `customId`, else its guid. */
  ref: string;
  /**
   * DEPRECATED, for a server older than 0.210.0 only: the option's title. Used when no option of
   * the choice names its choreo. Remove once every server the app meets is 0.210.0 or newer.
   */
  legacyTitle?: RegExp;
}

/**
 * Which of `targets` each option of the choice enters, by option value. An option says so itself
 * (`x-choreo`). Only when no option of the choice does (an older server), a target's
 * `legacyTitle` decides, the first target that matches winning; `legacy` then is true.
 */
export function enteringOptionsOf<Id extends string>(
  options: readonly ChoiceOption[],
  targets: Readonly<Record<Id, ChoreoTarget>>,
): { byTarget: Partial<Record<Id, ChoiceOption>>; legacy: boolean } {
  const ids = Object.keys(targets) as Id[];
  const byTarget: Partial<Record<Id, ChoiceOption>> = {};
  const named = options.some((o) => o.choreo);
  for (const option of options) {
    const id = named
      ? ids.find((i) => refNames(targets[i].ref, option.choreo))
      : ids.find((i) => targets[i].legacyTitle?.test(option.title.normalize('NFC')));
    if (id && !byTarget[id]) byTarget[id] = option;
  }
  return { byTarget, legacy: !named && Object.keys(byTarget).length > 0 };
}

/** How the session takes a value for one field key right now. */
export interface FieldAsk {
  /** As a field of the question's own form, or as the form of an option of its need choice. */
  via: 'field' | 'option';
  /**
   * The option names no form for the key (`legacyOptionAskOf`): the value goes along, but the
   * session is expected to ask for it on its own next.
   */
  byTitle?: true;
  /** The field's schema. */
  field: AnswerPropertySchema;
  /** The field is the only one the question asks for. */
  alone: boolean;
  /** The question that asks. */
  question: PendingQuestion;
  /** The answer that gives `value` for the key. */
  answer(value: unknown): Record<string, unknown>;
}

/**
 * How `question` takes a value for `key`: as its own field, or with the enabled option of its
 * need choice whose form asks for it (`{ selectedNeed, needInput: { key } }`, in one answer).
 * `null` when it does not ask for it.
 */
export function fieldAskOf(question: PendingQuestion | null | undefined, key: string): FieldAsk | null {
  if (!question) return null;
  const properties = question.schema?.properties ?? {};
  const keys = question.fieldKeys.length ? question.fieldKeys : Object.keys(properties);
  // A question may name its fields without a schema for them: the key alone says what it asks.
  const direct = properties[key] ?? (keys.includes(key) ? {} : undefined);
  if (direct && !properties[CHOICE_FIELD]) {
    return { via: 'field', field: direct, alone: keys.length === 1, question, answer: (value) => ({ [key]: value }) };
  }
  for (const option of choiceOptionsOf(question)) {
    const field = option.disabled ? undefined : option.form?.properties?.[key];
    if (!field) continue;
    return {
      via: 'option',
      field,
      alone: false,
      question,
      answer: (value) => ({ [CHOICE_FIELD]: option.value, [NEED_INPUT_FIELD]: { [key]: value } }),
    };
  }
  return null;
}

/**
 * DEPRECATED way to a value, for a server whose need choice names no form on its options: the
 * enabled option titled like `title` is taken for the one that leads to the question for `key`.
 * The answer picks it and carries the value along (a server without a form for the option
 * ignores it and asks for the key on its own next). Only read when no option of the choice says
 * anything itself (no form, no choreo); `null` otherwise.
 */
export function legacyOptionAskOf(
  question: PendingQuestion | null | undefined,
  key: string,
  title: RegExp | undefined,
): FieldAsk | null {
  if (!question || !title) return null;
  const options = choiceOptionsOf(question).filter((o) => !o.disabled);
  if (!options.length || options.some((o) => o.form || o.choreo)) return null;
  const option = options.find((o) => title.test(o.title.normalize('NFC')));
  if (!option) return null;
  return {
    via: 'option',
    byTitle: true,
    field: {},
    alone: false,
    question,
    answer: (value) => ({ [CHOICE_FIELD]: option.value, [NEED_INPUT_FIELD]: { [key]: value } }),
  };
}

/**
 * The answer that leaves a task, else `null`: the question asks the leave facet (`back`) itself,
 * or offers it as the form of an option of its need choice. Its value is whatever the field's
 * schema takes; the facet's presence is the request.
 */
export function leaveAnswerOf(
  question: PendingQuestion | null | undefined,
  key: string = LEAVE_FIELD,
): Record<string, unknown> | null {
  const ask = fieldAskOf(question, key);
  return ask ? ask.answer(validValueFor(ask.field)) : null;
}

/** A value a field's schema takes, whatever type its author gave it. */
export function validValueFor(field: AnswerPropertySchema): unknown {
  const option = [...(field.oneOf ?? []), ...(field.anyOf ?? [])].find(
    (o) => o && o.disabled !== true && o.const !== undefined,
  );
  if (option) return option.const;
  if (field.enum?.length) return field.enum[0];
  if (field.default !== undefined) return field.default;
  const types = Array.isArray(field.type) ? field.type : [field.type];
  if (types.includes('boolean')) return true;
  if (types.includes('number') || types.includes('integer')) return 1;
  return 'back';
}

/** The value a question starts a field with: its prefill, else the field's `default`. */
export function prefillOf(question: PendingQuestion | null | undefined, key: string): unknown {
  const field = question?.schema?.properties?.[key];
  if (!question || !field) return undefined;
  for (const value of [question.prefill?.[key], field.default]) {
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

/**
 * The preconditions of `option` that are still open, given what the session holds: one counts as
 * met once any of its `answerKeys` has a value. An option the server disabled without saying why
 * stays closed (`[{ label: '', answerKeys: [] }]`).
 */
export function openPreconditionsOf(
  option: Pick<ChoiceOption, 'disabled' | 'disabledBy'>,
  values: Readonly<Record<string, unknown>>,
): readonly OptionPrecondition[] {
  if (!option.disabled) return [];
  if (!option.disabledBy.length) return [{ label: '', answerKeys: [] }];
  return option.disabledBy.filter((p) => !p.answerKeys.some((key) => hasValue(values[key])));
}

/**
 * The answers in a session's steps, by field key, the latest per key: what an older server
 * (no `answers` frame) lets a client know of what the session holds. A human step's `line` is the
 * answer as JSON, bare or in the review envelope (`{ kind, schema, data }`); an option's form
 * (`needInput`) counts by its own keys. Not undo-aware.
 */
export function answersOfSteps(
  steps: readonly Pick<Step, 'actorSymbolRef' | 'line' | 'pending'>[],
): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const step of steps) {
    const line = step.line?.trim();
    if (step.actorSymbolRef !== 'human' || step.pending || !line?.startsWith('{')) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    if (!isRecord(parsed)) continue;
    const answer = isRecord(parsed['data']) ? parsed['data'] : parsed;
    for (const [key, value] of Object.entries(answer)) {
      if (key === NEED_INPUT_FIELD && isRecord(value)) Object.assign(values, value);
      else values[key] = value;
    }
  }
  return values;
}

/** Whether two answer values are the same (JSON values: by content). */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

function hasValue(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return false;
  return !Array.isArray(value) || value.length > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isSchema(value: unknown): value is AnswerSchema {
  return isRecord(value);
}
