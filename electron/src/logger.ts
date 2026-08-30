export class RingBuffer<T> {
  private buffer: T[] = [];
  private readonly capacity: number;

  constructor(capacity: number) {
    if (capacity <= 0) {
      throw new Error('RingBuffer capacity must be a positive integer');
    }
    this.capacity = capacity;
  }

  push(item: T): void {
    this.buffer.push(item);
    if (this.buffer.length > this.capacity) {
      this.buffer.shift();
    }
  }

  tail(n: number): T[] {
    if (n <= 0) {
      return [];
    }
    return this.buffer.slice(-n);
  }

  clear(): void {
    this.buffer = [];
  }

  get length(): number {
    return this.buffer.length;
  }
}
