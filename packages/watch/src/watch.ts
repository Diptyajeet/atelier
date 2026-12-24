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
import { ASSEMBLY, offsetAt, PART_IDS, type Held, type PartId } from "./assembly.ts";
import { DIAL_COLOURS } from "./colours.ts";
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

/** Movement parts are drawn for 38 mm and scaled for the larger case. */
const SCALED: ReadonlySet<PartId> = new Set(["plate", "train", "balance", "bridges"]);
/** Finished parts kept in memory, a little over two complete watches. */
const KEPT = 40;

export class Watch {
  readonly root = new Group();
  readonly parts = {} as Record<PartId, Group>;
  readonly studio: StudioLight;
  readonly shadows: DialShadows;
  readonly quality: Quality;
  dims: Dimensions;
  design: Design;
  open = 0;
  private held: Held = {};
  private readonly font: string;
  private readonly dialColour: N = tsl.uniform(new Color());
  private readonly seconds: N = tsl.uniform(new Vector3());
  private readonly swing: N = tsl.uniform(0);
  private readonly wheels = new Map<WheelId, Group>();
  private readonly shapes = new Map<string, BufferGeometry>();
  private readonly materials = new Map<string, Material>();
  private readonly kits = new Map<string, Mesh[]>();
  private readonly uses = new Map<BufferGeometry, number>();
  private readonly engraving: DataTexture | null;
  private engraved = "";
  /** Extra movement of a part while it is being replaced. */
  private readonly lift = new Map<PartId, number>();

  constructor(design: Design, options: WatchOptions = {}) {
    this.quality = options.quality ?? "medium";
    this.font = options.font ?? "Georgia, serif";
    this.studio = new StudioLight(SAMPLES[this.quality]);
    this.shadows = new DialShadows(this.studio);
    this.design = design;
    this.dims = dimensions(design.size);
    this.engraving = this.engravingTexture();
    for (const id of PART_IDS) {
      const group = new Group();
      group.name = id;
      this.parts[id] = group;
      this.root.add(group);
    }
    for (const id of PART_IDS) this.fit(id);
    this.describeShadows();
    this.setTime(10, 8, 36);
    this.setOpen(0);
  }

  /** Swaps in a design, changing only the parts that differ. */
  setDesign(design: Design, only?: ReadonlySet<PartId>) {
    const parts = only ?? changedParts(this.design, design);
    this.design = design;
    this.dims = dimensions(design.size);
    for (const id of parts) this.fit(id);
    this.describeShadows();
    this.place();
  }

  /**
   * Builds the pieces of one part ahead of time without showing them. Returns
   * them in a group whose shaders the renderer can compile before they are needed.
   */
  prepare(design: Design, id: PartId): Group {
    const group = new Group();
    // Copies, because the pieces themselves may be on screen at this moment.
    if (id !== "train" && id !== "balance") for (const mesh of this.kit(id, design)) group.add(mesh.clone());
    return group;
  }

  private fit(id: PartId) {
    const { design, dims } = this;
    const group = this.parts[id];
    if (SCALED.has(id)) group.scale.set(dims.scale, dims.scale, 1);
    if (id === "train" || id === "balance") {
      if (group.children.length === 0) this.fitWheels(id);
      return;
    }
    if (id === "dial") {
      const colours = DIAL_COLOURS[design.dialColour]!;
      this.dialColour.value.set(colours.tint);
      this.seconds.value.set(dims.seconds.x, dims.seconds.y, dims.seconds.r);
    }
    if (id === "back") this.engrave();
    group.clear();
    for (const mesh of this.kit(id, design)) {
      mesh.userData.presence = 1;
      group.add(mesh);
    }
    if (id === "crown") group.children[0]!.position.set(...anchors(dims).crownTube);
  }

  /** Pieces are kept, so going back to an earlier choice costs nothing. */
  private kit(id: PartId, design: Design): Mesh[] {
    const slots = (Object.keys(PARTS_FOR) as (SlotId | "engraving")[]).filter(
      (slot) => slot !== "engraving" && PARTS_FOR[slot].includes(id),
    );
    const key = `${id}|${slots.map((slot) => design[slot]).join("|")}`;
    let kit = this.kits.get(key);
    if (kit) this.kits.delete(key);
    else {
      kit = this.make(id, design);
      for (const mesh of kit) this.uses.set(mesh.geometry, (this.uses.get(mesh.geometry) ?? 0) + 1);
    }
    this.kits.set(key, kit);
    if (this.kits.size > KEPT) {
      for (const [old, meshes] of this.kits) {
        if (old === key || meshes.some((m) => m.parent)) continue;
        this.kits.delete(old);
        for (const { geometry } of meshes) {
          const left = this.uses.get(geometry)! - 1;
          this.uses.set(geometry, left);
          if (left > 0) continue;
          this.uses.delete(geometry);
          geometry.dispose();
          for (const [name, g] of this.shapes) if (g === geometry) this.shapes.delete(name);
        }
        break;
      }
    }
    return kit;
  }

  private shape(key: string, build: () => BufferGeometry): BufferGeometry {
    let geometry = this.shapes.get(key);
    if (!geometry) this.shapes.set(key, (geometry = build()));
    return geometry;
  }

  /** One material for each look, so a shader is compiled once and then shared. */
  private material<T extends Material>(key: string, build: () => T): T {
    let material = this.materials.get(key);
    if (!material) this.materials.set(key, (material = build()));
    return material as T;
  }

  private metal(look: MetalLook, options: MetalOptions = {}) {
    return this.material(
      `metal ${JSON.stringify(look)} ${options.spread ?? ""} ${options.pattern ?? ""}`,
      () => new MetalMaterial(this.studio, look, options),
    );
  }

  /** `order` draws near parts first, so the GPU can skip what they cover. */
  private piece(geometry: BufferGeometry, material: Material, order = 0): Mesh {
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = order;
    mesh.userData.presence = 1;
    return mesh;
  }

  private make(id: PartId, design: Design): Mesh[] {
    const { studio, shadows } = this;
    const { size, finish } = design;
    const d = dimensions(size);
    const dial = DIAL_COLOURS[design.dialColour]!;
    const metal = METALS[design.metal]!;
    // Hands and markers: gold cases get gold ones, and pale dials follow the case.
    const golden = design.metal === "rose" || (design.metal === "bronze" && design.dialColour === "ivory");
    const furniture = golden ? metal : METALS.steel!;
    const shape = (key: string, build: () => BufferGeometry) => this.shape(`${id} ${size} ${key}`, build);
    const one = (key: string, build: () => BufferGeometry, material: Material, order = 0) =>
      this.piece(shape(key, build), material, order);
    switch (id) {
      case "case":
        return [one(finish, () => buildCase(d, finish), this.metal(metal), 5)];
      case "bezel":
        return [one(`${design.bezel} ${finish}`, () => buildBezel(d, design.bezel, finish), this.metal(metal), 1)];
      case "crown":
        return [one(finish, () => buildCrown(d, finish), this.metal(metal), 5)];
      case "crystal":
        return [one(design.crystal, () => buildCrystal(d, design.crystal), this.glass(), 10)];
      case "ring": {
        const tint = `#${new Color(dial.tint).lerp(new Color("#8d8f92"), 0.35).getHexString()}`;
        return [one("", () => buildInnerRing(d), this.metal({ tint, polished: 0.12, brushed: 0.3 }), 2)];
      }
      case "dial": {
        const face = (area: "face" | "seconds") =>
          this.material(
            `dial ${design.dialTexture} ${area}`,
            () => new DialMaterial(studio, shadows, design.dialTexture, this.dialColour, this.seconds, area),
          );
        const ink = this.material(`ink ${dial.ink}`, () => {
          const m = new InkMaterial(studio, shadows, this.seconds);
          m.colour.value.set(dial.ink);
          return m;
        });
        const raised = design.markers === "printed" ? null : design.markers;
        return [
          one("face", () => buildDial(d), face("face"), 4),
          one("seconds", () => buildSecondsDial(d), face("seconds"), 4),
          one(`print ${design.markers}`, () => buildPrinting(d, design.markers), ink, 3),
          ...this.wordmark(d, dial.ink),
          ...(raised ? [one(`markers ${raised}`, () => buildMarkers(d, raised)!, this.metal(furniture))] : []),
        ];
      }
      case "hourHand":
        return [one(design.hands, () => buildHand(d, design.hands, "hour"), this.metal(furniture, { spread: 0.5 }))];
      case "minuteHand":
        return [
          one(design.hands, () => buildHand(d, design.hands, "minute"), this.metal(furniture, { spread: 0.5 })),
          one("cap", () => buildHandCap(d), this.metal(furniture)),
        ];
      case "secondHand":
        return [one("", () => buildSecondHand(d), this.metal(furniture))];
      case "strap12":
      case "strap6": {
        const side = id === "strap12" ? 1 : -1;
        if (design.strap === "links")
          return [one(`links ${finish}`, () => buildBracelet(d, side, finish), this.metal(metal), 6)];
        const look = STRAPS[design.strap]!;
        let half: ReturnType<typeof buildStrapHalf> | undefined;
        const built = () => (half ??= buildStrapHalf(d, side, look.kind));
        return [
          one(
            look.kind,
            () => built().body,
            this.material(`strap ${design.strap}`, () => new StrapMaterial(studio, look)),
            6,
          ),
          one(
            `${look.kind} thread`,
            () => built().thread,
            this.material(`thread ${look.thread}`, () => new ThreadMaterial(studio, look.thread)),
            5,
          ),
        ];
      }
      case "buckle":
        return [one(`${design.buckle} ${finish}`, () => buildBuckle(d, design.buckle, finish), this.metal(metal), 6)];
      case "plate":
        return [
          this.piece(
            this.shape("plate", buildMainPlate),
            this.metal({ tint: "#b9b4aa", polished: 0.08, brushed: 0.24 }, { pattern: "perlage" }),
            9,
          ),
        ];
      case "bridges": {
        const fine = design.movement === "a1s";
        const bridge = { tint: "#c6c1b7", polished: 0.05, brushed: 0.2 };
        let jewels: ReturnType<typeof buildJewels> | undefined;
        const built = () => (jewels ??= buildJewels());
        return [
          this.piece(this.shape("bridges", buildBridges), this.metal(bridge, fine ? { pattern: "stripes" } : {}), 7),
          this.piece(this.shape("screws", buildScrews), this.metal(fine ? METALS.blued! : METALS.steel!), 6),
          this.piece(this.shape("ratchet", buildRatchet), this.metal(METALS.steel!), 6),
          this.piece(
            this.shape("ruby", () => built().ruby),
            this.metal(METALS.ruby!),
            6,
          ),
          this.piece(
            this.shape("settings", () => built().setting),
            this.metal(METALS.brass!),
            6,
          ),
        ];
      }
      case "back": {
        // Text and size change inside one texture, so the material stays the same.
        const material = this.engraving
          ? this.material(
              `back ${design.metal} ${size}`,
              () => new MetalMaterial(studio, metal, { shade: engravedShade(this.engraving!, d.caseRadius * 2) }),
            )
          : this.metal(metal);
        return [
          one(finish, () => buildBack(d, finish), material, 6),
          one("glass", () => buildBackCrystal(d), this.glass(), 11),
        ];
      }
      default:
        return [];
    }
  }

  private glass() {
    return this.material("crystal", () => new CrystalMaterial(this.studio));
  }

  /** Wheels are the same in every watch and only follow the case size. */
  private fitWheels(part: "train" | "balance") {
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
      const add = (geometry: BufferGeometry | null | undefined, material: Material, to = group) => {
        if (geometry)
          to.add(
            this.piece(
              this.shape(`wheel ${id} ${material.uuid}`, () => geometry),
              material,
              8,
            ),
          );
      };
      add(wheel.brass, this.metal(METALS.brass!));
      add(wheel.steel, this.metal(METALS.steel!));
      add(wheel.ruby, this.metal(METALS.ruby!));
      if (id === "balance") {
        const spring = new Group();
        spring.position.copy(group.position);
        this.parts.balance.add(spring);
        add(
          buildHairspring(),
          this.material(
            "hairspring",
            () => new MetalMaterial(this.studio, METALS.blued!, { move: springTwist(this.swing) }),
          ),
          spring,
        );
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
  setOpen(open: number, held: Held = {}) {
    this.open = open;
    this.held = held;
    this.place();
  }

  /** Dims a part to nothing and then leaves it out, from 1 (there) to 0 (gone). */
  setPresence(part: PartId, presence: number) {
    this.parts[part].visible = presence > 0.01;
    this.parts[part].traverse((o) => (o.userData.presence = presence));
  }

  /** Lifts a part along its own direction while it is replaced, from 0 to 1. */
  setLift(part: PartId, amount: number) {
    if (amount === 0) this.lift.delete(part);
    else this.lift.set(part, amount);
    this.setPresence(part, 1 - amount * 0.985);
    this.place();
  }

  private place() {
    const { seconds } = this.dims;
    for (const step of ASSEMBLY) {
      const [x, y, z] = offsetAt(step, this.open, this.held);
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

  private wordmark(d: Dimensions, ink: string): Mesh[] {
    if (typeof document === "undefined") return [];
    const [width, height] = [7.2, 1.9];
    const material = this.material(`name ${ink}`, () => {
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
      const m = new InkMaterial(this.studio, this.shadows, this.seconds, map);
      m.colour.value.set(ink);
      m.addEventListener("dispose", () => map.dispose());
      return m;
    });
    const plane = this.shape(`name ${d.scale}`, () =>
      new PlaneGeometry(width * d.scale, height * d.scale).translate(0, 5.4 * d.scale, 0.014),
    );
    return [this.piece(plane, material, 9)];
  }

  /** The case back text as a height map, one byte per pixel. */
  private engravingTexture(): DataTexture | null {
    if (typeof document === "undefined") return null;
    const size = this.quality === "low" ? 1024 : 2048;
    const map = new DataTexture(new Uint8Array(size * size), size, size, RedFormat);
    map.minFilter = LinearMipmapLinearFilter;
    map.magFilter = LinearFilter;
    map.generateMipmaps = true;
    map.anisotropy = 8;
    return map;
  }

  /** Cuts the current text into the back without changing any part. */
  setEngraving(text: string) {
    this.design = { ...this.design, engraving: text };
    this.engrave();
  }

  private engrave() {
    const map = this.engraving;
    const key = `${this.design.size} ${this.design.engraving}`;
    if (!map || key === this.engraved) return;
    this.engraved = key;
    const d = this.dims;
    const size = map.image.width as number;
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
    const data = map.image.data as Uint8Array;
    // Rows are flipped so that up on the canvas is up on the watch.
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) data[(size - 1 - y) * size + x] = pixels[(y * size + x) * 4]!;
    map.needsUpdate = true;
  }

  dispose() {
    for (const geometry of this.shapes.values()) geometry.dispose();
    for (const material of this.materials.values()) material.dispose();
    this.engraving?.dispose();
    this.shapes.clear();
    this.materials.clear();
    this.kits.clear();
    this.uses.clear();
    this.root.removeFromParent();
  }
}
