import { encode, MachineError, type Instruction } from "./isa.ts";
export interface Program {
  words: number[];
  lines: number[];
  text: string[];
}
function fail(line: number, reason: string): never {
  throw new MachineError("ASSEMBLY", "Line " + line + " · " + reason);
}
function integer(token: string, line: number) {
  if (!/^-?(?:0x[0-9a-f]+|[0-9]+)$/i.test(token))
    fail(line, "Expected integer");
  const n = Number(token.replace(/^-/, ""));
  return token.startsWith("-") ? -n : n;
}
function reg(token: string, line: number) {
  if (!/^R[0-3]$/i.test(token)) fail(line, "Expected R0–R3");
  return Number(token[1]);
}
export function assemble(source: string): Program {
  if (new TextEncoder().encode(source).length > 4096)
    throw new MachineError("LIMIT", "Program exceeds 4096 UTF-8 bytes");
  const symbols = new Map<string, number>(),
    text: string[] = [],
    lines: number[] = [];
  source.split(/\r?\n/).forEach((raw, index) => {
    let statement = raw.split(";")[0].trim();
    const label = /^([A-Za-z_][A-Za-z0-9_]*):/.exec(statement);
    if (label) {
      if (symbols.has(label[1])) fail(index + 1, "Duplicate label");
      symbols.set(label[1], text.length);
      statement = statement.slice(label[0].length).trim();
    }
    if (statement) {
      if (text.length === 128) fail(index + 1, "Maximum 128 instructions");
      text.push(statement);
      lines.push(index + 1);
    }
  });
  if (!text.length) fail(1, "Program is empty");
  const words = text.map((code, pc) => {
    const line = lines[pc],
      m = /^(\w+)(?:\s+(.+))?$/.exec(code);
    if (!m) fail(line, "Invalid instruction");
    const op = m[1].toUpperCase(),
      args = m[2] ? m[2].split(",").map((s) => s.trim()) : [];
    const arity = (n: number) => {
      if (args.length !== n || args.some((a) => !a))
        fail(line, "Wrong operand count");
    };
    let i: Instruction;
    switch (op) {
      case "MOV": {
        arity(2);
        const n = integer(args[1], line);
        if (n < -128 || n > 255) fail(line, "Immediate out of range");
        i = { op, reg: reg(args[0], line), value: n & 255 };
        break;
      }
      case "LOAD":
      case "STORE": {
        arity(2);
        const addr = op === "LOAD" ? args[1] : args[0],
          target = reg(op === "LOAD" ? args[0] : args[1], line);
        const b = /^\[\s*([^\s\]]+)\s*\]$/.exec(addr);
        if (!b) fail(line, "Use [address] or [register]");
        const indirect = /^r/i.test(b[1]);
        const address = indirect ? reg(b[1], line) : integer(b[1], line);
        if (address < 0 || address > 255)
          fail(line, "Address operand out of range");
        i = { op, reg: target, address, indirect };
        break;
      }
      case "ADD":
      case "SUB":
      case "CMP":
        arity(2);
        i = { op, reg: reg(args[0], line), source: reg(args[1], line) };
        break;
      case "JMP":
      case "JZ": {
        arity(1);
        const label = symbols.get(args[0]);
        const offset =
          label === undefined ? integer(args[0], line) : label - pc - 1;
        if (
          offset < -128 ||
          offset > 127 ||
          pc + 1 + offset < 0 ||
          pc + 1 + offset >= text.length
        )
          fail(line, "Branch target outside program");
        i = { op, offset };
        break;
      }
      case "HALT":
        arity(0);
        i = { op };
        break;
      default:
        fail(line, "Unknown instruction");
    }
    return encode(i);
  });
  return { words, lines, text };
}
