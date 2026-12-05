# Empirical checks

Compare every architectural frame against the independent Python interpreter, check the assembler against golden words, and enumerate all 65,536 encodings against an independently constructed set. Timing covers full simulator traces on the host.

From a clean checkout, use the toolchain in the existing CI workflow. Use a new output file for every invocation. The fixture records the default seed and repetition counts.

```sh
python benchmarks/run.py --out measurements.json
```

The JSON contains source revision, workload and fixture digests, raw observations, host timing samples where measured, environment and UTC start. Synthetic inputs are privately supplied or generated for the project. The run makes no distribution grant.
