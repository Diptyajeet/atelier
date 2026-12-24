import {
  CanvasTexture,
  Color,
  DataTexture,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  PlaneGeometry,
  RedFormat,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
  type Material,
} from "three";
import { SLOTS, type Design, type SlotId } from "@atelier/domain";
import { ASSEMBLY, offsetAt, PART_IDS, type PartId } from "./assembly.ts";
import { anchors, dimensions, type Dimensions } from "./dimensions.ts";
import { PALLET_LINE, trainAt } from "./gears.ts";
import {
  CrystalMaterial,
  DialMaterial,
  DialShadows,
  engravedShade,
  InkMaterial,
  METALS,
  MetalMaterial,
  springTwist,
  StrapMaterial,
  STRAPS,
  ThreadMaterial,
  type MetalLook,
  type MetalOptions,
} from "./materials.ts";
import { buildBack, buildBackCrystal, engravingBand } from "./parts/back.ts";
import { buildBezel, buildCase, buildCrown, buildCrystal, buildInnerRing } from "./parts/case.ts";
import {
  buildDial,
  buildHand,
  buildHandCap,
  buildMarkers,
  buildPrinting,
  buildSecondHand,
  buildSecondsDial,
  handShapes,
} from "./parts/dial.ts";
import {
  buildBridges,
  buildHairspring,
  buildJewels,
  buildMainPlate,
  buildRatchet,
  buildScrews,
  buildWheels,
  type WheelId,
} from "./parts/movement.ts";
import { buildBracelet, buildBuckle, buildStrapHalf } from "./parts/strap.ts";
import { StudioLight } from "./studio-light.ts";
import { tsl, type N } from "./tsl.ts";

/** Dial shades. `tint` colours the light; `ink` is the printing on top. */
export const DIALS: Record<string, { tint: string; ink: string; accent: string }> = {
  petrol: { tint: "#1d5a66", ink: "#ece7da", accent: "#2f7480" },
  ivory: { tint: "#d9cdb2", ink: "#26221d", accent: "#8a7650" },
  slate: { tint: "#4a4e55", ink: "#ebe8e1", accent: "#6d7480" },
  copper: { tint: "#cd8d70", ink: "#2b1d17", accent: "#b06c4e" },
  oxblood: { tint: "#6d2224", ink: "#efe3d4", accent: "#8f3336" },
  moss: { tint: "#5c6540", ink: "#ece8d8", accent: "#707b4c" },
};

export type Quality = "high" | "medium" | "low";
/** Light samples per vertex across brushed metal. */
const SAMPLES: Record<Quality, number> = { high: 9, medium: 7, low: 5 };

/** Which parts have to be made again when a choice changes. */
export const PARTS_FOR: Record<SlotId | "engraving", readonly PartId[]> = {
  size: PART_IDS,
  metal: [
    "bezel",
    "case",
    "crown",
    "back",
    "strap12",
    "strap6",
    "buckle",
    "dial",
    "hourHand",
    "minuteHand",
    "secondHand",
  ],
  finish: ["bezel", "case", "crown", "back", "strap12", "strap6", "buckle"],
  bezel: ["bezel"],
  dialColour: ["dial", "ring", "hourHand", "minuteHand", "secondHand"],
  dialTexture: ["dial"],
  markers: ["dial"],
  hands: ["hourHand", "minuteHand"],
  crystal: ["crystal"],
  movement: ["plate", "bridges"],
  strap: ["strap12", "strap6"],
  buckle: ["buckle"],
  engraving: ["back"],
};

/** Parts that differ between two designs. */
export function changedParts(from: Design, to: Design): Set<PartId> {
  const parts = new Set<PartId>();
  for (const slot of [...SLOTS, "engraving"] as const) {
    if (from[slot] === to[slot]) continue;
    for (const part of PARTS_FOR[slot]) {
      // A bracelet follows the case metal and finish; leather and canvas do not.
      const follows = part === "strap12" || part === "strap6";
      if (follows && (slot === "metal" || slot === "finish") && to.strap !== "links") continue;
      // Hands and markers are always steel unless the case is gold or the dial is pale.
      parts.add(part);
    }
  }
  return parts;
}

export interface WatchOptions {
  quality?: Quality;
  /** CSS font family for the name on the dial and the engraving. */
  font?: string;
}

export class Watch {
  readonly root = new Group();
  readonly parts = {} as Record<PartId, Group>;
  readonly studio: StudioLight;
  readonly shadows: DialShadows;
  readonly quality: Quality;
  dims: Dimensions;
  design: Design;
  open = 0;
  private readonly font: string;
  private readonly dialColour: N = tsl.uniform(new Color());
  private readonly seconds: N = tsl.uniform(new Vector3());
  private readonly swing: N = tsl.uniform(0);
  private readonly wheels = new Map<WheelId, Group>();
  /** Extra movement of a part while it is being replaced. */
  private readonly lift = new Map<PartId, number>();

  constructor(design: Design, options: WatchOptions = {}) {
    this.quality = options.quality ?? "medium";
    this.font = options.font ?? "Georgia, serif";
    this.studio = new StudioLight(SAMPLES[this.quality]);
    this.shadows = new DialShadows(this.studio);
    this.design = design;
    this.dims = dimensions(design.size);
    for (const id of PART_IDS) {
      const group = new Group();
      group.name = id;
      this.parts[id] = group;
      this.root.add(group);
    }
    for (const id of PART_IDS) this.make(id);
    this.describeShadows();
    this.setTime(10, 8, 36);
    this.setOpen(0);
  }

  /** Swaps in a design, making only the parts that differ. */
  setDesign(design: Design, only?: ReadonlySet<PartId>) {
    const parts = only ?? changedParts(this.design, design);
    this.design = design;
    this.dims = dimensions(design.size);
    for (const id of parts) {
      this.clear(id);
      this.make(id);
    }
    this.describeShadows();
    this.place();
  }

  /** `order` draws near parts first, so the GPU can skip what they cover. */
  private add(
    id: PartId,
    geometry: BufferGeometry | null,
    material: Material,
    order = 0,
    to = this.parts[id],
  ): Mesh | null {
    if (!geometry) return null;
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = order;
    mesh.userData.presence = 1;
    to.add(mesh);
    return mesh;
  }

  private clear(id: PartId) {
    this.parts[id].traverse((child) => {
      if (!(child instanceof Mesh)) return;
      (child.geometry as BufferGeometry).dispose();
      (child.material as Material).dispose();
    });
    this.parts[id].clear();
  }

  private metal(look: MetalLook = METALS[this.design.metal]!, options: MetalOptions = {}) {
    return new MetalMaterial(this.studio, look, options);
  }

  /** Metal for hands and markers. Gold cases get gold ones, and pale dials follow the case. */
  private furniture(): MetalLook {
    const { metal, dialColour } = this.design;
    return metal === "rose" || (metal === "bronze" && dialColour === "ivory") ? METALS[metal]! : METALS.steel!;
  }

  private make(id: PartId) {
    const { design, dims: d, studio, shadows } = this;
    const dial = DIALS[design.dialColour]!;
    const s = d.scale;
    switch (id) {
      case "case":
        this.add(id, buildCase(d, design.finish), this.metal(), 5);
        break;
      case "bezel":
        this.add(id, buildBezel(d, design.bezel, design.finish), this.metal(), 1);
        break;
      case "crown":
        this.add(id, buildCrown(d, design.finish), this.metal(), 5)!.position.set(...anchors(d).crownTube);
        break;
      case "crystal":
        this.add(id, buildCrystal(d, design.crystal), new CrystalMaterial(studio), 10);
        break;
      case "ring": {
        const tint = `#${new Color(dial.tint).lerp(new Color("#8d8f92"), 0.35).getHexString()}`;
        this.add(id, buildInnerRing(d), this.metal({ tint, polished: 0.12, brushed: 0.3 }), 2);
        break;
      }
      case "dial": {
        this.dialColour.value.set(dial.tint);
        this.seconds.value.set(d.seconds.x, d.seconds.y, d.seconds.r);
        const face = (area: "face" | "seconds") =>
          new DialMaterial(studio, shadows, design.dialTexture, this.dialColour, this.seconds, area);
        this.add(id, buildDial(d), face("face"), 4);
        this.add(id, buildSecondsDial(d), face("seconds"), 4);
        const ink = new InkMaterial(studio, shadows, this.seconds);
        ink.colour.value.set(dial.ink);
        this.add(id, buildPrinting(d, design.markers), ink, 3);
        this.addWordmark(dial.ink);
        this.add(id, buildMarkers(d, design.markers), this.metal(this.furniture()));
        break;
      }
      case "hourHand":
        this.add(id, buildHand(d, design.hands, "hour"), this.metal(this.furniture(), { spread: 0.5 }));
        break;
      case "minuteHand":
        this.add(id, buildHand(d, design.hands, "minute"), this.metal(this.furniture(), { spread: 0.5 }));
        this.add(id, buildHandCap(d), this.metal(this.furniture()));
        break;
      case "secondHand":
        this.add(id, buildSecondHand(d), this.metal(this.furniture()));
        break;
      case "strap12":
      case "strap6": {
        const side = id === "strap12" ? 1 : -1;
        if (design.strap === "links") {
          this.add(id, buildBracelet(d, side, design.finish), this.metal(), 6);
          break;
        }
        const look = STRAPS[design.strap]!;
        const half = buildStrapHalf(d, side, look.kind);
        this.add(id, half.body, new StrapMaterial(studio, look), 6);
        this.add(id, half.thread, new ThreadMaterial(studio, look.thread), 5);
        break;
      }
      case "buckle":
        this.add(id, buildBuckle(d, design.buckle, design.finish), this.metal(), 6);
        break;
      case "plate":
        this.add(
          id,
          buildMainPlate(),
          this.metal({ tint: "#b9b4aa", polished: 0.08, brushed: 0.24 }, { pattern: "perlage" }),
          9,
        );
        this.parts.plate.scale.set(s, s, 1);
        break;
      case "bridges": {
        const fine = design.movement === "a1s";
        const bridge = { tint: "#c6c1b7", polished: 0.05, brushed: 0.2 };
        this.add(id, buildBridges(), this.metal(bridge, fine ? { pattern: "stripes" } : {}), 7);
        this.add(id, buildScrews(), this.metal(fine ? METALS.blued : METALS.steel), 6);
        this.add(id, buildRatchet(), this.metal(METALS.steel), 6);
        const jewels = buildJewels();
        this.add(id, jewels.ruby, this.metal(METALS.ruby), 6);
        this.add(id, jewels.setting, this.metal(METALS.brass), 6);
        this.parts.bridges.scale.set(s, s, 1);
        break;
      }
      case "train":
      case "balance":
        this.makeWheels(id);
        this.parts[id].scale.set(s, s, 1);
        break;
      case "back": {
        const map = this.engravingTexture();
        const size = d.caseRadius * 2;
        const material = this.metal(METALS[design.metal], map ? { shade: engravedShade(map, size) } : {});
        if (map) material.addEventListener("dispose", () => map.dispose());
        this.add(id, buildBack(d, design.finish), material, 6);
        this.add(id, buildBackCrystal(d), new CrystalMaterial(studio), 11);
        break;
      }
    }
  }

  private makeWheels(part: "train" | "balance") {
    const all = buildWheels();
    for (const [id, wheel] of Object.entries(all) as [WheelId, (typeof all)[WheelId]][]) {
      if ((id === "balance") !== (part === "balance")) {
        for (const g of [wheel.brass, wheel.steel, wheel.ruby]) g?.dispose();
        continue;
      }
      const group = new Group();
      group.position.set(wheel.pivot.x, wheel.pivot.y, 0);
      this.parts[part].add(group);
      this.wheels.set(id, group);
      this.add(part, wheel.brass, this.metal(METALS.brass), 8, group);
      this.add(part, wheel.steel, this.metal(METALS.steel), 8, group);
      this.add(part, wheel.ruby, this.metal(METALS.ruby), 8, group);
      if (id === "balance") {
        const spring = new Group();
        spring.position.copy(group.position);
        this.parts.balance.add(spring);
        this.add(part, buildHairspring(), this.metal(METALS.blued, { move: springTwist(this.swing) }), 8, spring);
      }
    }
  }

  private describeShadows() {
    const d = this.dims;
    const shapes = handShapes(d, this.design.hands);
    const s = this.shadows;
    s.hour.value.z = shapes.hour.length;
    s.hour.value.w = shapes.hour.halfWidth;
    s.minute.value.z = shapes.minute.length;
    s.minute.value.w = shapes.minute.halfWidth;
    s.second.value.z = shapes.second.length;
    s.second.value.w = shapes.second.halfWidth;
    s.tails.value.set(shapes.hour.tail, shapes.minute.tail, shapes.second.tail);
    s.opening.value = d.opening;
    const outer = d.opening - 1.85 * d.scale;
    const long = { baton: 2.95, wedge: 3.3, roman: 2.9 }[this.design.markers] ?? 0;
    const half = { baton: 0.37, wedge: 0.32, roman: 0.8 }[this.design.markers] ?? 0;
    s.markers.value.set(outer - long * d.scale, outer, half * d.scale, 0.42);
    s.markerStrength.value = { printed: 0, roman: 0.55 }[this.design.markers] ?? 1;
  }

  /** Clock time on the hands. Fractions are allowed. */
  setTime(hours: number, minutes: number, seconds: number) {
    const set = (id: PartId, turn: number, target: { value: { x: number; y: number } }) => {
      const angle = -turn * Math.PI * 2;
      this.parts[id].rotation.z = angle;
      // The shadow needs the direction the hand points, measured from 12 o'clock.
      target.value.x = Math.cos(angle);
      target.value.y = -Math.sin(angle);
    };
    set("hourHand", (hours % 12) / 12 + minutes / 720, this.shadows.hour);
    set("minuteHand", minutes / 60 + seconds / 3600, this.shadows.minute);
    set("secondHand", seconds / 60, this.shadows.second);
  }

  /** Runs the movement. The time is in seconds and may be slowed by the caller. */
  setMovement(seconds: number) {
    const train = trainAt(seconds);
    for (const [id, group] of this.wheels) {
      if (id === "pallet") {
        group.rotation.z = PALLET_LINE.pivot + train.pallet;
      } else group.rotation.z = train[id];
    }
    this.swing.value = train.balance;
  }

  /** Opens the watch, from 0 (closed) to 1 (every part apart). */
  setOpen(open: number) {
    this.open = open;
    this.place();
  }

  /** Lifts a part along its own direction while it is replaced, from 0 to 1. */
  setLift(part: PartId, amount: number) {
    if (amount === 0) this.lift.delete(part);
    else this.lift.set(part, amount);
    const presence = 1 - amount;
    this.parts[part].traverse((o) => (o.userData.presence = presence));
    this.place();
  }

  private place() {
    const { seconds } = this.dims;
    for (const step of ASSEMBLY) {
      const [x, y, z] = offsetAt(step, this.open);
      const lift = (this.lift.get(step.part) ?? 0) * Math.min(18, step.distance);
      const [dx, dy, dz] = step.direction;
      const group = this.parts[step.part];
      group.position.set(x + dx * lift, y + dy * lift, z + dz * lift);
      if (step.part === "secondHand") {
        group.position.x += seconds.x;
        group.position.y += seconds.y;
      }
    }
    // Shadows on the dial soften and fade as the parts above it rise.
    const gap = (part: PartId) => this.parts[part].position.z - this.parts.dial.position.z;
    const shapes = handShapes(this.dims, this.design.hands);
    const rise = Math.max(0, gap("hourHand"));
    this.shadows.heights.value.set(
      shapes.hour.height + 0.1 + rise,
      shapes.minute.height + 0.1 + Math.max(0, gap("minuteHand")),
      shapes.second.height + 0.2 + Math.max(0, gap("secondHand")),
    );
    this.shadows.strength.value = 1 / (1 + rise * 0.35);
    this.shadows.ringStrength.value = 1 / (1 + Math.max(0, gap("ring")) * 0.6);
  }

  private addWordmark(ink: string) {
    if (typeof document === "undefined") return;
    const s = this.dims.scale;
    const [width, height] = [7.2, 1.9];
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = Math.round((1024 * height) / width);
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#fff";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.letterSpacing = "26px";
    c.font = `400 128px ${this.font}`;
    c.fillText("ATELIER", 512 + 13, canvas.height / 2);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.minFilter = LinearMipmapLinearFilter;
    map.anisotropy = 8;
    const material = new InkMaterial(this.studio, this.shadows, this.seconds, map);
    material.colour.value.set(ink);
    material.addEventListener("dispose", () => map.dispose());
    const plane = new PlaneGeometry(width * s, height * s);
    plane.translate(0, 5.4 * s, 0.014);
    this.add("dial", plane, material, 9);
  }

  /** The case back text as a height map, one byte per pixel. */
  private engravingTexture(): DataTexture | null {
    if (typeof document === "undefined") return null;
    const d = this.dims;
    const size = this.quality === "low" ? 1024 : 2048;
    const scale = size / (d.caseRadius * 2);
    const band = engravingBand(d);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const c = canvas.getContext("2d", { willReadFrequently: true })!;
    c.fillStyle = "#000";
    c.fillRect(0, 0, size, size);
    c.fillStyle = "#fff";
    c.textAlign = "center";
    c.textBaseline = "alphabetic";
    const middle = (band.inner + band.outer) / 2;
    const arc = (text: string, height: number, upper: boolean) => {
      c.font = `400 ${height * scale}px ${this.font}`;
      const spacing = height * 0.16 * scale;
      const widths = [...text].map((ch) => c.measureText(ch).width + spacing);
      const r = (middle + (upper ? -height * 0.33 : height * 0.33)) * scale;
      let along = -widths.reduce((a, b) => a + b, 0) / 2;
      [...text].forEach((ch, i) => {
        const angle = (along + widths[i]! / 2) / r;
        along += widths[i]!;
        c.save();
        c.translate(size / 2, size / 2);
        c.rotate(upper ? angle : -angle);
        c.translate(0, upper ? -r : r);
        c.fillText(ch, 0, 0);
        c.restore();
      });
    };
    arc(`ATELIER  A1  ${this.design.size} MM`, 1.55, true);
    if (this.design.engraving) arc(this.design.engraving, 1.95, false);
    const pixels = c.getImageData(0, 0, size, size).data;
    const data = new Uint8Array(size * size);
    // Rows are flipped so that up on the canvas is up on the watch.
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) data[(size - 1 - y) * size + x] = pixels[(y * size + x) * 4]!;
    const map = new DataTexture(data, size, size, RedFormat);
    map.minFilter = LinearMipmapLinearFilter;
    map.magFilter = LinearFilter;
    map.generateMipmaps = true;
    map.anisotropy = 8;
    map.needsUpdate = true;
    return map;
  }

  dispose() {
    for (const id of PART_IDS) this.clear(id);
    this.root.removeFromParent();
  }
}
