import {
  CanvasTexture,
  Color,
  Group,
  LinearMipmapLinearFilter,
  Mesh,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
  type Material,
} from "three";
import type { Design } from "@atelier/domain";
import { anchors, dimensions, type Dimensions } from "./dimensions.ts";
import {
  CrystalMaterial,
  DialMaterial,
  DialShadows,
  InkMaterial,
  METALS,
  MetalMaterial,
  StrapMaterial,
  STRAPS,
  ThreadMaterial,
} from "./materials.ts";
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
import { buildBezel, buildCase, buildCrown, buildCrystal, buildInnerRing } from "./parts/case.ts";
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
const SAMPLES: Record<Quality, number> = { high: 9, medium: 7, low: 5 };

/** Named groups that move apart when the watch opens. */
export const PART_IDS = [
  "crystal",
  "bezel",
  "secondHand",
  "minuteHand",
  "hourHand",
  "dial",
  "ring",
  "case",
  "crown",
  "strap12",
  "strap6",
  "buckle",
] as const;
export type PartId = (typeof PART_IDS)[number];

export class Watch {
  readonly root = new Group();
  readonly parts = {} as Record<PartId, Group>;
  readonly studio: StudioLight;
  readonly shadows: DialShadows;
  private readonly dialColour: N = tsl.uniform(new Color());
  private readonly seconds: N = tsl.uniform(new Vector3());
  dims: Dimensions;
  design: Design;

  constructor(
    design: Design,
    readonly quality: Quality = "medium",
    private wordmarkFont = "Georgia, serif",
  ) {
    this.studio = new StudioLight(SAMPLES[quality]);
    this.shadows = new DialShadows(this.studio);
    this.design = design;
    this.dims = dimensions(design.size);
    for (const id of PART_IDS) {
      const group = new Group();
      group.name = id;
      this.parts[id] = group;
      this.root.add(group);
    }
    this.build();
    this.setTime(10, 8, 36);
  }

  /** `order` draws near parts first, so the GPU can skip what they cover. */
  private add(id: PartId, geometry: BufferGeometry | null, material: Material, order = 0) {
    if (!geometry) return;
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = order;
    this.parts[id].add(mesh);
  }

  private clear(id: PartId) {
    for (const child of [...this.parts[id].children]) {
      const mesh = child as Mesh;
      mesh.geometry.dispose();
      (mesh.material as Material).dispose();
      mesh.removeFromParent();
    }
  }

  private build() {
    const { design, dims: d, studio, shadows } = this;
    const metalLook = METALS[design.metal]!;
    const metal = () => new MetalMaterial(studio, metalLook);
    const dialLook = DIALS[design.dialColour]!;

    this.add("case", buildCase(d, design.finish), metal(), 5);
    this.add("bezel", buildBezel(d, design.bezel, design.finish), metal(), 1);
    this.add("crown", buildCrown(d, design.finish), metal(), 5);
    const crown = anchors(d).crownTube;
    this.parts.crown.children[0]!.position.set(...crown);

    this.dialColour.value.set(dialLook.tint);
    this.seconds.value.set(d.seconds.x, d.seconds.y, d.seconds.r);
    const face = (area: "face" | "seconds") =>
      new DialMaterial(studio, shadows, design.dialTexture, this.dialColour, this.seconds, area);
    this.add("dial", buildDial(d), face("face"), 4);
    this.add("dial", buildSecondsDial(d), face("seconds"), 4);
    const ink = new InkMaterial(studio, shadows, this.seconds);
    ink.colour.value.set(dialLook.ink);
    this.add("dial", buildPrinting(d, design.markers), ink, 3);
    this.add("dial", this.wordmark(), this.wordmarkMaterial(this.seconds, dialLook.ink), 9);
    const furniture = dialLook.ink === "#26221d" || design.metal === "rose" ? metalLook : METALS.steel!;
    this.add("dial", buildMarkers(d, design.markers), new MetalMaterial(studio, furniture));

    const ring = new MetalMaterial(studio, { tint: "#ffffff", polished: 0.12, brushed: 0.3 });
    ring.tint.value.set(new Color(dialLook.tint).lerp(new Color("#8d8f92"), 0.35));
    this.add("ring", buildInnerRing(d), ring, 2);

    const hand = () => new MetalMaterial(studio, furniture, { spread: 0.5 });
    this.add("hourHand", buildHand(d, design.hands, "hour"), hand());
    this.add("minuteHand", buildHand(d, design.hands, "minute"), hand());
    this.add("minuteHand", buildHandCap(d), hand());
    this.add("secondHand", buildSecondHand(d), hand());
    this.parts.secondHand.position.set(d.seconds.x, d.seconds.y, 0);

    this.add("crystal", buildCrystal(d, design.crystal), new CrystalMaterial(studio), 10);

    if (design.strap === "links") {
      this.add("strap12", buildBracelet(d, 1, design.finish), metal(), 6);
      this.add("strap6", buildBracelet(d, -1, design.finish), metal(), 6);
    } else {
      const look = STRAPS[design.strap]!;
      for (const [id, side] of [
        ["strap12", 1],
        ["strap6", -1],
      ] as const) {
        const half = buildStrapHalf(d, side, look.kind);
        this.add(id, half.body, new StrapMaterial(studio, look), 6);
        this.add(id, half.thread, new ThreadMaterial(studio, look.thread), 5);
      }
    }
    this.add("buckle", buildBuckle(d, design.buckle, design.finish), metal(), 6);
    this.describeShadows();
  }

  private describeShadows() {
    const d = this.dims;
    const shapes = handShapes(d, this.design.hands);
    const s = this.shadows;
    s.hour.value.set(1, 0, shapes.hour.length, shapes.hour.halfWidth);
    s.minute.value.set(1, 0, shapes.minute.length, shapes.minute.halfWidth);
    s.second.value.set(1, 0, shapes.second.length, shapes.second.halfWidth);
    s.tails.value.set(shapes.hour.tail, shapes.minute.tail, shapes.second.tail);
    s.heights.value.set(shapes.hour.height + 0.1, shapes.minute.height + 0.1, shapes.second.height + 0.2);
    s.opening.value = d.opening;
    const outer = d.opening - 1.85 * d.scale;
    const long = { baton: 2.95, wedge: 3.3, roman: 2.9 }[this.design.markers] ?? 0;
    const half = { baton: 0.37, wedge: 0.32, roman: 0.8 }[this.design.markers] ?? 0;
    s.markers.value.set(outer - long * d.scale, outer, half * d.scale, 0.42);
    s.markerStrength.value = this.design.markers === "printed" ? 0 : this.design.markers === "roman" ? 0.55 : 1;
  }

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

  private wordmarkSize = { width: 7.2, height: 1.9 };

  private wordmark(): BufferGeometry | null {
    if (typeof document === "undefined") return null;
    const { width, height } = this.wordmarkSize;
    const s = this.dims.scale;
    const g = new PlaneGeometry(width * s, height * s);
    g.translate(0, 5.4 * s, 0.014);
    return g;
  }

  private wordmarkMaterial(seconds: unknown, ink: string): Material {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = Math.round((1024 * this.wordmarkSize.height) / this.wordmarkSize.width);
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#fff";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.letterSpacing = "26px";
    c.font = `400 128px ${this.wordmarkFont}`;
    c.fillText("ATELIER", 512 + 13, canvas.height / 2);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.minFilter = LinearMipmapLinearFilter;
    map.anisotropy = 8;
    const material = new InkMaterial(this.studio, this.shadows, seconds, map);
    material.colour.value.set(ink);
    material.addEventListener("dispose", () => map.dispose());
    return material;
  }

  dispose() {
    for (const id of PART_IDS) this.clear(id);
    this.root.removeFromParent();
  }
}
