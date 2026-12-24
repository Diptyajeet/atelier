import { DEFAULT_DESIGN, SLOTS, type Catalog, type Design } from "./catalog.ts";
import { check, smallestRepair, type Change } from "./rules.ts";

/** Each of these is one key in a shared design, so two people can change different parts at once. */
export const DESIGN_FIELDS = [...SLOTS, "engraving"] as const;
export type DesignField = (typeof DESIGN_FIELDS)[number];

export interface Settled {
  design: Design;
  /** What had to change so that the choices fit together. Usually nothing. */
  changes: Change[];
  reasons: string[];
}

/**
 * Turns the shared choices into a watch that can be built. Two valid changes can
 * combine into an invalid one. The repair depends only on the choices and the
 * catalogue, so every client shows the same watch without asking anyone.
 */
export function settle(shared: { readonly [F in DesignField]?: unknown }, catalog: Catalog): Settled | null {
  if (!DESIGN_FIELDS.every((f) => typeof shared[f] === "string")) return null;
  const wanted = Object.fromEntries(DESIGN_FIELDS.map((f) => [f, shared[f]])) as unknown as Design;
  const reasons = check(wanted, catalog).map((p) => p.message);
  if (reasons.length === 0) return { design: wanted, changes: [], reasons };
  const repair = smallestRepair(wanted, catalog);
  if (repair) return { ...repair, reasons };
  const changes = DESIGN_FIELDS.filter((f) => wanted[f] !== DEFAULT_DESIGN[f]).map((slot) => ({
    slot,
    from: wanted[slot],
    to: DEFAULT_DESIGN[slot],
  }));
  return { design: DEFAULT_DESIGN, changes, reasons };
}

export const changedFields = (a: Design, b: Design): DesignField[] => DESIGN_FIELDS.filter((f) => a[f] !== b[f]);

/**
 * Carries a change made by someone else into earlier steps, so that undoing
 * takes back your own choices and never theirs.
 */
export function rebase(steps: readonly Design[], before: Design, after: Design): Design[] {
  const theirs = Object.fromEntries(changedFields(before, after).map((f) => [f, after[f]]));
  const moved = steps.map((step) => ({ ...step, ...theirs }));
  // A step that only touched the same part has nothing left to undo.
  return moved.filter((step, i) => i === 0 || changedFields(step, moved[i - 1]!).length > 0);
}
