/**
 * Deterministic PRNG. Math.random() is forbidden in compositions because
 * parallel render chunks run on independent page instances and would produce
 * different values per chunk, breaking frame-identity at chunk boundaries
 * (SPEC §3.5). Use random(seed) instead — same seed yields the same value on
 * every thread/run.
 */
function hashString(str: string): number {
  // djb2-style hash → unsigned 32-bit int.
  let h = 5381;
  for (let i = 0; i < str.length; i++) {
    h = (h << 5) - h + str.charCodeAt(i);
    h |= 0;
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Returns a deterministic float in [0, 1) for the given seed. */
export function random(seed: number | string): number {
  const intSeed = hashString(typeof seed === 'string' ? seed : String(seed));
  return mulberry32(intSeed)();
}
