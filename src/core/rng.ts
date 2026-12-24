/** Deterministic 32-bit PRNG (mulberry32). Use for anything that must be reproducible. */
export type Rng = () => number;

/** A mulberry32 PRNG that can also export/restore its internal state (for (de)serialization). */
export interface StatefulRng extends Rng {
  state(): number;
  setState(state: number): void;
}

export function mulberry32(seed: number): StatefulRng {
  let a = seed >>> 0;
  const next = function (): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  } as StatefulRng;
  next.state = () => a >>> 0;
  next.setState = (s: number) => {
    a = s >>> 0;
  };
  return next;
}
