import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
} from "three";

/** Small deterministic generator, so every visitor and every test sees the same leather. */
export function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Field = (x: number, y: number) => number;

/** Gradient noise that repeats every `cells` cells. Input runs from 0 to 1. */
function tilingNoise(cells: number, seed: number): Field {
  const next = random(seed);
  const angles = Float32Array.from({ length: cells * cells }, () => next() * Math.PI * 2);
  const corner = (ix: number, iy: number, dx: number, dy: number) => {
    const a = angles[((iy + cells) % cells) * cells + ((ix + cells) % cells)]!;
    return Math.cos(a) * dx + Math.sin(a) * dy;
  };
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y) => {
    const fx = x * cells;
    const fy = y * cells;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const dx = fx - ix;
    const dy = fy - iy;
    const u = fade(dx);
    const top = corner(ix, iy, dx, dy) * (1 - u) + corner(ix + 1, iy, dx - 1, dy) * u;
    const low = corner(ix, iy + 1, dx, dy - 1) * (1 - u) + corner(ix + 1, iy + 1, dx - 1, dy - 1) * u;
    const v = fade(dy);
    return (top * (1 - v) + low * v) * 1.5;
  };
}

/** Difference between the two nearest random points: 0 on the crease between cells. */
function tilingCells(cells: number, seed: number): Field {
  const next = random(seed);
  const points = Array.from({ length: cells * cells }, () => [next(), next()] as const);
  return (x, y) => {
    const fx = x * cells;
    const fy = y * cells;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    let first = 9;
    let second = 9;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const p = points[((iy + oy + cells) % cells) * cells + ((ix + ox + cells) % cells)]!;
        const d = Math.hypot(ix + ox + p[0] - fx, iy + oy + p[1] - fy);
        if (d < first) [first, second] = [d, first];
        else if (d < second) second = d;
      }
    }
    return second - first;
  };
}

function texture(
  size: number,
  pixel: (x: number, y: number) => readonly [number, number, number, number],
): DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      pixel(x / size, y / size).forEach((value, k) => {
        data[(y * size + x) * 4 + k] = Math.round(Math.min(1, Math.max(0, value)) * 255);
      });
    }
  }
  const map = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return map;
}

/** Slope in x and y, then height, then slow variation in tone. */
function relief(size: number, height: Field, depth: number, tone: Field): DataTexture {
  const values = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) values[y * size + x] = height(x / size, y / size);
  const at = (x: number, y: number) => values[((y + size) % size) * size + ((x + size) % size)]!;
  return texture(size, (u, v) => {
    const x = Math.round(u * size);
    const y = Math.round(v * size);
    return [
      0.5 + (at(x + 1, y) - at(x - 1, y)) * depth,
      0.5 + (at(x, y + 1) - at(x, y - 1)) * depth,
      at(x, y),
      0.5 + tone(u, v) * 0.5,
    ];
  });
}

const cache = new Map<string, DataTexture>();
function once(key: string, make: () => DataTexture): DataTexture {
  let map = cache.get(key);
  if (!map) cache.set(key, (map = make()));
  return map;
}

/** Four unrelated noise fields, from fine to coarse. */
export const noiseTexture = () =>
  once("noise", () => {
    const fields = [tilingNoise(64, 1), tilingNoise(64, 2), tilingNoise(24, 3), tilingNoise(6, 4)];
    return texture(256, (x, y) => fields.map((f) => 0.5 + f(x, y) * 0.5) as [number, number, number, number]);
  });

/** Millimetres covered by one repeat of the strap textures. */
export const LEATHER_TILE = 11;
export const CANVAS_TILE = 5.2;

export const leatherTexture = () =>
  once("leather", () => {
    const large = tilingCells(17, 11);
    const small = tilingCells(38, 12);
    const bend = tilingNoise(7, 13);
    const bendY = tilingNoise(7, 14);
    const pores = tilingNoise(80, 15);
    const wrap = (t: number) => t - Math.floor(t);
    const soft = (t: number) => Math.min(1, t * 3.2) ** 0.6;
    return relief(
      512,
      (x, y) => {
        const u = wrap(x + bend(x, y) * 0.03);
        const v = wrap(y + bendY(x, y) * 0.03);
        return soft(large(u, v)) * 0.5 + soft(small(u, v)) * 0.32 + 0.12 + pores(x, y) * 0.1;
      },
      0.9,
      tilingNoise(3, 16),
    );
  });

export const canvasTexture = () =>
  once("canvas", () => {
    const threads = 16;
    const uneven = tilingNoise(16, 21);
    return relief(
      256,
      (x, y) => {
        const gx = x * threads;
        const gy = y * threads;
        const over = (Math.floor(gx) + Math.floor(gy)) % 2;
        const a = Math.sin((gx % 1) * Math.PI);
        const b = Math.sin((gy % 1) * Math.PI);
        const weave = over ? b * (0.5 + a * 0.5) : a * (0.5 + b * 0.5);
        return weave * (0.85 + uneven(x, y) * 0.3);
      },
      0.55,
      tilingNoise(8, 22),
    );
  });
