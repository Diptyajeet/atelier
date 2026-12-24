import { BufferGeometry, Float32BufferAttribute, Shape, Vector2 } from "three";
import type { Dimensions } from "../dimensions.ts";
import {
  bevelled,
  lathe,
  loft,
  merge,
  moved,
  plate,
  POLISHED,
  turned,
  withBrush,
  type BrushAt,
  type Loop,
  type Point,
} from "../mesh.ts";

/**
 * The face as a polar mesh that is fine enough to carry light per vertex, with
 * the seconds dial cut out of it.
 */
export function buildDial(d: Dimensions): BufferGeometry {
  const { x, y, r } = d.seconds;
  const rings = 26;
  const spokes = 180;
  const position: number[] = [];
  const point = (ring: number, spoke: number): [number, number] => {
    const radius = 0.62 + (d.dialRadius - 0.62) * (ring / rings);
    const a = (spoke / spokes) * Math.PI * 2;
    return [Math.cos(a) * radius, Math.sin(a) * radius];
  };
  const inside = ([px, py]: readonly [number, number]) => Math.hypot(px - x, py - y) < r;
  const push = (...points: (readonly [number, number])[]) => {
    for (const [px, py] of points) position.push(px, py, 0);
  };
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < spokes; j++) {
      const quad = [point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)] as const;
      for (const [a, b, c] of [
        [quad[0], quad[1], quad[2]],
        [quad[0], quad[2], quad[3]],
      ] as const) {
        const cut = clipOutside([a, b, c], inside, x, y, r);
        for (let k = 1; k < cut.length - 1; k++) push(cut[0]!, cut[k]!, cut[k + 1]!);
      }
    }
  }
  const face = new BufferGeometry();
  face.setAttribute("position", new Float32BufferAttribute(position, 3));
  face.setAttribute(
    "normal",
    new Float32BufferAttribute(
      position.map((_, i) => (i % 3 === 2 ? 1 : 0)),
      3,
    ),
  );
  withBrush(face, POLISHED);
  const rim = lathe(
    [
      { r: 0.62, z: -0.4 },
      { r: d.dialRadius, z: -0.4 },
      { r: d.dialRadius, z: -0.001 },
    ],
    { segments: 96 },
  );
  return merge([face, rim]);
}

/** Cuts the part of a triangle that lies inside the seconds circle. */
function clipOutside(
  triangle: readonly (readonly [number, number])[],
  inside: (p: readonly [number, number]) => boolean,
  x: number,
  y: number,
  r: number,
): [number, number][] {
  const out: [number, number][] = [];
  triangle.forEach((a, i) => {
    const b = triangle[(i + 1) % 3]!;
    if (!inside(a)) out.push([a[0], a[1]]);
    if (inside(a) !== inside(b)) {
      let low = 0;
      let high = 1;
      for (let k = 0; k < 24; k++) {
        const middle = (low + high) / 2;
        const p = [a[0] + (b[0] - a[0]) * middle, a[1] + (b[1] - a[1]) * middle] as const;
        if (inside(p) === inside(a)) low = middle;
        else high = middle;
      }
      const px = a[0] + (b[0] - a[0]) * low - x;
      const py = a[1] + (b[1] - a[1]) * low - y;
      const scale = r / Math.hypot(px, py);
      out.push([x + px * scale, y + py * scale]);
    }
  });
  return out;
}

export function buildSecondsDial(d: Dimensions): BufferGeometry {
  const { x, y, r } = d.seconds;
  const floorRings = Array.from({ length: 9 }, (_, i) => ({ r: r - 0.24 - ((r - 0.5) * i) / 8, z: -0.2 }));
  return moved(
    lathe([{ r: r + 0.06, z: -0.006 }, { r: r - 0.02, z: -0.006, fillet: 0.03 }, ...floorRings], { segments: 96 }),
    x,
    y,
  );
}

const rectangle = (w: number, y0: number, y1: number): Point[] => [
  [-w / 2, y0],
  [w / 2, y0],
  [w / 2, y1],
  [-w / 2, y1],
];

/** Flat ink, printed a few microns above the dial. */
export function buildPrinting(d: Dimensions, markers: string): BufferGeometry {
  const s = d.scale;
  const ink = 0.012;
  const flat = (points: Point[], z = ink) => plate(shapeOf(points), z - 0.004, z, 0);
  const parts: BufferGeometry[] = [];
  const outer = d.opening - 0.5 * s;
  for (let i = 0; i < 60; i++) {
    const hour = i % 5 === 0;
    const width = hour ? 0.16 : 0.075;
    const length = hour ? 0.95 : 0.7;
    parts.push(turned(flat(rectangle(width * s, outer - length * s, outer)), (-i / 60) * Math.PI * 2));
  }
  if (markers === "printed") {
    for (let i = 0; i < 12; i++) {
      if (i === 6) continue;
      const long = i % 3 === 0 ? 3.4 : 2.7;
      const w = i % 3 === 0 ? 0.62 : 0.42;
      parts.push(turned(flat(rectangle(w * s, outer - (1.6 + long) * s, outer - 1.6 * s)), (-i / 12) * Math.PI * 2));
    }
  }
  const { x, y, r } = d.seconds;
  for (let i = 0; i < 60; i++) {
    const strong = i % 5 === 0;
    const bar = flat(rectangle((strong ? 0.11 : 0.05) * s, r - (strong ? 0.95 : 0.7) * s, r - 0.42 * s), -0.2 + ink);
    parts.push(moved(turned(bar, (-i / 60) * Math.PI * 2), x, y));
  }
  return merge(parts);
}

const shapeOf = (points: readonly Point[]) => new Shape(points.map(([a, b]) => new Vector2(a, b)));

export function buildMarkers(d: Dimensions, markers: string): BufferGeometry | null {
  if (markers === "printed") return null;
  const s = d.scale;
  const parts: BufferGeometry[] = [];
  const outer = d.opening - 1.85 * s;
  for (let hour = 1; hour <= 12; hour++) {
    if (hour === 6) continue;
    const angle = (-hour / 12) * Math.PI * 2;
    const pieces: BufferGeometry[] = [];
    if (markers === "roman") {
      pieces.push(...roman(hour, outer, s));
    } else if (markers === "wedge") {
      const long = (hour % 3 === 0 ? 4.0 : 3.3) * s;
      const wide = (hour === 12 ? 1.75 : hour % 3 === 0 ? 1.3 : 1.05) * s;
      pieces.push(
        roof(
          [
            [outer - long, 0.12 * s],
            [outer, wide / 2],
          ],
          0,
          0.12,
          0.52,
        ),
      );
    } else {
      const long = (hour % 3 === 0 ? 3.5 : 2.9) * s;
      const wide = 0.74 * s;
      for (const x of hour === 12 ? [-0.52 * s, 0.52 * s] : [0]) {
        pieces.push(moved(bevelled(rectangle(wide, outer - long, outer), 0, 0.46, 0.2 * s, topBrushed, 0.24), x, 0));
      }
    }
    parts.push(...pieces.map((g) => turned(g, angle)));
  }
  return merge(parts);
}

const topBrushed: BrushAt = (_, n) => (n.z > 0.95 ? [0, 0.55, 0, 1] : [0, 0, 0, n.z < 0.3 ? 0.55 : 1]);

/** Numerals built from bevelled bars, upright along the radius. */
function roman(hour: number, outer: number, s: number): BufferGeometry[] {
  const text = ["I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"][hour - 1]!;
  const h = 2.9 * s;
  const y0 = outer - h;
  const thick = 0.42 * s;
  const thin = 0.2 * s;
  const gap = 0.34 * s;
  const widths: Record<string, number> = { I: thick, V: 1.75 * s, X: 1.75 * s };
  const total = [...text].reduce((sum, c) => sum + widths[c]!, 0) + gap * (text.length - 1);
  let x = -total / 2;
  const parts: BufferGeometry[] = [];
  const stroke = (x0: number, ya: number, x1: number, yb: number, w: number) => {
    const points: Point[] = [
      [x0 - w / 2, ya],
      [x0 + w / 2, ya],
      [x1 + w / 2, yb],
      [x1 - w / 2, yb],
    ];
    parts.push(bevelled(points, 0, 0.36, Math.min(0.09, w * 0.4) * s, POLISHED));
  };
  for (const c of text) {
    const w = widths[c]!;
    if (c === "I") stroke(x + w / 2, y0, x + w / 2, outer, thick);
    if (c === "V") {
      stroke(x + w / 2, y0, x + thick / 2, outer, thick);
      stroke(x + w / 2, y0, x + w - thin / 2, outer, thin);
    }
    if (c === "X") {
      stroke(x + w - thick / 2, y0, x + thick / 2, outer, thick);
      stroke(x + thin / 2, y0, x + w - thin / 2, outer, thin);
    }
    x += w + gap;
  }
  // One serif bar top and bottom ties each numeral together.
  parts.push(bevelled(rectangle(total + 0.25 * s, y0 - 0.02, y0 + 0.15 * s), 0, 0.3, 0.05, POLISHED));
  parts.push(bevelled(rectangle(total + 0.25 * s, outer - 0.15 * s, outer + 0.02), 0, 0.3, 0.05, POLISHED));
  return parts;
}

/**
 * A long part with a ridge down the middle. Stations are [distance, half width]
 * from tail to tip. One side is brushed and the other polished, so one of them
 * is always bright and the hand stays readable.
 */
export function roof(
  stations: readonly Point[],
  z0: number,
  side: number,
  ridge: number,
  split = false,
): BufferGeometry {
  const widest = Math.max(...stations.map((p) => p[1]));
  const loops: Loop[] = stations.map(([y, w]) => {
    const crest = z0 + side + (ridge - side) * Math.min(1, w / widest);
    return [
      [w, y, z0],
      [w, y, z0 + side],
      [0, y, crest],
      [-w, y, z0 + side],
      [-w, y, z0],
    ];
  });
  return loft(loops.reverse(), (_, n) => (split && n.z > 0.2 && n.x < 0 ? [0, 0.8, 0, 1] : [0, 0, 0, 1]), {
    crease: 0.12,
  });
}

export interface HandShape {
  length: number;
  tail: number;
  /** Half width at the widest point, used for the analytic shadow. */
  halfWidth: number;
  /** Height of the underside above the dial. */
  height: number;
}

export function handShapes(d: Dimensions, hands: string): Record<"hour" | "minute" | "second", HandShape> {
  const s = d.scale;
  const width = hands === "dauphine" ? [0.98, 0.78] : hands === "leaf" ? [0.92, 0.72] : [0.52, 0.44];
  return {
    hour: { length: 8.7 * s, tail: 2.2 * s, halfWidth: width[0]! * s, height: 0.72 },
    minute: { length: 13.3 * s, tail: 2.6 * s, halfWidth: width[1]! * s, height: 1.12 },
    second: { length: 3.1 * s, tail: 1.1 * s, halfWidth: 0.1 * s, height: 0.18 },
  };
}

export function buildHand(d: Dimensions, hands: string, which: "hour" | "minute"): BufferGeometry {
  const { length, tail, halfWidth: w, height: z } = handShapes(d, hands)[which];
  const s = d.scale;
  const hubRadius = (which === "hour" ? 1.15 : 0.95) * s;
  const hub = lathe(
    [
      { r: hubRadius, z: z - 0.02 },
      { r: hubRadius, z: z + 0.27, fillet: 0.07 },
      { r: hubRadius - 0.28, z: z + 0.3, fillet: 0.05 },
      { r: 0.3, z: z + 0.3 },
    ],
    { segments: 48 },
  );
  let blade: BufferGeometry;
  if (hands === "baton") {
    const points: Point[] = [
      [-w, -tail],
      [w, -tail],
      [w * 0.86, length - w * 1.6],
      [0, length],
      [-w * 0.86, length - w * 1.6],
    ];
    blade = bevelled(points, z, z + 0.24, w * 0.42, (_, n) => (n.z > 0.95 ? [0, 0.8, 0, 1] : [0, 0, 0, 1]), 0.15);
  } else if (hands === "leaf") {
    const stations: Point[] = Array.from({ length: 41 }, (_, i) => {
      const t = i / 40;
      const y = -tail + (length + tail) * t;
      const swell = Math.sin(Math.PI * Math.pow(Math.max(0, y) / length, 0.72));
      const neck = 0.16 * s * (y < 0 ? 1 : 1 - y / length);
      return [y, Math.max(0.012, neck + (w - 0.1 * s) * Math.max(0, swell) * (y > 0 ? 1 : 0))];
    });
    blade = roof(stations, z, 0.07, 0.27, true);
  } else {
    blade = roof(
      [
        [-tail, 0.1 * s],
        [1.35 * s, w],
        [length, 0.02],
      ],
      z,
      0.06,
      0.3,
      true,
    );
  }
  return merge([blade, hub]);
}

export function buildSecondHand(d: Dimensions): BufferGeometry {
  const s = d.scale;
  const { length, tail, height: z } = handShapes(d, "baton").second;
  const blade = bevelled(
    [
      [-0.16 * s, -tail],
      [0.16 * s, -tail],
      [0.09 * s, 0],
      [0.03 * s, length],
      [-0.03 * s, length],
      [-0.09 * s, 0],
    ],
    z - 0.05,
    z + 0.07,
    0.02,
  );
  const hub = lathe(
    [
      { r: 0.42 * s, z: z - 0.1 },
      { r: 0.42 * s, z: z + 0.16, fillet: 0.08 },
      { r: 0.0001, z: z + 0.2 },
    ],
    { segments: 32 },
  );
  return merge([blade, hub]);
}

/** The polished cap that ends the hand stack. */
export function buildHandCap(d: Dimensions): BufferGeometry {
  const s = d.scale;
  return lathe(
    [
      { r: 0.52 * s, z: 1.0 },
      { r: 0.52 * s, z: 1.56, fillet: 0.12 },
      { r: 0.0001, z: 1.66 },
    ],
    { segments: 40 },
  );
}
