import { rupees, type Paise } from "./money.ts";
import type { Rule } from "./rules.ts";

/** Order here is the order the studio shows, and the order repairs are applied. */
export const SLOTS = [
  "size",
  "metal",
  "finish",
  "bezel",
  "dialColour",
  "dialTexture",
  "markers",
  "hands",
  "crystal",
  "movement",
  "strap",
  "buckle",
] as const;

export type SlotId = (typeof SLOTS)[number];

export type Selection = Record<SlotId, string>;

export interface Design extends Selection {
  engraving: string;
}

export interface Option {
  id: string;
  slot: SlotId;
  name: string;
  /** One plain sentence, also read by screen readers in place of the 3D view. */
  description: string;
  price: Paise;
  /** Working days this choice adds to production. */
  days: number;
  status: "active" | "discontinued";
  /** The nearest option to offer when this one is discontinued. */
  nearest?: string;
  swatch?: string;
}

export interface Catalog {
  version: number;
  basePrice: Paise;
  baseDays: number;
  engravingPrice: Paise;
  options: Option[];
  rules: Rule[];
}

export const SLOT_NAMES: Record<SlotId, string> = {
  size: "Case size",
  metal: "Case metal",
  finish: "Finish",
  bezel: "Bezel",
  dialColour: "Dial colour",
  dialTexture: "Dial texture",
  markers: "Markers",
  hands: "Hands",
  crystal: "Crystal",
  movement: "Movement",
  strap: "Strap",
  buckle: "Buckle",
};

function option(
  slot: SlotId,
  id: string,
  name: string,
  price: number,
  days: number,
  description: string,
  swatch?: string,
): Option {
  return {
    slot,
    id,
    name,
    price: rupees(price),
    days,
    description,
    status: "active",
    ...(swatch ? { swatch } : {}),
  };
}

export const FIRST_CATALOG: Catalog = {
  version: 1,
  basePrice: rupees(148_000),
  baseDays: 24,
  engravingPrice: rupees(3_500),
  options: [
    option("size", "38", "38 mm", 0, 0, "46 mm from lug to lug. Sits inside most wrists."),
    option("size", "41", "41 mm", 4_000, 0, "49.6 mm from lug to lug, with a wider strap."),

    option("metal", "steel", "Steel", 0, 0, "Cool grey 316L steel.", "#b9bcbf"),
    option("metal", "titanium", "Titanium", 22_000, 3, "Darker than steel and close to half the weight.", "#8d8b88"),
    option("metal", "bronze", "Bronze", 14_000, 2, "Warm metal that darkens as it is worn.", "#b08a5b"),
    option("metal", "rose", "Rose gold", 312_000, 6, "Solid 18 carat gold with copper in the alloy.", "#d3a184"),

    option("finish", "duo", "Brushed and polished", 6_000, 2, "Brushed flanks with polished bevels between them."),
    option("finish", "polished", "Polished", 3_000, 1, "Mirror polished on every face."),
    option("finish", "brushed", "Brushed", 0, 0, "Brushed all over, with softened edges."),

    option("bezel", "smooth", "Smooth", 0, 0, "A single convex ring."),
    option("bezel", "stepped", "Stepped", 5_500, 1, "Two terraces cut into the ring."),
    option("bezel", "coin", "Coin edge", 9_000, 2, "Fine vertical ribs around the side."),

    option("dialColour", "petrol", "Petrol", 0, 0, "Deep blue green.", "#17424a"),
    option("dialColour", "ivory", "Ivory", 0, 0, "Warm off-white.", "#e6dcc6"),
    option("dialColour", "slate", "Slate", 0, 0, "Neutral dark grey.", "#3a3d42"),
    option("dialColour", "copper", "Copper", 4_000, 1, "Soft pink metal.", "#c98f73"),
    option("dialColour", "oxblood", "Oxblood", 0, 0, "Dark red, close to brown in shade.", "#571f20"),
    option("dialColour", "moss", "Moss", 0, 0, "Muted olive green.", "#4b5237"),

    option("dialTexture", "sunray", "Sunray", 0, 0, "Fine lines brushed out from the centre."),
    option("dialTexture", "grain", "Grained", 2_000, 1, "An even, matt, sandy surface."),
    option("dialTexture", "guilloche", "Guilloché", 28_000, 5, "Waves engraved outward from the centre."),
    option("dialTexture", "enamel", "Enamel", 36_000, 8, "Glass fused to metal in a kiln, then polished flat."),

    option("markers", "baton", "Batons", 0, 0, "Applied bars with bevelled edges."),
    option("markers", "wedge", "Wedges", 3_000, 0, "Applied markers that narrow toward the centre."),
    option("markers", "roman", "Roman numerals", 7_500, 1, "Applied numerals, each cut from solid metal."),
    option("markers", "printed", "Printed", 0, 0, "Flat printed bars with nothing raised."),

    option("hands", "dauphine", "Dauphine", 0, 0, "Broad tapering hands with a central ridge."),
    option("hands", "baton", "Baton", 0, 0, "Slim straight hands with bevelled sides."),
    option("hands", "leaf", "Leaf", 3_500, 1, "Curved hands that swell and then narrow."),

    option("crystal", "domed", "Domed sapphire", 0, 0, "A low dome that follows the bezel."),
    option("crystal", "flat", "Flat sapphire", 0, 0, "Level across the top, with a polished edge."),
    option("crystal", "box", "Box sapphire", 8_000, 1, "Stands above the bezel with a tall, clear edge."),

    option("movement", "a1", "A1 hand-wound", 0, 0, "Straight brushed bridges and steel screws."),
    option("movement", "a1s", "A1 striped", 42_000, 6, "Striped bridges, polished bevels and blued screws."),

    option("strap", "tan", "Tan leather", 0, 0, "Vegetable tanned calf with cream stitching.", "#a5663a"),
    option("strap", "black", "Black leather", 0, 0, "Fine grained calf with tonal stitching.", "#1d1b1a"),
    option("strap", "olive", "Olive canvas", 0, 0, "Woven cotton with a leather lining.", "#5b5a40"),
    option("strap", "navy", "Navy canvas", 0, 0, "Woven cotton with a leather lining.", "#26314a"),
    option("strap", "links", "Metal bracelet", 32_000, 4, "Solid links in the same metal as the case.", "#a9acaf"),

    option("buckle", "pin", "Pin buckle", 0, 0, "A frame and tongue in the case metal."),
    option("buckle", "folding", "Folding clasp", 9_500, 1, "A hinged clasp that opens in two halves."),
  ],
  rules: [
    {
      id: "links-need-folding",
      kind: "requires",
      when: [{ slot: "strap", in: ["links"] }],
      slot: "buckle",
      allowed: ["folding"],
      reason: "A metal bracelet has no holes, so it closes with the folding clasp.",
    },
    {
      id: "canvas-no-folding",
      kind: "excludes",
      when: [{ slot: "strap", in: ["olive", "navy"] }],
      slot: "buckle",
      blocked: ["folding"],
      reason: "Lined canvas is too thick to pass through the folding clasp.",
    },
    {
      id: "links-metals",
      kind: "excludes",
      when: [{ slot: "metal", in: ["bronze", "rose"] }],
      slot: "strap",
      blocked: ["links"],
      reason: "The bracelet is made in steel and titanium only.",
    },
    {
      id: "enamel-printed",
      kind: "requires",
      when: [{ slot: "dialTexture", in: ["enamel"] }],
      slot: "markers",
      allowed: ["printed"],
      reason: "Drilling holes for applied markers would crack an enamel dial.",
    },
    {
      id: "guilloche-no-roman",
      kind: "excludes",
      when: [{ slot: "dialTexture", in: ["guilloche"] }],
      slot: "markers",
      blocked: ["roman"],
      reason: "Roman numerals need a flat surface and cannot sit level on engraved waves.",
    },
    {
      id: "titanium-no-polish",
      kind: "excludes",
      when: [{ slot: "metal", in: ["titanium"] }],
      slot: "finish",
      blocked: ["polished"],
      reason: "Titanium smears when polished all over, so it is brushed.",
    },
    {
      id: "box-no-coin",
      kind: "excludes",
      when: [{ slot: "crystal", in: ["box"] }],
      slot: "bezel",
      blocked: ["coin"],
      reason: "The coin edge bezel is too narrow to hold the box crystal.",
    },
    {
      id: "engraving-38",
      kind: "limit",
      when: [{ slot: "size", in: ["38"] }],
      field: "engraving",
      max: 24,
      reason: "The 38 mm case back has room for 24 characters.",
    },
    {
      id: "engraving-41",
      kind: "limit",
      when: [{ slot: "size", in: ["41"] }],
      field: "engraving",
      max: 30,
      reason: "The 41 mm case back has room for 30 characters.",
    },
    {
      id: "gold-duo-finish",
      kind: "price",
      when: [
        { slot: "metal", in: ["rose"] },
        { slot: "finish", in: ["duo"] },
      ],
      amount: rupees(8_000),
      label: "Hand finishing on gold",
    },
    {
      id: "guilloche-large",
      kind: "price",
      when: [
        { slot: "dialTexture", in: ["guilloche"] },
        { slot: "size", in: ["41"] },
      ],
      amount: rupees(3_000),
      label: "Larger engraved dial",
    },
  ],
};

export const DEFAULT_DESIGN: Design = {
  size: "38",
  metal: "steel",
  finish: "duo",
  bezel: "smooth",
  dialColour: "petrol",
  dialTexture: "sunray",
  markers: "baton",
  hands: "dauphine",
  crystal: "domed",
  movement: "a1s",
  strap: "tan",
  buckle: "pin",
  engraving: "",
};
