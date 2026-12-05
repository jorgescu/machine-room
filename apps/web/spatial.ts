import drawing from "./datapath.json";
export function spatial(root: HTMLElement, keys: string[]) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "-68 -27 136 54");
  svg.setAttribute("width", "100%");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Conceptual blocks • " + keys.join(", "));
  const links = keys
    .map((k) => drawing.routes[k as keyof typeof drawing.routes])
    .filter(Boolean);
  const active = links.flat();
  const project = ([x, y, z]: number[]) => [x + y * 0.32, -0.76 * y - z];
  const centers = Object.fromEntries(
    drawing.blocks.map((b) => [
      b.id,
      project(b.v[0].map((_, i) => b.v.reduce((a, p) => a + p[i], 0) / 8)),
    ]),
  );
  function el(tag: string, attrs: Record<string, string>) {
    const node = document.createElementNS(svg.namespaceURI, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    svg.append(node);
    return node;
  }
  for (const [a, b] of links)
    el("polyline", {
      points: [centers[a], centers[b]].join(" "),
      stroke: "#a6f1c7",
      fill: "none",
      "stroke-width": ".5",
    });
  for (const b of drawing.blocks) {
    for (const f of [2, 3, 0])
      el("polygon", {
        points: b.f[f].map((i) => project(b.v[i])).join(" "),
        stroke: "#11232b",
        "stroke-width": ".23",
        fill:
          f === 0 ? (active.includes(b.id) ? "#a6f1c7" : "#a2b0bb") : "#3c646a",
      });
    el("text", {
      x: String(centers[b.id][0]),
      y: String(centers[b.id][1] - 1),
      "font-size": "3.1",
      "text-anchor": "middle",
      fill: "#102324",
      "data-active": String(active.includes(b.id)),
    }).textContent = b.id;
  }
  root.replaceChildren(svg);
}
