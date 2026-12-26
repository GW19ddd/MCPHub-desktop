import * as net from 'net';

function tryListen(port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', (err) => {
      reject(err);
    });
    // Bind to all interfaces exactly like the backend's `app.listen(port)` so a
    // port already squatted on 0.0.0.0/:: is reported as occupied. Probing only
    // 127.0.0.1 silently misses those listeners on Windows and hands the backend
    // a port it cannot bind (the "blank window" failure).
    server.listen(port, () => {
      server.close(() => resolve());
    });
  });
}

export async function findFreePort(start: number, end: number): Promise<number> {
  for (let port = start; port <= end; port++) {
    try {
      await tryListen(port);
      return port;
    } catch {
      // Port is occupied; try the next one.
    }
  }
  throw new Error(`No free port found in range ${start}..${end}`);
}

/**
 * Ask the operating system for an ephemeral free port by binding to port 0,
 * reading back the assigned port, then releasing the socket.
 */
export function getSystemFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, () => {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        server.close(() => reject(new Error('Failed to determine an ephemeral port')));
        return;
      }
      const { port } = address;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

/**
 * Allocate a usable backend port. Prefer the configured range so repeated
 * launches use predictable ports; if every candidate is taken (external
 * software squatting the range, leftover processes, ...), fall back to an
 * OS-assigned ephemeral port so startup never fails on a busy port.
 */
export async function allocatePort(start: number, end: number): Promise<number> {
  try {
    return await findFreePort(start, end);
  } catch {
    return await getSystemFreePort();
  }
}
