import {spatial} from "./spatial.ts";
import { assemble } from "../../packages/machine-core/assembler.ts";
import { execute } from "../../packages/machine-core/step.ts";
import { hex, decode } from "../../packages/machine-core/isa.ts";
import { ISA_TABLE } from "../../packages/machine-core/isa-table.ts";
import {
  simulateCache,
  type CacheAccess,
} from "../../packages/machine-core/cache.ts";
import {
  advance,
  enumerateRace,
  isDeadlocked,
  operations,
  threadDone,
  threadStart,
  type Model,
  type Thread,
} from "../../packages/machine-core/concurrency.ts";
declare const FIXTURES: Record<string, string>, CORE_SOURCE: string;
const names: Record<string, string> = {
  triangle: "Countdown sum",
  pointer: "Indirect copy",
  overflow: "Signed overflow",
  wrap: "Unsigned wrap",
  locality: "Adjacent memory",
};
const by = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const sel = (id: string) => by<HTMLSelectElement>(id),
  range = (id: string) => by<HTMLInputElement>(id);
const text = (id: string, value: unknown) => {
  by(id).textContent = String(value);
};
const disabled = (id: string, value: boolean) => {
  by<HTMLButtonElement>(id).disabled = value;
};
function el(tag: string, value: string, cls = "") {
  const n = document.createElement(tag);
  n.textContent = value;
  n.className = cls;
  return n;
}
function option(key: string, title: string) {
  const o = document.createElement("option");
  o.value = key;
  o.textContent = title;
  return o;
}
let selected = "triangle",
  source = FIXTURES.triangle,
  program = assemble(source),
  frames = execute(program.words),
  index = 5,
  tab = "cpu",
  timer = 0,
  memoryPage = 0;
let customSource: string | null = null;
const descriptions: Record<string, string> = {
  triangle: "Illustrative C: while (n > 0) { sum += n; n--; } out = sum;",
  pointer: "Illustrative C: *p = 42; copy = *p;",
  overflow: "Byte model: add 1 to 0x7F and retain the low eight bits.",
  wrap: "Byte model: subtract 1 from 0, add it back, then test zero.",
  locality:
    "Illustrative C: write the first byte, then read the adjacent bytes twice.",
};
const ns = "http://www.w3.org/2000/svg";
function sv(tag: string, attrs: Record<string, string | number>, value = "") {
  const n = document.createElementNS(ns, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  n.textContent = value;
  return n;
}
const wires: Record<string, string> = {
  regAddress: "M435 112 V164 H570 V162",
  directAddress: "M315 112 V164 H554 V162",
  fetch: "M80 91 H117",
  decode: "M205 91 H238",
  immediate: "M333 85 H378",
  readReg: "M333 96 H378",
  toAlu: "M463 84 H480 V42 H519",
  writeback: "M519 56 H497 V98 H463",
  toFlags: "M565 25 V13 H419 V24",
  ramRead: "M519 139 H485 V105 H454",
  ramWrite: "M445 111 V151 H519",
  branch: "M284 112 V171 H44 V114",
  testFlag: "M377 43 H44 V69",
};
function datapath(route: string[]) {
  const svg = sv("svg", {
    viewBox: "0 0 640 189",
    role: "img",
    "aria-label":
      "Logical datapath. Active transfers: " + (route.join(", ") || "none"),
  });
  const defs = sv("defs", {});
  for (const [id, color] of [
    ["hot", "#a6f1c7"],
    ["cold", "#4f6c68"],
  ]) {
    const marker = sv("marker", {
      id: "pin" + id,
      markerWidth: 6,
      markerHeight: 6,
      refX: 5,
      refY: 3,
      orient: "auto",
    });
    marker.append(sv("path", { d: "M0 0 L6 3 L0 6 Z", fill: color }));
    defs.append(marker);
  }
  svg.append(defs);
  for (const active of [false, true])
    for (const [key, d] of Object.entries(wires)) {
      if (route.includes(key) !== active) continue;
      svg.append(
        sv("path", {
          d,
          fill: "none",
          stroke: active ? "#a6f1c7" : "#46615e",
          "stroke-width": active ? 2.8 : 1.6,
          "marker-end": "url(#pin" + (active ? "hot" : "cold") + ")",
        }),
      );
    }
  const nodes: [number, number, number, string, string, string[]][] = [
    [9, 70, 71, "PC", "counter", ["fetch", "branch", "testFlag"]],
    [118, 70, 86, "ROM", "program", ["fetch", "decode"]],
    [
      239,
      70,
      93,
      "Decode",
      "opcode",
      ["decode", "readReg", "immediate", "branch"],
    ],
    [
      379,
      70,
      83,
      "Regs",
      "R0–R3",
      ["readReg", "immediate", "toAlu", "writeback", "ramRead", "ramWrite"],
    ],
    [520, 26, 103, "ALU", "arithmetic", ["toAlu", "toFlags", "writeback"]],
    [
      520,
      120,
      103,
      "RAM",
      "64 bytes",
      ["ramWrite", "ramRead", "regAddress", "directAddress"],
    ],
    [378, 25, 83, "Flags", "Z N C V", ["toFlags", "testFlag"]],
  ];
  for (const [x, y, w, title, sub, paths] of nodes) {
    const active = paths.some((k) => route.includes(k)),
      h = title === "Flags" ? 36 : 42;
    svg.append(
      sv("rect", {
        x,
        y,
        width: w,
        height: h,
        rx: 5,
        fill: active ? "#264b42" : "#223939",
        stroke: active ? "#a2dbb9" : "#54706a",
        "stroke-width": active ? 1.7 : 1,
      }),
    );
    svg.append(
      sv(
        "text",
        {
          x: x + w / 2,
          y: y + 17,
          "text-anchor": "middle",
          fill: active ? "#ddf8e6" : "#b9c9c1",
          "font-size": 15,
          "font-family": "ui-monospace,monospace",
          "font-weight": 650,
        },
        title,
      ),
      sv(
        "text",
        {
          x: x + w / 2,
          y: y + 31,
          "text-anchor": "middle",
          fill: "#b6c8bc",
          "font-size": 10,
          "font-family": "ui-monospace,monospace",
        },
        sub,
      ),
    );
  }
  by("graph").replaceChildren(svg);
}
function stop() {
  if (timer) window.clearInterval(timer);
  timer = 0;
  text("play", "Play");
}
function listing() {
  by("sourceRows").replaceChildren(
    ...program.words.map((word, pc) => {
      const row = el("div", "", "codeRow");
      row.append(
        el("span", hex(pc), "addr"),
        el("span", hex(word, 4), "word"),
        el("code", program.text[pc]),
      );
      return row;
    }),
  );
  text("programSize", program.words.length + " instructions");
  by("cpuLog").replaceChildren(
    ...frames
      .slice(1)
      .map((f, i) =>
        el(
          "li",
          "PC " +
            f.event!.pc +
            " · " +
            f.event!.op +
            " · " +
            f.event!.description,
        ),
      ),
  );
}
by("exportFrames").onclick = () => {
  const url=URL.createObjectURL(new Blob([JSON.stringify({frames,program,index})],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="reed.json";a.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
};
function drawCPU() {
  const f = frames[index],
    s = f.state,
    e = f.event,
    prev = frames[Math.max(0, index - 1)].state;
  const active = e?.pc ?? s.pc;
  for (const [j, row] of [...by("cpuLog").children].entries())
    (row as HTMLElement).hidden = j >= index;
  for (const [j, row] of [...by("sourceRows").children].entries()) {
    row.classList.toggle("active", j === active);
    if (j === active) row.setAttribute("aria-current", "step");
    else row.removeAttribute("aria-current");
  }
  const rows = by("sourceRows"),
    activeRow = rows.querySelector<HTMLElement>(".active");
  if (activeRow) {
    const y =
      activeRow.getBoundingClientRect().top - rows.getBoundingClientRect().top;
    if (y < 0 || y + activeRow.offsetHeight > rows.clientHeight)
      rows.scrollTop += y - rows.clientHeight / 2;
  }
  text(
    "opTitle",
    e ? program.text[e.pc]?.replace(/^\w+:\s*/, "") || e.op : "Ready to fetch",
  );
  text("pcChip", "PC 0x" + hex(s.pc));
  datapath(e?.route ?? []);
  spatial(by("map"), e?.route ?? []);
  text(
    "aluCaption",
    e?.alu ? "ALU RESULT" : e?.memory ? "MEMORY ACCESS" : "CONTROL",
  );
  text(
    "aluReadout",
    e?.alu ??
      (e?.memory
        ? "0x" + hex(e.memory.address) + " · " + e.memory.kind.toUpperCase()
        : (e?.op ?? "RESET")),
  );
  text(
    "reason",
    e?.description ??
      "Initial registers and memory are zero. Step to fetch the first word.",
  );
  text("position", "Step " + index + " / " + (frames.length - 1));
  text(
    "status",
    s.status === "fault" ? s.fault : s.status === "halted" ? "HALTED" : "READY",
  );
  range("cursor").max = String(frames.length - 1);
  range("cursor").value = String(index);
  disabled("step", index === frames.length - 1);
  disabled("back", index === 0);
  disabled("finish", index === frames.length - 1);
  disabled("reset", index === 0);
  by("regs").replaceChildren(
    ...s.registers.map((v, r) => {
      const n = el(
        "div",
        "",
        "reg" + (v !== prev.registers[r] ? " changed" : ""),
      );
      n.dataset.reg = String(r);
      n.append(el("span", "R" + r), el("b", hex(v)), el("small", v + " dec"));
      return n;
    }),
  );
  by("flags").replaceChildren(
    ...Object.entries(s.flags).map(([k, v]) =>
      el("span", k + " " + Number(v), v ? "on" : ""),
    ),
  );
  sel("memPage").value = String(memoryPage);
  by("memory").replaceChildren(
    ...s.ram.slice(memoryPage, memoryPage + 16).map((v, j) => {
      const a = j + memoryPage,
        n = el(
          "div",
          "",
          "cell" + (e?.memory?.address === a ? " changed" : ""),
        );
      n.dataset.address = String(a);
      n.setAttribute("aria-label", "Address " + a + ", value " + v);
      n.append(el("small", hex(a)), el("b", hex(v)));
      return n;
    }),
  );
  if (e?.word !== null && e?.word !== undefined) {
    const bits = e.word.toString(2).padStart(16, "0");
    text(
      "fields",
      "0x" +
        hex(e.word, 4) +
        " · opcode " +
        bits.slice(0, 4) +
        " · payload " +
        bits.slice(4, 8) +
        " " +
        bits.slice(8, 12) +
        " " +
        bits.slice(12),
    );
  }
  if (
    e?.word !== null &&
    e?.word !== undefined &&
    e.op !== "FETCH" &&
    !f.state.fault
  ) {
    const i = decode(e.word);
    let parts = "";
    if (i.op === "MOV")
      parts = "destination R" + i.reg + " · immediate " + i.value;
    else if (i.op === "LOAD" || i.op === "STORE")
      parts =
        "register R" +
        i.reg +
        " · address " +
        (i.indirect ? "in R" + i.address : "0x" + hex(i.address));
    else if (i.op === "JZ" || i.op === "JMP")
      parts = "signed displacement " + i.offset + " · base PC " + (e.pc + 1);
    else if ("source" in i) parts = "left R" + i.reg + " · right R" + i.source;
    else parts = "no operands";
    by("fields").append(document.createTextNode(" · " + parts));
  }
  if (e?.word === null || e?.word === undefined)
    text("fields", "No instruction word has been decoded in this frame.");
  text(
    "mapping",
    (e && program.lines[e.pc]
      ? "Assembly line " + program.lines[e.pc] + ". "
      : "") + (descriptions[selected] ?? "Custom assembly."),
  );
}
function seek(n: number, follow = true) {
  index = Math.max(0, Math.min(frames.length - 1, n));
  const access =
    frames[index].event?.memory ??
    (frames[index].state.status === "halted"
      ? frames
          .slice(0, index)
          .reverse()
          .find((f) => f.event?.memory)?.event?.memory
      : null);
  if (follow && access) memoryPage = access.address & ~15;
  drawCPU();
}
function load(src: string, id: string) {
  const compiled = assemble(src),
    trace = execute(compiled.words);
  stop();
  if (id === "custom") customSource = src;
  selected = id;
  source = src;
  program = compiled;
  frames = trace;
  if (id === "custom" && !sel("preset").querySelector('[value="custom"]'))
    sel("preset").append(option(id, "Custom program"));
  sel("preset").value = id;
  memoryPage = 0;
  listing();
  seek(0);
  updateCache(true);
}
const cacheSamples: Record<string, number[]> = {
  local: [0, 1, 2, 3, 0, 1, 2, 3],
  conflict: [0, 16, 0, 16, 1, 17, 1, 17],
  cycle: [0, 1, 0, 2, 0],
};
let cacheAt = 8,
  cacheMax = 0;
function cacheConfig(side: "A" | "B") {
  const suffix = side === "B" ? "B" : "";
  return {
    lines: Number(sel("nLines").value),
    block: 2 ** Number(range("block").value),
    assoc: Number(sel("assoc" + suffix).value),
    policy: sel("policy" + suffix).value as "lru" | "fifo",
  };
}
function cacheSummary(trace: CacheAccess[], at: number) {
  const rows = trace.slice(0, at),
    hits = rows.filter((r) => r.hit).length,
    classes = { compulsory: 0, conflict: 0, capacity: 0 };
  for (const r of rows) if (r.missClass) classes[r.missClass] += 1;
  return {
    hits,
    misses: rows.length - hits,
    rate: rows.length ? (100 * hits) / rows.length : 0,
    classes,
  };
}
function cacheDescribe(cfg: ReturnType<typeof cacheConfig>) {
  return (
    cfg.lines +
    (cfg.lines === 1 ? " line · " : " lines · ") +
    (cfg.assoc === 1 ? "direct-mapped" : cfg.assoc + "-way") +
    " · " +
    cfg.policy.toUpperCase()
  );
}
function updateCache(reset = false) {
  // The two caches share the line count. Keep both inputs valid before
  // simulating either, including when a user reduces the number of lines.
  const lines = Number(sel("nLines").value);
  for (const id of ["assoc", "assocB"]) {
    const ways = sel(id);
    if (Number(ways.value) > lines) ways.value = String(lines);
    for (const option of ways.options) option.disabled = Number(option.value) > lines;
  }
  const kind = sel("accesses").value,
    addresses =
      kind === "cpu"
        ? frames.flatMap((f) =>
            f.event?.memory ? [f.event.memory.address] : [],
          )
        : cacheSamples[kind];
  const cfgA = cacheConfig("A"),
    cfgB = cacheConfig("B"),
    trace = simulateCache(addresses, cfgA),
    traceB = simulateCache(addresses, cfgB);
  cacheMax = trace.length;
  cacheAt = reset ? trace.length : Math.min(cacheAt, trace.length);
  const e = trace[cacheAt - 1],
    eB = traceB[cacheAt - 1];
  range("cacheCursor").max = String(trace.length);
  range("cacheCursor").value = String(cacheAt);
  range("cacheCursor").disabled = !trace.length;
  text("blockVal", cfgA.block);
  text("cacheShape", cacheDescribe(cfgA));
  text(
    "cacheKicker",
    cfgA.assoc === 1
      ? "DIRECT-MAPPED CACHE"
      : cfgA.assoc + "-WAY SET-ASSOCIATIVE CACHE",
  );
  text(
    "cacheTitle",
    e
      ? "0x" + hex(e.address) + " · " + (e.hit ? "Cache hit" : "Cache miss")
      : "Empty cache",
  );
  text("cachePos", "Access " + cacheAt + " / " + trace.length);
  const sum = cacheSummary(trace, cacheAt);
  text(
    "cacheTotals",
    sum.hits +
      (sum.hits === 1 ? " hit" : " hits") +
      " · " +
      sum.misses +
      (sum.misses === 1 ? " miss" : " misses"),
  );
  by("addressParts").replaceChildren(
    ...[
      ["Tag", e?.tag],
      [cfgA.assoc === 1 ? "Line" : "Set", e?.index],
      ["Offset", e ? e.address % cfgA.block : undefined],
    ].map(([k, v]) => {
      const n = el("div", "");
      n.append(
        el("small", String(k)),
        el("b", v === undefined ? "—" : String(v)),
      );
      return n;
    }),
  );
  text(
    "cacheReason",
    e
      ? "Block " +
          e.blockNumber +
          " maps to set " +
          e.set +
          (e.hit
            ? ", way " + e.way + ". The stored tag matches."
            : e.evicted === null
              ? ", way " + e.way + ". The way was empty."
              : ". Tag " +
                e.evicted +
                " in way " +
                e.evictedWay +
                " (block " +
                e.evictedBlock +
                ") was replaced by tag " +
                e.tag +
                " in way " +
                e.way +
                ".") +
          (e.missClass ? " Miss class: " + e.missClass + "." : "") +
          (e.policyInduced
            ? " The opposite replacement policy would have hit here."
            : "")
      : trace.length
        ? "No access has been applied."
        : "The current program makes no data accesses.",
  );
  by("cacheSequence").replaceChildren(
    ...trace
      .slice(Math.max(0, cacheAt - 12), Math.max(12, cacheAt))
      .map((r, j) =>
        el(
          "span",
          hex(r.address),
          "seq" +
            (r.hit ? " hit" : " miss") +
            (Math.max(0, cacheAt - 12) + j === cacheAt - 1 ? " sel" : ""),
        ),
      ),
  );
  const ways = by("cacheWays");
  ways.replaceChildren();
  if (e)
    for (let s = 0; s < e.wayTags.length; s++) {
      const row = el("div", "", "setRow" + (s === e.set ? " focused" : ""));
      row.append(el("small", "Set " + s));
      e.wayTags[s].forEach((tag, w) => {
        const cls = ["way"];
        if (tag === null) cls.push("empty");
        if (s === e.set) {
          if (w === e.way) cls.push(e.hit ? "hitNow" : "allocNow");
          if (e.evictedWay === w) cls.push("evictedNow");
        }
        const cell = el("div", "", cls.join(" "));
        cell.append(
          el("small", "W" + w + (tag === null ? " · empty" : "")),
          el("b", tag === null ? "—" : "tag " + tag),
        );
        row.append(cell);
      });
      ways.append(row);
    }
  else
    ways.append(
      el("p", "The cache is empty. Apply an access to fill it."),
    );
  const orderWrap = by("cacheOrderWrap");
  orderWrap.hidden = !e || e.wayTags[0].length < 2;
  if (!orderWrap.hidden && e) {
    const host = by("cacheOrder");
    host.replaceChildren(el("small", "Set " + e.set + ":"));
    e.setOrder.forEach((w, i) => {
      if (i) host.append(el("span", "→", "orderArrow"));
      host.append(
        el(
          "span",
          "W" + w + " · tag " + e.wayTags[e.set][w],
          "orderChip" + (i === 0 ? " next" : ""),
        ),
      );
    });
  }
  const cmp = by("cacheCompare");
  cmp.replaceChildren();
  for (const [name, cfg, tr] of [
    ["A", cfgA, trace],
    ["B", cfgB, traceB],
  ] as const) {
    const s = cacheSummary(tr, cacheAt),
      row = el("div", "", "cmpRow");
    row.append(
      el("b", name),
      el(
        "span",
        cacheDescribe(cfg) +
          " — " +
          s.hits +
          "/" +
          cacheAt +
          " hits (" +
          s.rate.toFixed(1) +
          "%) · misses: compulsory " +
          s.classes.compulsory +
          ", conflict " +
          s.classes.conflict +
          ", capacity " +
          s.classes.capacity,
      ),
    );
    cmp.append(row);
  }
  let firstDiff = -1;
  for (let i = 0; i < trace.length; i++)
    if (trace[i].hit !== traceB[i].hit) {
      firstDiff = i;
      break;
    }
  const note = el("p", "", "cmpDiff");
  note.textContent = !cacheAt
    ? "Advance the access slider (or the arrow keys) to compare outcomes."
    : firstDiff < 0
      ? "Both configurations hit on exactly the same accesses."
      : "First divergence at access " +
        (firstDiff + 1) +
        " (address 0x" +
        hex(trace[firstDiff].address) +
        "): A " +
        (trace[firstDiff].hit ? "hits" : "misses") +
        ", B " +
        (traceB[firstDiff].hit ? "hits" : "misses") +
        ". At the cursor, A " +
        (e!.hit ? "hits" : "misses (" + e!.missClass + ")") +
        " and B " +
        (eB!.hit ? "hits" : "misses (" + eB!.missClass + ")") +
        (e!.policyInduced
          ? "; this miss is induced by the replacement policy."
          : "") +
        ".";
  cmp.append(note);
  by("cacheLog").replaceChildren(
    ...trace
      .slice(0, cacheAt)
      .map((a) =>
        el(
          "li",
          "0x" +
            hex(a.address) +
            " · set " +
            a.set +
            " · tag " +
            a.tag +
            " · " +
            (a.hit
              ? "hit"
              : "miss (" +
                a.missClass +
                ")" +
                (a.evicted === null ? "" : " · evicted tag " + a.evicted)),
        ),
      ),
  );
}
let mode: Model = "race",
  ts = threadStart();
function threadDraw() {
  const dead = isDeadlocked(ts),
    done = threadDone(ts, mode);
  text(
    "threadTitle",
    dead ? "Deadlock detected" : done ? "Schedule complete" : "Interleaving",
  );
  const info = (t: Thread) =>
    ts.waiting[t]
      ? "Waiting for " + ts.waiting[t]
      : (operations(mode, t)[ts.pc[t]] ?? "Done");
  by("threadGrid").replaceChildren(
    ...[
      ["Thread A", info("A")],
      ["Thread B", info("B")],
      ["Shared counter", String(ts.shared)],
    ].map(([k, v]) => {
      const n = el("div", "");
      n.append(el("small", k), el("b", v));
      return n;
    }),
  );
  by("waitGraph").replaceChildren();
  if (mode !== "race") {
    const svg = sv("svg", {
      viewBox: "0 0 340 66",
      role: "img",
      "aria-label":
        "Wait-for graph. " +
        (["A", "B"] as const)
          .map((t) =>
            ts.waiting[t]
              ? t + " waits for " + ts.waiting[t]
              : t + " is not waiting",
          )
          .join(". "),
    });
    for (const [t, x] of [
      ["A", 28],
      ["B", 310],
    ] as const) {
      svg.append(
        sv("circle", {
          cx: x,
          cy: 33,
          r: 17,
          fill: "#345648",
          stroke: "#b3e4c4",
        }),
        sv("text", { x, y: 38, fill: "white", "text-anchor": "middle" }, t),
      );
      if (ts.waiting[t]) {
        const a = t === "A";
        svg.append(
          sv("path", {
            d: a
              ? "M46 24 H291 l-8 -5 m8 5 -8 5"
              : "M292 43 H47 l8 -5 m-8 5 8 5",
            stroke: "#f5c27b",
            fill: "none",
            "stroke-width": 2,
          }),
        );
      }
    }
    by("waitGraph").append(
      svg,
      el(
        "span",
        "Locks · X: " +
          (ts.locks.X ?? "free") +
          (mode === "deadlock" ? " · Y: " + (ts.locks.Y ?? "free") : ""),
        "wordBits",
      ),
    );
  }
  text(
    "threadReason",
    ts.events.at(-1)?.detail ??
      "Choose a runnable thread to execute exactly one operation.",
  );
  text("eventN", ts.events.length + " events");
  by("threadLog").replaceChildren(...ts.events.map((e) => el("li", e.detail)));
  if (!ts.events.length) by("threadLog").append(el("li", "No thread has run."));
  disabled("schedA", !!ts.waiting.A || ts.pc.A >= operations(mode, "A").length);
  disabled("schedB", !!ts.waiting.B || ts.pc.B >= operations(mode, "B").length);
  const outcomes = enumerateRace();
  text(
    "threadInsight",
    mode === "race"
      ? "One counter, 20 possible schedules"
      : mode === "mutex"
        ? "One critical section at a time"
        : "Two locks, two acquisition orders",
  );
  text(
    "threadExplain",
    mode === "race"
      ? outcomes[1] +
          " schedules finish at 1 and " +
          outcomes[2] +
          " finish at 2. A read, local add and write are three distinct operations per thread."
      : mode === "mutex"
        ? "A waiting thread retries its lock after release. Both increments commit when both threads finish."
        : "A holds X while B holds Y. The wait-for graph forms a cycle if each then requests the other lock.",
  );
}
function tabTo(id: string) {
  stop();
  tab = id;
  for (const k of ["cpu", "cache", "threads"]) by(k + "View").hidden = k !== id;
  document
    .querySelectorAll<HTMLButtonElement>("[data-tab]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.tab === id)),
    );
  text(
    "pageTitle",
    id === "cpu"
      ? "Instruction workbench"
      : id === "cache"
        ? "Cache workbench"
        : "Thread scheduler",
  );
  text(
    "sectionLabel",
    id === "cpu"
      ? "COMPUTER ARCHITECTURE"
      : id === "cache"
        ? "MEMORY HIERARCHY"
        : "CONCURRENT SYSTEMS",
  );
  text(
    "subtitle",
    id === "cpu"
      ? "Follow one instruction from its encoded word to the state it changes."
      : id === "cache"
        ? "Choose geometry and replacement, then follow each address through both caches."
        : "Choose which thread runs next and inspect the shared state it leaves behind.",
  );
}
Object.entries(names).forEach(([key, name]) =>
  sel("preset").append(option(key, name)),
);
sel("preset").onchange = () => {
  const id = sel("preset").value;
  load(id === "custom" ? customSource! : FIXTURES[id], id);
  by("editor").hidden = true;
};
for (const [id, delta] of [
  ["step", 1],
  ["back", -1],
] as const)
  by(id).onclick = () => {
    stop();
    seek(index + delta);
  };
by("reset").onclick = () => {
  stop();
  memoryPage = 0;
  seek(0);
};
by("finish").onclick = () => {
  stop();
  seek(frames.length - 1);
};
range("cursor").oninput = () => {
  stop();
  seek(Number(range("cursor").value));
};
by("play").onclick = () => {
  if (timer) return stop();
  if (index === frames.length - 1) seek(0);
  text("play", "Pause");
  timer = window.setInterval(() => {
    seek(index + 1);
    if (index === frames.length - 1) stop();
  }, 480);
};
sel("memPage").onchange = () => {
  memoryPage = Number(sel("memPage").value);
  drawCPU();
};
by("edit").onclick = () => {
  stop();
  by("editor").hidden = false;
  by<HTMLTextAreaElement>("sourceInput").value = source;
  text("editorMsg", "");
  by("shareUrl").hidden = true;
  by("sourceInput").focus();
};
by("closeEdit").onclick = () => {
  by("editor").hidden = true;
  by("edit").focus();
};
by("assemble").onclick = () => {
  try {
    load(by<HTMLTextAreaElement>("sourceInput").value, "custom");
    text("editorMsg", "Assembled. Ready to step.");
  } catch (e) {
    text("editorMsg", (e as Error).message);
  }
};
by("share").onclick = () => {
  try {
    const s = by<HTMLTextAreaElement>("sourceInput").value;
    assemble(s);
    const frag = "#program=" + encodeURIComponent(s);
    if (frag.length > 2048)
      throw Error("Share link exceeds 2048 encoded characters.");
    if (!/^https?:$/.test(location.protocol))
      throw Error("Open the hosted workbench to share an HTTPS link.");
    const url = new URL(location.pathname, location.origin);
    url.hash = frag;
    range("shareUrl").value = url.href;
    by("shareUrl").hidden = false;
    range("shareUrl").select();
    text("editorMsg", "Copy the link. The fragment contains the assembly.");
  } catch (e) {
    text("editorMsg", (e as Error).message);
  }
};
document
  .querySelectorAll<HTMLButtonElement>("[data-tab]")
  .forEach((b) => (b.onclick = () => tabTo(b.dataset.tab!)));
by<HTMLButtonElement>("guideBtn").onclick = () => {
  stop();
  by<HTMLDialogElement>("guide").showModal();
};
by("closeGuide").onclick = () => by<HTMLDialogElement>("guide").close();
document.querySelector<HTMLAnchorElement>(".brand")!.onclick = (e) => {
  e.preventDefault();
  tabTo("cpu");
};
by("downloadSource").onclick = () => {
  const blob = URL.createObjectURL(
    new Blob([CORE_SOURCE], { type: "text/plain" }),
  );
  const a = document.createElement("a");
  a.href = blob;
  a.download = "machine-room-core.txt";
  a.click();
  setTimeout(() => URL.revokeObjectURL(blob), 1000);
};
for (const id of [
  "block",
  "nLines",
  "accesses",
  "assoc",
  "policy",
  "assocB",
  "policyB",
])
  by(id).addEventListener(id === "block" ? "input" : "change", () =>
    updateCache(true),
  );
range("cacheCursor").oninput = () => {
  cacheAt = Number(range("cacheCursor").value);
  updateCache();
};
sel("threadMode").onchange = () => {
  mode = sel("threadMode").value as Model;
  ts = threadStart();
  threadDraw();
};
by("threadReset").onclick = () => {
  ts = threadStart();
  threadDraw();
};
for (const t of ["A", "B"] as const)
  by("sched" + t).onclick = () => {
    ts = advance(ts, mode, t);
    threadDraw();
  };
by("witness").onclick = () => {
  ts = threadStart();
  const schedule =
    mode === "race" ? "ABABAB" : mode === "mutex" ? "ABAAAABBBBB" : "ABAB";
  for (const t of schedule) ts = advance(ts, mode, t as Thread);
  threadDraw();
};
document.addEventListener("keydown", (e) => {
  if (
    by<HTMLDialogElement>("guide").open ||
    (e.target as HTMLElement).closest("input,textarea,select,button,summary") ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey
  )
    return;
  if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
  const dir = e.key === "ArrowLeft" ? -1 : 1;
  if (tab === "cpu") {
    e.preventDefault();
    stop();
    seek(index + dir);
  } else if (tab === "cache") {
    e.preventDefault();
    cacheAt = Math.max(0, Math.min(cacheMax, cacheAt + dir));
    updateCache();
  }
});
listing();
drawCPU();
updateCache(true);
threadDraw();
by("isaRef").replaceChildren(
  ...ISA_TABLE.map((e) => {
    const row = el("div", "", "isaRow");
    row.append(
      el("b", e.mnemonic),
      el(
        "span",
        "opcode " +
          (e.opcode === 15 ? "F" : String(e.opcode)) +
          " · " +
          e.assembly,
      ),
      el(
        "span",
        (e.registerEffects === "None." ? "" : e.registerEffects + " ") +
          e.memoryEffects +
          " " +
          e.flagDetail,
      ),
    );
    return row;
  }),
);
function loadFragment() {
  if (!location.hash.startsWith("#program=")) return;
  try {
    if (location.hash.length > 2048) throw Error("Share link exceeds limit");
    load(decodeURIComponent(location.hash.slice(9)), "custom");
    tabTo("cpu");
    by("editor").hidden = true;
    text("notice", "");
  } catch (e) {
    text("notice", "Shared program rejected. " + (e as Error).message);
  }
}

window.addEventListener("hashchange", loadFragment);
loadFragment();
