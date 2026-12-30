// Reproducible architectural experiments for the Machine Room cache model.
// Run: node scripts/experiments.mjs
// Write one JSON file per experiment under the ignored proof directory.
// Every measurement comes from packages/machine-core/cache.ts — an
// educational simulator. Nothing here measures a physical processor.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { assemble } from "../packages/machine-core/assembler.ts";
import { execute } from "../packages/machine-core/step.ts";
import { simulateCache } from "../packages/machine-core/cache.ts";

const DISCLAIMER =
  "All results are produced by the Machine Room cache simulator, an " +
  "educational model of cache behaviour. They are not measurements of " +
  "physical hardware and imply no real-processor performance claims.";

function summarise(trace) {
  const classes = { compulsory: 0, conflict: 0, capacity: 0 };
  for (const r of trace) if (r.missClass) classes[r.missClass] += 1;
  const hits = trace.filter((r) => r.hit).length;
  return {
    accesses: trace.length,
    hits,
    misses: trace.length - hits,
    hitRate: +((100 * hits) / Math.max(1, trace.length)).toFixed(1),
    missClasses: classes,
    policyInducedMisses: trace.filter((r) => r.policyInduced).length,
    evictions: trace.filter((r) => r.evicted !== null).length,
  };
}

const localityWords = assemble(
  readFileSync("fixtures/locality.asm", "utf8"),
).words;
const cpuTrace = execute(localityWords).flatMap((f) =>
  f.event?.memory ? [f.event.memory.address] : [],
);

export const experiments = [
  {
    id: "spatial-locality",
    title: "Spatial locality: adjacent bytes share a block",
    config: { lines: 4, block: 4 },
    trace: [0, 1, 2, 3, 0, 1, 2, 3],
    expected: {
      hitSequence: [0, 1, 1, 1, 1, 1, 1, 1],
      summary: {
        hits: 7,
        misses: 1,
        missClasses: { compulsory: 1, conflict: 0, capacity: 0 },
      },
    },
    note:
      "One 4-byte block holds all eight accesses; only the first access misses.",
  },
  {
    id: "temporal-locality",
    title: "Temporal locality: a repeated byte stays resident",
    config: { lines: 4, block: 1 },
    trace: [5, 5, 5, 5, 5],
    expected: {
      hitSequence: [0, 1, 1, 1, 1],
      summary: {
        hits: 4,
        misses: 1,
        missClasses: { compulsory: 1, conflict: 0, capacity: 0 },
      },
    },
    note: "Any policy keeps the resident block; the repeat accesses all hit.",
  },
  {
    id: "conflict-misses",
    title: "Conflict misses: set mapping forces eviction",
    config: { lines: 4, block: 1 },
    trace: [0, 16, 0, 16, 1, 17, 1, 17],
    expected: {
      hitSequence: [0, 0, 0, 0, 0, 0, 0, 0],
      summary: {
        hits: 0,
        misses: 8,
        missClasses: { compulsory: 4, conflict: 4, capacity: 0 },
      },
    },
    note:
      "Blocks 0/16 collide in set 0 and 1/17 in set 1; the fully-associative " +
      "reference holds all four blocks, so every repeat miss is a conflict miss.",
  },
  {
    id: "thrashing",
    title: "Cache thrashing: working set exceeds capacity",
    config: { lines: 4, block: 1 },
    trace: [0, 1, 2, 3, 4, 0, 1, 2, 3, 4],
    expected: {
      hitSequence: [0, 0, 0, 0, 0, 0, 1, 1, 1, 0],
      summary: {
        hits: 3,
        misses: 7,
        missClasses: { compulsory: 5, conflict: 0, capacity: 2 },
      },
    },
    note:
      "Five distinct blocks cycle through a 4-line cache. Set 0 thrashes " +
      "between blocks 0 and 4 (capacity misses); sets 1-3 keep blocks 1-3.",
  },
  {
    id: "lru-vs-fifo",
    title: "LRU versus FIFO divergence on a cyclic pattern",
    config: { lines: 2, block: 1, assoc: 2 },
    trace: [0, 1, 0, 2, 0],
    policies: {
      lru: { hitSequence: [0, 0, 1, 0, 1] },
      fifo: { hitSequence: [0, 0, 1, 0, 0] },
    },
    expected: {
      lru: { hits: 2, policyInducedMisses: 0 },
      fifo: { hits: 1, policyInducedMisses: 1 },
    },
    note:
      "Hand-derived: the hit on block 0 makes block 1 the LRU victim, but " +
      "FIFO still regards block 0 as oldest, so FIFO evicts it and misses " +
      "the final access. The divergence is visible in the replacement order.",
  },
  {
    id: "associativity-effect",
    title: "Associativity converts conflict misses into hits",
    config: { lines: 4, block: 1 },
    traces: { assoc1: [0, 4, 0, 4], assoc2: [0, 4, 0, 4], assoc4: [0, 4, 0, 4] },
    expected: { assoc1: { hits: 0 }, assoc2: { hits: 2 }, assoc4: { hits: 2 } },
    note:
      "Blocks 0 and 4 map to the same set at every associativity; two ways " +
      "are enough to keep both resident, turning the repeat accesses into hits.",
  },
  {
    id: "cpu-program-locality",
    title: "An executed Reed-8 program: locality.asm data accesses",
    config: { lines: 4, block: 4 },
    trace: cpuTrace,
    expected: { summary: { hits: 7, misses: 1 } },
    note:
      "The address sequence is extracted from a real execution trace (every " +
      "LOAD/STORE memory event), not hand-written.",
  },
];
const results = [];
let failures = 0;
for (const exp of experiments) {
  const measured = {};
  const checks = [];
  const run = (label, cfg, trace) => {
    const t = simulateCache(trace, cfg);
    measured[label] = {
      trace: t.map((r) => ({
        address: r.address,
        set: r.set,
        way: r.way,
        tag: r.tag,
        hit: r.hit,
        missClass: r.missClass,
        evicted: r.evicted,
        evictedBlock: r.evictedBlock,
        setOrder: [...r.setOrder],
      })),
      summary: summarise(t),
    };
    return t;
  };
  if (exp.id === "lru-vs-fifo") {
    const lru = run("lru", { ...exp.config, policy: "lru" }, exp.trace);
    const fifo = run("fifo", { ...exp.config, policy: "fifo" }, exp.trace);
    for (const [policy, t] of [
      ["lru", lru],
      ["fifo", fifo],
    ]) {
      const e = exp.policies[policy];
      if (e.hitSequence)
        checks.push([
          policy + " hit sequence",
          JSON.stringify(t.map((r) => (r.hit ? 1 : 0))),
          JSON.stringify(e.hitSequence),
        ]);
      const s = summarise(t);
      for (const [k, v] of Object.entries(exp.expected[policy]))
        checks.push([policy + " " + k, String(s[k]), String(v)]);
    }
  } else if (exp.traces) {
    for (const [label, trace] of Object.entries(exp.traces)) {
      const assoc = label === "assoc1" ? 1 : label === "assoc2" ? 2 : 4;
      const t = run(label, { ...exp.config, assoc }, trace);
      checks.push([
        label + " hits",
        String(summarise(t).hits),
        String(exp.expected[label].hits),
      ]);
    }
  } else {
    const t = run("primary", exp.config, exp.trace);
    if (exp.expected.hitSequence)
      checks.push([
        "hit sequence",
        JSON.stringify(t.map((r) => (r.hit ? 1 : 0))),
        JSON.stringify(exp.expected.hitSequence),
      ]);
    const s = summarise(t);
    for (const [k, v] of Object.entries(exp.expected.summary ?? {})) {
      if (k === "missClasses")
        for (const [c, n] of Object.entries(v))
          checks.push(["summary.missClasses." + c, String(s.missClasses[c]), String(n)]);
      else checks.push(["summary." + k, String(s[k]), String(v)]);
    }
  }
  const passed = checks.every(([, a, e]) => a === e);
  if (!passed) failures += 1;
  results.push({
    id: exp.id,
    title: exp.title,
    config: exp.config,
    trace: exp.trace ?? exp.traces,
    policies: exp.policies ?? null,
    note: exp.note,
    expected: exp.expected,
    measured,
    checks: checks.map(([name, actual, expected]) => ({
      name,
      actual,
      expected,
      ok: actual === expected,
    })),
    passed,
    provenance: DISCLAIMER,
  });
  console.log(
    (passed ? "PASS " : "FAIL ") +
      exp.id +
      " — " +
      checks.filter(([, a, e]) => a === e).length +
      "/" +
      checks.length +
      " checks",
  );
}

mkdirSync("proof/experiments", { recursive: true });
for (const result of results) {
  writeFileSync(
    "proof/experiments/" + result.id + ".json",
    JSON.stringify(result, null, 2) + "\n",
  );
}
process.exitCode = failures ? 1 : 0;
