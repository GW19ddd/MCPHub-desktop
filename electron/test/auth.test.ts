import { AuthManager } from '../src/auth.js';

type FetchMock = jest.Mock<ReturnType<typeof fetch>>;

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

describe('AuthManager', () => {
  const baseUrl = 'http://127.0.0.1:3000';
  let fetchMock: FetchMock;

  beforeEach(() => {
    fetchMock = jest.fn() as FetchMock;
    jest.spyOn(globalThis, 'fetch').mockImplementation(fetchMock);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns the existing token without calling fetch on second login', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ success: true, token: 't1', user: { username: 'admin' } })
    );
    const auth = new AuthManager({ baseUrl, username: 'admin', password: 'pw' });

    await expect(auth.ensureLoggedIn()).resolves.toBe('t1');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await expect(auth.ensureLoggedIn()).resolves.toBe('t1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('sends correct login payload and stores the token', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ success: true, token: 't1', user: { username: 'admin' } })
    );
    const auth = new AuthManager({ baseUrl, username: 'admin', password: 'secret' });

    await expect(auth.ensureLoggedIn()).resolves.toBe('t1');
    expect(auth.getToken()).toBe('t1');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${baseUrl}/api/auth/login`);
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body).toEqual({ username: 'admin', password: 'secret' });
    expect((init as RequestInit).method).toBe('POST');
  });

  it('rejects when login fails', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ success: false }));
    const auth = new AuthManager({ baseUrl, username: 'admin', password: 'bad' });

    await expect(auth.ensureLoggedIn()).rejects.toThrow('Login failed');
    expect(auth.getToken()).toBeNull();
  });

  it('parses /api/servers into connected/total stats', async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ success: true, token: 't1', user: { username: 'admin' } })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: [
            { name: 'a', status: 'connected' },
            { name: 'b', status: 'connected' },
            { name: 'c', status: 'disconnected' },
            { name: 'd', status: 'connecting' },
          ],
        })
      );
    const auth = new AuthManager({ baseUrl, username: 'admin', password: 'pw' });

    await expect(auth.getMcpStats()).resolves.toEqual({ connected: 2, total: 4 });

    // The /api/servers call must carry the bearer token.
    const serversCall = fetchMock.mock.calls[1];
    expect(serversCall[0]).toBe(`${baseUrl}/api/servers`);
    const headers = (serversCall[1] as RequestInit).headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer t1');
  });

  it('returns null on network error during stats fetch', async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ success: true, token: 't1', user: { username: 'admin' } })
      )
      .mockRejectedValueOnce(new Error('network down'));
    const auth = new AuthManager({ baseUrl, username: 'admin', password: 'pw' });

    await expect(auth.getMcpStats()).resolves.toBeNull();
  });
});
