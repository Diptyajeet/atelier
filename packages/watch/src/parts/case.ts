import { Matrix4, type BufferGeometry } from "three";
import type { Dimensions } from "../dimensions.ts";
import { around, bevelled, lathe, loft, merge, place, type Corner, type Loop, type Point } from "../mesh.ts";

/** How brushed each family of surface is for the three finishes. */
export function finishAmounts(finish: string) {
  if (finish === "polished") return { broad: 0, edge: 0 };
  if (finish === "brushed") return { broad: 1, edge: 0.7 };
  return { broad: 1, edge: 0 };
}

export function buildCase(d: Dimensions, finish: string): BufferGeometry {
  const { broad, edge } = finishAmounts(finish);
  const R = d.caseRadius;
  const middle = lathe(
    [
      { r: R - 1.9, z: d.caseBottom, fillet: 0.1, brushed: edge },
      { r: R - 0.75, z: d.caseBottom + 0.12, fillet: 0.12, brushed: edge },
      { r: R - 0.04, z: d.caseBottom + 0.85, fillet: 0.14, brushed: broad },
      { r: R, z: -2.2, fillet: 6, brushed: broad },
      { r: R - 0.04, z: 0.0, fillet: 0.1, brushed: edge },
      { r: R - 0.7, z: 0.66, fillet: 0.08, brushed: edge },
      { r: R - 0.74, z: 0.62, brushed: edge },
      { r: R - 0.98, z: 0.62, brushed: edge },
      { r: R - 1.0, z: d.caseTop, brushed: edge },
      { r: R - 2.6, z: d.caseTop, brushed: edge },
      { r: R - 2.6, z: d.caseBottom, brushed: edge },
    ],
    { segments: 192, open: (r, z) => (r < R - 1.2 || (r < R - 0.73 && z > 0) ? 0.12 : 1) },
  );
  const lugs: BufferGeometry[] = [];
  for (const sx of [1, -1]) for (const sy of [1, -1]) lugs.push(lug(d, sx, sy, broad, edge));
  return merge([middle, ...lugs]);
}

/** One lug, swept from inside the case to a rounded, downturned tip. */
function lug(d: Dimensions, sx: number, sy: number, broad: number, edge: number): BufferGeometry {
  const w = d.lugWidth;
  const x0 = d.strapWidth / 2 + 0.15 + w / 2;
  const tipY = d.lugToLug / 2;
  const k = tipY / 23;
  // y, z of the top edge, z of the underside
  const spine: [number, number, number][] = [
    [13.3 * k, 0.4, -4.4],
    [14.8 * k, 0.34, -4.4],
    [16.2 * k, 0.16, -4.5],
    [18.2 * k, -0.42, -4.75],
    [20.0 * k, -1.4, -5.15],
    [21.4 * k, -2.55, -5.6],
    [22.3 * k, -3.6, -5.95],
    [22.8 * k, -4.45, -6.05],
    [23.0 * k, -5.2, -5.85],
  ];
  const fine = resample(spine, 26);
  const loops: Loop[] = fine.map(([y, top, bottom], i) => {
    const t = i / (fine.length - 1);
    const half = (w / 2) * (1 - 0.1 * t);
    const outer = 0.62 - 0.12 * t;
    const inner = 0.2;
    const height = Math.max(0.1, top - bottom);
    const co = Math.min(outer, height * 0.4);
    const ci = Math.min(inner, height * 0.3);
    // Counterclockwise seen from the tip; the outer edge has the wide bevel.
    const section: Point[] = [
      [-half + ci, top],
      [-half, top - ci],
      [-half, bottom + ci],
      [-half + ci, bottom],
      [half - ci, bottom],
      [half, bottom + ci],
      [half, top - co],
      [half - co, top],
    ];
    const loop = section.map(([x, z]) => [sx * (x0 + x), sy * y, z] as const);
    return sx * sy > 0 ? loop.reverse() : loop;
  });
  return loft(
    loops,
    (p, n) => {
      const bevel = Math.abs(n.x) > 0.25 && Math.abs(n.x) < 0.95;
      if (Math.abs(n.x) >= 0.95) return [0, broad, 0, Math.abs(p.x) < d.strapWidth / 2 + 0.3 ? 0.35 : 1];
      const amount = bevel ? edge : broad;
      // Lines follow the lug from the case down to its tip.
      const length = Math.hypot(n.y, n.z) || 1;
      const inward = Math.min(1, Math.max(0.35, (Math.hypot(p.x, p.y) - d.caseRadius + 2) / 2));
      return [
        0,
        (n.z / length) * amount,
        (-n.y / length) * amount,
        Math.abs(p.x) < d.strapWidth / 2 + 0.3 ? 0.35 : inward,
      ];
    },
    { crease: 0.35 },
  );
}

/** Smooth interpolation through every control row (Catmull-Rom). */
export function resample<T extends number[]>(rows: readonly T[], count: number): T[] {
  return Array.from({ length: count }, (_, i) => {
    const t = (i / (count - 1)) * (rows.length - 1);
    const a = Math.min(rows.length - 2, Math.floor(t));
    const f = t - a;
    const p = [rows[Math.max(0, a - 1)]!, rows[a]!, rows[a + 1]!, rows[Math.min(rows.length - 1, a + 2)]!];
    return p[1]!.map((_, c) => {
      const [p0, p1, p2, p3] = p.map((row) => row[c]!) as [number, number, number, number];
      return (
        0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f ** 3)
      );
    }) as T;
  });
}

export function buildBezel(d: Dimensions, bezel: string, finish: string): BufferGeometry {
  const { edge } = finishAmounts(finish);
  const R = d.caseRadius;
  const inner = d.crystalRadius + 0.06;
  const z = d.caseTop - 0.06;
  const top = d.bezelTop;
  const inside: Corner[] = [
    { r: inner, z: top - 0.12, fillet: 0.05, brushed: 0 },
    { r: inner, z: z },
  ];
  if (bezel === "stepped") {
    return lathe(
      [
        { r: R - 0.88, z, brushed: edge },
        { r: R - 0.88, z: z + 0.62, fillet: 0.08, brushed: edge },
        { r: R - 1.25, z: z + 0.7, fillet: 0.03, brushed: edge },
        { r: R - 1.27, z: z + 1.12, fillet: 0.08, brushed: edge },
        { r: R - 1.72, z: z + 1.2, fillet: 0.03, brushed: edge },
        { r: R - 1.74, z: top - 0.05, fillet: 0.08, brushed: edge },
        { r: inner + 0.05, z: top, fillet: 0.06, brushed: 0 },
        ...inside,
      ],
      { segments: 192 },
    );
  }
  const upper: Corner[] = [
    { r: R - 0.88, z: z + 0.5, fillet: 0.14, brushed: edge },
    { r: R - 1.24, z: z + 1.12, fillet: 1.1, brushed: edge },
    { r: inner + 0.22, z: top, fillet: 0.16, brushed: edge },
    ...inside,
  ];
  if (bezel === "coin") {
    const ribs = 120;
    const points: Point[] = [];
    for (let i = 0; i < ribs * 6; i++) {
      const a = (i / (ribs * 6)) * Math.PI * 2;
      const r = R - 0.96 + 0.13 * Math.sqrt(Math.abs(Math.sin((a * ribs) / 2)));
      points.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    const ring = bevelled(points, z, z + 0.72, 0.1, () => [0, 0, 0, 1], 0.1, false);
    return merge([
      ring,
      lathe(
        [
          { r: R - 1.1, z: z + 0.6, brushed: edge },
          { r: R - 1.1, z: z + 0.86, fillet: 0.08, brushed: edge },
          { r: inner + 0.22, z: top, fillet: 0.3, brushed: edge },
          ...inside,
        ],
        { segments: 192 },
      ),
    ]);
  }
  return lathe([{ r: R - 0.88, z, brushed: edge }, ...upper], { segments: 192 });
}

/** The sloped ring between dial and crystal. */
export function buildInnerRing(d: Dimensions): BufferGeometry {
  return lathe(
    [
      { r: d.opening + 0.95, z: 1.93, brushed: 0.8 },
      { r: d.opening + 0.72, z: 1.93, fillet: 0.05, brushed: 0.85 },
      { r: d.opening, z: 0.1, fillet: 0.04, brushed: 0.4 },
      { r: d.opening, z: 0.01 },
    ],
    { segments: 160, open: (_, z) => 0.35 + 0.65 * Math.min(1, Math.max(0, z / 1.9)) },
  );
}

export function buildCrown(d: Dimensions, finish: string): BufferGeometry {
  const { broad } = finishAmounts(finish);
  const ribs = 32;
  const r = 2.95;
  const points: Point[] = [];
  const steps = 8;
  for (let i = 0; i < ribs * steps; i++) {
    const a = (i / (ribs * steps)) * Math.PI * 2;
    const wave = Math.abs(Math.sin((a * ribs) / 2));
    const rr = r - 0.24 + 0.24 * Math.pow(wave, 0.6);
    points.push([Math.cos(a) * rr, Math.sin(a) * rr]);
  }
  const knurl = bevelled(points, 0.55, 3.2, 0.24, around(0), 0.3);
  const cap = lathe(
    [
      { r: 2.5, z: 3.1, brushed: 0 },
      { r: 2.42, z: 3.36, fillet: 0.12, brushed: broad * 0.9 },
      { r: 0.0001, z: 3.62, brushed: broad * 0.9 },
    ],
    { segments: 64 },
  );
  const stem = lathe(
    [
      { r: 1.7, z: -1.2 },
      { r: 1.7, z: 0.45, fillet: 0.05 },
      { r: 2.45, z: 0.56 },
    ],
    { segments: 48, open: () => 0.35 },
  );
  const toSide = new Matrix4().makeRotationY(Math.PI / 2);
  return place(merge([knurl, cap, stem]), toSide);
}

export function buildCrystal(d: Dimensions, crystal: string): BufferGeometry {
  const r = d.crystalRadius;
  const z = 1.95;
  const profile: Corner[] =
    crystal === "box"
      ? [
          { r, z },
          { r, z: z + 1.75, fillet: 0.55 },
          ...Array.from({ length: 12 }, (_, i) => ({
            r: (r - 0.9) * (1 - i / 11) + 0.0001,
            z: z + 1.75 + 0.35 * Math.sin(((i + 1) / 12) * 1.57),
            fillet: 20,
          })),
        ]
      : crystal === "flat"
        ? [
            { r, z },
            { r, z: z + 0.62, fillet: 0.06 },
            { r: r - 0.3, z: z + 0.9, fillet: 0.08 },
            ...Array.from({ length: 12 }, (_, i) => ({ r: (r - 0.8) * (1 - i / 11) + 0.0001, z: z + 0.9 })),
          ]
        : [{ r, z }, { r, z: z + 0.5, fillet: 0.12 }, ...dome(r, z + 0.55, 1.05)];
  return lathe(profile, { segments: 160 });
}

function dome(r: number, z: number, rise: number): Corner[] {
  const rings = 14;
  return Array.from({ length: rings }, (_, i) => {
    const t = (i + 0.4) / (rings - 0.6);
    const radius = Math.max(0.0001, r * (1 - t));
    return { r: radius, z: z + rise * (1 - (radius / r) ** 2), fillet: 40 };
  });
}
