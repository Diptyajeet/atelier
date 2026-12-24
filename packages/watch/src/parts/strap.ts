import { BufferGeometry, Float32BufferAttribute, Matrix4, Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { anchors, type Dimensions } from "../dimensions.ts";
import { bevelled, lathe, merge, place, plate, polygon, withBrush, type BrushAt, type Point } from "../mesh.ts";
import { finishAmounts } from "./case.ts";

/** A point on the closed loop the strap makes around a wrist. */
export interface PathPoint {
  y: number;
  z: number;
  /** Unit direction of travel, away from the lug. */
  ty: number;
  tz: number;
}

/**
 * The strap follows an ellipse that passes through the lug bar. `side` is 1 for
 * the 12 o'clock half and -1 for the 6 o'clock half; `s` is the distance in mm.
 */
export class StrapPath {
  private readonly table: { s: number; a: number }[] = [];
  readonly a: number;
  readonly b = 25;
  readonly centreZ: number;
  readonly start: number;
  readonly half: number;
  constructor(d: Dimensions) {
    const bar = anchors(d).strapBar12;
    this.a = 30 * (d.lugToLug / 46);
    this.start = Math.asin(bar[1] / this.a);
    this.centreZ = bar[2] - this.b * Math.cos(this.start);
    let s = 0;
    const steps = 400;
    const end = Math.PI * 1.45;
    let previous = this.at(this.start);
    for (let i = 0; i <= steps; i++) {
      const angle = this.start + ((end - this.start) * i) / steps;
      const p = this.at(angle);
      s += Math.hypot(p.y - previous.y, p.z - previous.z);
      this.table.push({ s, a: angle });
      previous = p;
    }
    this.half = this.lengthTo(Math.PI);
  }
  private at(angle: number) {
    return { y: this.a * Math.sin(angle), z: this.centreZ + this.b * Math.cos(angle) };
  }
  private lengthTo(angle: number) {
    return this.table.find((row) => row.a >= angle)!.s;
  }
  point(s: number, side: 1 | -1): PathPoint {
    let i = this.table.findIndex((row) => row.s >= s);
    if (i < 0) i = this.table.length - 1;
    i = Math.max(1, i);
    const a = this.table[i - 1]!;
    const b = this.table[i]!;
    const angle = a.a + ((b.a - a.a) * (s - a.s)) / (b.s - a.s);
    const p = this.at(angle);
    const ty = this.a * Math.cos(angle);
    const tz = -this.b * Math.sin(angle);
    const length = Math.hypot(ty, tz);
    return { y: p.y * side, z: p.z, ty: (ty / length) * side, tz: tz / length };
  }
  /** Places something built flat (x across, y along, z out) onto the strap. */
  matrix(s: number, side: 1 | -1, lift = 0): Matrix4 {
    const p = this.point(s, side);
    const along = new Vector3(0, p.ty, p.tz);
    const out = new Vector3(0, -p.tz * side, p.ty * side);
    const across = new Vector3().crossVectors(along, out);
    return new Matrix4().makeBasis(across, along, out).setPosition(0, p.y + out.y * lift, p.z + out.z * lift);
  }
}

const ease = (a: number, b: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};

export interface StrapHalf {
  body: BufferGeometry;
  thread: BufferGeometry;
}

/** Lengths past the lowest point: the short half carries the buckle. */
const REACH = { short: -8, long: 24 };

export function buildStrapHalf(d: Dimensions, side: 1 | -1, kind: "leather" | "canvas"): StrapHalf {
  const path = new StrapPath(d);
  const length = path.half + (side === 1 ? REACH.short : REACH.long);
  const wide = d.strapWidth - 0.35;
  const narrow = d.strapWidth - 4;
  const thick = kind === "leather" ? 3.9 : 2.7;
  const thin = 2.1;
  const width = (s: number) => {
    const taper = wide + (narrow - wide) * ease(6, path.half - 8, s);
    // The long half ends in a rounded point.
    const left = length - s;
    return side === -1 && left < 6 ? taper * Math.sqrt(Math.max(0.02, 1 - ((6 - left) / 6) ** 2)) : taper;
  };
  const height = (s: number) => {
    const body = thick + (thin - thick) * ease(8, 46, s);
    return s < 1.6 ? body * (0.55 + 0.45 * Math.sin((Math.max(0, s) / 1.6) * (Math.PI / 2))) : body;
  };
  const edge = 1.9;
  const rows = 110;
  const across = 30;
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const count = across * 2 + 2;
  const v = new Vector3();
  for (let i = 0; i <= rows; i++) {
    const s = (i / rows) * length;
    const w = width(s) / 2;
    const h = height(s);
    const lift = side === -1 ? ease(path.half - 1, path.half + 8, s) * (thin + 0.35) : 0;
    const m = path.matrix(s, side, lift);
    const round = Math.min(0.75, h * 0.35, w * 0.5);
    for (let j = 0; j < count; j++) {
      const top = j <= across;
      const t = top ? j / across : (j - across - 1) / across;
      const x = (top ? 1 : -1) * (1 - 2 * t) * w;
      const fromEdge = w - Math.abs(x);
      const corner = fromEdge < round ? round - Math.sqrt(Math.max(0, round ** 2 - (round - fromEdge) ** 2)) : 0;
      // A raised middle, pressed down where the stitches pull.
      const pad = kind === "leather" ? 0.75 * ease(edge - 0.5, edge + 2.4, fromEdge) * (1 - ease(20, 50, s)) : 0;
      const pull = 0.16 * Math.exp(-(((fromEdge - edge) / 0.4) ** 2));
      const z = top ? h * 0.5 - corner + pad - pull : -h * 0.5 + corner;
      v.set(x, 0, z).applyMatrix4(m);
      position.push(v.x, v.y, v.z);
      uv.push(x, s * side);
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < count; j++) {
      const k = (j + 1) % count;
      const a = i * count + j;
      const b = i * count + k;
      index.push(a, b, b + count, a, b + count, a + count);
    }
  }
  for (const [row, flip] of [
    [0, true],
    [rows, false],
  ] as const) {
    for (let j = 1; j < count - 1; j++) {
      const a = row * count;
      if (flip) index.push(a, a + j + 1, a + j);
      else index.push(a, a + j, a + j + 1);
    }
  }
  const body = new BufferGeometry();
  body.setAttribute("position", new Float32BufferAttribute(position, 3));
  body.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  body.setIndex(index);
  body.computeVertexNormals();
  const uvs = body.getAttribute("uv");
  const open = (y: number) => 0.18 + 0.82 * ease(d.lugToLug / 2 - 4.5, d.lugToLug / 2 + 1.5, Math.abs(y));
  const cutEdge = (n: Vector3) => ease(0.55, 0.95, Math.abs(n.x));
  // For straps the first number marks the cut, painted edge.
  withBrush(body, (p, n) => [cutEdge(n), 0, 0, p.z > -12 ? open(p.y) : 1]);
  body.setAttribute("uv", uvs);
  body.deleteAttribute("grain");

  const stitches: BufferGeometry[] = [];
  const pitch = 3.3;
  for (let s = 5.4; s < length - (side === -1 ? 9 : 4); s += pitch) {
    for (const sx of [1, -1]) {
      const h = height(s);
      const lift = side === -1 ? ease(path.half - 1, path.half + 8, s) * (thin + 0.35) : 0;
      const g = stitch();
      const m = path
        .matrix(s, side, lift)
        .multiply(new Matrix4().makeTranslation(sx * (width(s) / 2 - edge), 0, h * 0.5 - 0.08))
        .multiply(new Matrix4().makeRotationZ(sx * 0.09));
      g.applyMatrix4(m);
      stitches.push(g);
    }
  }
  const thread = mergeGeometries(stitches)!;
  thread.deleteAttribute("uv");
  withBrush(thread, (p) => [0, 0, 0, p.z > -12 ? open(p.y) : 1]);
  thread.deleteAttribute("grain");
  return { body, thread };
}

/** One stitch: a short thread that dives into the leather at both ends. */
function stitch(): BufferGeometry {
  const rings = 8;
  const sides = 7;
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const y = (t - 0.5) * 2.7;
    const bow = Math.sin(t * Math.PI);
    const r = 0.19 * Math.pow(bow, 0.4) + 0.02;
    const z = -0.24 + 0.31 * Math.pow(bow, 0.5);
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      position.push(Math.cos(a) * r, y, z + Math.sin(a) * r);
      if (i < rings) {
        const k = (j + 1) % sides;
        const p = i * sides;
        // Walking +Y with the loop seen from its end, the outside faces this way.
        index.push(p + j, p + sides + k, p + k, p + j, p + sides + j, p + sides + k);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Solid links, each turned to follow the curve. */
export function buildBracelet(d: Dimensions, side: 1 | -1, finish: string): BufferGeometry {
  const { broad, edge } = finishAmounts(finish);
  const path = new StrapPath(d);
  const pitch = 5.1;
  const length = path.half - 3;
  const count = Math.floor(length / pitch);
  const parts: BufferGeometry[] = [];
  const brushed: BrushAt = (_, n) => (n.z > 0.95 ? [0, broad, 0, 1] : [0, edge, 0, n.z > 0.2 ? 1 : 0.55]);
  const mirror: BrushAt = (_, n) => (n.z > 0.95 ? [0, edge, 0, 1] : [0, 0, 0, n.z > 0.2 ? 1 : 0.5]);
  const block = (x0: number, x1: number, y0: number, y1: number, h: number, look: BrushAt) =>
    bevelled(
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
      -h * 0.55,
      h * 0.45,
      0.26,
      look,
      0.24,
    );
  for (let i = 0; i < count; i++) {
    const s = 1.75 + (i + 0.5) * pitch;
    const w = d.strapWidth - 0.3 - 4 * ease(4, path.half - 10, s);
    const outer = w * 0.28;
    const gap = 0.07;
    const h = 3.1;
    const row = [
      block(-w / 2, -w / 2 + outer, -pitch / 2 + gap, pitch / 2 - gap, h, brushed),
      block(w / 2 - outer, w / 2, -pitch / 2 + gap, pitch / 2 - gap, h, brushed),
    ];
    const m = path.matrix(s, side);
    parts.push(...row.map((g) => place(g, m)));
    // Two short polished links sit between the brushed ones.
    for (const [y0, y1] of [
      [-pitch / 2 + gap, -gap / 2],
      [gap / 2, pitch / 2 - gap],
    ] as const) {
      const middle = block(-w / 2 + outer + gap, w / 2 - outer - gap, y0, y1, h + 0.25, mirror);
      parts.push(place(middle, m.clone()));
    }
  }
  // The end link fills the space between the lugs.
  const endLink = block(-d.strapWidth / 2 + 0.1, d.strapWidth / 2 - 0.1, -1.9, 1.6, 3.4, brushed);
  parts.push(place(endLink, path.matrix(0.4, side)));
  return merge(parts);
}

export function buildBuckle(d: Dimensions, buckle: string, finish: string): BufferGeometry {
  const { broad, edge } = finishAmounts(finish);
  const path = new StrapPath(d);
  const inner = d.strapWidth - 4 + 0.7;
  const look: BrushAt = (_, n) => (n.z > 0.95 ? [broad, 0, 0, 1] : [edge, 0, 0, 1]);
  const rounded = (w: number, h: number, r: number): Point[] => {
    const points: Point[] = [];
    for (const [cx, cy, start] of [
      [w - r, h - r, 0],
      [-w + r, h - r, 1],
      [-w + r, -h + r, 2],
      [w - r, -h + r, 3],
    ] as const) {
      for (let i = 0; i <= 6; i++) {
        const a = ((start + i / 6) * Math.PI) / 2;
        points.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
    }
    return points;
  };
  if (buckle === "folding") {
    const plateShape = polygon(rounded(inner / 2 + 0.9, 9, 1.6));
    const cover = plate(plateShape, 1.7, 3.1, 0.22, look, { bevelSegments: 2 });
    const pushers = [1, -1].map((sx) =>
      place(
        lathe(
          [
            { r: 1.3, z: 0 },
            { r: 1.3, z: 1.1, fillet: 0.25 },
            { r: 0.0001, z: 1.2 },
          ],
          { segments: 28 },
        ),
        new Matrix4()
          .makeTranslation(sx * (inner / 2 + 0.6), 0, 2.3)
          .multiply(new Matrix4().makeRotationY((sx * Math.PI) / 2)),
      ),
    );
    return place(merge([cover, ...pushers]), path.matrix(path.half - 2, 1));
  }
  // The long half runs under the far bar and over the hinge bar, so the frame leans.
  const frame = polygon(rounded(inner / 2 + 1.7, 5.6, 1.9));
  frame.holes.push(polygon(rounded(inner / 2, 3.9, 0.8).reverse()));
  const ring = plate(frame, -0.9, 0.9, 0.35, look, { bevelSegments: 3 });
  const tongue = bevelled(
    [
      [-0.8, -4.6],
      [0.8, -4.6],
      [0.62, 5.5],
      [-0.62, 5.5],
    ],
    1.0,
    2.0,
    0.25,
    look,
  );
  const lean = path
    .matrix(path.half - 3.2, 1)
    .multiply(new Matrix4().makeTranslation(0, 0, 1.75))
    .multiply(new Matrix4().makeRotationX(0.36));
  return place(merge([ring, tongue]), lean);
}
