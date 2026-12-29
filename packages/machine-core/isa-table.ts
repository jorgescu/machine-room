/**
 * Reed-8 executable ISA specification, version 1.
 *
 * This table is the single source of truth for the nine instruction
 * semantics. `docs/isa-spec.md` is generated from it by
 * `scripts/gen-isa-doc.mjs`, and `tests/isa-table.test.mjs` verifies that
 * the table agrees with the behaviour implemented in `isa.ts` and `step.ts`.
 * Any semantic drift between table and execution fails that test.
 *
 * Bit numbering is MSB-first across the 16-bit word: the opcode occupies
 * bits 15-12; `zeroBits` lists bits (0-11) that must be zero in every valid
 * encoding of the instruction.
 */
export interface IsaField {
  /** Field name used in the generated documentation. */
  name: string;
  /** Inclusive bit range inside the low 12 bits (11 = most significant). */
  from: number;
  to: number;
  /** Human-readable content description. */
  meaning: string;
}
export interface IsaEntry {
  mnemonic:
    | "MOV"
    | "LOAD"
    | "STORE"
    | "ADD"
    | "SUB"
    | "CMP"
    | "JMP"
    | "JZ"
    | "HALT";
  opcode: number;
  /** Assembly form as accepted by the assembler. */
  assembly: string;
  /** Layout of bits 11-0. */
  fields: IsaField[];
  /** Bits (0-11) that must be zero for a canonical encoding. */
  zeroBits: number[];
  /** Extra canonical-encoding constraint beyond zeroBits, if any. */
  conditional?: string;
  registerEffects: string;
  memoryEffects: string;
  flagsChanged: boolean;
  flagDetail: string;
  /** PC behaviour when the instruction executes. */
  pcTransition: string;
  /** Runtime validity constraints that produce distinct faults. */
  validity: string[];
  /** Number of canonical 16-bit encodings (cross-checked by enumeration). */
  validEncodings: number;
}
const FLAGS_DETAIL =
  "Z (wrapped result equals zero), N (bit 7 of the result), C (unsigned " +
  "carry on addition / no borrow on subtraction) and V (exact signed result " +
  "outside -128..127). Arithmetic wraps modulo 256.";
const R = (name: string, from: number, to: number): IsaField => ({
  name,
  from,
  to,
  meaning: "Register identifier " + name + " (0-3)",
});
export const ISA_TABLE: IsaEntry[] = [
  {
    mnemonic: "MOV",
    opcode: 1,
    assembly: "MOV Rd, n",
    fields: [
      R("Rd", 11, 10),
      { name: "reserved", from: 9, to: 8, meaning: "Must be zero" },
      { name: "imm", from: 7, to: 0, meaning: "Immediate byte (0-255)" },
    ],
    zeroBits: [9, 8],
    registerEffects: "Rd receives the immediate byte n.",
    memoryEffects: "None.",
    flagsChanged: false,
    flagDetail: "Flags are preserved.",
    pcTransition: "PC advances by one word.",
    validity: [
      "Bits 9-8 must be zero.",
      "Immediate accepts decimal or hexadecimal values in -128..255 at assembly time.",
    ],
    validEncodings: 1024,
  },
  {
    mnemonic: "LOAD",
    opcode: 2,
    assembly: "LOAD Rd, [address]",
    fields: [
      R("Rd", 11, 10),
      { name: "mode", from: 9, to: 9, meaning: "0 = direct, 1 = indirect" },
      { name: "reserved", from: 8, to: 8, meaning: "Must be zero" },
      {
        name: "operand",
        from: 7,
        to: 0,
        meaning:
          "mode 0: address byte (0-255); mode 1: bits 7-2 zero, bits 1-0 select the address register",
      },
    ],
    zeroBits: [8],
    conditional: "When mode is 1, bits 7-2 must be zero.",
    registerEffects: "Rd receives the byte read from RAM.",
    memoryEffects: "Reads one data byte from the effective address.",
    flagsChanged: false,
    flagDetail: "Flags are preserved.",
    pcTransition: "PC advances by one word.",
    validity: [
      "The effective address must be 0-63 or the step faults with ADDRESS.",
      "Instruction memory cannot be read through data addresses.",
    ],
    validEncodings: 1040,
  },
  {
    mnemonic: "STORE",
    opcode: 3,
    assembly: "STORE [address], Rs",
    fields: [
      R("Rs", 11, 10),
      { name: "mode", from: 9, to: 9, meaning: "0 = direct, 1 = indirect" },
      { name: "reserved", from: 8, to: 8, meaning: "Must be zero" },
      {
        name: "operand",
        from: 7,
        to: 0,
        meaning:
          "mode 0: address byte (0-255); mode 1: bits 7-2 zero, bits 1-0 select the address register",
      },
    ],
    zeroBits: [8],
    conditional: "When mode is 1, bits 7-2 must be zero.",
    registerEffects: "None.",
    memoryEffects: "Writes one data byte to the effective address.",
    flagsChanged: false,
    flagDetail: "Flags are preserved.",
    pcTransition: "PC advances by one word.",
    validity: [
      "The effective address must be 0-63 or the step faults with ADDRESS.",
    ],
    validEncodings: 1040,
  },
  {
    mnemonic: "ADD",
    opcode: 4,
    assembly: "ADD Rd, Rs",
    fields: [
      R("Rd", 11, 10),
      R("Rs", 9, 8),
      { name: "reserved", from: 7, to: 0, meaning: "Must be zero" },
    ],
    zeroBits: [7, 6, 5, 4, 3, 2, 1, 0],
    registerEffects: "Rd receives the low byte of Rd + Rs.",
    memoryEffects: "None.",
    flagsChanged: true,
    flagDetail: FLAGS_DETAIL + " Carry means unsigned overflow (sum > 255).",
    pcTransition: "PC advances by one word.",
    validity: ["Bits 7-0 must be zero."],
    validEncodings: 16,
  },
  {
    mnemonic: "SUB",
    opcode: 5,
    assembly: "SUB Rd, Rs",
    fields: [
      R("Rd", 11, 10),
      R("Rs", 9, 8),
      { name: "reserved", from: 7, to: 0, meaning: "Must be zero" },
    ],
    zeroBits: [7, 6, 5, 4, 3, 2, 1, 0],
    registerEffects: "Rd receives the low byte of Rd - Rs.",
    memoryEffects: "None.",
    flagsChanged: true,
    flagDetail:
      FLAGS_DETAIL + " Carry means no borrow (Rd >= Rs, unsigned).",
    pcTransition: "PC advances by one word.",
    validity: ["Bits 7-0 must be zero."],
    validEncodings: 16,
  },
  {
    mnemonic: "CMP",
    opcode: 6,
    assembly: "CMP Rd, Rs",
    fields: [
      R("Rd", 11, 10),
      R("Rs", 9, 8),
      { name: "reserved", from: 7, to: 0, meaning: "Must be zero" },
    ],
    zeroBits: [7, 6, 5, 4, 3, 2, 1, 0],
    registerEffects: "None; both registers are preserved.",
    memoryEffects: "None.",
    flagsChanged: true,
    flagDetail:
      FLAGS_DETAIL +
      " The subtraction result is discarded; only the flags survive.",
    pcTransition: "PC advances by one word.",
    validity: ["Bits 7-0 must be zero."],
    validEncodings: 16,
  },
  {
    mnemonic: "JMP",
    opcode: 7,
    assembly: "JMP label",
    fields: [
      { name: "reserved", from: 11, to: 8, meaning: "Must be zero" },
      { name: "disp", from: 7, to: 0, meaning: "Signed displacement (-128..127)" },
    ],
    zeroBits: [11, 10, 9, 8],
    registerEffects: "None.",
    memoryEffects: "None.",
    flagsChanged: false,
    flagDetail: "Flags are preserved.",
    pcTransition:
      "Unconditional: PC receives PC + 1 + disp (displacement relative to the following instruction).",
    validity: [
      "The target PC + 1 + disp must stay inside instruction memory or the step faults with BRANCH.",
      "Labels name instruction addresses; the assembler rejects resolved targets outside the program.",
    ],
    validEncodings: 256,
  },
  {
    mnemonic: "JZ",
    opcode: 8,
    assembly: "JZ label",
    fields: [
      { name: "reserved", from: 11, to: 8, meaning: "Must be zero" },
      { name: "disp", from: 7, to: 0, meaning: "Signed displacement (-128..127)" },
    ],
    zeroBits: [11, 10, 9, 8],
    registerEffects: "None.",
    memoryEffects: "None.",
    flagsChanged: false,
    flagDetail: "Flags are preserved.",
    pcTransition:
      "Conditional: when Z equals one, PC receives PC + 1 + disp; otherwise PC advances by one word.",
    validity: [
      "A taken branch target outside instruction memory faults with BRANCH.",
    ],
    validEncodings: 256,
  },
  {
    mnemonic: "HALT",
    opcode: 15,
    assembly: "HALT",
    fields: [
      { name: "reserved", from: 11, to: 0, meaning: "Must be zero" },
    ],
    zeroBits: [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
    registerEffects: "None; architectural state is preserved.",
    memoryEffects: "None.",
    flagsChanged: false,
    flagDetail: "Flags are preserved.",
    pcTransition:
      "The run stops; PC points at the HALT instruction. HALT counts as an executed instruction.",
    validity: ["All bits 11-0 must be zero."],
    validEncodings: 1,
  },
];