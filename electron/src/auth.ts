export interface LoginResponse {
  success: boolean;
  token?: string;
  user?: { username: string; isAdmin?: boolean };
}

export interface McpStats {
  connected: number;
  total: number;
}

interface ServerInfoLike {
  status?: string;
}

const FETCH_TIMEOUT_MS = 5000;

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

export class AuthManager {
  private readonly baseUrl: string;
  private readonly username: string;
  private readonly password: string;
  private token: string | null = null;

  constructor(opts: { baseUrl: string; username: string; password: string }) {
    this.baseUrl = normalizeBaseUrl(opts.baseUrl);
    this.username = opts.username;
    this.password = opts.password;
  }

  getToken(): string | null {
    return this.token;
  }

  async ensureLoggedIn(): Promise<string> {
    if (this.token) {
      return this.token;
    }
    const res = await fetch(`${this.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: this.username, password: this.password }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`Login failed: HTTP ${res.status} ${await res.text()}`);
    }
    const body = (await res.json()) as LoginResponse;
    if (body.success && body.token) {
      this.token = body.token;
      return body.token;
    }
    throw new Error(`Login failed: ${JSON.stringify(body)}`);
  }

  async getMcpStats(): Promise<McpStats | null> {
    let token: string;
    try {
      token = await this.ensureLoggedIn();
    } catch {
      return null;
    }
    try {
      const res = await fetch(`${this.baseUrl}/api/servers`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) {
        return null;
      }
      const body = (await res.json()) as { data?: ServerInfoLike[] };
      const servers = Array.isArray(body.data) ? body.data : [];
      const connected = servers.filter((s) => s.status === 'connected').length;
      return { connected, total: servers.length };
    } catch {
      return null;
    }
  }
}
