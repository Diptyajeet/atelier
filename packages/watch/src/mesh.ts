import { BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Matrix4, Path, Shape, Vector2, Vector3 } from "three";
import { mergeGeometries, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * Every watch surface carries one extra attribute, `brush`:
 *   xyz  direction of the brushing lines; its length is how brushed the surface
 *        is, from 0 (mirror) to 1
 *   w    how open the surface is to the light, from 0 (closed) to 1
 * and `grain`, its position in millimetres across and along those lines.
 */
export type Brush = readonly [number, number, number, number];
export type BrushAt = (position: Vector3, normal: Vector3) => Brush;

export const POLISHED: BrushAt = () => [0, 0, 0, 1];
export const alongX =
  (amount = 1): BrushAt =>
  () => [amount, 0, 0, 1];
export const alongY =
  (amount = 1): BrushAt =>
  () => [0, amount, 0, 1];
/** Lines running around the Z axis, as left by a lathe. */
export const around =
  (amount = 1): BrushAt =>
  (p) => {
    const r = Math.hypot(p.x, p.y) || 1;
    return [(-p.y / r) * amount, (p.x / r) * amount, 0, 1];
  };

export interface Corner {
  r: number;
  z: number;
  /** Rounding radius. Real machined edges are never sharp. */
  fillet?: number;
  /** How brushed the surface is between this corner and the next. */
  brushed?: number;
}

interface ProfilePoint {
  r: number;
  z: number;
  nr: number;
  nz: number;
  brushed: number;
}

/**
 * Turns corners into a smooth outline with rounded edges. Corners run up the
 * outside, across the top and down the inside, so normals point outward.
 */
export function outline(corners: readonly Corner[], closed = false, steps = 4): ProfilePoint[] {
  const points: ProfilePoint[] = [];
  const count = corners.length;
  const at = (i: number) => corners[(i + count) % count]!;
  const direction = (a: Corner, b: Corner) => {
    const length = Math.hypot(b.r - a.r, b.z - a.z) || 1;
    return { r: (b.r - a.r) / length, z: (b.z - a.z) / length, length };
  };
  for (let i = 0; i < count; i++) {
    const here = at(i);
    const first = !closed && i === 0;
    const last = !closed && i === count - 1;
    const into = first ? null : direction(at(i - 1), here);
    const out = last ? null : direction(here, at(i + 1));
    const before = into ? (at(i - 1).brushed ?? 0) : (here.brushed ?? 0);
    const after = here.brushed ?? 0;
    if (!into || !out) {
      const d = (into ?? out)!;
      points.push({ r: here.r, z: here.z, nr: d.z, nz: -d.r, brushed: out ? after : before });
      continue;
    }
    const turn = Math.atan2(into.r * out.z - into.z * out.r, into.r * out.r + into.z * out.z);
    const reach = Math.min((here.fillet ?? 0) * Math.tan(Math.abs(turn) / 2), into.length * 0.49, out.length * 0.49);
    if (reach < 1e-5) {
      points.push({ r: here.r, z: here.z, nr: into.z, nz: -into.r, brushed: before });
      points.push({ r: here.r, z: here.z, nr: out.z, nz: -out.r, brushed: after });
      continue;
    }
    const radius = reach / Math.tan(Math.abs(turn) / 2);
    const side = Math.sign(turn);
    const start = { r: here.r - into.r * reach, z: here.z - into.z * reach };
    const centre = { r: start.r - into.z * radius * side, z: start.z + into.r * radius * side };
    for (let s = 0; s <= steps; s++) {
      const angle = (turn * s) / steps;
      const nr = into.z * Math.cos(angle) + into.r * Math.sin(angle);
      const nz = into.z * Math.sin(angle) - into.r * Math.cos(angle);
      points.push({
        r: centre.r + nr * radius * side,
        z: centre.z + nz * radius * side,
        nr,
        nz,
        brushed: before + ((after - before) * s) / steps,
      });
    }
  }
  if (closed) points.push({ ...points[0]! });
  return points;
}

/** One turn of a lathe covers this much grain, a whole repeat of the noise. */
export const GRAIN_REPEAT = 1 / 0.006;

export interface LatheOptions {
  segments?: number;
  closed?: boolean;
  /** "around" follows the lathe, "across" is brushed outward from the centre. */
  lines?: "around" | "across";
  open?: (r: number, z: number) => number;
}

export function lathe(corners: readonly Corner[], options: LatheOptions = {}): BufferGeometry {
  const { segments = 128, closed = false, lines = "around", open = () => 1 } = options;
  const profile = outline(corners, closed);
  const position: number[] = [];
  const normal: number[] = [];
  const brush: number[] = [];
  const grain: number[] = [];
  let travelled = 0;
  const reach = profile.map((p, j) => {
    const q = profile[j - 1] ?? p;
    return (travelled += Math.hypot(p.r - q.r, p.z - q.z));
  });
  const index: number[] = [];
  for (let s = 0; s <= segments; s++) {
    const a = (s / segments) * Math.PI * 2;
    const c = Math.cos(a);
    const n = Math.sin(a);
    for (const [j, p] of profile.entries()) {
      if (lines === "around") grain.push(reach[j]!, (a / (Math.PI * 2)) * GRAIN_REPEAT);
      else grain.push((a / (Math.PI * 2)) * GRAIN_REPEAT, reach[j]!);
      position.push(p.r * c, p.r * n, p.z);
      normal.push(p.nr * c, p.nr * n, p.nz);
      if (lines === "around") brush.push(-n * p.brushed, c * p.brushed, 0, open(p.r, p.z));
      else brush.push(-p.nz * c * p.brushed, -p.nz * n * p.brushed, p.nr * p.brushed, open(p.r, p.z));
    }
  }
  const row = profile.length;
  for (let s = 0; s < segments; s++) {
    for (let j = 0; j < row - 1; j++) {
      const a = profile[j]!;
      const b = profile[j + 1]!;
      if (Math.hypot(a.r - b.r, a.z - b.z) < 1e-6) continue;
      const i0 = s * row + j;
      const i1 = i0 + row;
      index.push(i0, i1, i1 + 1, i0, i1 + 1, i0 + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normal, 3));
  geometry.setAttribute("brush", new Float32BufferAttribute(brush, 4));
  geometry.setAttribute("grain", new Float32BufferAttribute(grain, 2));
  geometry.setIndex(index);
  return geometry;
}

/** Splits normals at hard edges and adds the brush attribute. */
export function finish(geometry: BufferGeometry, brushAt: BrushAt, crease = 0.45): BufferGeometry {
  const flat = toCreasedNormals(geometry, crease);
  return withBrush(flat, brushAt);
}

export function withBrush(geometry: BufferGeometry, brushAt: BrushAt): BufferGeometry {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const brush = new Float32Array(position.count * 4);
  const p = new Vector3();
  const n = new Vector3();
  const grain = new Float32Array(position.count * 2);
  const b = new Vector3();
  for (let i = 0; i < position.count; i++) {
    const value = brushAt(p.fromBufferAttribute(position, i), n.fromBufferAttribute(normal, i));
    brush.set(value, i * 4);
    b.set(value[0], value[1], value[2]).normalize();
    grain[i * 2 + 1] = p.dot(b);
    grain[i * 2] = p.dot(n.cross(b).normalize());
  }
  geometry.setAttribute("grain", new Float32BufferAttribute(grain, 2));
  geometry.setAttribute("brush", new Float32BufferAttribute(brush, 4));
  for (const name of Object.keys(geometry.attributes)) {
    if (!["position", "normal", "brush", "grain"].includes(name)) geometry.deleteAttribute(name);
  }
  return geometry;
}

export type Loop = readonly (readonly [number, number, number])[];

/** Joins closed loops of equal length into a solid skin. */
export function loft(loops: readonly Loop[], brushAt: BrushAt, options: { caps?: boolean; crease?: number } = {}) {
  const { caps = true, crease = 0.45 } = options;
  const position: number[] = [];
  const count = loops[0]!.length;
  for (let i = 0; i < loops.length - 1; i++) {
    for (let j = 0; j < count; j++) {
      const k = (j + 1) % count;
      const a = loops[i]![j]!;
      const b = loops[i]![k]!;
      const c = loops[i + 1]![k]!;
      const d = loops[i + 1]![j]!;
      position.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  if (caps) {
    const cap = (loop: Loop, flip: boolean) => {
      const middle = [0, 1, 2].map((k) => loop.reduce((sum, p) => sum + p[k]!, 0) / count) as [number, number, number];
      for (let j = 0; j < count; j++) {
        const a = loop[j]!;
        const b = loop[(j + 1) % count]!;
        position.push(...middle, ...(flip ? b : a), ...(flip ? a : b));
      }
    };
    cap(loops[0]!, true);
    cap(loops[loops.length - 1]!, false);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  dropEmptyTriangles(geometry);
  return finish(geometry, brushAt, crease);
}

function dropEmptyTriangles(geometry: BufferGeometry) {
  const source = geometry.getAttribute("position").array;
  const kept: number[] = [];
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < source.length; i += 9) {
    a.fromArray(source, i);
    b.fromArray(source, i + 3).sub(a);
    c.fromArray(source, i + 6).sub(a);
    if (b.cross(c).lengthSq() > 1e-14) for (let k = 0; k < 9; k++) kept.push(source[i + k]!);
  }
  geometry.setAttribute("position", new Float32BufferAttribute(kept, 3));
}

export type Point = readonly [number, number];

const signedArea = (points: readonly Point[]) =>
  points.reduce((sum, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length]!;
    return sum + x * ny - nx * y;
  }, 0) / 2;

/** Moves every edge of a counterclockwise polygon inward by the same distance. */
export function inset(points: readonly Point[], distance: number): Point[] {
  const count = points.length;
  return points.map((p, i) => {
    const before = points[(i + count - 1) % count]!;
    const after = points[(i + 1) % count]!;
    const a = new Vector2(p[0] - before[0], p[1] - before[1]).normalize();
    const b = new Vector2(after[0] - p[0], after[1] - p[1]).normalize();
    const nx = -a.y - b.y;
    const ny = a.x + b.x;
    const scale = distance / Math.max(0.35, 1 + a.dot(b));
    return [p[0] + nx * scale, p[1] + ny * scale] as const;
  });
}

/** A solid with vertical sides, one flat bevel and a flat top. */
export function bevelled(
  points: readonly Point[],
  z0: number,
  z1: number,
  bevel: number,
  brushAt: BrushAt = POLISHED,
  bevelHeight = bevel,
  caps = true,
): BufferGeometry {
  const base = signedArea(points) < 0 ? [...points].reverse() : points;
  const lift = (loop: readonly Point[], z: number): Loop => loop.map(([x, y]) => [x, y, z] as const);
  return loft([lift(base, z0), lift(base, z1 - bevelHeight), lift(inset(base, bevel), z1)], brushAt, {
    crease: 0.3,
    caps,
  });
}

/** Extrudes an outline with holes and rounded edges. */
export function plate(
  shape: Shape,
  z0: number,
  z1: number,
  bevel: number,
  brushAt: BrushAt = POLISHED,
  options: { curveSegments?: number; bevelSegments?: number; crease?: number } = {},
): BufferGeometry {
  const { curveSegments = 24, bevelSegments = 2, crease = 0.5 } = options;
  const geometry = new ExtrudeGeometry(shape, {
    depth: Math.max(1e-4, z1 - z0 - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments,
    curveSegments,
  });
  geometry.translate(0, 0, z0 + bevel);
  return finish(geometry, brushAt, crease);
}

export function polygon(points: readonly Point[]): Shape {
  return new Shape(points.map(([x, y]) => new Vector2(x, y)));
}

export function hole(shape: Shape, x: number, y: number, r: number): Shape {
  const path = new Path();
  path.absarc(x, y, r, 0, Math.PI * 2, true);
  shape.holes.push(path);
  return shape;
}

export function disc(x: number, y: number, r: number): Shape {
  const shape = new Shape();
  shape.absarc(x, y, r, 0, Math.PI * 2, false);
  return shape;
}

export function merge(parts: readonly BufferGeometry[]): BufferGeometry {
  const plain = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const merged = mergeGeometries(plain as BufferGeometry[], false);
  if (!merged) throw new Error("Watch parts could not be merged");
  return merged;
}

const swap = new Vector3();

/** Moves geometry together with its brush directions. */
export function place(geometry: BufferGeometry, matrix: Matrix4): BufferGeometry {
  geometry.applyMatrix4(matrix);
  const brush = geometry.getAttribute("brush");
  for (let i = 0; i < brush.count; i++) {
    swap.set(brush.getX(i), brush.getY(i), brush.getZ(i));
    const amount = swap.length();
    if (amount < 1e-6) continue;
    swap.transformDirection(matrix).multiplyScalar(amount);
    brush.setXYZ(i, swap.x, swap.y, swap.z);
  }
  return geometry;
}

export const moved = (g: BufferGeometry, x: number, y: number, z = 0) =>
  place(g, new Matrix4().makeTranslation(x, y, z));
export const turned = (g: BufferGeometry, angle: number) => place(g, new Matrix4().makeRotationZ(angle));
