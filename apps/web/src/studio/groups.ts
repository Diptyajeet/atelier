import type { SlotId } from "@atelier/domain";
import type { PoseId } from "@/stage/poses";

export type Field = SlotId | "engraving";
export interface Group {
  id: string;
  name: string;
  fields: readonly Field[];
  pose: PoseId;
}
export const GROUPS: readonly Group[] = [
  { id: "case", name: "Case", fields: ["metal", "finish", "size", "bezel", "crystal"], pose: "case" },
  { id: "dial", name: "Dial", fields: ["dialColour", "dialTexture", "markers", "hands"], pose: "dialClose" },
  { id: "back", name: "Movement", fields: ["movement", "engraving"], pose: "caseBack" },
  { id: "strap", name: "Strap", fields: ["strap", "buckle"], pose: "strap" },
];
/** Fields that are better seen from somewhere else than their group. */
export const POSE_FOR: Partial<Record<Field, PoseId>> = { buckle: "buckle" };
