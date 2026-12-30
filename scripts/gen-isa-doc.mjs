// Regenerates docs/isa-spec.md from the executable specification table.
// Run: npm run gen:isa  (or: node scripts/gen-isa-doc.mjs)
import { writeFileSync } from "node:fs";
import { ISA_TABLE } from "../packages/machine-core/isa-table.ts";

export function renderIsaDoc() {
  const total = ISA_TABLE.reduce((sum, e) => sum + e.validEncodings, 0);
  const rows = ISA_TABLE.map(
    (e) =>
      `| ${e.assembly} | ${e.opcode === 15 ? "F" : e.opcode} | ` +
      e.fields
        .map((f) =>
          f.name === "reserved"
            ? "0".repeat(f.from - f.to + 1)
            : f.name,
        )
        .join(" ") +
      ` | ${e.registerEffects === "None." ? e.memoryEffects : e.registerEffects} |`,
  ).join("\n");
  const sections = ISA_TABLE.map((e) => {
    const layout = e.fields
      .map(
        (f) =>
          `${f.from === f.to ? f.from : f.from + "–" + f.to} ${f.name} — ${f.meaning}`,
      )
      .join("; ");
    const zero = e.zeroBits.length
      ? `Bits ${e.zeroBits.join(", ")} must be zero.`
      : "No bits are reserved zero.";
    return `## ${e.mnemonic} — ${e.assembly}

- Opcode: ${e.opcode} (bits 15–12).
- Bit layout (11–0): ${layout}.
- Canonical encodings: ${zero}${e.conditional ? " " + e.conditional : ""} Total: ${e.validEncodings}.
- Register effects: ${e.registerEffects}
- Memory effects: ${e.memoryEffects}
- Flags: ${e.flagsChanged ? "updated. " + e.flagDetail : "preserved."}
- Program counter: ${e.pcTransition}
- Validity: ${e.validity.join(" ")}
`;
  }).join("\n");
  return `# Reed-8 instruction set, version 1

<!-- Generated from packages/machine-core/isa-table.ts by scripts/gen-isa-doc.mjs. Do not edit by hand. -->

Reed-8 is an original teaching ISA with four 8-bit registers, separate read-only instruction memory (up to 128 words), a word-indexed PC, and 64 byte-addressable, zero-initialized data bytes. A step executes one instruction atomically. Each instruction is one 16-bit word serialized most significant byte first. Four-bit opcode fields occupy bits 15–12. Any unused bit must be zero. Exactly ${total} of the 65,536 possible words are canonical encodings.

| Assembly | Opcode | Remaining bits 11–0 | Effect |
| --- | --- | --- | --- |
${rows}

Address mode m=0 uses the immediate byte. With m=1, bits 7–2 must be zero and bits 1–0 select a register containing the address. Both modes check the effective address against 0–63 before accessing RAM. Code cannot be read or changed through data addresses. Register IDs R0 through R3 encode as 0 through 3. Immediates accept decimal or hexadecimal values in −128 through 255. Signed displacements accept −128 through 127. Labels name instruction addresses. Assembly rejects resolved branch targets outside the program, including a label at the end. Raw words can encode such a target and fault when the branch is taken.

Execution starts at PC 0 with cleared flags. A successful non-branch advances PC one word. HALT counts as an executed instruction. A fault preserves PC, registers, flags and RAM and marks the run faulted. Falling off the program faults on the next fetch. The fuel ceiling of 512 instructions stops before the next fetch. Invalid opcodes, noncanonical words, bad addresses, branch targets and fuel exhaustion are distinct diagnostics. Rewind restores versioned snapshots, including the original ready state.

${sections}`;
}

if (process.argv[1] && process.argv[1].endsWith("gen-isa-doc.mjs")) {
  const doc = renderIsaDoc();
  writeFileSync(new URL("../docs/isa-spec.md", import.meta.url), doc);
  console.log("Wrote docs/isa-spec.md (" + Buffer.byteLength(doc) + " bytes)");
}