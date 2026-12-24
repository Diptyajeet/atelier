import { SLOTS, SLOT_NAMES, type Catalog, type Design, type SlotId } from "./catalog.ts";
import { allocate, assertPaise, percentOf, type Paise } from "./money.ts";
import { applies, findOption } from "./rules.ts";

export interface PriceLine {
  id: string;
  label: string;
  detail?: string;
  slot?: SlotId;
  amount: Paise;
}

export interface Quote {
  lines: PriceLine[];
  /** Price of the watch before delivery and coupons. GST is included, as on Indian price labels. */
  total: Paise;
  /** Estimated working days in production. */
  days: number;
}

/** Prices a design. The browser uses this for display and the server for charging. */
export function quote(design: Design, catalog: Catalog): Quote {
  const lines: PriceLine[] = [
    { id: "base", label: "Atelier One", detail: "Case, dial and hands", amount: catalog.basePrice },
  ];
  let days = catalog.baseDays;
  for (const slot of SLOTS) {
    const option = findOption(catalog, slot, design[slot]);
    if (!option) throw new Error(`Unknown option ${slot}/${design[slot]}`);
    days += option.days;
    if (option.price > 0)
      lines.push({ id: slot, slot, label: SLOT_NAMES[slot], detail: option.name, amount: option.price });
  }
  if (design.engraving.trim()) {
    lines.push({ id: "engraving", label: "Engraving", detail: design.engraving, amount: catalog.engravingPrice });
    days += 1;
  }
  for (const rule of catalog.rules) {
    if (rule.kind === "price" && applies(rule, design))
      lines.push({ id: rule.id, label: rule.label, amount: rule.amount });
  }
  return { lines, total: sum(lines.map((l) => l.amount)), days };
}

export const sum = (amounts: readonly Paise[]): Paise => assertPaise(amounts.reduce((a, b) => a + b, 0));

/** GST on wrist watches, in basis points. */
export const GST_RATE = 1800;
/** GST on the delivery charge follows the goods it travels with. */
export const SELLER_STATE = "KA";

export const STATES: Record<string, string> = {
  AN: "Andaman and Nicobar Islands",
  AP: "Andhra Pradesh",
  AR: "Arunachal Pradesh",
  AS: "Assam",
  BR: "Bihar",
  CH: "Chandigarh",
  CG: "Chhattisgarh",
  DH: "Dadra and Nagar Haveli and Daman and Diu",
  DL: "Delhi",
  GA: "Goa",
  GJ: "Gujarat",
  HR: "Haryana",
  HP: "Himachal Pradesh",
  JK: "Jammu and Kashmir",
  JH: "Jharkhand",
  KA: "Karnataka",
  KL: "Kerala",
  LA: "Ladakh",
  LD: "Lakshadweep",
  MP: "Madhya Pradesh",
  MH: "Maharashtra",
  MN: "Manipur",
  ML: "Meghalaya",
  MZ: "Mizoram",
  NL: "Nagaland",
  OD: "Odisha",
  PY: "Puducherry",
  PB: "Punjab",
  RJ: "Rajasthan",
  SK: "Sikkim",
  TN: "Tamil Nadu",
  TS: "Telangana",
  TR: "Tripura",
  UP: "Uttar Pradesh",
  UK: "Uttarakhand",
  WB: "West Bengal",
};

export interface Coupon {
  code: string;
  kind: "percent" | "amount";
  /** Basis points for "percent", paise for "amount". */
  value: number;
  minimum: Paise;
  /** Largest discount for a percentage coupon. */
  cap: Paise | null;
  startsAt: string;
  endsAt: string;
  maxUses: number | null;
  uses: number;
  active: boolean;
}

export type CouponResult = { ok: true; discount: Paise } | { ok: false; reason: string };

export function applyCoupon(coupon: Coupon | null, goods: Paise, now: Date): CouponResult {
  if (!coupon || !coupon.active) return { ok: false, reason: "This code is not known." };
  if (now < new Date(coupon.startsAt)) return { ok: false, reason: "This code is not active yet." };
  if (now >= new Date(coupon.endsAt)) return { ok: false, reason: "This code has expired." };
  if (coupon.maxUses !== null && coupon.uses >= coupon.maxUses)
    return { ok: false, reason: "This code has been used up." };
  if (goods < coupon.minimum) return { ok: false, reason: "The order is below the minimum for this code." };
  const raw = coupon.kind === "percent" ? percentOf(goods, coupon.value) : coupon.value;
  return { ok: true, discount: Math.min(goods, coupon.cap ?? raw, raw) };
}

export const DELIVERY = {
  standard: { name: "Insured courier", detail: "3 to 5 working days after production", price: 0, days: 5 },
  express: { name: "Express courier", detail: "Next working day after production", price: 90_000, days: 1 },
  collect: { name: "Collect from the workshop", detail: "By appointment in Bengaluru", price: 0, days: 0 },
} as const satisfies Record<string, { name: string; detail: string; price: Paise; days: number }>;
export type DeliveryId = keyof typeof DELIVERY;

export interface Totals {
  goods: Paise;
  discount: Paise;
  delivery: Paise;
  /** What is paid. Equal to goods - discount + delivery, with tax inside. */
  total: Paise;
  taxable: Paise;
  tax: { cgst: Paise; sgst: Paise; igst: Paise };
}

/**
 * Prices include GST, so tax is taken out of the total rather than added.
 * Within the seller's state it is split into CGST and SGST, otherwise it is IGST.
 */
export function totals(input: { goods: Paise; discount: Paise; delivery: DeliveryId; state: string }): Totals {
  const delivery = DELIVERY[input.delivery].price;
  const total = sum([input.goods, -input.discount, delivery]);
  if (total < 0) throw new RangeError("Total cannot be negative");
  const [taxable, tax] = allocate(total, [10_000, GST_RATE]) as [number, number];
  const local = input.delivery === "collect" || input.state === SELLER_STATE;
  const [cgst, sgst] = local ? (allocate(tax, [1, 1]) as [number, number]) : [0, 0];
  return {
    goods: input.goods,
    discount: input.discount,
    delivery,
    total,
    taxable,
    tax: { cgst, sgst, igst: local ? 0 : tax },
  };
}
