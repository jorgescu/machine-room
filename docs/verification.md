# Verification

Five hand-written fixtures have expected words, final registers, flags, modified bytes, PC and instruction count in the golden manifest. The test suite also reruns every next transition from its earlier snapshot. The independent Python interpreter uses integer division and signed byte conversions. It checks full architectural state at each frame against the TypeScript execution of the same words. A Python-generated corpus, seed 1313, includes 256 further programs and nine boundary cases. The reference does not import the TypeScript decoder or derive the expected answers from the UI.

| Check | Recorded result |
| --- | --- |
| Canonical encoding | All 65,536 possible words classified against a separate field predicate; 3,665 legal words round-tripped |
| Arithmetic | All 65,536 operand pairs for ADD, SUB and CMP; 196,608 result and flag combinations checked |
| Differential execution | 270 programs, 11,495 full architectural frames matched |
| Golden examples | All five matched exact binary and end state |
| Direct-mapped lookup | On addresses 0,1,2,3,0,1,2,3 with four lines: four hits with one-byte blocks, seven with four-byte blocks |
| Scheduler | All 20 unlocked schedules enumerated; 18 end at 1 and two end at 2; every explored completed mutex schedule ends at 2 |
| Browser | Compared 51 displayed frames across the five fixtures and all 64 end-state RAM bytes in each fixture; checked rewind, scheduler, cache, source download and narrow viewport |

The core and browser both consume the canonical execution frames. The Python check and literal golden words supply independent architecture evidence. The browser test checks whether the renderer actually presents those facts; it is not an independent hardware oracle. Tests also reject invalid branch targets, noncanonical words, exhausted fuel and out-of-range RAM addresses.

**Timing experiment.** Run `npm run bench`. Each case warms the JIT with 20 traces and then measures 40 batches of 20 traces with the host's monotonic clock. The release includes the median and 95th percentile of the per-batch averages in milliseconds. One case computes the 20-instruction sum, the other uses the 512-instruction fuel ceiling. Results depend on the machine, JIT, allocation and load. They describe JavaScript trace construction, not CPU cycles, memory latency, field performance or interactive frame rate.

[Five golden fixtures](../fixtures/golden.json) · [Independent interpreter](../tests/reference.py) · [Browser acceptance](../tests/browser.py) · [Benchmark](../tests/bench.mjs)
