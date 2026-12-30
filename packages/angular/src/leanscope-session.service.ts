import { Injectable, computed, inject, signal } from '@angular/core';
import type {
  ActorRef,
  AnswersFrame,
  ChoreoFrame,
  ChoreoStackFrame,
  SessionTheme,
  ActorsFrame,
  EndReason,
  DeadlineFrame,
  GateFrame,
  HistoryResponse,
  MoveResult,
  PendingQuestion,
  PendingStep,
  ServerInfoResponse,
  SessionConfigResponse,
  SessionEndedError,
  SessionEndingFrame,
  SessionFailure,
  SessionRequest,
  SessionResponse,
  SpeakMode,
  SpeakResult,
  SseFrame,
  CommentResult,
  StepComment,
  Step,
} from './agent-server.types';
import { LEANSCOPE_CONFIG, LEANSCOPE_FETCH, controllerUrlFor, diagnosticsUrlFor, missingSessionConfig } from './leanscope.config';
import { LeanScopeAuthService } from './leanscope-auth.service';
import { LeanScopeLaunch } from './leanscope-launch.service';
import { AppLauncher } from './app-launcher.service';
import { runningChoreoOf, syncChoreoUrl } from './app-address';
import { facetGuidOf } from './facet-guid';
import { answersOfSteps } from './session-model';
import { PendingUploads, type UploadState } from './pending-uploads';
import { readSseFrames } from './sse-parser';

/**
 * Where a session is:
 * - `idle`: none started yet (or stopped).
 * - `connecting`: being created.
 * - `waiting`: created with `autoStart: false`; waits for `begin()`.
 * - `working`: the agents are at it.
 * - `asking`: waits for the user's answer (see `pendingQuestion`).
 * - `ended`: over (see `endReason`; `endError` says why when the session failed).
 * - `error`: couldn't be created or lost its connection (see `error`).
 */
export type SessionState =
  'idle' | 'connecting' | 'waiting' | 'working' | 'asking' | 'ended' | 'error';

/**
 * Runs one LeanScope choreo session against the Agent Server and exposes it as signals.
 *
 *   start()  → creates a session, then GET …/history and GET …/events (SSE). Which route depends on
 *              how the app was opened (see LeanScopeLaunch):
 *              - the app's own session (the URL names an app, or the launched session's config
 *                does): AppLauncher, POST /api/v1/apps/<app ref>/launch with the login, then the
 *                page leaves for the address it answers (which brings the token back to attach)
 *              - otherwise: POST /api/v1/sessions (Bearer: the signed-in user's login)
 *              Every way needs the login: a session token alone starts no other session.
 *   attach() → the same for a session created elsewhere (`?sessionToken=` from run-choreo)
 *   step frames update `steps`; after each one, GET …/steps/pending updates `pendingQuestion`
 *   the actors frame updates `actors` (who the personas of the repository are)
 *   submit() → POST …/submit with the answer
 *   the answers frame updates `values` (what the session holds, by field key)
 *   moveTo() → POST …/choreo: moves the session to a task of its hub, from any question
 *   parkFile() → a `pending://` ref for a file answer; the bytes follow when the engine asks
 *   setTts()   → POST …/tts: persona turns arrive as `tts_audio` frames (read them with onFrame)
 *   continue() → POST …/continue: releases a transition a choreo without autoTransition parked
 *   speak()    → POST …/speak: a step of a recorded conversation, spoken in its persona's voice
 *   cancelSpeech() → DELETE …/speak: supersedes everything speak() asked for
 *   listComments() / addComment() / deleteComment() → …/steps/<step>/comments: comments on a
 *              step of a recorded session, on the session token; a new one names its author
 *   listRecordingComments() → …/recordings/<scenario>/comments: every step's comments in one read
 *
 * Repository reads go through a session as well: see RepositoryResourcesService.
 *
 * Use this service rather than calling the API from components.
 */
@Injectable({ providedIn: 'root' })
export class LeanScopeSessionService {
  private readonly config = inject(LEANSCOPE_CONFIG);
  private readonly fetch = inject(LEANSCOPE_FETCH);
  private readonly auth = inject(LeanScopeAuthService);
  private readonly launch = inject(LeanScopeLaunch);
  private readonly launcher = inject(AppLauncher);

  private readonly _state = signal<SessionState>('idle');
  private readonly _steps = signal<Step[]>([]);
  private readonly _pendingQuestion = signal<PendingQuestion | null>(null);
  private readonly _session = signal<SessionResponse | null>(null);
  private readonly _error = signal<string | null>(null);
  private readonly _endReason = signal<EndReason | null>(null);
  private readonly _endError = signal<SessionFailure | null>(null);
  private readonly _notice = signal<string | null>(null);
  private readonly _expiresAt = signal<string | null>(null);
  private readonly _startedAt = signal<string | null>(null);
  private readonly _deadlineKnown = signal(false);
  private readonly _serverVersion = signal<string | null>(null);
  private readonly _uploads = signal<Record<string, UploadState>>({});
  private readonly _actors = signal<ActorRef[]>([]);
  private readonly _choreoStack = signal<readonly ChoreoStackFrame[]>([]);
  private readonly _theme = signal<SessionTheme | null>(null);
  private readonly _addressChoreo = signal<string | null>(null);
  /** The latest `answers` frame; `null` until one came (an older server sends none). */
  private readonly _answers = signal<Record<string, unknown> | null>(null);
  /** Whether the server moves a session on request (`POST …/choreo`); `null` until it was asked. */
  private readonly _moveSupported = signal<boolean | null>(null);
  private readonly pending = new PendingUploads(this.fetch, (state) =>
    this._uploads.update((all) => ({ ...all, [state.ref]: state })),
  );

  readonly state = this._state.asReadonly();
  /** The conversation so far, in order. */
  readonly steps = this._steps.asReadonly();
  /** What the session asks the user right now, when `state` is `asking`. */
  readonly pendingQuestion = this._pendingQuestion.asReadonly();
  readonly session = this._session.asReadonly();
  readonly error = this._error.asReadonly();
  readonly endReason = this._endReason.asReadonly();
  /** Why the session failed (end reason `error`), as the server reported it; null otherwise. */
  readonly endError = this._endError.asReadonly();
  /**
   * A problem the session reported (`error` frame) without ending; null when there is none.
   * The same message is in `error`; this one the user can dismiss (`dismissNotice`).
   */
  readonly notice = this._notice.asReadonly();
  /** When the session ends on its own (ISO-8601); null: no limit, or unknown (see `deadlineKnown`). */
  readonly expiresAt = this._expiresAt.asReadonly();
  /** When the span `expiresAt` ends began (ISO-8601); null when unknown (older agent server). */
  readonly startedAt = this._startedAt.asReadonly();
  /**
   * Whether `expiresAt` is what the server enforces. False until it was read, and once it passed
   * while the session kept running (an older server does not report a restarted deadline).
   */
  readonly deadlineKnown = this._deadlineKnown.asReadonly();
  /** The running agent server's version (`GET <agentServerUrl>/`); null until known. */
  readonly serverVersion = this._serverVersion.asReadonly();
  /** The agent server UI's page with this session's server log; null without `agentUiUrl`. */
  readonly diagnosticsUrl = computed(() => {
    const session = this._session();
    return session ? diagnosticsUrlFor(this.config, session.sessionToken) : null;
  });
  /**
   * The repository's personas (guid, name, portrait), from the session's `actors` frame. Steps
   * name their speaker by guid only; this is how to show a name and a face for it.
   */
  readonly actors = this._actors.asReadonly();
  /**
   * The choreos the session runs, from its `choreo` frames: root first, the running one last.
   * A hub enters each task (an epic) in the same session; each frame replaces the whole stack.
   * Empty until the first frame (a session that never leaves its choreo may send none).
   */
  readonly choreoStack = this._choreoStack.asReadonly();
  /**
   * The choreo the address named (`choreo=`) when the session connected, while the session ran
   * another one: a resumed session continues in its own last task. `null` when they agreed, and
   * once someone took it up (`takeAddressChoreo()`; the session binding moves the session there).
   */
  readonly addressChoreo = this._addressChoreo.asReadonly();
  /** The choreo running now: the stack's last frame. */
  readonly runningChoreo = computed<ChoreoStackFrame | null>(() => this._choreoStack().at(-1) ?? null);
  /**
   * The theme the session is bound to (`GET …/theme`, then `theme` frames when a step with another
   * theme is entered). Never from the page's URL.
   */
  readonly theme = this._theme.asReadonly();
  /**
   * What the session holds, by field key: its `answers` frames (agent server 0.210.0, follows
   * undo). Against an older server: the answers in the session's steps, the latest per key.
   */
  readonly values = computed<Record<string, unknown>>(() => this._answers() ?? answersOfSteps(this._steps()));
  /** The server moves the session on request (`moveTo`); `null` until the first try told. */
  readonly moveSupported = this._moveSupported.asReadonly();
  /** File answers of this session by `pending://` ref: parked, uploading, done or failed. */
  readonly uploads = computed(() => Object.values(this._uploads()));
  readonly isActive = computed(() =>
    ['connecting', 'waiting', 'working', 'asking'].includes(this._state()),
  );

  /** Every SSE frame, also those this service ignores (`inventory`, `tool_activity`, …). */
  private readonly frameListeners = new Set<(frame: SseFrame) => void>();

  private abort: AbortController | null = null;
  /** Bumped on every start/stop, so answers to an older session's requests are dropped. */
  private run = 0;
  private refreshing: Promise<void> | null = null;
  private refreshAgain = false;
  private deadlineTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * Creates a session and follows it. Stops a running one first. Without a choreo in `overrides`
   * it is the app's own session (launched, see `startApp`) or the entry choreo's
   * (LeanScopeLaunch.choreoScenarioGuid); with one, a side session of that choreo in the same
   * repository.
   */
  async start(overrides: Partial<SessionRequest> = {}): Promise<void> {
    if (!this.auth.signedIn() && this.launch.sessionToken()) {
      // 0.200.0: one session per user; a sibling (`/handoff`) is no longer how an app goes on.
      this.stop();
      this.fail('Sign in to LeanScope to start another session.');
      return;
    }
    if (this.launch.app() && !overrides.choreoScenarioGuid?.trim()) return this.startApp(overrides);

    this.stop();
    const run = this.run;
    // A choreo named by the caller stands in for the app's entry choreo.
    const choreo = overrides.choreoScenarioGuid?.trim() || this.launch.choreoScenarioGuid();
    const repositoryId = this.launch.repositoryId();
    const missing = missingSessionConfig({ ...this.config, choreoScenarioGuid: choreo, repositoryId });
    if (missing.length > 0) {
      this.fail(`Missing configuration: ${missing.join('; ')}.`);
      return;
    }

    this._state.set('connecting');
    let bearer: string;
    try {
      bearer = await this.auth.bearer();
    } catch (err) {
      if (run === this.run) this.fail(`Sign in to LeanScope first. ${messageOf(err)}`);
      return;
    }
    if (run !== this.run) return;
    const request: SessionRequest = {
      choreoScenarioGuid: choreo,
      choreoRepositoryId: repositoryId,
      autoStart: true,
      ...(this.config.locale ? { locale: this.config.locale } : {}),
      ...overrides,
    };

    try {
      const res = await this.fetch(
        `${this.config.agentServerUrl.replace(/\/+$/, '')}/api/v1/sessions`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${bearer}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(request),
        },
      );
      if (run !== this.run) return;
      if (!res.ok) {
        this.fail(await createErrorMessage(res));
        return;
      }
      const session = (await res.json()) as SessionResponse;
      if (run !== this.run) return;
      this._session.set(session);
      this._state.set(request.autoStart === false ? 'waiting' : 'working');

      await this.loadHistory(run);
      this.follow(run);
      void this.refreshPending();
    } catch (err) {
      if (run === this.run) this.fail(`Could not reach the agent server: ${messageOf(err)}`);
    }
  }

  /**
   * The app's own session: launched with the login (AppLauncher), which creates it on the first
   * launch and resumes it afterwards. The page then leaves for the session's address and follows
   * it there (`attach`), so `state` stays `connecting` here unless the launch fails.
   */
  private async startApp(overrides: Partial<SessionRequest>): Promise<void> {
    this.stop();
    const run = this.run;
    this._state.set('connecting');
    const app = this.launch.app()!;
    const target = this.launcher.addressTarget() ?? { app: app.ref, repositoryId: this.launch.repositoryId() };
    const leaving = await this.launcher.open({
      ...target,
      ...(overrides.initialInput ? { initialInput: overrides.initialInput } : {}),
    });
    if (run === this.run && !leaving) this.fail(this.launcher.error() ?? 'Could not launch the app.');
  }

  /**
   * Follows a session someone else created, e.g. the agent server's `run-choreo` plugin when
   * LeanScope opens this app at its `uiBaseUrl` with `?sessionToken=…`. Needs no login and no
   * choreo guid: the token in the controller URL authorizes every session route.
   * Resolves `true` when the session was found.
   */
  async attach(sessionToken: string): Promise<boolean> {
    this.stop();
    const run = this.run;
    const token = sessionToken.trim();
    const server = this.config.agentServerUrl.trim().replace(/\/+$/, '');
    if (!token || !server) {
      this.fail(token ? 'Missing configuration: agentServerUrl.' : 'Missing session token.');
      return false;
    }

    this._session.set({
      sessionId: '',
      sessionScenarioGuid: '',
      sessionToken: token,
      controllerUrl: controllerUrlFor(this.config, token),
      uiUrl: '',
      markdown: '',
    });
    this._state.set('waiting');

    await this.loadHistory(run);
    if (run !== this.run || this._state() === 'error' || this._state() === 'ended') return false;
    this.follow(run);
    void this.refreshPending();
    return true;
  }

  /** Opens the start gate of a session created with `autoStart: false`. */
  async begin(): Promise<void> {
    const res = await this.call('/start', { method: 'POST' });
    if (res && !res.ok) this._error.set(`Could not start the session (${res.status}).`);
  }

  /**
   * Turns the session's voice on or off (`POST …/tts`). While on, every finished persona turn
   * arrives as `tts_audio` frames (see `onFrame`), spoken with the persona's voice.
   */
  async setTts(active: boolean): Promise<boolean> {
    const res = await this.call('/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active }),
    });
    return !!res?.ok;
  }

  /**
   * Releases a parked transition (`POST …/continue`). A choreo with `autoTransition: false` parks
   * before each automatic step and says so in a `parked` frame.
   */
  async continue(): Promise<boolean> {
    const res = await this.call('/continue', { method: 'POST' });
    return !!res?.ok;
  }

  /**
   * Has the session speak a step of a recorded `Conversation` scenario of the choreo's
   * repository in its persona's voice (`POST …/speak`), in any order and whether `setTts` is on
   * or not. The audio arrives as `tts_audio` / `tts_audio_end` frames with the request's
   * `requestId` (see `onFrame`). Nothing is written to the repository.
   */
  async speak(
    stepGuid: string,
    options: { requestId?: string; mode?: SpeakMode } = {},
  ): Promise<SpeakResult> {
    const res = await this.call('/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stepGuid, ...options }),
    });
    if (!res) return { ok: false, status: 0 };
    const body = (await res.json().catch(() => null)) as {
      requestId?: string;
      error?: { code?: string };
    } | null;
    if (res.ok) return { ok: true, requestId: body?.requestId ?? options.requestId ?? '' };
    return { ok: false, status: res.status, reason: body?.error?.code };
  }

  /** Supersedes everything `speak()` asked for, queued or in flight (`DELETE …/speak`). */
  async cancelSpeech(): Promise<boolean> {
    const res = await this.call('/speak', { method: 'DELETE' });
    return !!res?.ok;
  }

  /**
   * The comments on a step of a recorded session, oldest first (`GET …/steps/<step>/comments`).
   * The step may belong to any recording the session can see; the session token authorizes.
   */
  async listComments(stepGuid: string): Promise<CommentResult<StepComment[]>> {
    const result = await this.commentCall<{ comments?: StepComment[] }>(stepPath(stepGuid), { method: 'GET' });
    return result.ok ? { ok: true, value: result.value?.comments ?? [] } : result;
  }

  /**
   * The comments on every step of one recording, oldest first, each naming its `stepGuid`
   * (`GET …/recordings/<scenario>/comments`): one read instead of one per step.
   */
  async listRecordingComments(scenarioGuid: string): Promise<CommentResult<StepComment[]>> {
    const result = await this.commentCall<{ comments?: StepComment[] }>(
      `/recordings/${encodeURIComponent(scenarioGuid)}/comments`,
      { method: 'GET' },
    );
    return result.ok ? { ok: true, value: result.value?.comments ?? [] } : result;
  }

  /**
   * Comments a step of a recorded session (`POST …/steps/<step>/comments`, 1–4000 characters).
   *
   * The signed-in user is its author: their login goes along, and the server (0.225.0) stores its
   * e-mail address as `userEmail`. When that login ran out, the answer is `login-expired` and
   * nothing is sent, so nobody comments anonymously without knowing. Without a login (only a
   * session token) the comment has no author.
   */
  async addComment(stepGuid: string, text: string): Promise<CommentResult<StepComment>> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.auth.signedIn()) {
      try {
        headers['Authorization'] = `Bearer ${await this.auth.bearer()}`;
      } catch (err) {
        return { ok: false, status: 401, code: 'login-expired', message: messageOf(err) };
      }
    }
    const result = await this.commentCall<StepComment>(stepPath(stepGuid), {
      method: 'POST',
      headers,
      body: JSON.stringify({ text }),
    });
    if (!result.ok) return result;
    return result.value ? { ok: true, value: result.value } : { ok: false, status: 502, message: 'The server answered no comment.' };
  }

  /** Removes a comment from a step (`DELETE …/steps/<step>/comments/<comment>`). */
  async deleteComment(stepGuid: string, commentGuid: string): Promise<CommentResult<void>> {
    const result = await this.commentCall<unknown>(`${stepPath(stepGuid)}/${encodeURIComponent(commentGuid)}`, { method: 'DELETE' });
    return result.ok ? { ok: true, value: undefined } : result;
  }

  /**
   * A comment route of the session. Its failures are the caller's to show: they never touch
   * `error`, which is the session's own state.
   */
  private async commentCall<T>(path: string, init: RequestInit): Promise<CommentResult<T | null>> {
    const session = this._session();
    if (!session) return { ok: false, status: 0, message: 'No session runs.' };
    let res: Response;
    try {
      res = await this.fetch(`${session.controllerUrl}${path}`, init);
    } catch (err) {
      return { ok: false, status: 0, message: `Could not reach the session: ${messageOf(err)}` };
    }
    const body = res.status === 204 ? null : await res.json().catch(() => null);
    if (res.ok) return { ok: true, value: body as T | null };
    const error = (body as { error?: { code?: string; message?: string } } | null)?.error;
    return {
      ok: false,
      status: res.status,
      ...(error?.code ? { code: error.code } : {}),
      message: error?.message ?? `The comment route answered ${res.status}.`,
    };
  }

  /**
   * Moves the session to a choreo it offers (`POST …/choreo`, agent server 0.211.0): a task of
   * its hub by ref (`customId`, else guid), or the hub's own ref to leave a task. Works from any
   * question, and while the session works (it then moves at its next question). The `choreo`
   * frame tells where it is; this only says whether the request was taken.
   */
  async moveTo(choreo: string): Promise<MoveResult> {
    const session = this._session();
    if (!session) return { ok: false, unsupported: false, status: 0, message: 'No session runs.' };
    let res: Response;
    try {
      res = await this.fetch(`${session.controllerUrl}/choreo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ choreo }),
      });
    } catch (err) {
      return { ok: false, unsupported: false, status: 0, message: `Could not reach the session: ${messageOf(err)}` };
    }
    if (this._session() !== session) return { ok: false, unsupported: false, status: 0, message: 'The session changed.' };
    if (res.ok) {
      this._moveSupported.set(true);
      const body = res.status === 204 ? null : ((await res.json().catch(() => null)) as { applied?: boolean } | null);
      return { ok: true, applied: body?.applied !== false };
    }
    const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } | string } | null;
    const error = typeof body?.error === 'string' ? { code: body.error } : body?.error;
    // A server without the route answers "not found" without an error code of the route's own.
    const unsupported = [404, 405, 501].includes(res.status) && !MOVE_CODES.includes(error?.code ?? '');
    if (unsupported) this._moveSupported.set(false);
    else if (error?.code) this._moveSupported.set(true);
    return {
      ok: false,
      unsupported,
      status: res.status,
      ...(error?.code ? { code: error.code } : {}),
      message: (error as { message?: string } | undefined)?.message ?? `The move was not taken (${res.status}).`,
    };
  }

  /**
   * Answers the pending question. `answer` matches `pendingQuestion().schema`. With `submissionStep`
   * (the guid of the question answered), a server from 0.211.0 on refuses the answer when another
   * question is pending by now (409 `step-changed`), so it never lands on a question someone
   * else moved to. That refusal is no error: `false` comes back once the pending question was
   * read again, so the caller sees what the session asks now.
   */
  async submit(answer: Record<string, unknown>, options: { submissionStep?: string } = {}): Promise<boolean> {
    const res = await this.call('/submit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(options.submissionStep ? { 'X-Submission-Step': options.submissionStep } : {}),
      },
      body: JSON.stringify(answer),
    });
    if (!res) return false;
    if (res.status === 204 || res.ok) {
      this._error.set(null);
      this._pendingQuestion.set(null);
      if (this._state() === 'asking') this._state.set('working');
      void this.refreshPending();
      return true;
    }
    if (res.status === 409) {
      if (options.submissionStep && (await errorCode(res)) === 'step-changed') {
        this._error.set(null);
        await this.refreshPending();
        return false;
      }
      this._error.set('That question is no longer open.');
      void this.refreshPending();
    } else if (res.status === 503) {
      this._error.set('The session has not started yet. Try again in a moment.');
    } else {
      this._error.set(`Your answer was not accepted (${res.status}): ${await errorText(res)}`);
    }
    return false;
  }

  /**
   * Parks `file` for a file field (`format: "data-url"`) and returns the `pending://` ref to put
   * into the answer. After `submit()`, the engine announces the ref in a step and this service
   * uploads the bytes (durably when the engine asks for it, see pending-uploads.ts).
   */
  parkFile(file: File): string {
    return this.pending.park(file);
  }

  /** Stops following the session. The session itself keeps running on the server until it ends. */
  stop(): void {
    this.run++;
    this.abort?.abort();
    this.abort = null;
    this.refreshing = null;
    this.refreshAgain = false;
    this._state.set('idle');
    this._steps.set([]);
    this._pendingQuestion.set(null);
    this._session.set(null);
    this._error.set(null);
    this._endReason.set(null);
    this._endError.set(null);
    this._notice.set(null);
    this._expiresAt.set(null);
    this._startedAt.set(null);
    this._deadlineKnown.set(false);
    clearTimeout(this.deadlineTimer);
    this._uploads.set({});
    this._actors.set([]);
    this._choreoStack.set([]);
    this._addressChoreo.set(null);
    this._theme.set(null);
    this._answers.set(null);
    this._moveSupported.set(null);
    this.pending.clear();
  }

  /** Clears the notice of an `error` frame. */
  dismissNotice(): void {
    this._notice.set(null);
  }

  /** Calls `listener` with every SSE frame. Returns a function that removes it. */
  onFrame(listener: (frame: SseFrame) => void): () => void {
    this.frameListeners.add(listener);
    return () => this.frameListeners.delete(listener);
  }

  private async loadHistory(run: number): Promise<void> {
    const res = await this.call('/history');
    if (run !== this.run) return;
    if (res?.status === 410) {
      const ended = await endedFrom(res.clone());
      if (run !== this.run) return;
      if (ended) {
        this.end(ended.endReason, ended.endError);
        return;
      }
    }
    if (res?.status === 404 || res?.status === 410) {
      this.fail(
        res.status === 404
          ? 'The agent server does not know this session (wrong session token or agent server).'
          : 'This session has already ended.',
      );
      return;
    }
    if (!res?.ok) return;
    const history = (await res.json()) as HistoryResponse;
    if (run !== this.run) return;
    for (const step of history.steps ?? []) this.upsertStep(step);
  }

  /** Reads `GET …/events` in the background until the stream ends or `stop()` aborts it. */
  private follow(run: number): void {
    const session = this._session();
    if (!session) return;
    const abort = new AbortController();
    this.abort = abort;
    void this.readTheme(run, session.controllerUrl);
    void this.loadSessionConfig(run, session.controllerUrl);
    void this.loadServerVersion();

    void (async () => {
      try {
        const res = await this.fetch(`${session.controllerUrl}/events`, {
          headers: { Accept: 'text/event-stream' },
          signal: abort.signal,
        });
        if (!res.ok || !res.body) throw new Error(`events stream answered ${res.status}`);
        for await (const frame of readSseFrames(res.body)) {
          if (run !== this.run) return;
          this.handleFrame(frame);
        }
        // The stream closed without a `session_ending` frame: ask the server why.
        if (run === this.run && this._state() !== 'ended') await this.settleUnannouncedEnd(run);
      } catch (err) {
        if (abort.signal.aborted || run !== this.run) return;
        if (this._state() !== 'ended')
          this.fail(`Lost the connection to the session: ${messageOf(err)}`);
      }
    })();
  }

  private handleFrame(frame: SseFrame): void {
    for (const listener of this.frameListeners) listener(frame);
    switch (frame.event) {
      case 'step':
        this.upsertStep(frame.data as Step);
        void this.refreshPending();
        break;
      case 'gate': {
        const { state } = frame.data as GateFrame;
        if (state === 'waiting' && this._state() === 'working') this._state.set('waiting');
        if (state === 'open' && this._state() === 'waiting') this._state.set('working');
        break;
      }
      case 'deadline': {
        const deadline = frame.data as DeadlineFrame | null;
        if (typeof deadline?.expiresAt === 'string') this.takeDeadline(deadline);
        break;
      }
      case 'choreo':
        this.takeChoreo(frame.data as ChoreoFrame | null);
        break;
      case 'theme':
        this.takeTheme(frame.data);
        break;
      case 'answers': {
        const values = (frame.data as AnswersFrame | null)?.values;
        if (values && typeof values === 'object' && !Array.isArray(values)) this._answers.set(values);
        break;
      }
      case 'actors': {
        const actors = (frame.data as ActorsFrame | null)?.actors;
        if (Array.isArray(actors)) this._actors.set(actors.filter((a) => a?.guid && a.name));
        break;
      }
      case 'session_ending': {
        const { reason, error } = frame.data as SessionEndingFrame;
        if (error?.message) this._error.set(error.message);
        this.end(reason, failureOf(error));
        break;
      }
      case 'error': {
        const message = (frame.data as { message?: string })?.message ?? 'The session reported an error.';
        this._error.set(message);
        this._notice.set(message);
        break;
      }
    }
  }

  /**
   * A `choreo` frame: the session's whole call stack, current, never a delta (also replayed on
   * connect). The address bar's `choreo=` follows the running choreo, without a navigation.
   */
  private takeChoreo(data: ChoreoFrame | null): void {
    const stack = Array.isArray(data?.stack) ? data.stack.filter((f) => typeof f?.scenarioGuid === 'string') : [];
    if (!stack.length) return;
    const before = this._choreoStack();
    const was = runningChoreoOf(before);
    const now = runningChoreoOf(stack);
    this._choreoStack.set(stack);
    if (!before.length) {
      const asked = this.launch.address()?.choreo;
      console.info(`[choreo] running ${now} (stack depth ${stack.length})`);
      // A resumed session continues in its own last task, whatever the address asked for: kept
      // for whoever moves the session (the address bar names the running choreo from here on).
      if (asked && asked !== now && asked !== stack.at(-1)?.scenarioGuid) {
        console.info(`[choreo] resumed in ${now}, not in ${asked} as the address asked`);
        this._addressChoreo.set(asked);
      }
    } else if (was !== now) {
      console.info(`[choreo] switched ${was} → ${now} (stack depth ${stack.length})`);
    }
    // The address the app knows follows the address bar, so a launch from here names this choreo.
    if (syncChoreoUrl(stack)) this.launch.locate(window.location.search);
  }

  /** The choreo the address asked for and the session did not run (`addressChoreo`), taken up once. */
  takeAddressChoreo(): string | null {
    const asked = this._addressChoreo();
    this._addressChoreo.set(null);
    return asked;
  }

  /** A theme snapshot, from `GET …/theme` or a `theme` frame. */
  private takeTheme(data: unknown): void {
    const theme = data as Partial<SessionTheme> | null;
    const name = typeof theme?.name === 'string' ? theme.name.trim() : '';
    if (!name) return;
    const variables = theme?.variables && typeof theme.variables === 'object' ? theme.variables : {};
    const current = this._theme();
    // An older snapshot (the boot read answering after a frame) never replaces a newer one.
    if (current && typeof theme?.revision === 'number' && theme.revision < current.revision) return;
    this._theme.set({ name, variables, revision: typeof theme?.revision === 'number' ? theme.revision : 0 });
  }

  /** The session's theme at start; `theme` frames bring every change after it. */
  private async readTheme(run: number, controllerUrl: string): Promise<void> {
    try {
      const res = await this.fetch(`${controllerUrl}/theme`);
      if (run !== this.run || !res.ok) return;
      const theme = await res.json();
      // A `theme` frame that came first is newer than this boot read.
      if (run === this.run && !this._theme()) this.takeTheme(theme);
    } catch {
      // No theme to read: the page keeps its own look.
    }
  }

  /** Step frames carry the step's full current state, so a frame replaces the step with its guid. */
  private upsertStep(step: Step): void {
    this._steps.update((steps) => {
      const index = steps.findIndex((s) => s.guid === step.guid);
      if (step.action === 'DELETE')
        return index === -1 ? steps : steps.filter((_, i) => i !== index);
      if (index === -1) return [...steps, step];
      const next = [...steps];
      next[index] = step;
      return next;
    });
    const session = this._session();
    if (session && step.action !== 'DELETE') this.pending.drive(step, session.controllerUrl);
  }

  /** Asks `GET …/steps/pending` what the session waits for. Calls never overlap. */
  private refreshPending(): Promise<void> {
    if (this.refreshing) {
      this.refreshAgain = true;
      return this.refreshing;
    }
    const run = this.run;
    this.refreshing = (async () => {
      do {
        this.refreshAgain = false;
        const res = await this.call('/steps/pending');
        if (!res || run !== this.run) return;
        if (res.status === 410) {
          const ended = await endedFrom(res);
          if (run === this.run && ended) this.end(ended.endReason, ended.endError);
          return;
        }
        if (!res.ok) return;
        const pending = (await res.json()) as PendingStep;
        if (run !== this.run || this._state() === 'ended' || this._state() === 'error') return;
        if (pending.status === 'asking' && pending.step) {
          this._pendingQuestion.set(this.withFacetGuid(pending.step));
          this._state.set('asking');
        } else if (pending.status === 'ended') {
          this.end(pending.endReason ?? 'terminal', pending.endError);
        } else {
          this._pendingQuestion.set(null);
          if (this._state() === 'asking') this._state.set('working');
        }
      } while (this.refreshAgain && run === this.run);
    })()
      .catch(() => undefined)
      .finally(() => {
        if (run !== this.run) return;
        this.refreshing = null;
        // A frame that arrived after the last read but before this point asked for one more.
        if (this.refreshAgain) void this.refreshPending();
      });
    return this.refreshing;
  }

  /** The question with the facet guid of its step's `questions` envelope, unless the server sent one. */
  private withFacetGuid(question: PendingQuestion): PendingQuestion {
    if (question.facetGuid) return question;
    const step = this._steps().find((s) => s.guid === question.guid);
    const facetGuid = facetGuidOf(step?.questions);
    return facetGuid ? { ...question, facetGuid } : question;
  }

  /** A request to the session's own routes (`…/sessions/<token><path>`); null without a session. */
  private async call(path: string, init: RequestInit = {}): Promise<Response | null> {
    const session = this._session();
    if (!session) return null;
    try {
      return await this.fetch(`${session.controllerUrl}${path}`, init);
    } catch (err) {
      this._error.set(`Could not reach the session: ${messageOf(err)}`);
      return null;
    }
  }

  /** Reads the session's deadline from `GET …/config`. Optional information, so failures are ignored. */
  private async loadSessionConfig(run: number, controllerUrl: string): Promise<void> {
    try {
      const res = await this.fetch(`${controllerUrl}/config`);
      if (!res.ok || run !== this.run) return;
      const config = (await res.json()) as SessionConfigResponse;
      // A `deadline` frame that came first is newer than this read.
      if (run === this.run && !this._deadlineKnown()) this.takeDeadline(config);
    } catch {
      // No deadline shown.
    }
  }

  /** The deadline as the server reports it; once it passes, the server is asked what happened. */
  private takeDeadline({ expiresAt, startedAt }: SessionConfigResponse): void {
    if (!this.isActive()) return;
    clearTimeout(this.deadlineTimer);
    this._expiresAt.set(expiresAt ?? null);
    this._startedAt.set(expiresAt ? (startedAt ?? null) : null);
    this._deadlineKnown.set(true);
    const deadline = Date.parse(expiresAt ?? '');
    if (!Number.isNaN(deadline)) this.watchDeadline(deadline + DEADLINE_GRACE_MS);
  }

  private watchDeadline(at: number): void {
    const run = this.run;
    const wait = Math.min(Math.max(0, at - Date.now()), MAX_TIMER_MS);
    this.deadlineTimer = setTimeout(() => {
      // A deadline further away than one timer can wait: go on waiting.
      if (Date.now() < at) this.watchDeadline(at);
      else void this.checkDeadline(run, DEADLINE_CHECKS);
    }, wait);
  }

  /**
   * The deadline passed and no frame said the session ended: its clock was restarted, or the end
   * was missed (the device slept, the stream died silently). `GET …/config` tells which. Asked a
   * few times, as the server may still be ending the session, or the network just be back.
   */
  private async checkDeadline(run: number, checksLeft: number): Promise<void> {
    const session = this._session();
    const passed = this._expiresAt();
    // Settled meanwhile: stopped, ended, or a `deadline` frame brought the new deadline.
    const settled = () =>
      run !== this.run || !this.isActive() || (this._deadlineKnown() && this._expiresAt() !== passed);
    if (!session || settled()) return;
    try {
      const res = await this.fetch(`${session.controllerUrl}/config`);
      if (res.status === 410 || res.status === 404) {
        const ended = await endedFrom(res);
        if (!settled()) this.end(ended?.endReason ?? 'connection-closed', ended?.endError);
        return;
      }
      if (res.ok) {
        const config = (await res.json()) as SessionConfigResponse;
        if (settled()) return;
        if (!config.expiresAt || Date.parse(config.expiresAt) > Date.now()) {
          this.takeDeadline(config);
          return;
        }
        await this.refreshPending();
      }
    } catch {
      // Not reachable right now: asked again below.
    }
    if (settled()) return;
    // The session outlives the deadline it reports: no countdown is better than a wrong one.
    this._expiresAt.set(null);
    this._startedAt.set(null);
    this._deadlineKnown.set(false);
    if (checksLeft > 1) {
      this.deadlineTimer = setTimeout(() => void this.checkDeadline(run, checksLeft - 1), DEADLINE_RECHECK_MS);
    }
  }

  /** Reads the server's version from `GET <agentServerUrl>/`, once. Failures are ignored. */
  private async loadServerVersion(): Promise<void> {
    if (this._serverVersion()) return;
    try {
      const res = await this.fetch(`${this.config.agentServerUrl.replace(/\/+$/, '')}/`, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return;
      const info = (await res.json()) as ServerInfoResponse;
      if (typeof info.version === 'string') this._serverVersion.set(info.version);
    } catch {
      // Version stays unknown.
    }
  }

  /**
   * The event stream closed, but no `session_ending` frame said why. Asks `GET …/steps/pending`
   * once: the session may still answer `ended` with its reason, or `410` once its processes are
   * gone. If neither says why, the end is `connection-closed`, not a normal end.
   */
  private async settleUnannouncedEnd(run: number): Promise<void> {
    const session = this._session();
    if (!session) return;
    try {
      const res = await this.fetch(`${session.controllerUrl}/steps/pending`);
      if (run !== this.run || this._state() === 'ended') return;
      if (res.ok) {
        const pending = (await res.json()) as PendingStep;
        if (run !== this.run) return;
        if (pending.status === 'ended') {
          this.end(pending.endReason ?? 'terminal', pending.endError);
          return;
        }
      } else if (res.status === 410) {
        const ended = await endedFrom(res);
        if (run !== this.run) return;
        if (ended) {
          this.end(ended.endReason, ended.endError);
          return;
        }
      }
    } catch {
      // Unreachable: the cause stays unknown.
    }
    if (run === this.run && this._state() !== 'ended') this.end(this._endReason() ?? 'connection-closed');
  }

  private end(reason: EndReason, error?: SessionFailure | null): void {
    clearTimeout(this.deadlineTimer);
    this._endReason.set(reason);
    this._endError.set(error ?? null);
    this._pendingQuestion.set(null);
    this._state.set('ended');
    this.abort?.abort();
  }

  private fail(message: string): void {
    clearTimeout(this.deadlineTimer);
    this._error.set(message);
    this._state.set('error');
    this.abort?.abort();
  }
}

/** The cause in a `410 session-ended` body; null for any other body. */
async function endedFrom(res: Response): Promise<{ endReason: EndReason; endError?: SessionFailure } | null> {
  try {
    const body = (await res.json()) as Partial<SessionEndedError>;
    if (body.error?.code !== 'session-ended') return null;
    return { endReason: body.error.endReason ?? 'terminal', endError: body.error.endError };
  } catch {
    return null;
  }
}

/** The failure of a `session_ending` frame, when it names one. */
function failureOf(error: { code?: string; message?: string } | null | undefined): SessionFailure | null {
  if (!error?.code && !error?.message) return null;
  return { code: error.code ?? 'error', message: error.message ?? '' };
}

/** The `error.code` of a refusal, when it has one. */
async function errorCode(res: Response): Promise<string | undefined> {
  const body = (await res.clone().json().catch(() => null)) as { error?: { code?: string } } | null;
  return body?.error?.code;
}

/** The error codes of the move route itself: a 404 with one of them is no missing route. */
/** How long after its deadline a session may take to say it ended, before the server is asked. */
const DEADLINE_GRACE_MS = 3_000;
/** How often the server is asked what became of a session past its deadline, and how far apart. */
const DEADLINE_CHECKS = 3;
const DEADLINE_RECHECK_MS = 10_000;
/** The longest a single `setTimeout` can wait (about 24.8 days). */
const MAX_TIMER_MS = 2 ** 31 - 1;

const MOVE_CODES = ['not-offered-by-entry', 'ambiguous-ref', 'precondition-open'];

async function createErrorMessage(res: Response): Promise<string> {
  const detail = await errorText(res);
  switch (res.status) {
    case 401:
    case 403:
      return `LeanScope did not accept your login for this repository (${res.status}). Sign in again, or check LEANSCOPE_REPOSITORY_ID in .env. ${detail}`;
    case 404:
      return `The choreo was not found (404). Check LEANSCOPE_CHOREO_SCENARIO_GUID in .env. ${detail}`;
    case 422:
      return `The agent server does not run this session on its own keys (422): your login does not reach repository LEANSCOPE_REPOSITORY_ID. ${detail}`;
    default:
      return `Could not create the session (${res.status}). ${detail}`;
  }
}

async function errorText(res: Response): Promise<string> {
  const text = await res.text().catch(() => '');
  try {
    // The server's error envelope is `{ error: { message } }`.
    const body = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
    const message = typeof body.error === 'string' ? body.error : body.error?.message;
    return message ?? body.message ?? text;
  } catch {
    return text.slice(0, 300);
  }
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** The comments route of one step, below the controller URL. */
function stepPath(stepGuid: string): string {
  return `/steps/${encodeURIComponent(stepGuid)}/comments`;
}
