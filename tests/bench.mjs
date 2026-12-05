import { performance } from "node:perf_hooks";
import { execute } from "../packages/machine-core/step.ts";
import { assemble } from "../packages/machine-core/assembler.ts";
import { readFileSync } from "node:fs";
const cases = {
  countdown: assemble(readFileSync("fixtures/triangle.asm", "utf8")).words,
  fuel: [0x70ff],
};
const rows = [];
for (const [name, words] of Object.entries(cases)) {
  for (let i = 0; i < 20; i++) execute(words);
  const samples = [];
  for (let i = 0; i < 40; i++) {
    const start = performance.now();
    for (let j = 0; j < 20; j++) execute(words);
    samples.push((performance.now() - start) / 20);
  }
  samples.sort((a, b) => a - b);
  rows.push({
    name,
    batches: 40,
    runs_per_batch: 20,
    frames: execute(words).length,
    p50_ms: samples[19],
    p95_ms: samples[37],
  });
}
console.log(
  JSON.stringify(
    {
      runtime: process.version,
      platform: process.platform,
      measure: "mean milliseconds per full trace within each batch",
      rows,
    },
    null,
    2,
  ),
);
