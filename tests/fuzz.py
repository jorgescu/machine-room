"""Seeded differential fuzzer for Reed-8.

Compares the TypeScript execution core (tests/batch.mjs over
packages/machine-core/step.ts) against the independent Python reference
machine (tests/reference.py, imported as an oracle and never modified to
agree with production). Programs are generated deterministically from a
single integer seed; the same seed always produces the same corpus.

Usage:
  python tests/fuzz.py --count 10000            # full campaign
  python tests/fuzz.py --count 500 --max-seconds 120   # CI subset
  python tests/fuzz.py --count 100 --out evidence.json # record evidence
"""

import argparse
import hashlib
import json
import platform
import random
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from reference import reference  # the oracle; read-only for this tool

PROJECT = Path(__file__).resolve().parents[1]
FUEL = 80  # tests/batch.mjs uses execute(words, 80); reference faults at 80


def generate_program(seed: int, index: int) -> list:
    """One deterministic, validly encoded Reed-8 program.

    Coverage targets: every opcode, register boundaries (R0-R3), immediate
    edges (0/1/127/128/255), direct and indirect addresses (in and out of
    the 64-byte window at runtime), branch conditions with in-range and
    out-of-range targets, HALT placement, non-canonical words for decoder
    faults, and programs without HALT that must end in FUEL or FETCH.
    Bounded jumps plus the 80-instruction fuel cap guarantee termination.
    """
    rng = random.Random(f"{seed}:{index}")
    length = rng.randrange(1, 25)
    words = []
    for j in range(length):
        op = rng.choice([1, 2, 3, 4, 5, 6, 7, 8, 8, 15])
        r, s = rng.randrange(4), rng.randrange(4)
        if rng.random() < 0.02:
            # Occasionally emit an arbitrary word to exercise decoder faults.
            words.append(rng.randrange(65536))
            continue
        if op == 1:
            value = rng.choice([0, 1, 2, 3, 127, 128, 254, 255, rng.randrange(256)])
            words.append(4096 + r * 1024 + value)
        elif op in (2, 3):
            if rng.random() < 0.3:
                # Indirect: the register may hold an out-of-range address.
                words.append(op * 4096 + r * 1024 + 512 + s)
            else:
                addr = rng.choice([0, 1, 3, 31, 32, 62, 63, rng.randrange(64)])
                words.append(op * 4096 + r * 1024 + addr)
        elif op in (4, 5, 6):
            words.append(op * 4096 + r * 1024 + s * 256)
        elif op in (7, 8):
            target = max(0, min(length - 1, j + rng.randrange(-3, 4)))
            words.append(op * 4096 + ((target - j - 1) & 255))
        else:
            words.append(0xF000)
    if rng.random() < 0.6:
        words.append(0xF000)
    return words[:128]


def generate_corpus(seed: int, count: int) -> list:
    return [generate_program(seed, i) for i in range(count)]


def batch_actual(programs: list) -> list:
    proc = subprocess.run(
        ["node", "tests/batch.mjs"],
        input=json.dumps(programs),
        text=True,
        capture_output=True,
        check=True,
        cwd=PROJECT,
    )
    return json.loads(proc.stdout)


def disagree(program: list) -> bool:
    """True when the oracle and the TypeScript core disagree."""
    expected = reference(program)
    actual = batch_actual([program])[0]
    return expected != actual


def minimize(program: list) -> list:
    """Greedily delete instructions while the disagreement persists."""
    best = program
    changed = True
    while changed and len(best) > 1:
        changed = False
        for k in range(len(best)):
            candidate = best[:k] + best[k + 1 :]
            if disagree(candidate):
                best = candidate
                changed = True
                break
    return best


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--count", type=int, default=10000)
    parser.add_argument("--seed", type=int, default=20261205)
    parser.add_argument("--chunk", type=int, default=250)
    parser.add_argument("--max-seconds", type=float, default=None)
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args()
    if args.count < 1 or args.chunk < 1:
        parser.error("count and chunk must be positive")
    started = time.monotonic()
    outcomes, mismatches = {}, []
    checked = 0
    for start in range(0, args.count, args.chunk):
        size = min(args.chunk, args.count - start)
        programs = generate_corpus(args.seed, args.count)[start : start + size]
        expected = [reference(p) for p in programs]
        actual = batch_actual(programs)
        for i, (left, right) in enumerate(zip(expected, actual, strict=True)):
            checked += 1
            if left != right:
                index = start + i
                small = minimize(programs[i])
                mismatches.append(
                    {
                        "index": index,
                        "program": programs[i],
                        "minimized": small,
                        "minimized_seed": args.seed,
                    }
                )
                print(
                    f"MISMATCH program {index}: full={programs[i]} "
                    f"minimized={small}",
                    file=sys.stderr,
                )
            else:
                reason = left[-1][-1] or left[-1][-2]
                outcomes[reason] = outcomes.get(reason, 0) + 1
        elapsed = time.monotonic() - started
        print(
            f"chunk {start // args.chunk + 1}: {checked}/{args.count} programs, "
            f"{len(mismatches)} mismatches, {elapsed:.1f}s elapsed"
        )
        if args.max_seconds is not None and elapsed > args.max_seconds:
            print(
                f"TIME BUDGET EXCEEDED: {elapsed:.1f}s > {args.max_seconds}s",
                file=sys.stderr,
            )
            sys.exit(2)
    workload = generate_corpus(args.seed, args.count)
    evidence = {
        "tool": "fuzz.py",
        "seed": args.seed,
        "programs": args.count,
        "chunk": args.chunk,
        "fuel": FUEL,
        "elapsed_seconds": round(time.monotonic() - started, 3),
        "node": subprocess.run(
            ["node", "--version"], capture_output=True, text=True, check=True
        ).stdout.strip(),
        "python": platform.python_version(),
        "platform": platform.platform(),
        "workload_sha256": hashlib.sha256(
            json.dumps(workload, separators=(",", ":")).encode()
        ).hexdigest(),
        "outcomes": outcomes,
        "mismatch_count": len(mismatches),
        "mismatches": mismatches,
    }
    text = json.dumps(evidence, indent=2) + "\n"
    if args.out:
        args.out.write_text(text)
    print(
        json.dumps(
            {
                k: evidence[k]
                for k in (
                    "seed",
                    "programs",
                    "elapsed_seconds",
                    "outcomes",
                    "mismatch_count",
                    "workload_sha256",
                )
            }
        )
    )
    sys.exit(1 if mismatches else 0)


if __name__ == "__main__":
    main()