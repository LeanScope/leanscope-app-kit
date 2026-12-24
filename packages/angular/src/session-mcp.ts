import { Injectable, inject } from '@angular/core';
import { LEANSCOPE_FETCH } from './leanscope.config';
import { LeanScopeLaunch } from './leanscope-launch.service';
import { LeanScopeSessionService } from './leanscope-session.service';

/**
 * The session MCP gateway of the LeanScope Agent Server (v0.145.0 and later).
 *
 * `GET {controllerUrl}/mcp` lists the MCP servers the session knows; `{controllerUrl}/mcp/<id>`
 * speaks MCP Streamable HTTP to one of them. The session presents the server's credential itself
 * (the choreo's, or the `mcpTokens` of the host that spawned the session), so the app needs no
 * MCP token: the session token is the only credential.
 */

/** One server as the gateway lists it. Carries no credential. */
export interface SessionMcpServer {
  id: string;
  name?: string;
  url: string;
  source: 'choreo' | 'login';
  credential: 'mcp-token' | 'choreo' | 'none';
}

export class SessionMcpError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

@Injectable({ providedIn: 'root' })
export class SessionMcpGateway {
  private readonly fetch = inject(LEANSCOPE_FETCH);
  private readonly session = inject(LeanScopeSessionService);
  private readonly launch = inject(LeanScopeLaunch);

  /**
   * `{controllerUrl}/mcp` of the session the app follows, else of the session it was opened for
   * (known before the app attaches to it); '' without one.
   */
  baseUrl(): string {
    const controllerUrl = this.session.session()?.controllerUrl ?? this.launch.sessionUrl();
    return controllerUrl ? `${controllerUrl}/mcp` : '';
  }

  /** The Streamable HTTP endpoint of one server, reached through the session. */
  serverUrl(serverId: string): string {
    const base = this.baseUrl();
    if (!base) throw new SessionMcpError('No session connected.');
    return `${base}/${encodeURIComponent(serverId)}`;
  }

  /** The MCP servers this session can reach. */
  async listServers(): Promise<SessionMcpServer[]> {
    const base = this.baseUrl();
    if (!base) throw new SessionMcpError('No session connected.');
    const res = await this.fetch(base);
    if (!res.ok) throw new SessionMcpError(gatewayErrorMessage(res.status), res.status);
    return ((await res.json()) as { servers?: SessionMcpServer[] }).servers ?? [];
  }
}

/** A readable message for a gateway error status. */
export function gatewayErrorMessage(status: number): string {
  if (status === 404) return 'The session is unknown or has ended.';
  if (status === 502) return 'The MCP server refuses the session\'s credential.';
  return `The MCP gateway answered ${status}.`;
}
