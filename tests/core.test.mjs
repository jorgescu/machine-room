import { test } from "node:test";
import a from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assemble } from "../packages/machine-core/assembler.ts";
import { encode, decode, hex } from "../packages/machine-core/isa.ts";
import {
  arithmetic,
  execute,
  initial,
  step,
} from "../packages/machine-core/step.ts";
import { simulateCache } from "../packages/machine-core/cache.ts";
import {
  threadStart,
  advance,
  threadDone,
  isDeadlocked,
  enumerateRace,
} from "../packages/machine-core/concurrency.ts";
const golden = JSON.parse(readFileSync("fixtures/golden.json"));
for (const [id, g] of Object.entries(golden))
  test("hand-calculated binary and architectural end state: " + id, () => {
    const p = assemble(readFileSync("fixtures/" + id + ".asm", "utf8"));
    a.deepEqual(
      p.words.map((w) => hex(w, 4)),
      g.words,
    );
    const trace = execute(p.words),
      s = trace.at(-1).state;
    a.equal(s.status, "halted");
    a.equal(s.pc, g.pc);
    a.equal(s.retired, g.retired);
    a.deepEqual(s.registers, g.registers);
    a.deepEqual(
      s.ram,
      Array.from({ length: 64 }, (_, i) => g.memory[i] ?? 0),
    );
    a.deepEqual(
      ["Z", "N", "C", "V"].map((k) => +s.flags[k]),
      g.flags,
    );
    a.deepEqual(execute(p.words), trace);
    for (let i = 0; i < trace.length - 1; i++)
      a.deepEqual(step(p.words, trace[i].state), trace[i + 1]);
  });
test("all 65,536 words classified by independent reserved-bit predicates", () => {
  let valid = 0;
  for (let w = 0; w < 65536; w++) {
    const op = Math.floor(w / 4096),
      lo = w % 4096;
    const should =
      op === 1
        ? (w & 0x300) === 0
        : [2, 3].includes(op)
          ? (w & 0x100) === 0 && (!(w & 512) || (w & 252) === 0)
          : [4, 5, 6].includes(op)
            ? !(w & 255)
            : [7, 8].includes(op)
              ? lo < 256
              : op === 15 && lo === 0;
    if (should) {
      a.equal(encode(decode(w)), w);
      valid++;
    } else
      a.throws(
        () => decode(w),
        (e) => ["OPCODE", "ENCODING"].includes(e.code),
      );
  }
  a.equal(valid, 3665);
});
test("all byte pairs and three ALU operations against bitwise flag identities", () => {
  for (const op of ["ADD", "SUB", "CMP"])
    for (let x = 0; x < 256; x++)
      for (let y = 0; y < 256; y++) {
        const add = op === "ADD";
        const v = (x + (add ? y : ~y + 1)) & 255,
          overflow = add ? ~(x ^ y) & (x ^ v) & 128 : (x ^ y) & (x ^ v) & 128;
        const out = arithmetic(op, x, y);
        a.deepEqual(out, {
          value: v,
          flags: {
            Z: !v,
            N: !!(v & 128),
            C: add ? y > 255 - x : x >= y,
            V: !!overflow,
          },
        });
      }
});
test("assembler grammar, addressing limits, signed literals and labels", () => {
  a.deepEqual(
    assemble("; comment\n target: mov r1,-0x80\nJMP target").words,
    [0x1480, 0x70fe],
  );
  for (const s of [
    "",
    "MOV R4, 1",
    "MOV R0,256",
    "foo: HALT\nfoo: HALT",
    "JMP here",
    "HALT\nJZ end\nend:",
    "HALT junk",
    "LOAD R0,[0x100]",
    "STORE [R4],R0",
    "SUB R1,,R2",
    "HALT\n".repeat(129),
    ";" + "λ".repeat(2200),
  ])
    a.throws(() => assemble(s));
  a.equal(
    assemble("top: HALT\n" + "HALT\n".repeat(126) + "JMP top").words[127],
    0x7080,
  );
});
test("faults preserve architecture and distinguish fetch, address, branch, opcode, encoding and fuel", () => {
  for (const [code, words, fuel] of [
    ["ADDRESS", [0x2040]],
    ["ADDRESS", [0x103f, 0x1401, 0x4100, 0x3200]],
    ["BRANCH", [0x707f]],
    ["OPCODE", [0x9000]],
    ["ENCODING", [0xf001]],
    ["FETCH", [0x1000]],
    ["FUEL", [0x70ff], 3],
  ]) {
    const frames = execute(words, fuel),
      s = frames.at(-1).state,
      last = frames.at(-2).state;
    a.equal(s.fault, code);
    a.deepEqual(s, { ...last, status: "fault", fault: code });
  }
  a.equal(execute([0x807f, 0xf000]).at(-1).state.status, "halted");
  a.equal(execute([0x70ff]).length, 514);
  a.equal(execute([0xf000], 1).at(-1).state.status, "halted");
  a.throws(() => step([], initial(), 513));
  a.throws(() => step([], execute([0xf000]).at(-1).state));
  a.throws(() => execute(Array(129).fill(0xf000)));
});
test("cache hand sequence, replacement, parameter and input boundaries", () => {
  const addrs = [0, 1, 2, 3, 0, 1, 2, 3],
    hits = (block, seq = addrs) =>
      simulateCache(seq, { block, lines: 4 }).map((r) => (r.hit ? 1 : 0));
  a.deepEqual(hits(1), [0, 0, 0, 0, 1, 1, 1, 1]);
  a.deepEqual(hits(4), [0, 1, 1, 1, 1, 1, 1, 1]);
  a.deepEqual(hits(1, [0, 16, 0, 16]), [0, 0, 0, 0]);
  const rows = simulateCache([0, 16], { block: 1, lines: 4 });
  a.equal(rows[1].evicted, 0);
  a.deepEqual(rows[0].tags, [0, null, null, null]);
  for (const c of [
    { block: 0, lines: 4 },
    { block: 4, lines: 3 },
  ])
    a.throws(() => simulateCache([0], c));
  for (const seq of [[-1], [64], [1.5], Array(513).fill(0)])
    a.throws(() => simulateCache(seq, { block: 1, lines: 4 }));
});
test("cache actions taken from executed LOAD and STORE events", () => {
  const traces = execute(
    assemble(readFileSync("fixtures/locality.asm", "utf8")).words,
  );
  const actions = traces.flatMap((f) =>
    f.event?.memory ? [f.event.memory] : [],
  );
  a.equal(actions[0].kind, "write");
  a.equal(actions[0].after, 9);
  a.equal(actions[4].before, 9);
  a.equal(
    simulateCache(
      actions.map((x) => x.address),
      { block: 4, lines: 4 },
    ).filter((r) => r.hit).length,
    7,
  );
});
test("race and mutex enumerate every runnable scheduler choice", () => {
  a.deepEqual(enumerateRace(), { 1: 18, 2: 2 });
  for (const mode of ["mutex", "deadlock"]) {
    let completed = 0,
      cycles = 0;
    function walk(s) {
      if (threadDone(s, mode)) {
        completed++;
        if (mode === "mutex") a.equal(s.shared, 2);
        return;
      }
      if (isDeadlocked(s)) {
        cycles++;
        a.equal(mode, "deadlock");
        a.equal(s.locks.X !== s.locks.Y, true);
        return;
      }
      const next = ["A", "B"]
        .map((t) => advance(s, mode, t))
        .filter((n) => n !== s);
      a.ok(next.length > 0);
      next.forEach(walk);
    }
    walk(threadStart());
    a.ok(completed > 0);
    a.equal(cycles > 0, mode === "deadlock");
  }
});
test("a rewind point is reusable after a split schedule", () => {
  let s = threadStart();
  s = advance(s, "race", "A");
  const prefix = JSON.stringify(s);
  const finish = (seq) => [...seq].reduce((x, t) => advance(x, "race", t), s);
  a.equal(finish("AABBB").shared, 2);
  a.equal(finish("BABAB").shared, 1);
  a.equal(JSON.stringify(s), prefix);
});
