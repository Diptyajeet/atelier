import { SLOTS, SLOT_NAMES, type Catalog, type Design, type Option, type SlotId } from "./catalog.ts";
import type { Paise } from "./money.ts";

export interface Condition {
  slot: SlotId;
  in: string[];
}

interface RuleBase {
  id: string;
  /** Every condition must hold for the rule to apply. */
  when: Condition[];
}

export type Rule =
  | (RuleBase & { kind: "requires"; slot: SlotId; allowed: string[]; reason: string })
  | (RuleBase & { kind: "excludes"; slot: SlotId; blocked: string[]; reason: string })
  | (RuleBase & { kind: "limit"; field: "engraving"; max: number; reason: string })
  | (RuleBase & { kind: "price"; amount: Paise; label: string });

export interface Change {
  slot: SlotId | "engraving";
  from: string;
  to: string;
}

export interface Problem {
  code: "unknown-option" | "discontinued" | "rule" | "engraving-characters";
  ruleId?: string;
  slots: (SlotId | "engraving")[];
  message: string;
}

/** Letters, digits and a few marks the engraving tool can cut. */
export const ENGRAVING_PATTERN = /^[A-Za-z0-9 .,&'·:/+-]*$/;

export function applies(rule: Rule, design: Design): boolean {
  return rule.when.every((c) => c.in.includes(design[c.slot]));
}

export function findOption(catalog: Catalog, slot: SlotId, id: string): Option | undefined {
  return catalog.options.find((o) => o.slot === slot && o.id === id);
}

export function activeOptions(catalog: Catalog, slot: SlotId): Option[] {
  return catalog.options.filter((o) => o.slot === slot && o.status === "active");
}

function breaks(rule: Rule, design: Design): boolean {
  if (rule.kind === "price" || !applies(rule, design)) return false;
  if (rule.kind === "requires") return !rule.allowed.includes(design[rule.slot]);
  if (rule.kind === "excludes") return rule.blocked.includes(design[rule.slot]);
  return design[rule.field].length > rule.max;
}

/** Returns every problem with a design, never only the first. */
export function check(design: Design, catalog: Catalog): Problem[] {
  const problems: Problem[] = [];
  for (const slot of SLOTS) {
    const found = findOption(catalog, slot, design[slot]);
    if (!found) {
      problems.push({
        code: "unknown-option",
        slots: [slot],
        message: `${SLOT_NAMES[slot]} has no option called "${design[slot]}".`,
      });
    } else if (found.status === "discontinued") {
      const nearest = found.nearest ? findOption(catalog, slot, found.nearest) : undefined;
      problems.push({
        code: "discontinued",
        slots: [slot],
        message: nearest
          ? `${found.name} is no longer made. The nearest option is ${nearest.name}.`
          : `${found.name} is no longer made.`,
      });
    }
  }
  if (!ENGRAVING_PATTERN.test(design.engraving)) {
    problems.push({
      code: "engraving-characters",
      slots: ["engraving"],
      message: "The engraving can use letters A to Z, digits, spaces and . , & ' · : / + -",
    });
  }
  for (const rule of catalog.rules) {
    if (rule.kind === "price" || !breaks(rule, design)) continue;
    const target = rule.kind === "limit" ? rule.field : rule.slot;
    problems.push({
      code: "rule",
      ruleId: rule.id,
      slots: [...new Set([...rule.when.map((c) => c.slot), target])],
      message: rule.reason,
    });
  }
  return problems;
}

export const isValid = (design: Design, catalog: Catalog): boolean => check(design, catalog).length === 0;

function repairedEngraving(design: Design, catalog: Catalog): string {
  let text = [...design.engraving].filter((c) => ENGRAVING_PATTERN.test(c)).join("");
  for (const rule of catalog.rules) {
    if (rule.kind === "limit" && applies(rule, design)) text = text.slice(0, rule.max).trimEnd();
  }
  return text;
}

/**
 * Finds the smallest set of changes that makes a design valid. Slots in `keep`
 * (what the person just chose) are only touched when nothing else works. The
 * search order is fixed, so every client reaches the same answer.
 */
export function smallestRepair(
  design: Design,
  catalog: Catalog,
  keep: readonly SlotId[] = [],
): { design: Design; changes: Change[] } | null {
  if (isValid(design, catalog)) return { design, changes: [] };

  const attempt = (locked: ReadonlySet<SlotId>) => {
    for (let depth = 0; depth <= SLOTS.length; depth++) {
      const found = search(design, catalog, locked, new Set(), depth);
      if (found) return found;
    }
    return null;
  };

  const repaired = attempt(new Set(keep)) ?? (keep.length ? attempt(new Set()) : null);
  if (!repaired) return null;
  const changes: Change[] = [];
  for (const slot of [...SLOTS, "engraving"] as const) {
    if (design[slot] !== repaired[slot]) changes.push({ slot, from: design[slot], to: repaired[slot] });
  }
  return { design: repaired, changes };
}

/** Depth-limited search that only branches on slots named by a current problem. */
function search(
  design: Design,
  catalog: Catalog,
  locked: ReadonlySet<SlotId>,
  changed: ReadonlySet<SlotId>,
  budget: number,
): Design | null {
  const candidate = { ...design, engraving: repairedEngraving(design, catalog) };
  const problems = check(candidate, catalog);
  if (problems.length === 0) return candidate;
  if (budget === 0) return null;

  const involved = new Set(problems.flatMap((p) => p.slots));
  for (const slot of SLOTS) {
    if (!involved.has(slot) || locked.has(slot) || changed.has(slot)) continue;
    const current = findOption(catalog, slot, design[slot]);
    const options = activeOptions(catalog, slot).filter((o) => o.id !== design[slot]);
    options.sort((a, b) => Number(b.id === current?.nearest) - Number(a.id === current?.nearest));
    for (const next of options) {
      const result = search(
        { ...design, [slot]: next.id },
        catalog,
        locked,
        new Set([...changed, slot]),
        budget - 1,
      );
      if (result) return result;
    }
  }
  return null;
}

export type Availability = { option: Option } & (
  | { state: "available" }
  | { state: "needs-changes"; reasons: string[]; changes: Change[] }
  | { state: "impossible"; reasons: string[] }
);

/** What would happen if each option in a slot were chosen now. */
export function availability(design: Design, catalog: Catalog, slot: SlotId): Availability[] {
  return activeOptions(catalog, slot).map((option) => {
    const next = { ...design, [slot]: option.id };
    const problems = check(next, catalog);
    if (problems.length === 0) return { option, state: "available" as const };
    const reasons = problems.map((p) => p.message);
    const repair = smallestRepair(next, catalog, [slot]);
    return repair && repair.design[slot] === option.id
      ? { option, state: "needs-changes" as const, reasons, changes: repair.changes }
      : { option, state: "impossible" as const, reasons };
  });
}

/**
 * Reasons a catalogue cannot be published. Every active option must be part of
 * at least one complete valid design.
 */
export function publishProblems(catalog: Catalog): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const option of catalog.options) {
    const key = `${option.slot}/${option.id}`;
    if (seen.has(key)) problems.push(`${key} is listed twice.`);
    seen.add(key);
    if (!Number.isSafeInteger(option.price) || option.price < 0) {
      problems.push(`${option.name} needs a price in whole paise, zero or more.`);
    }
    if (option.nearest && findOption(catalog, option.slot, option.nearest)?.status !== "active") {
      problems.push(`${option.name} points to a nearest option that is not available.`);
    }
  }
  for (const rule of catalog.rules) {
    const named = [
      ...rule.when.flatMap((c) => c.in.map((id) => [c.slot, id] as const)),
      ...(rule.kind === "requires" ? rule.allowed.map((id) => [rule.slot, id] as const) : []),
      ...(rule.kind === "excludes" ? rule.blocked.map((id) => [rule.slot, id] as const) : []),
    ];
    for (const [slot, id] of named) {
      if (!findOption(catalog, slot, id)) problems.push(`Rule ${rule.id} names an unknown option: ${slot}/${id}.`);
    }
  }
  for (const slot of SLOTS) {
    if (activeOptions(catalog, slot).length === 0) problems.push(`${SLOT_NAMES[slot]} has no available option.`);
  }
  if (problems.length > 0) return problems;
  for (const option of catalog.options) {
    if (option.status === "active" && !completeDesign(catalog, { [option.slot]: option.id })) {
      problems.push(`${SLOT_NAMES[option.slot]}: ${option.name} can never be chosen under these rules.`);
    }
  }
  return problems;
}

/** Fills the empty slots so that every rule holds, or returns null. */
export function completeDesign(catalog: Catalog, partial: Partial<Design>): Design | null {
  const fill = (index: number, chosen: Partial<Design>): Design | null => {
    const known = (rule: Rule) =>
      rule.when.every((c) => chosen[c.slot] !== undefined) &&
      (rule.kind === "limit" || rule.kind === "price" || chosen[rule.slot] !== undefined);
    const full = { engraving: "", ...chosen } as Design;
    if (catalog.rules.some((rule) => known(rule) && breaks(rule, full))) return null;
    const slot = SLOTS[index];
    if (!slot) return full;
    if (chosen[slot] !== undefined) return fill(index + 1, chosen);
    for (const option of activeOptions(catalog, slot)) {
      const result = fill(index + 1, { ...chosen, [slot]: option.id });
      if (result) return result;
    }
    return null;
  };
  return fill(0, partial);
}
