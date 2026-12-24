import { type BufferGeometry, Float32BufferAttribute, Matrix4, Path, Shape, Vector2 } from "three";
import { bar, circle, cut, join, trace, type Distance } from "../contour.ts";
import { GEAR_MODULE, PIVOTS, TEETH, type Pivot } from "../gears.ts";
import { around, lathe, loft, merge, moved, place, plate, POLISHED, type BrushAt, type Loop } from "../mesh.ts";

/** Radius of the movement for the 38 mm watch. Everything scales with the case. */
export const MOVEMENT_RADIUS = 15.1;

/** Heights inside the movement, measured from the dial. */
export const LEVEL = {
  plateTop: -0.55,
  plateBottom: -1.25,
  centre: -1.6,
  fourth: -2.05,
  third: -2.5,
  barrel: -2.5,
  escape: -2.62,
  balance: -3.15,
  bridgeTop: -3.3,
  bridgeBottom: -4.1,
  cockTop: -3.62,
} as const;

/** Parts seen from the back are built face up, then turned over to look along -Z. */
const facingBack = (geometry: BufferGeometry, z: number) =>
  place(geometry, new Matrix4().makeRotationY(Math.PI).setPosition(0, 0, z));
/** Mirrors x so that a shape drawn in dial coordinates lands in the right place. */
const seen =
  (field: Distance): Distance =>
  (x, y) =>
    field(-x, y);

const flatBrush =
  (amount: number, direction: "x" | "y"): BrushAt =>
  (_, n) =>
    n.z > 0.95 ? (direction === "x" ? [amount, 0, 0, 1] : [0, amount, 0, 1]) : [0, 0, 0, n.z > 0.2 ? 1 : 0.45];

function gearShape(teeth: number, module: number, arms: number, hub: number): Shape {
  const pitch = (teeth * module) / 2;
  const tip = pitch + module * 0.95;
  const root = pitch - module * 1.15;
  const shape = new Shape();
  const half = Math.PI / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * half * 2;
    const at = (r: number, offset: number) =>
      [Math.cos(a + offset * half) * r, Math.sin(a + offset * half) * r] as const;
    const points = [at(root, -0.62), at(pitch, -0.46), at(tip, -0.16), at(tip, 0.16), at(pitch, 0.46), at(root, 0.62)];
    points.forEach(([x, y], k) => (i === 0 && k === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  }
  shape.closePath();
  const rim = root - Math.max(0.28, module * 3.2);
  if (arms > 0 && rim > hub + 0.4) {
    const width = 0.3 + module * 1.2;
    for (let i = 0; i < arms; i++) {
      const from = (i / arms) * Math.PI * 2;
      const to = ((i + 1) / arms) * Math.PI * 2;
      const outerGap = Math.asin(Math.min(0.9, width / 2 / rim));
      const innerGap = Math.asin(Math.min(0.9, width / 2 / hub));
      const path = new Path();
      const steps = 14;
      for (let k = 0; k <= steps; k++) {
        const a = from + outerGap + ((to - from - outerGap * 2) * k) / steps;
        if (k === 0) path.moveTo(Math.cos(a) * rim, Math.sin(a) * rim);
        else path.lineTo(Math.cos(a) * rim, Math.sin(a) * rim);
      }
      for (let k = 6; k >= 0; k--) {
        const a = from + innerGap + ((to - from - innerGap * 2) * k) / 6;
        path.lineTo(Math.cos(a) * hub, Math.sin(a) * hub);
      }
      path.closePath();
      shape.holes.push(path);
    }
  }
  return shape;
}

/** A wheel and the pinion it is riveted to, centred on its own pivot. */
function wheel(teeth: number, module: number, z: number, thickness: number, arms: number, hub: number): BufferGeometry {
  return plate(gearShape(teeth, module, arms, hub), z - thickness / 2, z + thickness / 2, 0.025, wheelBrush, {
    bevelSegments: 1,
    crease: 0.6,
  });
}
const wheelBrush: BrushAt = (p, n) => (Math.abs(n.z) > 0.9 ? around(0.8)(p, n) : [0, 0, 0, 0.8]);

const pinion = (teeth: number, module: number, z0: number, z1: number) =>
  plate(gearShape(teeth, module, 0, 0), z0, z1, 0.02, POLISHED, { bevelSegments: 1, crease: 0.6 });

const arbor = (r: number, z0: number, z1: number) =>
  lathe(
    [
      { r: 0.001, z: z0 },
      { r: r * 0.6, z: z0 },
      { r: r * 0.6, z: z0 + 0.15, fillet: 0.03 },
      { r, z: z0 + 0.2, fillet: 0.03 },
      { r, z: z1 - 0.2, fillet: 0.03 },
      { r: r * 0.6, z: z1 - 0.15, fillet: 0.03 },
      { r: r * 0.6, z: z1 },
      { r: 0.001, z: z1 },
    ],
    { segments: 20 },
  );

export type WheelId = "barrel" | "centre" | "third" | "fourth" | "escape" | "pallet" | "balance";
export interface WheelGeometry {
  pivot: Pivot;
  brass: BufferGeometry | null;
  steel: BufferGeometry | null;
  ruby: BufferGeometry | null;
}

/** Turning parts, each built around its own pivot. */
export function buildWheels(): Record<WheelId, WheelGeometry> {
  const M = GEAR_MODULE;
  const L = LEVEL;
  const barrelRadius = (TEETH.barrel * M.barrel) / 2;
  return {
    barrel: {
      pivot: PIVOTS.barrel,
      brass: merge([
        wheel(TEETH.barrel, M.barrel, L.barrel, 0.3, 0, 0),
        lathe(
          [
            { r: 0.5, z: -3.15, brushed: 0.8 },
            { r: barrelRadius - 0.75, z: -3.15, fillet: 0.06, brushed: 0.3 },
            { r: barrelRadius - 0.6, z: -3.0, fillet: 0.06, brushed: 0.3 },
            { r: barrelRadius - 0.6, z: -1.55, fillet: 0.08, brushed: 0.8 },
            { r: 0.5, z: -1.55 },
          ],
          { segments: 72 },
        ),
      ]),
      steel: arbor(0.7, -3.4, -1.3),
      ruby: null,
    },
    centre: {
      pivot: PIVOTS.centre,
      brass: wheel(TEETH.centre, M.centre, L.centre, 0.2, 5, 0.85),
      steel: merge([pinion(TEETH.centrePinion, M.barrel, -3.0, -2.0), arbor(0.42, -3.4, -1.3)]),
      ruby: null,
    },
    third: {
      pivot: PIVOTS.third,
      brass: wheel(TEETH.third, M.third, L.third, 0.18, 5, 0.75),
      steel: merge([pinion(TEETH.thirdPinion, M.centre, -2.0, -1.35), arbor(0.3, -3.4, -1.3)]),
      ruby: null,
    },
    fourth: {
      pivot: PIVOTS.fourth,
      brass: wheel(TEETH.fourth, M.fourth, L.fourth, 0.16, 5, 0.65),
      steel: merge([pinion(TEETH.fourthPinion, M.third, -2.85, -2.25), arbor(0.26, -3.4, -1.3)]),
      ruby: null,
    },
    escape: {
      pivot: PIVOTS.escape,
      brass: null,
      steel: merge([
        plate(escapeShape(), L.escape - 0.1, L.escape + 0.1, 0.02, wheelBrush, { bevelSegments: 1 }),
        pinion(TEETH.escapePinion, M.fourth, -2.35, -1.7),
        arbor(0.2, -3.3, -1.3),
      ]),
      ruby: null,
    },
    pallet: buildPallet(),
    balance: buildBalance(),
  };
}

const ESCAPE_RADIUS = 2.12;

/** Fifteen club teeth that lean toward the direction of travel. */
function escapeShape(): Shape {
  const shape = new Shape();
  const count = TEETH.escape;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const at = (r: number, offset: number) => [Math.cos(a + offset) * r, Math.sin(a + offset) * r] as const;
    const points = [
      at(1.45, -0.1),
      at(1.5, 0.02),
      at(1.86, 0.13),
      at(ESCAPE_RADIUS - 0.05, 0.13),
      at(ESCAPE_RADIUS, 0.23),
      at(1.75, 0.25),
      at(1.47, 0.18),
    ];
    points.forEach(([x, y], k) => (i === 0 && k === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  }
  shape.closePath();
  for (let i = 0; i < 4; i++) {
    const from = (i / 4) * Math.PI * 2 + 0.2;
    const to = ((i + 1) / 4) * Math.PI * 2 - 0.2;
    const path = new Path();
    path.absarc(0, 0, 1.15, from, to, false);
    path.absarc(0, 0, 0.5, to - 0.3, from + 0.3, true);
    path.closePath();
    shape.holes.push(path);
  }
  return shape;
}

/** The lever, built with its fork pointing along +X toward the balance. */
function buildPallet(): WheelGeometry {
  const z = LEVEL.escape;
  const shape = trace(
    cut(
      0.05,
      join(
        0.5,
        circle(0, 0, 0.42),
        bar(0, 0, 0.26, 2.2, 0, 0.17),
        bar(2.2, 0, 0.2, 2.62, 0.26, 0.13),
        bar(2.2, 0, 0.2, 2.62, -0.26, 0.13),
        bar(0, 0, 0.3, -1.05, 1.32, 0.26),
        bar(0, 0, 0.3, -1.05, -1.32, 0.26),
      ),
      circle(0, 0, 0.16),
    ),
    3.4,
    0.09,
  );
  const jewel = (y: number, lean: number) =>
    moved(
      place(
        plate(
          new Shape([
            new Vector2(-0.42, -0.13),
            new Vector2(0.3, -0.13),
            new Vector2(0.3, 0.13),
            new Vector2(-0.3, 0.13),
          ]),
          -0.16,
          0.16,
          0.015,
        ),
        new Matrix4().makeRotationZ(lean),
      ),
      -1.32,
      y,
      z,
    );
  return {
    pivot: PIVOTS.pallet,
    brass: null,
    steel: merge([
      ...shape.map((s) =>
        plate(s, z - 0.11, z + 0.11, 0.04, (_, n) => (Math.abs(n.z) > 0.9 ? [0.9, 0, 0, 1] : [0, 0, 0, 1]), {
          bevelSegments: 1,
        }),
      ),
      arbor(0.16, -3.3, -1.3),
    ]),
    ruby: merge([jewel(1.36, 0.25), jewel(-1.36, -0.25)]),
  };
}

export const BALANCE_RADIUS = 4.55;

function buildBalance(): WheelGeometry {
  const z = LEVEL.balance;
  const r = BALANCE_RADIUS;
  const rim = lathe(
    [
      { r: r, z: z - 0.24, fillet: 0.05, brushed: 0 },
      { r: r, z: z + 0.24, fillet: 0.05, brushed: 0.7 },
      { r: r - 0.5, z: z + 0.24, fillet: 0.05, brushed: 0 },
      { r: r - 0.5, z: z - 0.24, fillet: 0.05, brushed: 0.7 },
    ],
    { segments: 96, closed: true },
  );
  const arms = trace(
    join(
      0.7,
      circle(0, 0, 0.62),
      ...[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2;
        return bar(0, 0, 0.32, Math.cos(a) * (r - 0.3), Math.sin(a) * (r - 0.3), 0.22);
      }),
    ),
    r + 0.4,
    0.14,
  ).map((s) => plate(s, z - 0.1, z + 0.1, 0.03, wheelBrush, { bevelSegments: 1 }));
  const screws = Array.from({ length: 12 }, (_, i) => {
    const a = ((i + 0.5) / 12) * Math.PI * 2;
    const screw = lathe(
      [
        { r: 0.2, z: -0.05 },
        { r: 0.2, z: 0.24, fillet: 0.05 },
        { r: 0.001, z: 0.26 },
      ],
      { segments: 14 },
    );
    return place(
      screw,
      new Matrix4()
        .makeRotationZ(a)
        .multiply(new Matrix4().makeTranslation(r, 0, z))
        .multiply(new Matrix4().makeRotationY(Math.PI / 2)),
    );
  });
  return {
    pivot: PIVOTS.balance,
    brass: merge([rim, ...arms, ...screws]),
    steel: merge([
      arbor(0.17, -3.75, -1.3),
      lathe(
        [
          { r: 0.55, z: -2.75 },
          { r: 0.55, z: -2.62, fillet: 0.03 },
          { r: 0.1, z: -2.62 },
        ],
        { segments: 28 },
      ),
    ]),
    ruby: moved(
      lathe(
        [
          { r: 0.11, z: -2.8 },
          { r: 0.11, z: -2.45 },
          { r: 0.001, z: -2.45 },
        ],
        { segments: 12 },
      ),
      0.42,
      0,
    ),
  };
}

export const SPRING = { inner: 0.5, outer: 2.75, z: -3.55 };

/** The hairspring. `grain.x` runs from 0 at the balance to 1 at the fixed end. */
export function buildHairspring(): BufferGeometry {
  const turns = 9;
  const steps = turns * 44;
  const loops: Loop[] = [];
  const { inner, outer, z } = SPRING;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = t * turns * Math.PI * 2;
    const r = inner + (outer - inner) * t;
    const at = (dr: number, dz: number) => [Math.cos(a) * (r + dr), Math.sin(a) * (r + dr), z + dz] as const;
    loops.push([at(0.022, -0.09), at(0.022, 0.09), at(-0.022, 0.09), at(-0.022, -0.09)]);
  }
  const geometry = loft(loops, POLISHED, { crease: 0.4 });
  const position = geometry.getAttribute("position");
  const grain = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    grain[i * 2] = (Math.hypot(position.getX(i), position.getY(i)) - inner) / (outer - inner);
  }
  geometry.setAttribute("grain", new Float32BufferAttribute(grain, 2));
  return geometry;
}

const SCREWS: readonly (readonly [number, number])[] = [
  [-10.6, 6.6],
  [0.6, 13.0],
  [11.3, 5.6],
  [-12.3, -4.6],
  [-5.6, -10.9],
  [10.6, -8.1],
];

const bridges = (): { barrel: Distance; train: Distance; cock: Distance } => {
  const P = PIVOTS;
  const rim = circle(0, 0, MOVEMENT_RADIUS - 0.55);
  const clear = circle(P.balance.x, P.balance.y, BALANCE_RADIUS + 0.75);
  const top: Distance = (x, y) => 2.7 - y + 0.018 * x * x * (x < 0 ? 0.55 : 0.2) - 0.09 * x;
  const both =
    (a: Distance, b: Distance): Distance =>
    (x, y) =>
      Math.max(a(x, y), b(x, y));
  const barrel = cut(0.8, join(1.6, both(rim, top), circle(0, 0, 1.55)), clear);
  const train = both(
    rim,
    join(
      1.8,
      bar(-13.2, -4.9, 2.6, P.third.x, P.third.y, 1.35),
      bar(-6.2, -12.2, 2.6, P.fourth.x, P.fourth.y, 1.3),
      bar(P.third.x, P.third.y, 1.25, P.fourth.x, P.fourth.y, 1.25),
      bar(P.fourth.x, P.fourth.y, 1.25, P.escape.x, P.escape.y, 1.0),
    ),
  );
  const cock = both(
    rim,
    join(1.4, bar(11.4, -8.7, 2.4, P.balance.x, P.balance.y, 1.35), circle(P.balance.x, P.balance.y, 1.5)),
  );
  return { barrel, train, cock };
};

/** Bridges with wide polished bevels. The top surface carries the stripes. */
export function buildBridges(): BufferGeometry {
  const { barrel, train, cock } = bridges();
  const drill = (field: Distance, holes: readonly (readonly [number, number, number])[]) =>
    cut(0.02, field, ...holes.map(([x, y, r]) => circle(x, y, r)));
  const P = PIVOTS;
  const thick = LEVEL.bridgeTop - LEVEL.bridgeBottom;
  const make = (field: Distance, z: number, height: number) =>
    trace(seen(field), MOVEMENT_RADIUS + 1, 0.2).map((s) =>
      facingBack(plate(s, 0, height, 0.2, flatBrush(1, "y"), { bevelSegments: 2, crease: 0.35 }), z),
    );
  const parts = [
    ...make(
      drill(barrel, [
        [P.barrel.x, P.barrel.y, 0.9],
        [P.centre.x, P.centre.y, 0.62],
        ...SCREWS.slice(0, 3).map(([x, y]) => [x, y, 0.72] as const),
      ]),
      LEVEL.bridgeTop,
      thick,
    ),
    ...make(
      drill(train, [
        [P.third.x, P.third.y, 0.55],
        [P.fourth.x, P.fourth.y, 0.55],
        [P.escape.x, P.escape.y, 0.48],
        ...SCREWS.slice(3, 5).map(([x, y]) => [x, y, 0.72] as const),
      ]),
      LEVEL.bridgeTop,
      thick,
    ),
    ...make(
      drill(cock, [[P.balance.x, P.balance.y, 0.62], ...SCREWS.slice(5).map(([x, y]) => [x, y, 0.72] as const)]),
      LEVEL.cockTop,
      LEVEL.cockTop - LEVEL.bridgeBottom,
    ),
  ];
  return merge(parts);
}

/** Screws, set level with the bridges. */
export function buildScrews(): BufferGeometry {
  return merge(
    SCREWS.map(([x, y], i) => {
      const slot = new Shape([
        new Vector2(-0.6, -0.1),
        new Vector2(0.6, -0.1),
        new Vector2(0.6, 0.1),
        new Vector2(-0.6, 0.1),
      ]);
      const head = new Shape();
      head.absarc(0, 0, 0.66, 0, Math.PI * 2, false);
      head.holes.push(new Path(slot.getPoints().reverse()));
      const disc = plate(head, 0, 0.2, 0.05, wheelBrush, { bevelSegments: 2 });
      const floor = lathe(
        [
          { r: 0.64, z: 0.02 },
          { r: 0.001, z: 0.02 },
        ],
        { segments: 24, open: () => 0.3 },
      );
      const turned = place(merge([disc, floor]), new Matrix4().makeRotationZ(i * 1.3));
      return moved(facingBack(turned, LEVEL.bridgeBottom + 0.14), x, y);
    }),
  );
}

/** Ruby bearings in polished settings, one for each pivot. */
export function buildJewels(): { ruby: BufferGeometry; setting: BufferGeometry } {
  const P = PIVOTS;
  const list: [Pivot, number][] = [
    [P.centre, 0.62],
    [P.third, 0.55],
    [P.fourth, 0.55],
    [P.escape, 0.48],
    [P.balance, 0.62],
  ];
  const ruby: BufferGeometry[] = [];
  const setting: BufferGeometry[] = [];
  for (const [p, r] of list) {
    const z = LEVEL.bridgeBottom + 0.1;
    ruby.push(
      moved(
        facingBack(
          lathe(
            [
              { r: r * 0.78, z: 0 },
              { r: r * 0.7, z: 0.05, fillet: 0.03 },
              { r: r * 0.2, z: -0.07, fillet: 0.03 },
              { r: r * 0.18, z: -0.3 },
            ],
            { segments: 32 },
          ),
          z,
        ),
        p.x,
        p.y,
      ),
    );
    setting.push(
      moved(
        facingBack(
          lathe(
            [
              { r, z: -0.3 },
              { r, z: 0.06, fillet: 0.03 },
              { r: r * 0.86, z: 0.06, fillet: 0.03 },
              { r: r * 0.77, z: -0.04 },
            ],
            { segments: 32 },
          ),
          z,
        ),
        p.x,
        p.y,
      ),
    );
  }
  return { ruby: merge(ruby), setting: merge(setting) };
}

/** The ratchet wheel that sits on the barrel bridge. */
export function buildRatchet(): BufferGeometry {
  const P = PIVOTS.barrel;
  const wheelShape = gearShape(48, 0.16, 0, 0);
  const g = merge([
    plate(wheelShape, 0, 0.32, 0.05, (p, n) => (n.z > 0.95 ? around(1)(p, n) : [0, 0, 0, 1]), { bevelSegments: 1 }),
    lathe(
      [
        { r: 1.25, z: 0.3 },
        { r: 1.25, z: 0.55, fillet: 0.08 },
        { r: 0.001, z: 0.58 },
      ],
      { segments: 40 },
    ),
  ]);
  return moved(facingBack(g, LEVEL.bridgeBottom - 0.01), P.x, P.y);
}

/** The main plate that everything is screwed to. */
export function buildMainPlate(): BufferGeometry {
  const r = MOVEMENT_RADIUS;
  return lathe(
    [
      { r: 0.35, z: LEVEL.plateBottom, brushed: 0.6 },
      { r: r - 0.5, z: LEVEL.plateBottom, brushed: 0.6 },
      { r: r - 0.5, z: -2.9, fillet: 0.04, brushed: 0.6 },
      { r: r - 0.1, z: -2.9, fillet: 0.06, brushed: 0.8 },
      { r, z: LEVEL.plateTop, fillet: 0.06, brushed: 0.9 },
      { r: 0.35, z: LEVEL.plateTop },
    ],
    { segments: 144, open: (radius, z) => (z < -1.2 && radius < r - 0.45 ? 0.62 : 1) },
  );
}
