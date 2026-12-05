# Machine Room

Machine Room is an instruction, cache and concurrency workbench. Its original **Reed-8** ISA has four 8-bit registers, 64 bytes of RAM and separate instruction memory. The processor opens on the first addition in a countdown sum. The diagram, listing, flags and memory viewer all read the same execution frame.

## Follow one instruction

1. Open the standalone HTML from the release. At step 5, word `4100` selects `ADD R0, R1`. The two inputs are 0 and 3. R0 now contains 3 and the next PC is 5.
2. Select **Run to end**. After 20 instructions R0 contains 6 and address `0x10` contains 6. Select **Back** twice to undo the halt and then the store. The byte at that address returns to zero.
3. In **Cache**, keep four lines and change the block size from one to four bytes. The eight adjacent accesses go from four hits to seven. Inspect an earlier access using the slider.
4. In **Threads**, choose **Lost update** and run the example. Repeat with **Protected counter**, then with **Circular wait**. You can also choose which runnable thread takes each step.

Open **Field guide → Download simulator source** for the exact TypeScript core included in the running build. The complete project, browser test, golden words and a separate Python reference machine accompany the release.

## Build, test and run

The CLI and core checks use Node.js 24 and Python 3.10+ without installed JavaScript dependencies. Building the browser file and checking types require the locked development dependencies.

```sh
node scripts/cli.mjs run fixtures/triangle.asm trace.json
node scripts/cli.mjs assemble fixtures/triangle.asm triangle.bin
node scripts/cli.mjs binary triangle.bin binary-trace.json
npm test
npm ci
npm run typecheck
npm run build
npm run bench
```

Open `dist/index.html` in a browser. An HTTP server is optional. A hosted session can create a shareable program fragment from the editor. A fresh source checkout can build from a populated npm cache with `npm ci --offline`. The delivered HTML embeds its code, fonts use system fallbacks and the application needs no network service. The screenshot and interactive acceptance test can be reproduced with `python -m pip install playwright==1.62.0`, `python -m playwright install chromium` and `python tests/browser.py --out proof`.

## Instruction reference

| Form | Observable action |
| --- | --- |
| MOV Rd, n | Place an immediate byte in a register |
| LOAD Rd, [address] | Read a byte using an address literal or register |
| STORE [address], Rs | Commit a register value to a data byte |
| ADD Rd, Rs | Add two bytes, retain the low byte, update flags |
| SUB Rd, Rs | Subtract two bytes, retain the low byte, update flags |
| CMP Rd, Rs | Compute the subtraction flags with both registers preserved |
| JMP label | Add a signed word displacement to PC + 1 |
| JZ label | Apply the relative branch if Z is set |
| HALT | Stop on this instruction |

[Bit fields, byte order and flags](docs/isa-spec.md) · [Architecture and model boundaries](docs/architecture.md) · [Tests and measurements](docs/verification.md) · [Reading and provenance](docs/references.md)

## Verification

Instruction traces agree with the separate CPU oracle. [Verification commands, release controls and evidence boundaries](docs/ci-and-supply-chain.md). Hosted CI status awaits a run on the intended repository.

[Reproduce the benchmark and inspect its raw output](benchmarks/README.md).


## Public snapshot provenance

This source snapshot is based on archived development revision `bbfc336c1dae7ee97cdf51974c72ffbc08b13296`. The archived revision and historical tags cited above may not be reachable from the new public repository. Historical test and benchmark figures describe the recorded environment; hosted CI must be checked independently. No outbound open-source license has been assigned.
