import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import { LEANSCOPE_FRAMED, type LeanScopeSessionService } from '@leanscope/app-kit-angular';
import type { DsStatusState } from '@leanscope/app-kit-angular/design-system';

/** One step of the breadcrumb after "Home". */
export interface Crumb {
  label: string;
  /** Router link; the last crumb is the current page and needs none. */
  link?: string;
  /** Instead of a link: what clicking the crumb does (e.g. close what the crumbs after it name). */
  action?: () => void;
  /** An "×" after the crumb that takes away what it names; `label` says what for. */
  remove?: { label: string; action: () => void };
}

/** The page's status light at the right end of the shell's header (`ls-session-light`). */
export interface ShellStatus {
  state: DsStatusState;
  /** What the light's colour means ("Ready"): read out, and shown in its hover tip. */
  label: string;
  /** A longer explanation for the hover tip, instead of the label. */
  title?: string | null;
  /** The session the light is about, when it is not the app's own (root) one. */
  session?: LeanScopeSessionService | null;
  /** This app's name and version, shown on Shift + hover. */
  appName?: string;
  appVersion?: string | null;
}

/**
 * What pages tell the app shell (the breadcrumb, the status light), and whether there is a shell at
 * all.
 *
 * Pages only ever write here, so they work the same with or without the shell: embedded in
 * another app's iframe, nobody reads it. This is the one thing a page knows about the shell.
 */
@Injectable({ providedIn: 'root' })
export class ShellContext {
  /**
   * Embedded mode: the host app brings its own frame, so the shell steps aside. On when the app
   * runs inside an iframe, or with `?embedded` in the start URL (for trying it out standalone).
   * Decided once at startup, so in-app navigation cannot lose it.
   */
  readonly embedded = isEmbedded(inject(DOCUMENT), inject(LEANSCOPE_FRAMED));

  readonly crumbs = signal<Crumb[]>([]);
  /**
   * What "Home" and the logo do besides leading to the start page of the open app, e.g. show its
   * first tab. The link keeps the app's address, so its session stays open. A page clears it when
   * it goes.
   */
  readonly home = signal<(() => void) | null>(null);
  /** Shown at the right end of the header; a page clears it when it goes. */
  readonly status = signal<ShellStatus | null>(null);
}

function isEmbedded(doc: Document, framed: boolean): boolean {
  const params = new URLSearchParams(doc.location?.search ?? '');
  return params.has('embedded') ? params.get('embedded') !== 'false' : framed;
}
