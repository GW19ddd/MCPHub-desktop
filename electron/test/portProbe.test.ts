import * as net from 'net';

import { allocatePort, findFreePort, getSystemFreePort } from '../src/portProbe.js';

function listenOn(port: number): Promise<net.Server> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    // Bind on all interfaces, matching how the backend (and real squatters such
    // as gitfox) actually listen, so "occupied" means what the probe checks.
    server.listen(port, () => resolve(server));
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

describe('getSystemFreePort', () => {
  it('returns a positive port that can be bound', async () => {
    const port = await getSystemFreePort();
    expect(port).toBeGreaterThan(0);
    // The returned port must be actually free right after allocation.
    const server = await listenOn(port);
    await closeServer(server);
  });
});

describe('allocatePort', () => {
  it('returns the first free port in range when available', async () => {
    const server = await listenOn(0);
    try {
      const occupied = (server.address() as net.AddressInfo).port;
      const target = occupied + 1;
      await expect(allocatePort(target, target)).resolves.toBe(target);
    } finally {
      await closeServer(server);
    }
  });

  it('falls back to an OS-assigned port when the whole range is occupied', async () => {
    const server = await listenOn(0);
    try {
      const occupied = (server.address() as net.AddressInfo).port;
      const allocated = await allocatePort(occupied, occupied);
      expect(allocated).toEqual(expect.any(Number));
      expect(allocated).toBeGreaterThan(0);
      // The fallback must never hand back the still-occupied port.
      expect(allocated).not.toBe(occupied);
    } finally {
      await closeServer(server);
    }
  });
});
