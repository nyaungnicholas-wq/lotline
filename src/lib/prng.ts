/**
 * Deterministic PRNG helpers. Used to generate the synthetic demo dataset at
 * module-load time so output is identical on server and client (no hydration
 * mismatch) and stable across reloads. Never call Math.random() in render.
 */

/** mulberry32 — small, fast, deterministic 32-bit PRNG. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hash a string into a 32-bit unsigned int (FNV-1a). */
export function hashString(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** A seeded random source with convenience helpers. */
export class Rng {
  private next: () => number;
  constructor(seed: number | string) {
    this.next = mulberry32(typeof seed === "string" ? hashString(seed) : seed);
  }
  /** float in [0,1) */
  float(): number {
    return this.next();
  }
  /** float in [min,max) */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }
  /** integer in [min,max] inclusive */
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }
  /** rounded to nearest `step` */
  step(min: number, max: number, step: number): number {
    return Math.round(this.range(min, max) / step) * step;
  }
  /** pick one element */
  pick<T>(arr: readonly T[]): T {
    if (arr.length === 0) throw new Error("Rng.pick called on an empty array");
    return arr[Math.floor(this.next() * arr.length)];
  }
  /** true with probability p */
  chance(p: number): boolean {
    return this.next() < p;
  }
  /** shuffle a copy */
  shuffle<T>(arr: readonly T[]): T[] {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
}
