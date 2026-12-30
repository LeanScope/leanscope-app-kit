// Types for the parts of the LeanScope Agent Server API this app uses.
//
// Written by hand from the server's OpenAPI spec. The full API, with every route and frame type:
//   https://dev.api.agents.leanscope.ai/api/v1/docs          (readable docs)
//   https://dev.api.agents.leanscope.ai/api/v1/openapi.json  (the spec)

/**
 * One entry of `GET {controllerUrl}/choreo/resources`: a resource the session may read, i.e. one its
 * choreo links (a query bundle's members count). `key` is the stable name an app finds it by: the
 * `key` parameter its type declares, as the link overrides it or its `IS` edge sets it, else the
 * resource's `customId`; empty when it has neither. `types` are its type names, e.g. `["Query"]`, `["Scenario"]`.
 */
export interface LinkedResource {
  guid: string;
  name: string;
  key: string;
  types: string[];
}

/** Body of `POST /api/v1/sessions`. Only the fields this app sends; the server accepts more. */
export interface SessionRequest {
  choreoScenarioGuid: string;
  /** The choreo's repository. Needed with a login JWT as Bearer, which names no repository. */
  choreoRepositoryId?: string;
  /** e.g. 'en', 'de', 'de-DE'. */
  locale?: string;
  /** Values the session starts with, keyed like the choreo's inputs. */
  initialInput?: Record<string, unknown>;
  /** Default true. With false, the session waits until `POST …/start`. */
  autoStart?: boolean;
  lmProvider?: string;
  lmModel?: string;
}

/** Response of `POST /api/v1/sessions`. */
export interface SessionResponse {
  sessionId: string;
  sessionScenarioGuid: string;
  /** The only id the browser needs. Every session route is authorized by it alone. */
  sessionToken: string;
  /** `…/api/v1/sessions/<sessionToken>`: base for /events, /history, /submit, … */
  controllerUrl: string;
  /** The server's own UI for this session. Handy for debugging. */
  uiUrl: string;
  markdown: string;
}

// --- Apps (Custom Agentic Session Apps) -------------------------------------------------------
//
// An app resource in a repository names an app (`name`, e.g. `group-discussion`), its entry choreo
// and the arguments of its session. LeanScope classic shows one tile per app resource; a deployed
// app lists the ones with its own name. Contract: docs/apps-contract.md.

/** One entry of `GET /api/v1/apps`: what a tile shows. The session's parameters stay on the server. */
export interface AppSummary {
  /** The app resource's own `_guid`. */
  _guid: string;
  /** The app it opens, e.g. `group-discussion`: the first path segment of its URL. */
  name: string;
  title: string;
  description?: string | null;
  imageUrl?: string | null;
  /** How LeanScope classic opens it. The app itself ignores it. */
  openIn?: 'tab' | 'embedded';
  repositoryId: number;
  repositoryName?: string | null;
  /** The page the app's own theme states (agent server 0.224.0); absent when it states none. */
  uiBaseUrl?: string | null;
}

/** Response of `GET /api/v1/apps`. */
export interface AppsResponse {
  apps: AppSummary[];
}

/** Body of `POST /api/v1/apps/:appRef/launch`. */
export interface AppLaunchRequest {
  repositoryId: number;
  /** Only these may differ from what the app resource holds. */
  overrides?: {
    /** Start in this choreo: the app's entry choreo, or one it offers as an epic. A ref. */
    choreo?: string;
    initialInput?: Record<string, unknown>;
  };
}

/** Response of `POST /api/v1/apps/:appRef/launch`. */
export interface AppLaunchResponse {
  sessionToken: string;
  controllerUrl: string;
  /** The app's address with the token (`<uiBaseUrl>?repo&app&choreo&sessionToken`): go there. */
  url: string;
  openIn?: 'tab' | 'embedded';
  /** The user's session was resumed or joined. Apps do not branch on it. */
  joined?: boolean;
}

/** Response of `DELETE /api/v1/apps/:appRef/session`: the user's own session of the app is gone. */
export interface AppSessionResetResponse {
  sessionScenarioGuid: string;
  deleted: boolean;
}

/** `GET …/config`: what a session was started with. Only the fields this app reads. */
export interface SessionConfig {
  choreoScenarioGuid?: string;
  choreoRepositoryId?: number | string;
  sessionScenarioGuid?: string;
  sessionRepositoryId?: number | string;
  /** Present when the session was launched from an app resource. */
  app?: { _guid: string; title?: string } | null;
}

/**
 * One frame of the `choreo` SSE event's `stack`: root first, the running choreo last. A hub enters
 * each task (an epic) in the same session and returns to the hub when it ends.
 */
export interface ChoreoStackFrame {
  scenarioGuid: string;
  /** The choreo's ref on the URL, when it has one. */
  scenarioCustomId?: string;
  initialStepGuid?: string;
  returnStateId?: string;
  epicNeedGuid?: string;
  epicStepGuid?: string;
}

/**
 * The theme a session is bound to: `GET …/theme`, and the `theme` SSE event when a step with
 * another theme is entered. `name` names the theme; `variables` are the server UI's CSS custom
 * properties (`--ls-…`) its Theme resource sets; a higher `revision` is newer.
 */
export interface SessionTheme {
  name: string;
  variables: Record<string, string>;
  revision: number;
}

/** Data of the `choreo` SSE event. The whole stack comes every time, and is replayed on connect. */
export interface ChoreoFrame {
  stack: ChoreoStackFrame[];
  /**
   * The choreo a client asked the session to go to (`POST …/choreo`), as it named it, from the
   * request until the session asks its next question (a server that says so; else absent). The
   * support widget shows it as "working". Where the session is stays what `stack` says.
   */
  movingTo?: string;
}

/** One step of a running session, as `GET …/history` and the `step` frame carry it. */
export interface Step {
  action: 'CREATE' | 'UPDATE' | 'DELETE' | string;
  guid: string;
  scenarioGuid: string | null;
  listIndex: number | null;
  title: string | null;
  /** The step's content. For a human step: the submitted answer, usually as JSON. */
  line: string;
  /** `'human'` for a step the user answers; anything else is a persona/agent. */
  actorSymbolRef: string | null;
  predecessorRefs: string[] | null;
  /** Serialized form schema, when the step asks for input. Use `GET …/steps/pending` instead. */
  questions: string | null;
  actions: string | null;
  meanTime?: string | null;
  actorGuid?: string | null;
  /** Live `step` frames only: whether this is the step the session is waiting on. */
  pending?: boolean;
}

export interface HistoryResponse {
  steps: Step[];
  degraded?: boolean;
}

/** JSON Schema of an expected answer (a small subset is typed here; the rest passes through). */
export interface AnswerSchema {
  type?: string;
  title?: string;
  description?: string;
  properties?: Record<string, AnswerPropertySchema>;
  required?: string[];
  [key: string]: unknown;
}

/** A choreo as the server names it: its scenario guid, and its ref on the URL when it has one. */
export interface ChoreoRef {
  scenarioGuid: string;
  scenarioCustomId?: string;
}

/** Why an option is not open yet: a precondition, and the answers (field keys) that would meet it. */
export interface OptionPrecondition {
  label: string;
  answerKeys: string[];
}

/**
 * One entry of a `oneOf` / `anyOf`. Beyond JSON Schema, the server says what it knows about a
 * need choice's option: whether it is open (`disabled`, `x-disabledBy`), the form that goes with
 * it (`inputSchema`, answered as `needInput`), and the choreo it continues into (`x-choreo`).
 */
export interface AnswerOption {
  const?: unknown;
  title?: string;
  description?: string;
  /** Offered, but not open: never submit it (the server refuses it). */
  disabled?: boolean;
  /** The option's own form; its answer goes beside the pick, as `needInput`. */
  inputSchema?: AnswerSchema;
  /** The choreo the session continues into with this option (agent server 0.210.0). */
  'x-choreo'?: ChoreoRef;
  /** The preconditions still open, on a disabled option (agent server 0.210.0). */
  'x-disabledBy'?: OptionPrecondition[];
  [key: string]: unknown;
}

export interface AnswerPropertySchema {
  type?: string | string[];
  title?: string;
  description?: string;
  enum?: unknown[];
  oneOf?: AnswerOption[];
  anyOf?: AnswerOption[];
  format?: string;
  maxLength?: number;
  default?: unknown;
  /** For a file field: the accepted MIME type or glob, e.g. `image/*`. */
  contentMediaType?: string;
  /** For an array field (e.g. several files): the schema of one item. */
  items?: AnswerPropertySchema;
  maxItems?: number;
  [key: string]: unknown;
}

/**
 * Why a session ended. `error`: the engine failed (see `SessionFailure`). `connection-closed` is
 * the app's own: the event stream closed and the server could no longer say why.
 */
export type EndReason =
  | 'terminal'
  | 'infinite-loop'
  | 'choreo-structure-changed'
  | 'composed-turn-refused'
  | 'expired'
  | 'error'
  | 'connection-closed'
  | string;

/** Why a session failed (end reason `error`). The message is sanitized by the server. */
export interface SessionFailure {
  /** `llm-billing` | `llm-auth` | `llm-rate-limit` | `llm-unavailable` | `engine-crashed` | … */
  code: string;
  message: string;
}

/** Body of a `410` from a session route: the session is over, and why. */
export interface SessionEndedError {
  error: {
    code: 'session-ended';
    message: string;
    endReason: EndReason;
    endError?: SessionFailure;
    endedAt?: string;
  };
}

/** `GET {controllerUrl}/config`, the parts an app reads of a running session. */
export interface SessionConfigResponse {
  /** When the session ends on its own (ISO-8601). Absent: it does not expire. */
  expiresAt?: string;
  /** When the span `expiresAt` ends began: session start or last resume (agent server 0.149.0+). */
  startedAt?: string;
}

/** `GET <agentServerUrl>/`: the server's identity. */
export interface ServerInfoResponse {
  name?: string;
  version?: string;
}

/** Response of `GET …/steps/pending`. */
export interface PendingStep {
  status: 'asking' | 'working' | 'ended';
  /** Present exactly when `status` is `asking`. */
  step?: PendingQuestion;
  /** Present exactly when `status` is `ended`. */
  endReason?: EndReason;
  /** Present when `endReason` is `error`. */
  endError?: SessionFailure;
}

export interface PendingQuestion {
  /** The step that waits for the answer. */
  guid: string;
  /** What the session said right before asking. */
  question?: string;
  /** Guid of the persona that asked, when known. */
  askedBy?: string;
  /**
   * Guid of the facet (input slot) asked for, when the step asks for one of the choreo's inputs.
   * The server may send it; otherwise the client reads it from the step's `questions` envelope.
   */
  facetGuid?: string;
  /** JSON Schema of the answer. A plain-text prompt is a one-field form: `{ message }`. */
  schema?: AnswerSchema;
  /** The answer's keys, in schema order. */
  fieldKeys: string[];
  required: string[];
  prefill?: Record<string, unknown>;
  /** The choreo that asks (agent server 0.210.0); absent on an older server. */
  choreo?: ChoreoRef;
}

/**
 * `answers` frame (agent server 0.210.0): what the session holds, by field key. The whole map
 * every time, also at connect; an undone answer is gone from it.
 */
export interface AnswersFrame {
  values: Record<string, unknown>;
}

/**
 * The answer of `POST …/choreo` (`moveTo`). The route only takes the request (agent server
 * 0.211.0 answers `202 { accepted: true }`): whether the session got there is what the `choreo`
 * frame says. A choreo the hub does not offer, or offers closed, leaves the session asking at
 * the hub. `applied: false` and an error `code` (`precondition-open`, `not-offered-by-entry`,
 * `ambiguous-ref`) are read for a server that says more. `unsupported`: the server has no such
 * route (older than 0.211.0).
 */
export type MoveResult =
  | { ok: true; applied: boolean }
  | { ok: false; unsupported: boolean; status: number; code?: string; message: string };

/** `gate` frame: the session's start gate. */
export interface GateFrame {
  state: 'waiting' | 'open' | string;
}

/**
 * `deadline` frame: launching the app again restarted the running session's clock. Same values as
 * `GET …/config` has from then on; also replayed on connect. Older servers send none.
 */
export interface DeadlineFrame {
  /** When the session ends on its own (ISO-8601). */
  expiresAt: string;
  /** When the span `expiresAt` ends began (ISO-8601). */
  startedAt?: string;
}

/** `session_ending` frame. */
export interface SessionEndingFrame {
  reason: EndReason;
  /** Why a failed session (`reason: 'error'`) failed, safe to show. */
  error?: { code?: string; message?: string } | null;
}

/** One persona of the repository, as the `actors` frame lists them. */
export interface ActorRef {
  guid: string;
  name: string;
  /** The persona's portrait, when it has one. */
  imageUrl?: string;
}

/** `actors` frame: the repository's persona roster, sent once and again to a late joiner. */
export interface ActorsFrame {
  actors: ActorRef[];
}

/** `tts_audio` frame: one piece of a spoken turn. A turn has several, in order. */
export interface TtsAudioFrame {
  /** The step that is spoken; the same guid as in its `step` frame. */
  stepGuid: string;
  audioBase64: string;
  /** e.g. `audio/mpeg` */
  mimeType: string;
  /** The `speak()` request this piece answers; absent on a choreo turn. */
  requestId?: string;
}

/** `tts_audio_end` frame: the turn's audio is complete. `chunks` is 0 for a turn without a voice. */
export interface TtsAudioEndFrame {
  stepGuid: string;
  chunks: number;
  /** The `speak()` request this ends; absent on a choreo turn. */
  requestId?: string;
  /** A newer `replace` or `cancelSpeech()` ended the request before it was complete. */
  cancelled?: boolean;
  /** `synthesis-failed` when no piece could be synthesized. */
  reason?: string;
}

/**
 * How `speak()` treats what was asked before: `replace` supersedes it, `queue` appends (to
 * prepare the next step while one is heard).
 */
export type SpeakMode = 'replace' | 'queue';

/**
 * The answer to `speak()`. Refused: `status` is the HTTP status, `reason` the server's code
 * (`not-found`, `not-a-recording`, `no-speaker`, `voiceless`, `empty`, `engine-unavailable`,
 * `timeout`); `status` is 0 when the server could not be reached.
 */
export type SpeakResult =
  | { ok: true; requestId: string }
  | { ok: false; status: number; reason?: string };

/**
 * A comment on one step of a recorded session (`…/steps/:stepGuid/comments`). Shared data on that
 * recording, written to its repository; `guid` is its identity (for DELETE).
 */
export interface StepComment {
  guid: string;
  /** The commented step. */
  stepGuid: string;
  /** A short title (the comment resource's `line`), if it has one. */
  title?: string;
  /** 1–4000 characters. */
  text: string;
  /** Workflow state: `pending` when written, `done` once handled. */
  status?: string;
  /** ISO-8601 time it was written. */
  createdAt?: string;
  /** Who wrote it; absent when it was written without a login. */
  userEmail?: string;
}

/** Upper bound of a comment's text (the server refuses longer ones with 400). */
export const STEP_COMMENT_TEXT_MAX = 4000;

/**
 * The answer of a comment route: the value, or why not. `code` is the server's error code, e.g.
 * `no-write-credential` (403), `step-not-found` (404), `not-a-recording` (422); status 0 means the
 * server was not reached.
 */
export type CommentResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: number; code?: string; message: string };

/** `parked` frame: the session waits for `POST …/continue` before its next automatic step. */
export interface ParkedFrame {
  parked: boolean;
}

/** One parsed frame of `GET …/events`. */
export interface SseFrame {
  /** The `event:` name, e.g. `step`, `gate`, `session_ending`. `message` when none was sent. */
  event: string;
  /** The `data:` payload, parsed as JSON. */
  data: unknown;
}
