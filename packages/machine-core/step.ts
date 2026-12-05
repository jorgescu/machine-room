import {
  decode,
  signed,
  hex,
  MachineError,
  type Fault,
  type Instruction,
} from "./isa.ts";
export type Flags = { Z: boolean; N: boolean; C: boolean; V: boolean };
export interface MachineState {
  schema: 1;
  pc: number;
  registers: number[];
  ram: number[];
  flags: Flags;
  retired: number;
  status: "ready" | "halted" | "fault";
  fault: Fault | null;
}
export interface MemoryAccess {
  kind: "read" | "write";
  address: number;
  before: number;
  after: number;
}
export interface MicroStep {
  pc: number;
  word: number | null;
  op: string;
  route: string[];
  description: string;
  alu: string | null;
  memory: MemoryAccess | null;
}
export interface Frame {
  state: MachineState;
  event: MicroStep | null;
}
export function initial(): MachineState {
  return {
    schema: 1,
    pc: 0,
    registers: [0, 0, 0, 0],
    ram: Array(64).fill(0),
    flags: { Z: false, N: false, C: false, V: false },
    retired: 0,
    status: "ready",
    fault: null,
  };
}
export function arithmetic(op: "ADD" | "SUB" | "CMP", a: number, b: number) {
  const add = op === "ADD",
    exact = add ? a + b : a - b,
    s = add ? signed(a) + signed(b) : signed(a) - signed(b),
    value = exact & 255;
  return {
    value,
    flags: {
      Z: value === 0,
      N: value >= 128,
      C: add ? exact > 255 : exact >= 0,
      V: s < -128 || s > 127,
    },
  };
}
export function step(
  words: readonly number[],
  state: MachineState,
  fuel = 512,
): Frame {
  if (state.status !== "ready")
    throw new MachineError("LIMIT", "Run has already terminated");
  if (!Number.isInteger(fuel) || fuel < 1 || fuel > 512 || words.length > 128)
    throw new MachineError("LIMIT", "Invalid machine limits");
  const pc = state.pc,
    word = words[pc],
    event: MicroStep = {
      pc,
      word: word ?? null,
      op: "FETCH",
      route: [],
      description: "",
      alu: null,
      memory: null,
    };
  try {
    if (state.retired >= fuel)
      throw new MachineError(
        "FUEL",
        "Instruction budget exhausted before the next fetch",
      );
    if (word === undefined)
      throw new MachineError("FETCH", "PC outside instruction memory");
    event.route.push("fetch", "decode");
    const i: Instruction = decode(word);
    event.op = i.op;
    const next: MachineState = {
      ...state,
      pc: pc + 1,
      retired: state.retired + 1,
    };
    function put(r: number, value: number) {
      next.registers = state.registers.slice();
      next.registers[r] = value;
    }
    switch (i.op) {
      case "MOV":
        put(i.reg, i.value);
        event.route.push("immediate");
        event.description = "Write " + i.value + " to R" + i.reg + ".";
        break;
      case "ADD":
      case "CMP":
      case "SUB": {
        const a = state.registers[i.reg],
          b = state.registers[i.source],
          r = arithmetic(i.op, a, b);
        next.flags = r.flags;
        event.alu = a + (i.op === "ADD" ? " + " : " − ") + b + " = " + r.value;
        event.route.push("readReg", "toAlu", "toFlags");
        if (i.op !== "CMP") {
          put(i.reg, r.value);
          event.route.push("writeback");
        }
        event.description =
          i.op === "CMP"
            ? "Compare R" +
              i.reg +
              " and R" +
              i.source +
              ". Keep both registers and update flags."
            : "Write " +
              r.value +
              " to R" +
              i.reg +
              " and update Z, N, C and V.";
        break;
      }
      case "LOAD":
      case "STORE": {
        const a = i.indirect ? state.registers[i.address] : i.address;
        if (a >= 64)
          throw new MachineError(
            "ADDRESS",
            "Address " + a + " exceeds the 64-byte data memory",
          );
        event.route.push(i.indirect ? "regAddress" : "directAddress");
        const old = state.ram[a],
          value = i.op === "LOAD" ? old : state.registers[i.reg];
        event.memory = {
          kind: i.op === "LOAD" ? "read" : "write",
          address: a,
          before: old,
          after: value,
        };
        if (i.op === "LOAD") {
          put(i.reg, value);
          event.route.push("ramRead");
          event.description =
            "Read " +
            value +
            " from RAM[0x" +
            hex(a) +
            "] into R" +
            i.reg +
            ".";
        } else {
          next.ram = state.ram.slice();
          next.ram[a] = value;
          event.route.push("readReg", "ramWrite");
          event.description =
            "Write " + value + " from R" + i.reg + " to RAM[0x" + hex(a) + "].";
        }
        break;
      }
      case "JMP":
      case "JZ": {
        const take = i.op === "JMP" || state.flags.Z;
        event.route.push(i.op === "JZ" ? "testFlag" : "branch");
        if (take) {
          const target = pc + 1 + i.offset;
          if (target < 0 || target >= words.length)
            throw new MachineError(
              "BRANCH",
              "Taken branch leaves instruction memory",
            );
          next.pc = target;
        }
        event.description =
          (take ? "Branch taken." : "Fall through.") +
          " Next PC is " +
          next.pc +
          ".";
        break;
      }
      case "HALT":
        next.status = "halted";
        next.pc = pc;
        event.description =
          "Stop at PC " + pc + ". Architectural state is preserved.";
        break;
    }
    return { state: next, event };
  } catch (error) {
    if (!(error instanceof MachineError)) throw error;
    event.op = error.code;
    event.description = error.message;
    return { state: { ...state, status: "fault", fault: error.code }, event };
  }
}
export function execute(words: readonly number[], fuel = 512): Frame[] {
  const frames: Frame[] = [{ state: initial(), event: null }];
  while (frames.at(-1)!.state.status === "ready")
    frames.push(step(words, frames.at(-1)!.state, fuel));
  return frames;
}
