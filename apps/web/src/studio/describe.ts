import { SLOT_NAMES, SLOTS, type Design } from "@atelier/domain";

/** The design in words, for people who do not see the 3D view. */
export function describe(design: Design, name: (slot: (typeof SLOTS)[number]) => string): string {
  const parts = SLOTS.map((slot) => `${SLOT_NAMES[slot]}: ${name(slot)}`);
  if (design.engraving) parts.push(`Engraving: ${design.engraving}`);
  return `${parts.join(". ")}.`;
}
