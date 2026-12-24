/**
 * All sizes are millimetres. The dial surface is z = 0, the wearer looks along
 * -Z, 12 o'clock is +Y and the crown is +X.
 */
export interface Dimensions {
  caseRadius: number;
  /** Radius of the dial that can be seen inside the inner ring. */
  opening: number;
  dialRadius: number;
  crystalRadius: number;
  strapWidth: number;
  lugToLug: number;
  lugWidth: number;
  caseTop: number;
  caseBottom: number;
  bezelTop: number;
  /** The recessed seconds dial at 6 o'clock. */
  seconds: { x: number; y: number; r: number };
  /** Scale of dial furniture relative to the 38 mm watch. */
  scale: number;
}

export function dimensions(size: string): Dimensions {
  const caseRadius = size === "41" ? 20.5 : 19;
  const scale = caseRadius / 19;
  return {
    caseRadius,
    opening: caseRadius - 3.1,
    dialRadius: caseRadius - 2.7,
    crystalRadius: caseRadius - 2.2,
    strapWidth: size === "41" ? 21 : 20,
    lugToLug: size === "41" ? 49.6 : 46,
    lugWidth: 2.9,
    caseTop: 0.9,
    caseBottom: -4.9,
    bezelTop: 2.55,
    seconds: { x: 0, y: -7.5 * scale, r: 3.9 * scale },
    scale,
  };
}

export type Vec3 = readonly [number, number, number];

/** Fixed attachment points. A part is built around its anchor and fits by definition. */
export function anchors(d: Dimensions) {
  const lugY = d.lugToLug / 2 - 2.1;
  return {
    crystalSeat: [0, 0, 1.95] as Vec3,
    bezelSeat: [0, 0, d.caseTop] as Vec3,
    dialSeat: [0, 0, 0] as Vec3,
    handPost: [0, 0, 0] as Vec3,
    secondsPost: [d.seconds.x, d.seconds.y, 0] as Vec3,
    movementSeat: [0, 0, -0.5] as Vec3,
    backSeat: [0, 0, d.caseBottom] as Vec3,
    crownTube: [d.caseRadius, 0, -2] as Vec3,
    strapBar12: [0, lugY, -4.1] as Vec3,
    strapBar6: [0, -lugY, -4.1] as Vec3,
  };
}
export type AnchorId = keyof ReturnType<typeof anchors>;
