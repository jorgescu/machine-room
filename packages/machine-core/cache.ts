/**
 * Cache simulator for the Machine Room.
 *
 * Geometry: `lines` cache lines organised as `sets = lines / assoc` sets of
 * `assoc` ways. An address decomposes as
 *   blockNumber = floor(address / block)
 *   set         = blockNumber % sets   (the "index" field)
 *   tag         = floor(blockNumber / sets)
 *   offset      = address % block
 *
 * Replacement policies act inside one set only:
 *   lru    - evict the valid way used least recently (touch on hit/insert)
 *   fifo   - evict the valid way loaded first (no touch on hit)
 *   direct - only valid with assoc = 1; behaviourally identical to lru/fifo
 *            with one way, kept so legacy direct-mapped configurations can
 *            be requested explicitly.
 * Decisions are deterministic: empty ways fill at the lowest way index
 * first; eviction ties break by the lowest way index.
 *
 * Miss classification convention (explicit reference-cache rule): the
 * reference cache is FULLY ASSOCIATIVE, LRU, with the SAME total number of
 * lines (sets * assoc) and block size. For each miss:
 *   compulsory - the block was never referenced earlier in the trace;
 *   conflict   - the reference cache would have HIT (limited associativity);
 *   capacity   - the reference cache would also have MISSED (working set
 *                exceeds total cache size).
 * `policyInduced` marks a miss the opposite policy (lru <-> fifo) would have
 * turned into a hit; always false for direct-mapped caches.
 */
export type CachePolicy = "lru" | "fifo" | "direct";
export type MissClass = "compulsory" | "conflict" | "capacity";
export interface CacheConfig {
  lines: number;
  block: number;
  assoc?: number;
  policy?: CachePolicy;
}
export interface CacheAccess {
  address: number;
  blockNumber: number;
  /** Set index; equals the line number for direct-mapped caches. */
  index: number;
  tag: number;
  hit: boolean;
  /** Tag of the block evicted by this access, or null when none was. */
  evicted: number | null;
  /** Flattened way tags, length `lines` (way w of set s at s*assoc + w). */
  tags: (number | null)[];
  /** Set index (same value as `index`). */
  set: number;
  /** Way inside the set that satisfied this access or was allocated. */
  way: number;
  /** Per-set way tags: wayTags[set][way]. */
  wayTags: (number | null)[][];
  evictedWay: number | null;
  evictedBlock: number | null;
  missClass: MissClass | null;
  policyInduced: boolean;
  /** Ways of the accessed set ordered by eviction priority, oldest first. */
  setOrder: number[];
}
const ASSOCIATIVITIES = [1, 2, 4];
const POLICIES: CachePolicy[] = ["lru", "fifo", "direct"];
function validate(config: CacheConfig): number {
  const { lines, block, assoc = 1, policy = "lru" } = config;
  if (![1, 2, 4, 8].includes(lines) || ![1, 2, 4, 8].includes(block))
    throw RangeError("Invalid cache configuration or sequence");
  if (!ASSOCIATIVITIES.includes(assoc))
    throw RangeError("Associativity must be 1, 2 or 4");
  if (!POLICIES.includes(policy))
    throw RangeError("Replacement policy must be lru, fifo or direct");
  if (policy === "direct" && assoc !== 1)
    throw RangeError("The direct policy requires direct-mapped association");
  const sets = lines / assoc;
  if (!Number.isInteger(sets) || sets < 1)
    throw RangeError("Lines must divide evenly across the ways of a set");
  return sets;
}
/** Core deterministic simulation for one policy over one geometry. */
function runTrace(
  addresses: readonly number[],
  block: number,
  sets: number,
  assoc: number,
  policy: "lru" | "fifo",
) {
  const wayTags: (number | null)[][] = Array.from({ length: sets }, () =>
    Array<number | null>(assoc).fill(null),
  );
  // stamps[set][way]: logical clock of last use (LRU) or load (FIFO); -1 empty.
  const stamps: number[][] = Array.from({ length: sets }, () =>
    Array<number>(assoc).fill(-1),
  );
  let clock = 0;
  return addresses.map((address) => {
    clock += 1;
    const blockNumber = Math.floor(address / block),
      set = blockNumber % sets,
      tag = Math.floor(blockNumber / sets);
    let way = wayTags[set].indexOf(tag);
    const hit = way >= 0;
    let evictedWay: number | null = null,
      evictedBlock: number | null = null,
      evictedTag: number | null = null;
    if (hit) {
      if (policy === "lru") stamps[set][way] = clock;
    } else {
      const empty = wayTags[set].indexOf(null);
      if (empty >= 0) way = empty;
      else {
        way = 0;
        for (let w = 1; w < assoc; w++)
          if (stamps[set][w] < stamps[set][way]) way = w;
        evictedWay = way;
        evictedTag = wayTags[set][way];
        evictedBlock = (evictedTag as number) * sets + set;
      }
      wayTags[set][way] = tag;
      stamps[set][way] = clock;
    }
    const setOrder = Array.from({ length: assoc }, (_, w) => w).sort(
      (a, b) => stamps[set][a] - stamps[set][b] || a - b,
    );
    return {
      address,
      blockNumber,
      index: set,
      tag,
      hit,
      evicted: evictedTag,
      tags: wayTags.flat(),
      set,
      way,
      wayTags: wayTags.map((row) => [...row]),
      evictedWay,
      evictedBlock,
      setOrder,
      stamps: stamps.map((row) => [...row]),
    };
  });
}
/**
 * Reference cache: fully associative, LRU, `lines` total slots.
 * Used only to classify misses; its results never reach the UI.
 */
function referenceHits(
  addresses: readonly number[],
  lines: number,
  block: number,
): boolean[] {
  const slots: number[] = Array(lines).fill(-1);
  const stamps: number[] = Array(lines).fill(-1);
  let clock = 0;
  return addresses.map((address) => {
    clock += 1;
    const bn = Math.floor(address / block);
    let way = slots.indexOf(bn);
    if (way >= 0) {
      stamps[way] = clock;
      return true;
    }
    const empty = slots.indexOf(-1);
    if (empty >= 0) way = empty;
    else {
      way = 0;
      for (let w = 1; w < lines; w++)
        if (stamps[w] < stamps[way]) way = w;
    }
    slots[way] = bn;
    stamps[way] = clock;
    return false;
  });
}
export function simulateCache(
  addresses: readonly number[],
  config: CacheConfig,
): CacheAccess[] {
  const { lines, block, assoc = 1, policy = "lru" } = config;
  const sets = validate(config);
  if (addresses.length > 512)
    throw RangeError("Invalid cache configuration or sequence");
  for (const address of addresses)
    if (!Number.isInteger(address) || address < 0 || address >= 64)
      throw RangeError("Invalid data address");
  const active: "lru" | "fifo" = policy === "fifo" ? "fifo" : "lru";
  const primary = runTrace(addresses, block, sets, assoc, active);
  const ref = referenceHits(addresses, lines, block);
  const alternate =
    assoc > 1
      ? runTrace(
          addresses,
          block,
          sets,
          assoc,
          active === "fifo" ? "lru" : "fifo",
        )
      : null;
  const seen = new Set<number>();
  return primary.map((row, i) => {
    const firstSight = !seen.has(row.blockNumber);
    seen.add(row.blockNumber);
    const { stamps: _stamps, ...rest } = row;
    return {
      ...rest,
      missClass: row.hit
        ? null
        : firstSight
          ? "compulsory"
          : ref[i]
            ? "conflict"
            : "capacity",
      policyInduced: !row.hit && alternate !== null && alternate[i].hit,
    };
  });
}
