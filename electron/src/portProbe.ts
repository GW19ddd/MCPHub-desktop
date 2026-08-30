import * as net from 'net';

function tryListen(port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', (err) => {
      reject(err);
    });
    server.listen(port, '127.0.0.1', () => {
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
