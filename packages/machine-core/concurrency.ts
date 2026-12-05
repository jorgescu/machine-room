export type Thread = "A" | "B";
export type Model = "race" | "mutex" | "deadlock";
type Lock = "X" | "Y";
export interface ThreadEvent {
  thread: Thread;
  action: string;
  detail: string;
}
export interface ThreadState {
  shared: number;
  local: Record<Thread, number>;
  pc: Record<Thread, number>;
  locks: Record<Lock, Thread | null>;
  waiting: Record<Thread, Thread | null>;
  events: ThreadEvent[];
}
export function threadStart(): ThreadState {
  return {
    shared: 0,
    local: { A: 0, B: 0 },
    pc: { A: 0, B: 0 },
    locks: { X: null, Y: null },
    waiting: { A: null, B: null },
    events: [],
  };
}
export function operations(mode: Model, t: Thread): string[] {
  if (mode === "race") return ["read", "add", "write"];
  if (mode === "mutex") return ["lock X", "read", "add", "write", "unlock X"];
  return t === "A"
    ? ["lock X", "lock Y", "unlock Y", "unlock X"]
    : ["lock Y", "lock X", "unlock X", "unlock Y"];
}
export function advance(s: ThreadState, mode: Model, t: Thread): ThreadState {
  const action = operations(mode, t)[s.pc[t]];
  if (!action || s.waiting[t]) return s;
  const n: ThreadState = {
    shared: s.shared,
    local: { ...s.local },
    pc: { ...s.pc },
    locks: { ...s.locks },
    waiting: { ...s.waiting },
    events: [...s.events],
  };
  let detail: string;
  if (action.startsWith("lock ")) {
    const lock = action.at(-1) as Lock,
      owner = n.locks[lock];
    if (owner) {
      n.waiting[t] = owner;
      n.events.push({
        thread: t,
        action: "wait",
        detail: t + " waits for " + owner + " to release " + lock,
      });
      return n;
    }
    n.locks[lock] = t;
    detail = t + " acquired " + lock;
  } else if (action.startsWith("unlock ")) {
    const lock = action.at(-1) as Lock;
    n.locks[lock] = null;
    for (const other of ["A", "B"] as const)
      if (
        n.waiting[other] === t &&
        operations(mode, other)[n.pc[other]] === "lock " + lock
      )
        n.waiting[other] = null;
    detail = t + " released " + lock;
  } else if (action === "read") {
    n.local[t] = n.shared;
    detail = t + " read shared value " + n.shared;
  } else if (action === "add") {
    n.local[t]++;
    detail = t + " computed " + n.local[t] + " locally";
  } else {
    n.shared = n.local[t];
    detail = t + " wrote " + n.shared + " to shared memory";
  }
  n.pc[t]++;
  n.events.push({ thread: t, action, detail });
  return n;
}
export function isDeadlocked(s: ThreadState) {
  return s.waiting.A === "B" && s.waiting.B === "A";
}
export function threadDone(s: ThreadState, m: Model) {
  return (["A", "B"] as const).every(
    (t) => s.pc[t] === operations(m, t).length,
  );
}
export function enumerateRace(): Record<number, number> {
  const counts: Record<number, number> = {};
  function visit(s: ThreadState) {
    if (threadDone(s, "race")) {
      counts[s.shared] = (counts[s.shared] ?? 0) + 1;
      return;
    }
    for (const t of ["A", "B"] as const) {
      const n = advance(s, "race", t);
      if (n !== s) visit(n);
    }
  }
  visit(threadStart());
  return counts;
}
