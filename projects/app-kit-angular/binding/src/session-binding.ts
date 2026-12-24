import {
  Injectable,
  InjectionToken,
  type Provider,
  type Signal,
  type WritableSignal,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import type { ChoreoStackFrame, PendingQuestion } from '@leanscope/app-kit-angular';
import { LeanScopeSessionService } from '@leanscope/app-kit-angular';
import {
  CHOICE_FIELD,
  LEAVE_FIELD,
  NEED_INPUT_FIELD,
  type ChoiceOption,
  type ChoreoTarget,
  type FieldAsk,
  choiceOptionsOf,
  enteringOptionsOf,
  fieldAskOf,
  leaveAnswerOf,
  legacyOptionAskOf,
  openPreconditionsOf,
  prefillOf,
  refNames,
} from '@leanscope/app-kit-angular';

/**
 * How long a destination waits while the session asks something that offers no way towards it.
 * Short: what the session asks is the server's word, so waiting longer changes nothing.
 */
export const STUCK_TIMEOUT_MS = 5_000;
/** The most answers one destination may cost (leave, the hub's option, a value, …). */
export const MAX_ANSWERS = 6;

/** An area of the app and the choreo it stands for. */
export interface AreaConfig {
  /** The choreo's ref: its `customId`, else its guid. */
  choreo: string;
  /**
   * DEPRECATED, for a server older than 0.210.0 only: how the hub's option into this area is
   * titled. Areas are tried in the order declared, so put the more specific pattern first.
   */
  legacyTitle?: RegExp;
}

/** A value of the session the app shows or sets, by the key of its facet. */
export interface SlotConfig {
  /** The field key of the answer (the facet's `key`). */
  key: string;
  /**
   * The area whose choreo asks for it. With it, `set()` takes the session there first, and the
   * key only counts while that area runs (another choreo may use the same key for something else).
   * Without it, `set()` holds the value until the session asks for it.
   */
  askedIn?: string;
  /**
   * The page answers a question for this slot with its own controls, so a chat widget on the page
   * points to the page for it (`hostSlots`). Default true.
   */
  host?: boolean;
  /**
   * DEPRECATED, for a server whose need choice carries no form on its options (older than
   * 0.211.0): how the option that leads to this slot's question is titled (a task that asks "a question, or back?").
   * Only read inside `askedIn`, and only while no option of the choice names a form or a choreo.
   */
  legacyTitle?: RegExp;
}

/** What binds an app to its session: declared once, in app code. */
export interface SessionBindingConfig {
  /**
   * The session to bind, read in an injection context. Default: the root
   * `LeanScopeSessionService`.
   */
  session?: () => LeanScopeSessionService;
  /** The id of the area the root choreo (the hub) stands for. Default `home`. */
  home?: string;
  /** Area id → the choreo it stands for (its ref, or more). */
  areas: Readonly<Record<string, string | AreaConfig>>;
  /** Slot id → the value of the session it stands for. */
  slots?: Readonly<Record<string, SlotConfig>>;
  /** The facet a task is left with. Default `back`. */
  leaveKey?: string;
  /**
   * DEPRECATED, for a server whose need choice carries no form on its options (older than
   * 0.211.0): how the option that leaves a task is titled. Only read inside a task, and only while no option of the
   * choice names a form or a choreo.
   */
  leaveLegacyTitle?: RegExp;
}

export const SESSION_BINDING_CONFIG = new InjectionToken<SessionBindingConfig>('SESSION_BINDING_CONFIG');

/**
 * Binds the app two-way to a session, for the component (or route) it is provided in:
 *
 *   providers: [provideSessionBinding({ areas: { browse: 'pick-recording' }, slots: { … } })]
 */
export function provideSessionBinding(config: SessionBindingConfig): Provider[] {
  return [{ provide: SESSION_BINDING_CONFIG, useValue: config }, LeanScopeSessionBinding];
}

/** Where the app wants the session: an area, and values to give it there (by slot id). */
export interface Destination {
  readonly area: string;
  readonly values?: Readonly<Record<string, unknown>>;
}

/** `in-sync`: the screen shows where the session is. `syncing`: the session is on its way. */
export type SyncState = 'in-sync' | 'syncing' | 'stuck';

/** A destination the session did not get to. The screen is back where the session is. */
export interface SessionStuck {
  readonly wanted: Destination;
  /** Where the session still is. */
  readonly sessionArea: string | null;
  /**
   * - `blocked`: the session asks something that offers no way there.
   * - `unavailable`: the way is offered, but not open (`detail`: what is missing).
   * - `refused`: the session did not take an answer or the move (`detail`: its word).
   * - `unanswered`: it took more answers than a destination may cost.
   */
  readonly reason: 'blocked' | 'unavailable' | 'refused' | 'unanswered';
  readonly detail?: string;
}

/** What became of a value or a destination handed to the binding. */
export type Outcome = 'taken' | 'refused' | 'replaced' | 'dropped';

/** Builds the answer's value when the session asks (e.g. parks a file, shapes a persona ref). */
export type Encode = (ask: FieldAsk, value: unknown) => unknown;

/** One area of the app, bound to its choreo. */
export interface AreaBinding {
  readonly id: string;
  /** The session runs this area's choreo. */
  readonly running: Signal<boolean>;
  /** The screen shows this area: the session runs it, or is on its way to it. */
  readonly active: Signal<boolean>;
  /** Asked for, and the session is not there yet. */
  readonly entering: Signal<boolean>;
  /** The session offers the way here and it is open, as far as the server said. */
  readonly available: Signal<boolean>;
  /** What is missing while it is not open (the preconditions' labels; `''` when unnamed). */
  readonly unavailableBecause: Signal<string | null>;
  /** Makes this area the session's destination. */
  enter(): Promise<Outcome>;
  /** Leaves for the home area. */
  leave(): Promise<Outcome>;
}

/** One value of the session, bound by its key. */
export interface SlotBinding {
  readonly id: string;
  readonly key: string;
  /** The value: the one on its way, else what the session holds; `null` for none. */
  readonly value: Signal<unknown>;
  /** How the session asks for it right now; `null` while it does not. */
  readonly ask: Signal<FieldAsk | null>;
  readonly asked: Signal<boolean>;
  /** A value set here is on its way (walking there, held, or the session works on it). */
  readonly pending: Signal<boolean>;
  /**
   * The value is still being handed over: not sent yet, or sent along with an option that names
   * no form for it, so the session will ask for it on its own next. False once the session has it for good
   * (what it says from then on is about the value), also while `pending` stays true.
   */
  readonly handing: Signal<boolean>;
  /**
   * Gives the session `value`: answers now when asked, else takes the session to `askedIn`, else
   * holds it until the session asks. Resolves once the session took it (or why not).
   */
  set(value: unknown, encode?: Encode): Promise<Outcome>;
  /** Takes a held value back. */
  release(): void;
}

/** A destination on its way. */
interface Heading {
  readonly dest: Destination;
  readonly encoders: Readonly<Record<string, Encode | undefined>>;
  /** The slot ids whose value the session took. */
  readonly sent: WritableSignal<ReadonlySet<string>>;
  /**
   * Slots whose value went along with an option that names no form for it (an older server):
   * only these are asked for once more on their own. A value that went in with the option's own
   * form is with the session; when the task then asks for the field, that is its next question.
   */
  readonly sentByTitle: Set<string>;
  readonly resent: Set<string>;
  answers: number;
  /** The move route was asked for this destination, and whether it took the move. */
  moved: boolean;
  moveTaken: boolean;
  done(outcome: Outcome): void;
  readonly outcome: Promise<Outcome>;
}

interface Held {
  readonly value: unknown;
  readonly encode?: Encode;
  done(outcome: Outcome): void;
}

type Next =
  | { kind: 'arrived' }
  | { kind: 'wait' }
  | { kind: 'blocked' }
  | { kind: 'unavailable'; detail: string }
  | { kind: 'move' }
  | { kind: 'answer'; question: PendingQuestion; build: () => Record<string, unknown>; slot?: string; byTitle?: boolean };

/**
 * The two-way binding of an app to its session. The session is the single source of truth:
 *
 * - **Read:** what the screen shows is derived from the session's frames only: the area from its
 *   `choreo` stack, a slot's value from what it holds, what can be answered from what it asks.
 * - **Write:** a control never answers the session itself. It names a destination (`area.enter()`,
 *   `goTo()`) or sets a slot (`slot.set()`), and the binding gets the session there: by the
 *   server's move route, else by answering what the session asks, one question at a time.
 * - **One destination** at a time; the last one asked for wins. While it is on its way the screen
 *   may run ahead through `screenArea()` only, and `sync()` says `syncing`.
 * - **Never dropped silently:** a destination the session does not get to is `stuck()`, which
 *   says where the session still is; the screen is back there.
 * - **No guessing:** which option enters which choreo, and why one is closed, is the server's
 *   word (`x-choreo`, `x-disabledBy`).
 *
 * Declare areas and slots with `provideSessionBinding()`; see `docs/session-binding.md`.
 */
@Injectable()
export class LeanScopeSessionBinding {
  private readonly config = inject(SESSION_BINDING_CONFIG);
  /** The bound session. */
  readonly session: LeanScopeSessionService = this.config.session?.() ?? inject(LeanScopeSessionService);
  /** The id of the area the root choreo stands for. */
  readonly home = this.config.home ?? 'home';
  private readonly leaveKey = this.config.leaveKey ?? LEAVE_FIELD;
  private readonly targets: Readonly<Record<string, ChoreoTarget>> = Object.fromEntries(
    Object.entries(this.config.areas).map(([id, area]) => [
      id,
      typeof area === 'string' ? { ref: area } : { ref: area.choreo, legacyTitle: area.legacyTitle },
    ]),
  );
  private readonly slotConfigs = this.config.slots ?? {};
  private readonly areas = new Map<string, AreaBinding>();
  private readonly slots = new Map<string, SlotBinding>();
  private readonly warned = new Set<string>();

  private readonly _wanted = signal<Heading | null>(null);
  private readonly _held = signal<Readonly<Record<string, Held>>>({});
  /** An answer or a move is out, and what follows from it is not settled yet. */
  private readonly stepping = signal(false);
  private readonly _stuck = linkedSignal<readonly ChoreoStackFrame[], SessionStuck | null>({
    source: this.session.choreoStack,
    computation: () => null,
  });
  /** The destination given up last, to try again with what it carried. */
  private givenUp: Heading | null = null;
  /** The hub's options into the areas, as it offered them last. */
  private readonly offers = signal<Readonly<Partial<Record<string, ChoiceOption>>>>({});

  /**
   * Where the session really is: the area of the choreo it runs, from its `choreo` frames and
   * nothing else. `null` before the first frame. The app cannot set it.
   */
  readonly sessionArea = computed<string | null>(() => this.areaOf(this.session.choreoStack()));
  /** The destination on its way; `null` when the session is where the screen is. */
  readonly wanted = computed<Destination | null>(() => this._wanted()?.dest ?? null);
  /**
   * Which area the screen shows: the one asked for while the session is on its way (`syncing`),
   * else `sessionArea()`. The only way the screen runs ahead of the session.
   */
  readonly screenArea = computed<string | null>(() =>
    this.sessionArea() === null ? null : (this._wanted()?.dest.area ?? this.sessionArea()),
  );
  /** A destination the session did not get to; the next move of the session clears it. */
  readonly stuck = this._stuck.asReadonly();
  /** One status for the whole screen. */
  readonly sync = computed<SyncState>(() => (this._wanted() ? 'syncing' : this._stuck() ? 'stuck' : 'in-sync'));
  /** The session is on its way: take no input for it. */
  readonly syncing = computed(() => this._wanted() !== null);
  /**
   * While `syncing`: everything was handed over, and the session works on it (an answer is being
   * written). The session is where it was wanted; it is just not ready for input yet.
   */
  readonly settling = computed(() => {
    const heading = this._wanted();
    return !!heading && allSent(heading);
  });
  /** Something is on its way: a destination, an answer, a move. */
  readonly busy = computed(() => this.stepping() || this.syncing());
  /** The session is over (ended, or lost its connection): nothing answers it any more. */
  readonly over = computed(() => {
    const state = this.session.state();
    return state === 'ended' || state === 'error';
  });
  /**
   * The pending question is one the binding answers (a way into an area, a way out, a slot): the
   * app's controls stand for it, so it needs no form of its own.
   */
  readonly understood = computed(() => {
    const question = this.session.pendingQuestion();
    if (!question) return false;
    if (Object.keys(this.entering(question)).length) return true;
    if (this.sessionArea() !== this.home && this.leaveAnswer(question)) return true;
    return Object.keys(this.slotConfigs).some((id) => this.askOf(id, question) !== null);
  });
  /**
   * The field keys the page answers with its own controls, for a chat widget on the same session
   * (`SupportWidget.show(…, { hostSlots })`).
   */
  readonly hostSlots = computed<readonly string[]>(() => [
    ...new Set([
      CHOICE_FIELD,
      NEED_INPUT_FIELD,
      this.leaveKey,
      ...Object.values(this.slotConfigs)
        .filter((slot) => slot.host !== false)
        .map((slot) => slot.key),
    ]),
  ]);

  constructor() {
    for (const [id, slot] of Object.entries(this.slotConfigs)) {
      if (slot.askedIn && slot.askedIn !== this.home && !this.targets[slot.askedIn]) {
        throw new Error(`[binding] slot "${id}" is asked in "${slot.askedIn}", which is no area`);
      }
    }
    // What the hub offers, kept past its question: a tab knows whether its way is open while
    // another area runs.
    effect(() => {
      const question = this.session.pendingQuestion();
      if (!this.session.choreoStack().length) return untracked(() => this.offers.set({}));
      const entering = question ? this.entering(question) : {};
      if (Object.keys(entering).length) untracked(() => this.offers.update((all) => ({ ...all, ...entering })));
    });
    // The walk: one step per state of the session, until it is where it is wanted.
    effect((onCleanup) => {
      const heading = this._wanted();
      if (!heading || this.stepping()) return;
      if (this.over()) return untracked(() => this.finish(heading, 'dropped'));
      const next = this.next(heading);
      switch (next.kind) {
        case 'wait':
          return;
        case 'arrived':
          return untracked(() => this.finish(heading, 'taken'));
        case 'unavailable':
          return untracked(() => this.giveUp(heading, 'unavailable', next.detail));
        case 'blocked': {
          // What the session asks leads nowhere: given up in time, unless it moves on by itself.
          const timer = setTimeout(() => this.giveUp(heading, 'blocked'), STUCK_TIMEOUT_MS);
          return onCleanup(() => clearTimeout(timer));
        }
        case 'move':
          return untracked(() => this.move(heading));
        case 'answer':
          return untracked(() => this.answer(heading, next));
      }
    });
    // The address named another choreo than the one a resumed session runs: the session goes
    // there, as for a click (shown while on its way, said when it does not follow).
    effect(() => {
      const stack = this.session.choreoStack();
      if (!stack.length || !this.session.addressChoreo()) return;
      untracked(() => {
        const asked = this.session.takeAddressChoreo();
        if (!asked) return;
        const area = refNames(asked, stack[0])
          ? this.home
          : Object.keys(this.targets).find((id) => this.targets[id].ref === asked);
        if (area) void this.goTo({ area });
        else console.warn(`[binding] the address names the choreo ${asked}, which is no area of this app: not followed`);
      });
    });
    // A held value goes in as soon as the session asks for its slot.
    effect(() => {
      const held = this._held();
      const question = this.session.pendingQuestion();
      if (!question || this.stepping() || this.session.state() !== 'asking') return;
      for (const id of Object.keys(held)) {
        const ask = this.askOf(id, question);
        if (ask) return untracked(() => this.sendHeld(id, ask));
      }
    });
  }

  /** The binding of one area. `id` is a declared area, or the home area. */
  area(id: string): AreaBinding {
    let area = this.areas.get(id);
    if (!area) {
      if (id !== this.home && !this.targets[id]) throw new Error(`[binding] "${id}" is no area`);
      area = this.bindArea(id);
      this.areas.set(id, area);
    }
    return area;
  }

  /** The binding of one slot. */
  slot(id: string): SlotBinding {
    let slot = this.slots.get(id);
    if (!slot) {
      const config = this.slotConfigs[id];
      if (!config) throw new Error(`[binding] "${id}" is no slot`);
      slot = this.bindSlot(id, config);
      this.slots.set(id, slot);
    }
    return slot;
  }

  /**
   * Makes `destination` where the session is wanted. It replaces one still on its way. Resolves
   * with what became of it: `taken` (the session is there, or took the values), `refused` (see
   * `stuck()`), `replaced` by a later one, `dropped` because the session is over.
   */
  goTo(destination: Destination, encoders: Readonly<Record<string, Encode | undefined>> = {}): Promise<Outcome> {
    if (destination.area !== this.home && !this.targets[destination.area]) {
      throw new Error(`[binding] "${destination.area}" is no area`);
    }
    for (const id of Object.keys(destination.values ?? {})) {
      if (!this.slotConfigs[id]) throw new Error(`[binding] "${id}" is no slot`);
    }
    if (this.over()) return Promise.resolve('dropped');
    const values = destination.values && Object.keys(destination.values).length ? destination.values : undefined;
    if (!values && !this._wanted() && this.sessionArea() === destination.area) {
      this._stuck.set(null);
      return Promise.resolve('taken');
    }
    return this.head({ area: destination.area, ...(values ? { values } : {}) }, encoders);
  }

  /** Tries the destination the session did not get to once more. */
  retry(): Promise<Outcome> {
    const stuck = this._stuck();
    if (!stuck) return Promise.resolve('dropped');
    return this.goTo(stuck.wanted, this.givenUp?.dest === stuck.wanted ? this.givenUp.encoders : {});
  }

  /** The user has read why the session is not where they wanted it. */
  dismiss(): void {
    this._stuck.set(null);
  }

  // --- areas ------------------------------------------------------------------------------------

  private bindArea(id: string): AreaBinding {
    const unavailableBecause = computed<string | null>(() => {
      const offer = this.offers()[id];
      if (!offer) return null;
      const open = openPreconditionsOf(offer, this.session.values());
      return open.length ? open.map((p) => p.label).filter(Boolean).join(', ') : null;
    });
    return {
      id,
      running: computed(() => this.sessionArea() === id),
      active: computed(() => this.screenArea() === id),
      entering: computed(() => this._wanted()?.dest.area === id && this.sessionArea() !== id),
      unavailableBecause,
      available: computed(() => unavailableBecause() === null),
      enter: () => this.goTo({ area: id }),
      leave: () => this.goTo({ area: this.home }),
    };
  }

  /** The area a choreo stack stands for; an unknown task shows as the home area. */
  private areaOf(stack: readonly ChoreoStackFrame[]): string | null {
    const top = stack.at(-1);
    if (!top) return null;
    if (stack.length === 1) return this.home;
    const id = Object.keys(this.targets).find((area) => refNames(this.targets[area].ref, top));
    if (id) return id;
    const name = top.scenarioCustomId || top.scenarioGuid;
    if (!this.warned.has(name)) {
      this.warned.add(name);
      console.warn(`[binding] the running choreo ${name} is no area of this app: shown as "${this.home}"`);
    }
    return this.home;
  }

  /** The options of `question` that enter an area, by area id. */
  private entering(question: PendingQuestion): Partial<Record<string, ChoiceOption>> {
    const { byTarget, legacy } = enteringOptionsOf(choiceOptionsOf(question), this.targets);
    if (!legacy) return byTarget;
    // Titles only say where an option leads in the hub's own choice.
    if (this.sessionArea() !== this.home) return {};
    if (!this.warned.has('legacy')) {
      this.warned.add('legacy');
      console.info('[binding] the server names no choreo on its options (older than 0.210.0): matched by title');
    }
    return byTarget;
  }

  // --- slots ------------------------------------------------------------------------------------

  private bindSlot(id: string, config: SlotConfig): SlotBinding {
    const ask = computed(() => this.askOf(id, this.session.pendingQuestion()));
    return {
      id,
      key: config.key,
      ask,
      asked: computed(() => ask() !== null),
      pending: computed(() => id in (this._wanted()?.dest.values ?? {}) || id in this._held()),
      handing: computed(() => {
        if (id in this._held()) return true;
        const heading = this._wanted();
        if (!heading || !(id in (heading.dest.values ?? {}))) return false;
        if (!heading.sent().has(id)) return true;
        return heading.sentByTitle.has(id) && !heading.resent.has(id);
      }),
      value: computed(() => {
        const wanted = this._wanted()?.dest.values;
        if (wanted && id in wanted) return wanted[id];
        const held = this._held()[id];
        if (held) return held.value;
        const kept = this.session.values()[config.key];
        if (kept !== undefined && kept !== null && kept !== '') return kept;
        return (ask() ? prefillOf(this.session.pendingQuestion(), config.key) : undefined) ?? null;
      }),
      set: (value, encode) => {
        if (config.askedIn) return this.goTo({ area: config.askedIn, values: { [id]: value } }, { [id]: encode });
        if (this.over()) return Promise.resolve('dropped');
        return this.hold(id, value, encode);
      },
      release: () => this.drop(id, 'replaced'),
    };
  }

  /** How `question` asks for a slot; only while the slot's own area runs, when it names one. */
  private askOf(id: string, question: PendingQuestion | null): FieldAsk | null {
    const config = this.slotConfigs[id];
    if (!config || !question) return null;
    if (config.askedIn && this.sessionArea() !== config.askedIn) return null;
    const ask = fieldAskOf(question, config.key);
    if (ask || !config.askedIn) return ask;
    const legacy = legacyOptionAskOf(question, config.key, config.legacyTitle);
    if (legacy) this.sayLegacyForms();
    return legacy;
  }

  /** The answer that leaves the running task, as `question` offers it; `null` for none. */
  private leaveAnswer(question: PendingQuestion): Record<string, unknown> | null {
    const leave = leaveAnswerOf(question, this.leaveKey);
    if (leave) return leave;
    const legacy = legacyOptionAskOf(question, this.leaveKey, this.config.leaveLegacyTitle);
    if (!legacy) return null;
    this.sayLegacyForms();
    // The option is the request: the task asks for the leave facet itself afterwards, if at all.
    const { [CHOICE_FIELD]: option } = legacy.answer(true);
    return { [CHOICE_FIELD]: option };
  }

  private sayLegacyForms(): void {
    if (this.warned.has('legacy-forms')) return;
    this.warned.add('legacy-forms');
    console.info("[binding] a task's choice names no form on its options: its options are matched by title");
  }

  private hold(id: string, value: unknown, encode?: Encode): Promise<Outcome> {
    this.drop(id, 'replaced');
    return new Promise<Outcome>((resolve) => {
      this._held.update((all) => ({ ...all, [id]: { value, encode, done: resolve } }));
    });
  }

  private drop(id: string, outcome: Outcome): Held | undefined {
    const held = this._held()[id];
    if (!held) return undefined;
    this._held.update(({ [id]: _gone, ...rest }) => rest);
    held.done(outcome);
    return held;
  }

  private sendHeld(id: string, ask: FieldAsk): void {
    const held = this._held()[id];
    if (!held) return;
    this._held.update(({ [id]: _gone, ...rest }) => rest);
    let answer: Record<string, unknown>;
    try {
      answer = ask.answer(held.encode ? held.encode(ask, held.value) : held.value);
    } catch (err) {
      console.warn(`[binding] the value held for "${id}" does not fit the question:`, err);
      return held.done('refused');
    }
    this.stepping.set(true);
    void this.session
      .submit(answer, { submissionStep: ask.question.guid })
      .then((taken) => held.done(taken ? 'taken' : 'refused'))
      .finally(() => this.stepping.set(false));
  }

  // --- the walk ---------------------------------------------------------------------------------

  private head(dest: Destination, encoders: Readonly<Record<string, Encode | undefined>>): Promise<Outcome> {
    this._wanted()?.done('replaced');
    let done!: (outcome: Outcome) => void;
    const outcome = new Promise<Outcome>((resolve) => (done = resolve));
    const heading: Heading = {
      dest,
      encoders,
      sent: signal<ReadonlySet<string>>(new Set()),
      sentByTitle: new Set(),
      resent: new Set(),
      answers: 0,
      moved: false,
      moveTaken: false,
      done,
      outcome,
    };
    this._stuck.set(null);
    this.givenUp = null;
    this._wanted.set(heading);
    return outcome;
  }

  /** The next thing to do for `heading`, from what the session runs and asks right now. */
  private next(heading: Heading): Next {
    const { dest } = heading;
    const here = this.sessionArea();
    if (here === null) return { kind: 'wait' };
    const state = this.session.state();
    const asking = state === 'asking';
    const question = asking ? this.session.pendingQuestion() : null;
    const ids = Object.keys(dest.values ?? {});
    const sent = heading.sent();
    const unsent = ids.filter((id) => !sent.has(id));

    if (ids.length && !unsent.length) {
      // Everything is handed over: done once the session is ready for input again.
      if (state === 'working' || state === 'connecting') return { kind: 'wait' };
      // A value that went along with an option naming no form for it, while the session asks for
      // it on its own after all (an older server).
      for (const id of ids) {
        const ask = heading.sentByTitle.has(id) && !heading.resent.has(id) ? this.askOf(id, question) : null;
        if (ask?.via === 'field' && question) {
          heading.resent.add(id);
          // Said to whoever reads `handing`: the value goes in for good now.
          heading.sent.update((sent) => new Set(sent));
          return { kind: 'answer', question, build: () => ask.answer(this.encoded(heading, id, ask)) };
        }
      }
      return { kind: 'arrived' };
    }
    for (const id of unsent) {
      const ask = this.askOf(id, question);
      if (ask && question) {
        return {
          kind: 'answer',
          question,
          slot: id,
          byTitle: ask.byTitle === true,
          build: () => ask.answer(this.encoded(heading, id, ask)),
        };
      }
    }
    if (here === dest.area) {
      if (!ids.length) return { kind: 'arrived' };
      // The session is there, but does not ask for the value (yet).
      return asking ? { kind: 'blocked' } : { kind: 'wait' };
    }

    // The session is elsewhere. A way the hub shows as closed is closed for a move too (the
    // session would only come back to this question), so that is said at once.
    const option = question && dest.area !== this.home ? this.entering(question)[dest.area] : undefined;
    if (option?.disabled) {
      const open = openPreconditionsOf(option, {}).map((p) => p.label).filter(Boolean);
      return { kind: 'unavailable', detail: open.join(', ') };
    }
    // The server's own route first: it works from any question.
    if (!heading.moved && this.session.moveSupported() !== false) return { kind: 'move' };
    if (heading.moveTaken) return asking ? { kind: 'blocked' } : { kind: 'wait' };
    // Else by answering what the session asks: the hub's option into the area, or the way out
    // of the task that runs.
    if (option && question) return { kind: 'answer', question, build: () => ({ [CHOICE_FIELD]: option.value }) };
    if (question && here !== this.home) {
      const leave = this.leaveAnswer(question);
      if (leave) return { kind: 'answer', question, build: () => leave };
    }
    return asking ? { kind: 'blocked' } : { kind: 'wait' };
  }

  private encoded(heading: Heading, id: string, ask: FieldAsk): unknown {
    const value = heading.dest.values?.[id];
    const encode = heading.encoders[id];
    return encode ? encode(ask, value) : value;
  }

  private answer(heading: Heading, next: Extract<Next, { kind: 'answer' }>): void {
    if (++heading.answers > MAX_ANSWERS) return this.giveUp(heading, 'unanswered');
    let answer: Record<string, unknown>;
    try {
      answer = next.build();
    } catch (err) {
      return this.giveUp(heading, 'refused', err instanceof Error ? err.message : String(err));
    }
    // The walk goes on only once this answer's outcome is dealt with.
    this.stepping.set(true);
    void this.session
      .submit(answer, { submissionStep: next.question.guid })
      .then((taken) => {
        if (taken && next.slot) {
          if (next.byTitle) heading.sentByTitle.add(next.slot);
          heading.sent.update((sent) => new Set(sent).add(next.slot!));
          // The value is with the session; what is left is the session's own work.
          if (allSent(heading)) heading.done('taken');
        }
        if (taken || this._wanted() !== heading) return;
        // Refused because another question is pending by now (someone else answered, or the
        // session moved): no failure, the walk goes on from what the session asks now.
        if (this.session.pendingQuestion()?.guid !== next.question.guid && !this.session.error()) return;
        this.giveUp(heading, 'refused', this.session.error() ?? undefined);
      })
      .finally(() => this.stepping.set(false));
  }

  private move(heading: Heading): void {
    heading.moved = true;
    const ref = heading.dest.area === this.home ? this.homeRef() : this.targets[heading.dest.area]?.ref;
    if (!ref) return;
    this.stepping.set(true);
    void this.session
      .moveTo(ref)
      .then((result) => {
        if (this._wanted() !== heading) return;
        if (result.ok) heading.moveTaken = true;
        // No such route (an older server), or not reached: the walk answers its way there.
        else if (!result.unsupported && result.status !== 0) {
          this.giveUp(heading, result.code === 'precondition-open' ? 'unavailable' : 'refused', result.message);
        }
      })
      .finally(() => this.stepping.set(false));
  }

  /** The root choreo's ref, as the server names it. */
  private homeRef(): string | undefined {
    const root = this.session.choreoStack()[0];
    return root?.scenarioCustomId?.trim() || root?.scenarioGuid;
  }

  private finish(heading: Heading, outcome: Outcome): void {
    if (this._wanted() !== heading) return;
    this._wanted.set(null);
    heading.done(outcome);
    if (outcome === 'dropped') {
      console.warn(`[binding] the session is over (${this.session.state()}): it did not get to ${describe(heading.dest)}`);
    }
  }

  /** The session did not get to `heading`: the screen is back where the session is, and says so. */
  private giveUp(heading: Heading, reason: SessionStuck['reason'], detail?: string): void {
    if (this._wanted() !== heading) return;
    this._wanted.set(null);
    heading.done('refused');
    this.givenUp = heading;
    const sessionArea = this.sessionArea();
    const question = this.session.pendingQuestion();
    console.warn(
      `[binding] the session did not get to ${describe(heading.dest)} (${reason}${detail ? `: ${detail}` : ''}): ` +
        `${sessionArea} runs and asks ${question ? `${question.guid} (${question.fieldKeys.join(', ')})` : 'nothing'}`,
    );
    this._stuck.set({ wanted: heading.dest, sessionArea, reason, ...(detail ? { detail } : {}) });
  }
}

/** Every value of the destination is with the session (false for one without values). */
function allSent(heading: Heading): boolean {
  const ids = Object.keys(heading.dest.values ?? {});
  const sent = heading.sent();
  return ids.length > 0 && ids.every((id) => sent.has(id));
}

function describe(dest: Destination): string {
  const values = Object.keys(dest.values ?? {});
  return values.length ? `${dest.area} with ${values.join(', ')}` : dest.area;
}
