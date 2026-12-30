import { test } from "node:test";
import a from "node:assert/strict";
import { simulateCache } from "../packages/machine-core/cache.ts";

const hits = (trace) => trace.map((r) => (r.hit ? 1 : 0));

test("hand-derived LRU vs FIFO divergence on a 2-way cyclic pattern", () => {
  // Trace 0,1,0,2,0 with 2 ways in one set (lines=2, block=1, assoc=2).
  // Hand derivation (set always 0; tag = block number):
  //   LRU : miss(0)->W0, miss(1)->W1, HIT(0) makes W1 least-recent,
  //         miss(2) evicts tag1 (W1), HIT(0) again  => hits 0,0,1,0,1
  //   FIFO: the hit on 0 does not refresh its queue position, so miss(2)
  //         evicts tag0 (W0) and the final 0 misses again => 0,0,1,0,0
  const trace = [0, 1, 0, 2, 0];
  const lru = simulateCache(trace, { lines: 2, block: 1, assoc: 2 });
  const fifo = simulateCache(trace, {
    lines: 2,
    block: 1,
    assoc: 2,
    policy: "fifo",
  });
  a.deepEqual(hits(lru), [0, 0, 1, 0, 1]);
  a.deepEqual(hits(fifo), [0, 0, 1, 0, 0]);
  // Eviction traces differ exactly where derived above.
  a.equal(lru[3].evicted, 1);
  a.equal(lru[3].evictedWay, 1);
  a.equal(lru[3].evictedBlock, 1);
  a.equal(fifo[3].evicted, 0);
  a.equal(fifo[3].evictedWay, 0);
  a.equal(fifo[3].evictedBlock, 0);
  a.equal(fifo[4].evicted, 1);
  a.equal(fifo[4].evictedWay, 1);
  // The FIFO run's final miss is exactly the policy-induced one: LRU would
  // have hit. The LRU run has no policy-induced miss.
  a.deepEqual(
    fifo.map((r) => r.policyInduced),
    [false, false, false, false, true],
  );
  a.ok(lru.every((r) => !r.policyInduced));
  // Miss classes under the documented reference-cache convention (fully
  // associative LRU of the same 2-line capacity):
  //   compulsory: first sight of blocks 0, 1 and 2; the final 0 misses only
  //   in the FIFO run, and the reference cache would have hit it (conflict).
  a.deepEqual(
    lru.map((r) => r.missClass),
    ["compulsory", "compulsory", null, "compulsory", null],
  );
  a.deepEqual(
    fifo.map((r) => r.missClass),
    ["compulsory", "compulsory", null, "compulsory", "conflict"],
  );
});

test("miss classification separates compulsory, conflict and capacity", () => {
  // lines=4, block=1, direct-mapped. Blocks 0/16 collide in set 0 and
  // 1/17 collide in set 1, so every access misses, but the 4-line
  // fully-associative reference holds all four blocks.
  const conflict = simulateCache([0, 16, 0, 16, 1, 17, 1, 17], {
    lines: 4,
    block: 1,
  });
  a.deepEqual(
    conflict.map((r) => r.missClass),
    [
      "compulsory",
      "compulsory",
      "conflict",
      "conflict",
      "compulsory",
      "compulsory",
      "conflict",
      "conflict",
    ],
  );
  a.ok(conflict.every((r) => !r.hit));
  a.ok(conflict.every((r) => !r.policyInduced));
  // Five distinct blocks cycle through a 4-line cache. Direct-mapped, sets
  // 1-3 keep blocks 1-3 (hits at accesses 7-9) while set 0 thrashes between
  // blocks 0 and 4: the thrashing misses are capacity in both policies and
  // block 4's first visit is compulsory.
  const thrash = [0, 1, 2, 3, 4, 0, 1, 2, 3, 4];
  for (const policy of ["lru", "fifo"])
    a.deepEqual(
      simulateCache(thrash, { lines: 4, block: 1, policy }).map(
        (r) => r.missClass,
      ),
      [
        "compulsory",
        "compulsory",
        "compulsory",
        "compulsory",
        "compulsory",
        "capacity",
        null,
        null,
        null,
        "capacity",
      ],
      policy + " thrash classes",
    );
});
test("associativity converts conflict misses into hits on a fixed trace", () => {
  // Blocks 0 and 4 map to the same set in every geometry (4 % 4 = 4 % 2 = 0)
  // but a 2-way set holds both tags, turning the second half into hits.
  const trace = [0, 4, 0, 4];
  a.deepEqual(hits(simulateCache(trace, { lines: 4, block: 1, assoc: 1 })), [
    0, 0, 0, 0,
  ]);
  a.deepEqual(hits(simulateCache(trace, { lines: 4, block: 1, assoc: 2 })), [
    0, 0, 1, 1,
  ]);
  a.deepEqual(hits(simulateCache(trace, { lines: 4, block: 1, assoc: 4 })), [
    0, 0, 1, 1,
  ]);
  a.deepEqual(
    simulateCache(trace, { lines: 4, block: 1, assoc: 2 }).map(
      (r) => r.missClass,
    ),
    ["compulsory", "compulsory", null, null],
  );
  // The legacy direct-mapped eviction is preserved: tag 1 replaces tag 0.
  const direct = simulateCache(trace, { lines: 4, block: 1 });
  a.equal(direct[1].evicted, 0);
  a.equal(direct[1].evictedBlock, 0);
});

test("4-way FIFO and LRU evict different victims after an intervening hit", () => {
  // Fill ways 0..3 with blocks 0..3, hit block 0, then load block 4.
  // LRU evicts the way holding block 1 (block 0 was touched); FIFO evicts
  // the way holding block 0 (loaded first, never refreshed).
  const trace = [0, 1, 2, 3, 0, 4];
  const lru = simulateCache(trace, { lines: 4, block: 1, assoc: 4 });
  const fifo = simulateCache(trace, {
    lines: 4,
    block: 1,
    assoc: 4,
    policy: "fifo",
  });
  a.equal(lru[4].hit, true);
  a.equal(fifo[4].hit, true);
  a.deepEqual(lru[4].setOrder, [1, 2, 3, 0]);
  a.deepEqual(fifo[4].setOrder, [0, 1, 2, 3]);
  a.equal(lru[5].evicted, 1);
  a.equal(lru[5].evictedWay, 1);
  a.equal(fifo[5].evicted, 0);
  a.equal(fifo[5].evictedWay, 0);
  // Block 4 is a first sight in both runs, so both misses are compulsory
  // even though the victims differ.
  a.equal(lru[5].missClass, "compulsory");
  a.equal(fifo[5].missClass, "compulsory");
});

test("empty traces, repeats and boundary addresses behave deterministically", () => {
  a.deepEqual(simulateCache([], { lines: 4, block: 1 }), []);
  a.deepEqual(
    hits(simulateCache([5, 5, 5], { lines: 1, block: 1 })),
    [0, 1, 1],
  );
  // Address 63 is the last valid byte; with 8-byte blocks it is block 7.
  // Two single-way lines hold blocks 7 and 0 in different sets.
  a.deepEqual(
    hits(simulateCache([63, 0, 63, 0], { lines: 2, block: 8 })),
    [0, 0, 1, 1],
  );
  // One line cannot hold both blocks: they evict each other.
  a.deepEqual(
    hits(simulateCache([63, 0, 63, 0], { lines: 1, block: 8 })),
    [0, 0, 0, 0],
  );
  a.deepEqual(
    hits(simulateCache([0, 7, 8], { lines: 8, block: 8 })),
    [0, 1, 0],
  );
  // Within-block offsets never change the block: 0..7 all map to block 0.
  a.deepEqual(hits(simulateCache([0, 3, 7, 4], { lines: 2, block: 8 })), [
    0, 1, 1, 1,
  ]);
});

test("invalid configurations and sequences are rejected", () => {
  const base = { lines: 4, block: 1 };
  for (const bad of [
    { ...base, assoc: 3 },
    { ...base, assoc: 8 },
    { ...base, assoc: 0 },
    { lines: 4, block: 1, assoc: 8 },
    { lines: 2, block: 1, assoc: 4 },
    { lines: 1, block: 1, assoc: 2 },
    { ...base, policy: "direct", assoc: 2 },
    { ...base, policy: "round-robin" },
    { ...base, policy: "lfu" },
    { block: 0, lines: 4 },
    { block: 4, lines: 3 },
    { lines: 5, block: 1 },
  ])
    a.throws(() => simulateCache([0], bad), RangeError);
  for (const seq of [[-1], [64], [1.5], Array(513).fill(0)])
    a.throws(() => simulateCache(seq, base), RangeError);
  // The explicit direct policy is accepted only for direct-mapped caches and
  // behaves identically to the legacy default.
  const trace = [0, 16, 0, 16];
  a.deepEqual(
    hits(simulateCache(trace, { ...base, policy: "direct" })),
    hits(simulateCache(trace, base)),
  );
});

test("every valid geometry runs and the simulation is deterministic", () => {
  const trace = [0, 1, 4, 5, 0, 8, 9, 1, 4, 5];
  let geometries = 0;
  for (const lines of [1, 2, 4, 8])
    for (const assoc of [1, 2, 4])
      if (lines % assoc === 0)
        for (const policy of ["lru", "fifo"]) {
          const config = { lines, block: 2, assoc, policy };
          a.deepEqual(simulateCache(trace, config), simulateCache(trace, config));
          a.equal(simulateCache(trace, config).length, trace.length);
          geometries += 1;
        }
  a.equal(geometries, 18);
  // Direct-mapped defaults are byte-for-byte the legacy behaviour.
  a.deepEqual(
    simulateCache(trace, { lines: 4, block: 2 }),
    simulateCache(trace, { lines: 4, block: 2, assoc: 1, policy: "lru" }),
  );
});