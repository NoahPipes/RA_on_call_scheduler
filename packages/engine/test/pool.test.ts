import { describe, expect, it } from 'vitest';
import { SchedulePool, signature } from '../src/pool.js';

const sig = (xs: number[]) => Int32Array.from(xs);

describe('schedule pool (diversity)', () => {
  it('rejects a schedule too similar to a better one', () => {
    const p = new SchedulePool<string>(10, 0.1, 500); // need ≥ 1 of 10 nights different
    expect(p.offer(sig([0, 1, 0, 1, 0, 1, 0, 1, 0, 1]), 100, 'a')).toBe(true);
    expect(p.offer(sig([0, 1, 0, 1, 0, 1, 0, 1, 0, 1]), 90, 'dup')).toBe(false);
    expect(p.offer(sig([1, 0, 0, 1, 0, 1, 0, 1, 0, 1]), 90, 'b')).toBe(true);
    expect(p.entries.map((e) => e.data)).toEqual(['a', 'b']);
  });

  it('a better near-duplicate evicts worse similar ones', () => {
    const p = new SchedulePool<string>(10, 0.3, 500); // need ≥ 3 different
    p.offer(sig([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 50, 'old');
    p.offer(sig([1, 1, 1, 1, 1, 1, 1, 1, 1, 1]), 40, 'far');
    expect(p.offer(sig([1, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 60, 'new')).toBe(true);
    expect(p.entries.map((e) => e.data)).toEqual(['new', 'far']);
  });

  it('caps the size, keeping the best', () => {
    const p = new SchedulePool<number>(3, 0.1, 2);
    p.offer(sig([0, 0, 0]), 1, 1);
    p.offer(sig([1, 1, 1]), 3, 3);
    p.offer(sig([2, 2, 2]), 2, 2);
    expect(p.entries.map((e) => e.data)).toEqual([3, 2]);
  });

  it('multi-RA nights compare as sets', () => {
    expect(signature([[2, 1]])[0]).toBe(signature([[1, 2]])[0]);
    expect(signature([[1, 3]])[0]).not.toBe(signature([[1, 2]])[0]);
  });
});
