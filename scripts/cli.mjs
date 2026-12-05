import {
  openSync,
  fstatSync,
  readFileSync,
  closeSync,
  writeFileSync,
} from "node:fs";
import { assemble } from "../packages/machine-core/assembler.ts";
import { execute } from "../packages/machine-core/step.ts";
import { MachineError } from "../packages/machine-core/isa.ts";
const [cmd, input, output, ...more] = process.argv.slice(2);
try {
  if (
    !input ||
    more.length ||
    !["assemble", "run", "binary"].includes(cmd) ||
    (cmd === "assemble" && !output)
  )
    throw Error(
      "Usage: node scripts/cli.mjs assemble source.asm out.bin | run source.asm [trace.json] | binary input.bin [trace.json]",
    );
  const fd = openSync(input, "r");
  let raw;
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > (cmd === "binary" ? 256 : 4096))
      throw Error("Input exceeds the regular-file limit");
    raw = readFileSync(fd);
  } finally {
    closeSync(fd);
  }
  let words;
  if (cmd === "binary") {
    if (raw.length % 2)
      throw Error("Binary input must contain whole 16-bit words");
    words = Array.from({ length: raw.length / 2 }, (_, i) =>
      raw.readUInt16BE(i * 2),
    );
  } else words = assemble(raw.toString("utf8")).words;
  if (cmd === "assemble") {
    const bytes = Buffer.alloc(2 * words.length);
    words.forEach((v, i) => bytes.writeUInt16BE(v, 2 * i));
    writeFileSync(output, bytes);
    console.log(words.length + " words");
  } else {
    const frames = execute(words),
      s = frames.at(-1).state;
    if (output)
      writeFileSync(
        output,
        JSON.stringify({ schema: 1, words, frames }) + "\n",
      );
    console.log(JSON.stringify(s));
    if (s.status === "fault") process.exitCode = 2;
  }
} catch (error) {
  console.error(
    (error instanceof MachineError ? error.code + " · " : "") + error.message,
  );
  process.exitCode = 1;
}
