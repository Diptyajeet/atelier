import type { Vec3 } from "./dimensions.ts";

/** Everything that can be moved on its own. */
export const PART_IDS = [
  "crystal",
  "bezel",
  "secondHand",
  "minuteHand",
  "hourHand",
  "ring",
  "dial",
  "plate",
  "train",
  "balance",
  "bridges",
  "case",
  "crown",
  "back",
  "strap12",
  "strap6",
  "buckle",
] as const;
export type PartId = (typeof PART_IDS)[number];

export type StageId = "strap" | "crystal" | "hands" | "dial" | "movement" | "back";

export interface AssemblyStep {
  part: PartId;
  stage: StageId;
  /** The way the part leaves the watch. */
  direction: Vec3;
  /** How far it travels, in millimetres. */
  distance: number;
}

/**
 * Taking the watch apart, in order. The timeline is worked out from this list
 * alone. Distances hold for the tallest parts, so any configuration opens.
 */
export const ASSEMBLY: readonly AssemblyStep[] = [
  { part: "strap12", stage: "strap", direction: [0, 1, 0], distance: 34 },
  { part: "buckle", stage: "strap", direction: [0, 1, 0], distance: 34 },
  { part: "strap6", stage: "strap", direction: [0, -1, 0], distance: 34 },
  { part: "crystal", stage: "crystal", direction: [0, 0, 1], distance: 86 },
  { part: "bezel", stage: "crystal", direction: [0, 0, 1], distance: 75 },
  { part: "secondHand", stage: "hands", direction: [0, 0, 1], distance: 66 },
  { part: "minuteHand", stage: "hands", direction: [0, 0, 1], distance: 61 },
  { part: "hourHand", stage: "hands", direction: [0, 0, 1], distance: 55.5 },
  { part: "ring", stage: "dial", direction: [0, 0, 1], distance: 48 },
  { part: "dial", stage: "dial", direction: [0, 0, 1], distance: 41 },
  { part: "plate", stage: "movement", direction: [0, 0, 1], distance: 28 },
  { part: "train", stage: "movement", direction: [0, 0, 1], distance: 19.5 },
  { part: "balance", stage: "movement", direction: [0, 0, 1], distance: 12 },
  { part: "bridges", stage: "movement", direction: [0, 0, 1], distance: 3 },
  { part: "case", stage: "back", direction: [0, 0, -1], distance: 12 },
  { part: "crown", stage: "back", direction: [0.8, 0, -0.6], distance: 20 },
  { part: "back", stage: "back", direction: [0, 0, -1], distance: 23 },
];

export const STAGES: readonly StageId[] = ["strap", "crystal", "hands", "dial", "movement", "back"];

export interface StageSpan {
  stage: StageId;
  /** When the parts start moving, when they arrive, and when the pause ends. From 0 to 1. */
  from: number;
  arrive: number;
  to: number;
}

const PAUSE = 0.7;

/** Longer journeys get more of the scroll, and every stage ends in a pause. */
export const STAGE_SPANS: readonly StageSpan[] = (() => {
  const weights = STAGES.map((stage) => {
    const far = Math.max(...ASSEMBLY.filter((s) => s.stage === stage).map((s) => s.distance));
    return 1 + Math.sqrt(far) / 8;
  });
  const total = weights.reduce((a, b) => a + b, 0) + PAUSE * weights.length;
  let at = 0;
  return STAGES.map((stage, i) => {
    const from = at / total;
    const arrive = (at + weights[i]!) / total;
    at += weights[i]! + PAUSE;
    return { stage, from, arrive, to: at / total };
  });
})();

/** Quick to leave, slow to seat, and exactly still at both ends. */
export const seat = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.35 ? (x / 0.35) ** 2 * 0.3 : 1 - ((1 - x) / 0.65) ** 3 * 0.7;
};

/** Stages that are held open on their own, such as a released strap in the back view. */
export type Held = Partial<Record<StageId, number>>;

/** Where a part sits when the watch is opened by `open`, from 0 to 1. */
export function offsetAt(step: AssemblyStep, open: number, held: Held = {}): [number, number, number] {
  const span = STAGE_SPANS.find((s) => s.stage === step.stage)!;
  const group = ASSEMBLY.filter((s) => s.stage === step.stage).sort((a, b) => b.distance - a.distance);
  const place = group.indexOf(step) / Math.max(1, group.length);
  // Parts in a stage leave one after another but arrive together. The one that
  // travels furthest leaves first, so nothing passes through its neighbour.
  const start = span.from + (span.arrive - span.from) * place * 0.35;
  const t = Math.max(seat((open - start) / (span.arrive - start)), held[step.stage] ?? 0);
  return step.direction.map((v) => v * step.distance * t) as [number, number, number];
}
