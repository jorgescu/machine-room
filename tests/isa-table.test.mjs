import { test } from "node:test";
import a from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ISA_TABLE } from "../packages/machine-core/isa-table.ts";
import { opcodes, encode, decode } from "../packages/machine-core/isa.ts";
import { initial, step, execute } from "../packages/machine-core/step.ts";
import { renderIsaDoc } from "../scripts/gen-isa-doc.mjs";

const byOpcode = new Map(ISA_TABLE.map((e) => [e.opcode, e]));

test("table opcodes agree with isa.ts and the encoding census", () => {
  // Opcode values must match the implementation constants.
  for (const e of ISA_TABLE) a.equal(e.opcode, opcodes[e.mnemonic]);
  a.equal(ISA_TABLE.length, 9);
  // Enumerate the whole word space: canonical words per opcode must match
  // the table, and every canonical word must satisfy the table's zero bits.
  const counts = Object.fromEntries(ISA_TABLE.map((e) => [e.opcode, 0]));
  let valid = 0;
  for (let w = 0; w < 65536; w++) {
    let ok = true;
    try {
      decode(w);
    } catch {
      ok = false;
    }
    if (!ok) continue;
    valid += 1;
    const entry = byOpcode.get(w >>> 12);
    a.ok(entry, "word " + w + " has a table entry");
    for (const bit of entry.zeroBits)
      a.equal(w & (1 << bit), 0, "zero bit " + bit + " set in word " + w);
    if (entry.conditional)
      // LOAD/STORE: mode 1 requires bits 7-2 zero.
      if (w & 512) a.equal(w & 252, 0);
    counts[w >>> 12] += 1;
  }
  a.equal(valid, 3665);
  for (const e of ISA_TABLE)
    a.equal(counts[e.opcode], e.validEncodings, e.mnemonic + " census");
  a.equal(
    ISA_TABLE.reduce((s, e) => s + e.validEncodings, 0),
    valid,
  );
});

test("words violating table constraints are rejected by the decoder", () => {
  for (const e of ISA_TABLE)
    for (const bit of e.zeroBits) {
      const w = (e.opcode << 12) | (1 << bit);
      a.throws(
        () => decode(w),
        (err) => ["OPCODE", "ENCODING"].includes(err.code),
        e.mnemonic + " with reserved bit " + bit,
      );
    }
  // Indirect addressing with garbage in bits 7-2 is non-canonical.
  for (const op of [2, 3])
    for (const bit of [2, 3, 4, 5, 6, 7]) {
      const w = (op << 12) | 512 | (1 << bit);
      a.throws(() => decode(w), (err) => err.code === "ENCODING");
    }
});
function withState(mutate) {
  const s = initial();
  s.flags = { Z: true, N: true, C: true, V: true };
  mutate?.(s);
  return s;
}

test("MOV behaviour matches the table: register write, flags preserved, PC+1", () => {
  const s = withState((st) => (st.registers[0] = 9));
  const f = step([encode({ op: "MOV", reg: 0, value: 200 })], s);
  a.equal(f.state.registers[0], 200);
  a.deepEqual(f.state.flags, { Z: true, N: true, C: true, V: true });
  a.equal(f.state.pc, 1);
  a.equal(f.event.memory, null);
  a.equal(f.state.status, "ready");
});

test("LOAD behaviour matches the table: RAM read, flags preserved", () => {
  const s = withState((st) => (st.ram[5] = 42));
  const direct = step([encode({ op: "LOAD", reg: 1, address: 5, indirect: false })], s);
  a.equal(direct.state.registers[1], 42);
  a.deepEqual(direct.event.memory, {
    kind: "read",
    address: 5,
    before: 42,
    after: 42,
  });
  a.deepEqual(direct.state.flags, { Z: true, N: true, C: true, V: true });
  const indirect = step(
    [encode({ op: "LOAD", reg: 1, address: 2, indirect: true })],
    withState((st) => {
      st.ram[5] = 42;
      st.registers[2] = 5;
    }),
  );
  a.equal(indirect.state.registers[1], 42);
  a.equal(indirect.event.memory.address, 5);
  // Table validity: effective addresses outside 0-63 fault with ADDRESS.
  const bad = step(
    [encode({ op: "LOAD", reg: 0, address: 64, indirect: false })],
    initial(),
  );
  a.equal(bad.state.status, "fault");
  a.equal(bad.state.fault, "ADDRESS");
});

test("STORE behaviour matches the table: RAM write, registers preserved", () => {
  const f = step(
    [encode({ op: "STORE", reg: 0, address: 5, indirect: false })],
    withState((st) => (st.registers[0] = 7)),
  );
  a.equal(f.state.ram[5], 7);
  a.deepEqual(f.event.memory, {
    kind: "write",
    address: 5,
    before: 0,
    after: 7,
  });
  a.equal(f.state.registers[0], 7);
  a.deepEqual(f.state.flags, { Z: true, N: true, C: true, V: true });
});

test("ADD and SUB update flags exactly as the table documents", () => {
  const add = step(
    [encode({ op: "ADD", reg: 0, source: 1 })],
    withState((st) => (st.registers = [100, 100, 0, 0])),
  );
  a.equal(add.state.registers[0], 200);
  a.deepEqual(add.state.flags, { Z: false, N: true, C: false, V: true });
  const sub = step(
    [encode({ op: "SUB", reg: 0, source: 1 })],
    withState((st) => (st.registers = [0, 1, 0, 0])),
  );
  a.equal(sub.state.registers[0], 255);
  a.deepEqual(sub.state.flags, { Z: false, N: true, C: false, V: false });
});

test("CMP preserves both registers and updates flags", () => {
  const f = step(
    [encode({ op: "CMP", reg: 0, source: 1 })],
    withState((st) => (st.registers = [7, 7, 0, 0])),
  );
  a.deepEqual(f.state.registers, [7, 7, 0, 0]);
  a.deepEqual(f.state.flags, { Z: true, N: false, C: true, V: false });
});

test("branch PC transitions and flag preservation match the table", () => {
  const words = [
    encode({ op: "JMP", offset: 1 }),
    encode({ op: "MOV", reg: 0, value: 9 }),
    encode({ op: "HALT" }),
  ];
  const jmp = step(words, withState());
  a.equal(jmp.state.pc, 2);
  a.deepEqual(jmp.state.flags, { Z: true, N: true, C: true, V: true });
  const taken = step(
    [encode({ op: "JZ", offset: 1 }), ...words.slice(1)],
    withState(),
  );
  a.equal(taken.state.pc, 2);
  const notTaken = step(
    [encode({ op: "JZ", offset: 1 }), ...words.slice(1)],
    withState((st) => (st.flags = { Z: false, N: false, C: false, V: false })),
  );
  a.equal(notTaken.state.pc, 1);
  // Out-of-range target faults with BRANCH and preserves architecture.
  const before = initial();
  const bad = step([encode({ op: "JMP", offset: 127 })], before);
  a.equal(bad.state.status, "fault");
  a.equal(bad.state.fault, "BRANCH");
  a.deepEqual(bad.state, { ...before, status: "fault", fault: "BRANCH" });
});

test("HALT stops with PC pointing at the instruction and preserves state", () => {
  const s = withState((st) => {
    st.registers = [1, 2, 3, 4];
    st.ram[3] = 9;
    st.pc = 0;
  });
  const f = step([encode({ op: "HALT" })], s);
  a.equal(f.state.status, "halted");
  a.equal(f.state.pc, 0);
  a.equal(f.state.retired, 1);
  a.deepEqual(f.state.registers, [1, 2, 3, 4]);
  a.deepEqual(f.state.flags, { Z: true, N: true, C: true, V: true });
  a.equal(execute([encode({ op: "HALT" })]).at(-1).state.status, "halted");
});

test("the generated documentation is committed and matches the table", () => {
  const committed = readFileSync("docs/isa-spec.md", "utf8");
  a.equal(committed, renderIsaDoc());
  a.ok(committed.includes("Generated from packages/machine-core/isa-table.ts"));
  for (const e of ISA_TABLE) a.ok(committed.includes("## " + e.mnemonic));
});