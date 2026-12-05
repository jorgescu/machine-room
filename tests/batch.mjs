import { readFileSync } from "node:fs";
import { execute } from "../packages/machine-core/step.ts";
const programs = JSON.parse(readFileSync(0, "utf8"));
process.stdout.write(
  JSON.stringify(
    programs.map((words) =>
      execute(words, 80).map((f) => [
        f.state.pc,
        f.state.registers,
        f.state.ram,
        f.state.flags,
        f.state.retired,
        f.state.status,
        f.state.fault,
      ]),
    ),
  ),
);
