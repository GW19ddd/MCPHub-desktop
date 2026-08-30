import * as net from 'net';

import { findFreePort } from '../src/portProbe.js';

function listenOn(port: number): Promise<net.Server> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

function closeServer(server: net.Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

describe('findFreePort', () => {
  it('rejects when the only candidate port is occupied', async () => {
    const server = await listenOn(0);
    try {
      const occupied = (server.address() as net.AddressInfo).port;
      await expect(findFreePort(occupied, occupied)).rejects.toThrow(
        /No free port found in range/
      );
    } finally {
      await closeServer(server);
    }
  });

  it('resolves an occupied+1 port that is free', async () => {
    const server = await listenOn(0);
    try {
      const occupied = (server.address() as net.AddressInfo).port;
      const target = occupied + 1;
      await expect(findFreePort(target, target)).resolves.toBe(target);
    } finally {
      await closeServer(server);
    }
  });
});
