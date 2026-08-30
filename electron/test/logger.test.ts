import { RingBuffer } from '../src/logger.js';

describe('RingBuffer', () => {
  it('returns all items in order within capacity', () => {
    const buf = new RingBuffer<number>(3);
    buf.push(1);
    buf.push(2);
    buf.push(3);
    expect(buf.length).toBe(3);
    expect(buf.tail(3)).toEqual([1, 2, 3]);
  });

  it('drops the oldest item when over capacity', () => {
    const buf = new RingBuffer<number>(3);
    buf.push(1);
    buf.push(2);
    buf.push(3);
    buf.push(4);
    expect(buf.length).toBe(3);
    expect(buf.tail(3)).toEqual([2, 3, 4]);
  });

  it('clear resets length to zero', () => {
    const buf = new RingBuffer<number>(3);
    buf.push(1);
    buf.push(2);
    buf.clear();
    expect(buf.length).toBe(0);
    expect(buf.tail(3)).toEqual([]);
  });
});
