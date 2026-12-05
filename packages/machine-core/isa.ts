export type Instruction =
  | { op: "MOV"; reg: number; value: number }
  | { op: "LOAD" | "STORE"; reg: number; address: number; indirect: boolean }
  | { op: "ADD" | "SUB" | "CMP"; reg: number; source: number }
  | { op: "JMP" | "JZ"; offset: number }
  | { op: "HALT" };
export const opcodes = {
  MOV: 1,
  LOAD: 2,
  STORE: 3,
  ADD: 4,
  SUB: 5,
  CMP: 6,
  JMP: 7,
  JZ: 8,
  HALT: 15,
} as const;
export type Fault =
  | "OPCODE"
  | "ENCODING"
  | "ADDRESS"
  | "BRANCH"
  | "FETCH"
  | "FUEL"
  | "ASSEMBLY"
  | "LIMIT";
export class MachineError extends Error {
  code: Fault;
  constructor(code: Fault, message: string) {
    super(message);
    this.code = code;
  }
}
export function bounded(n: number, lo: number, hi: number, what: string) {
  if (!Number.isInteger(n) || n < lo || n > hi)
    throw new MachineError("ENCODING", what + " out of range");
  return n;
}
export function signed(n: number) {
  return n < 128 ? n : n - 256;
}
export function encode(i: Instruction): number {
  const high = opcodes[i.op] << 12;
  switch (i.op) {
    case "HALT":
      return high;
    case "JMP":
    case "JZ":
      return high | (bounded(i.offset, -128, 127, "Displacement") & 255);
    case "MOV":
      return (
        high |
        (bounded(i.reg, 0, 3, "Register") << 10) |
        bounded(i.value, 0, 255, "Byte")
      );
    case "LOAD":
    case "STORE":
      return (
        high |
        (bounded(i.reg, 0, 3, "Register") << 10) |
        (Number(i.indirect) << 9) |
        bounded(i.address, 0, i.indirect ? 3 : 255, "Address operand")
      );
    case "ADD":
    case "SUB":
    case "CMP":
      return (
        high |
        (bounded(i.reg, 0, 3, "Register") << 10) |
        (bounded(i.source, 0, 3, "Register") << 8)
      );
  }
}
export function decode(word: number): Instruction {
  bounded(word, 0, 65535, "Instruction word");
  const op = word >>> 12,
    reg = (word >>> 10) & 3,
    low = word & 255;
  let i: Instruction;
  switch (op) {
    case 1:
      i = { op: "MOV", reg, value: low };
      break;
    case 2:
    case 3:
      i = {
        op: op === 2 ? "LOAD" : "STORE",
        reg,
        indirect: !!(word & 512),
        address: low,
      };
      break;
    case 4:
    case 5:
    case 6:
      i = {
        op: op === 4 ? "ADD" : op === 5 ? "SUB" : "CMP",
        reg,
        source: (word >>> 8) & 3,
      };
      break;
    case 7:
    case 8:
      i = { op: op === 7 ? "JMP" : "JZ", offset: signed(low) };
      break;
    case 15:
      i = { op: "HALT" };
      break;
    default:
      throw new MachineError("OPCODE", "Unknown opcode");
  }
  if (encode(i) !== word)
    throw new MachineError("ENCODING", "Reserved bits must be zero");
  return i;
}
export const hex = (v: number, d = 2) =>
  v.toString(16).toUpperCase().padStart(d, "0");
