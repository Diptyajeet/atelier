import { Path, Shape, Vector2 } from "three";

/** Signed distance: negative inside the shape. */
export type Distance = (x: number, y: number) => number;

export const circle =
  (cx: number, cy: number, r: number): Distance =>
  (x, y) =>
    Math.hypot(x - cx, y - cy) - r;

/** A bar with round ends that may have different sizes. */
export const bar =
  (ax: number, ay: number, ra: number, bx: number, by: number, rb: number): Distance =>
  (x, y) => {
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - ax - dx * t, y - ay - dy * t) - (ra + (rb - ra) * t);
  };

/** Joins shapes with a flowing fillet of about `k` millimetres. */
export const join =
  (k: number, ...parts: Distance[]): Distance =>
  (x, y) =>
    parts
      .map((p) => p(x, y))
      .reduce((a, b) => {
        const h = Math.max(k - Math.abs(a - b), 0) / k;
        return Math.min(a, b) - (h * h * k) / 4;
      });

export const cut =
  (k: number, from: Distance, ...tools: Distance[]): Distance =>
  (x, y) =>
    tools.reduce(
      (a, tool) => {
        const b = -tool(x, y);
        const h = Math.max(k - Math.abs(a - b), 0) / k;
        return Math.max(a, b) + (h * h * k) / 4;
      },
      from(x, y),
    );

/** Traces the edge of a distance field into a shape that can be extruded. */
export function trace(field: Distance, size: number, step = 0.24): Shape[] {
  const n = Math.ceil((size * 2) / step) + 1;
  const values = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) values[j * n + i] = field(i * step - size, j * step - size);
  const next = new Map<string, { key: string; point: Vector2 }>();
  const points = new Map<string, Vector2>();
  const edge = (i: number, j: number, horizontal: boolean) => {
    const key = `${horizontal ? "h" : "v"}${i},${j}`;
    if (!points.has(key)) {
      const a = values[j * n + i]!;
      const b = horizontal ? values[j * n + i + 1]! : values[(j + 1) * n + i]!;
      const t = a / (a - b);
      points.set(key, new Vector2((i + (horizontal ? t : 0)) * step - size, (j + (horizontal ? 0 : t)) * step - size));
    }
    return key;
  };
  const link = (from: string, to: string) => next.set(from, { key: to, point: points.get(to)! });
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const code =
        (values[j * n + i]! < 0 ? 1 : 0) |
        (values[j * n + i + 1]! < 0 ? 2 : 0) |
        (values[(j + 1) * n + i + 1]! < 0 ? 4 : 0) |
        (values[(j + 1) * n + i]! < 0 ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const bottom = () => edge(i, j, true);
      const right = () => edge(i + 1, j, false);
      const top = () => edge(i, j + 1, true);
      const left = () => edge(i, j, false);
      // The inside stays on the left, so outer edges run counterclockwise.
      const moves: Record<number, [() => string, () => string][]> = {
        1: [[bottom, left]],
        2: [[right, bottom]],
        3: [[right, left]],
        4: [[top, right]],
        5: [
          [bottom, left],
          [top, right],
        ],
        6: [[top, bottom]],
        7: [[top, left]],
        8: [[left, top]],
        9: [[bottom, top]],
        10: [
          [left, top],
          [right, bottom],
        ],
        11: [[right, top]],
        12: [[left, right]],
        13: [[bottom, right]],
        14: [[left, bottom]],
      };
      for (const [from, to] of moves[code]!) link(from(), to());
    }
  }
  const loops: Vector2[][] = [];
  while (next.size) {
    const [start] = next.keys();
    const loop: Vector2[] = [];
    let key = start!;
    while (next.has(key)) {
      const step_ = next.get(key)!;
      next.delete(key);
      loop.push(step_.point);
      key = step_.key;
    }
    loops.push(tidy(loop, step * 0.35));
  }
  const area = (loop: Vector2[]) => loop.reduce((s, p, i) => s + p.cross(loop[(i + 1) % loop.length]!), 0) / 2;
  const outer = loops.filter((l) => l.length > 2 && area(l) > 0.05);
  const holes = loops.filter((l) => l.length > 2 && area(l) < -0.05);
  return outer.map((loop) => {
    const shape = new Shape(loop);
    for (const h of holes) if (contains(loop, h[0]!)) shape.holes.push(new Path(h));
    return shape;
  });
}

/** Drops points that crowd together, which would spoil the bevel. */
function tidy(loop: Vector2[], gap: number): Vector2[] {
  const out: Vector2[] = [];
  for (const p of loop) if (!out.length || p.distanceTo(out[out.length - 1]!) > gap) out.push(p);
  while (out.length > 3 && out[0]!.distanceTo(out[out.length - 1]!) <= gap) out.pop();
  return out;
}

function contains(loop: Vector2[], p: Vector2): boolean {
  let inside = false;
  loop.forEach((a, i) => {
    const b = loop[(i + 1) % loop.length]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  });
  return inside;
}
