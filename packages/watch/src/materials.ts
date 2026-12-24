import { AdditiveBlending, Color, FrontSide, Vector3, Vector4 } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import type { CanvasTexture, Texture } from "three";
import type { StudioLight } from "./studio-light.ts";
import { CANVAS_TILE, canvasTexture, LEATHER_TILE, leatherTexture, noiseTexture } from "./textures.ts";
import { tsl, type N } from "./tsl.ts";

const {
  abs,
  atan,
  attribute,
  cameraPosition,
  clamp,
  cos,
  cross,
  dFdx,
  dFdy,
  dot,
  float,
  floor,
  fract,
  fwidth,
  length,
  max,
  min,
  mix,
  modelWorldMatrix,
  normalWorldGeometry,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  reflect,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} = tsl;

export interface MetalLook {
  /** Colour of the reflection when looking straight at the metal. */
  tint: string;
  polished: number;
  brushed: number;
}

export const METALS: Record<string, MetalLook> = {
  steel: { tint: "#c9cbce", polished: 0.02, brushed: 0.2 },
  titanium: { tint: "#a5a19c", polished: 0.05, brushed: 0.27 },
  bronze: { tint: "#c4935a", polished: 0.035, brushed: 0.22 },
  rose: { tint: "#e9b496", polished: 0.02, brushed: 0.18 },
  brass: { tint: "#d9b978", polished: 0.04, brushed: 0.2 },
  blued: { tint: "#223a86", polished: 0.05, brushed: 0.15 },
  ruby: { tint: "#a11234", polished: 0.05, brushed: 0.1 },
};

const viewRay = (): N => normalize((positionWorld as N).sub(cameraPosition));

/** Widens a reflection where the surface curves within one pixel. */
const curveWidth = (normal: N): N => {
  const x = dFdx(normal);
  const y = dFdy(normal);
  return min(dot(x, x).add(dot(y, y)).sqrt().mul(0.55), 0.35);
};

/** Panels stand at a finite distance, so flat faces still show a gradient. */
const parallax = (): N => (positionWorld as N).div(85);

/** Noise from -1 to 1. One unit covers 64 grains; it fades out when too small to see. */
const fineNoise = (at: N): N => texture(noiseTexture(), at).mul(2).sub(1);

export interface MetalOptions {
  spread?: number;
  /** Extra shade computed by the caller. */
  shade?: N;
  /** Decoration on flat brushed faces. */
  pattern?: "stripes" | "perlage";
  /** Moves vertices, used by the hairspring. */
  move?: N;
}

const fresnel = (tint: N, normal: N): N => {
  const facing = clamp(dot(viewRay().negate(), normal), 0, 1);
  return tint.add(
    vec3(1)
      .sub(tint)
      .mul(pow(float(1).sub(facing), 5)),
  );
};

export class MetalMaterial extends MeshBasicNodeMaterial {
  readonly tint: N;
  readonly polished: N;
  readonly rough: N;
  constructor(studio: StudioLight, look: MetalLook, options: MetalOptions = {}) {
    super();
    const { spread = 0.42, shade, pattern, move } = options;
    if (move) this.positionNode = move;
    this.tint = uniform(new Color(look.tint));
    this.polished = uniform(look.polished);
    this.rough = uniform(look.brushed);
    const brush: N = attribute("brush", "vec4");
    const amount = clamp(length(brush.xyz), 0, 1);
    const direction = normalize((modelWorldMatrix as N).mul(vec4(brush.xyz.add(vec3(0, 0, 1e-6)), 0)).xyz);
    const normal: N = normalize(normalWorldGeometry);
    // Fine lines: noise that changes quickly across the brushing and hardly along it.
    const at: N = attribute("grain", "vec2");
    const grain = fineNoise(vec2(at.x.mul(0.27), at.y.mul(0.006))).x;
    const groove = grain.mul(amount);
    const curve = curveWidth(normal);
    const across = cross(direction, normal);
    // Brushed light changes slowly, so it is worked out per vertex with many
    // samples. A mirror needs one sharp sample in every pixel.
    const soft = varying(
      studio.brushed(normal, direction, viewRay(), parallax(), vec3(amount, this.rough, uniform(spread))),
    );
    const grooved = normalize(normal.add(across.mul(groove.mul(0.1))));
    const mirror = studio.reflect(
      normalize(reflect(viewRay(), grooved).add(parallax())),
      mix(this.polished, this.rough, amount).add(curve),
    );
    const light = mix(mirror, soft, smoothstep(0.1, 0.6, amount));
    const open = brush.w;
    let decor: N = float(1);
    if (pattern === "stripes") {
      // Each stripe is cut by a tilted wheel, so it runs from light to dark.
      const t = fract((positionLocal as N).x.div(2.35));
      const edge = smoothstep(0, 0.06, t).mul(smoothstep(1, 0.97, t));
      decor = mix(1, mix(0.5, 1.4, t.mul(edge)), smoothstep(0.75, 0.95, amount));
    } else if (pattern === "perlage") {
      // Overlapping circles, each turned by a small abrasive tip.
      const spot = (positionLocal as N).xy.div(1.25);
      const inCell = vec2(fract(spot.x.add(floor(spot.y).mul(0.5))), fract(spot.y)).sub(0.5);
      const rings = sin(length(inCell).mul(46))
        .mul(0.12)
        .mul(smoothstep(0.1, 0.03, length(fwidth(spot))));
      const fan = sin(atan(inCell.y, inCell.x).mul(2).add(0.6)).mul(0.34).add(0.95);
      decor = mix(1, fan.add(rings), smoothstep(0.5, 0.6, amount));
    }
    const lit = light
      .mul(decor)
      .mul(fresnel(this.tint, normal))
      .mul(groove.mul(0.5).add(1))
      .mul(open)
      .mul(studio.depthFade());
    this.colorNode = vec4((shade ? lit.mul(shade) : lit).add(studio.fadeOut()), 1);
    this.side = FrontSide;
  }
  setLook(look: MetalLook) {
    this.tint.value.set(look.tint);
    this.polished.value = look.polished;
    this.rough.value = look.brushed;
  }
}

/** The hands and markers above the dial, for shadows worked out in the shader. */
export class DialShadows {
  /** cos, sin of the angle; length; half width */
  readonly hour: N = uniform(new Vector4(1, 0, 8, 0.8));
  readonly minute: N = uniform(new Vector4(1, 0, 13, 0.7));
  readonly second: N = uniform(new Vector4(1, 0, 3, 0.1));
  readonly tails: N = uniform(new Vector3(2, 2.5, 1));
  /** Height of the underside; lifting the hands softens and moves the shadow. */
  readonly heights: N = uniform(new Vector3(0.72, 1.12, 0.38));
  readonly strength: N = uniform(1);
  /** inner radius, outer radius, half width, height; height 0 when there are none */
  readonly markers: N = uniform(new Vector4(11, 14, 0.37, 0.46));
  readonly markerStrength: N = uniform(1);
  readonly opening: N = uniform(16);
  readonly ringStrength: N = uniform(1);

  constructor(private studio: StudioLight) {}

  /** 0 in full shadow, 1 in full light, for a point on the dial. */
  node(p: N, seconds: N): N {
    const blade = (hand: N, tail: N, height: N, origin: N): N => {
      const q = p.sub(origin).sub(this.studio.shadowOffset(height).mul(0.85));
      const along = q.x.mul(hand.y).add(q.y.mul(hand.x));
      const side = q.x.mul(hand.x).sub(q.y.mul(hand.y)).abs();
      const t = clamp(along.div(hand.z), 0, 1);
      const beyond = max(along.sub(hand.z), along.negate().sub(tail)).max(0);
      const width = hand.w.mul(float(1).sub(t.mul(0.85)));
      const d = length(vec2(side.sub(width).max(0), beyond)).sub(width.sub(side).max(0));
      // A defined core from the key panel inside a wide, faint shade from the rest.
      const core = height.mul(0.42).add(0.05);
      const wide = height.mul(1.7).add(0.1);
      return float(1)
        .sub(smoothstep(core, core.negate(), d).mul(0.6))
        .mul(float(1).sub(smoothstep(wide, wide.negate(), d).mul(0.36)));
    };
    const zero = vec2(0, 0);
    const hands = blade(this.hour, this.tails.x, this.heights.x, zero)
      .mul(blade(this.minute, this.tails.y, this.heights.y, zero))
      .mul(blade(this.second, this.tails.z, this.heights.z, seconds));

    const h = this.markers.w;
    const q = p.sub(this.studio.shadowOffset(h).mul(0.8));
    const step = Math.PI / 6;
    const angle = atan(q.x, q.y);
    const a = angle.sub(floor(angle.div(step).add(0.5)).mul(step));
    const r = length(q);
    const x = sin(a).mul(r).abs().sub(this.markers.z);
    const y = cos(a).mul(r);
    const dy = max(this.markers.x.sub(y), y.sub(this.markers.y));
    const d = length(vec2(x.max(0), dy.max(0))).add(max(x, dy).min(0));
    const core = h.mul(0.45).add(0.02);
    const wide = h.mul(1.3).add(0.02);
    const applied = float(1)
      .sub(smoothstep(core, core.negate(), d).mul(0.6))
      .mul(float(1).sub(smoothstep(wide, wide.negate(), d).mul(0.35)));

    const inside = this.opening.sub(length(p.sub(this.studio.shadowOffset(float(1.7)))));
    const ring = mix(0.32, 1, smoothstep(-0.8, 1.5, inside)).mul(
      mix(0.62, 1, smoothstep(0, 2.6, this.opening.sub(length(p)))),
    );
    return mix(1, hands, this.strength)
      .mul(mix(1, applied, this.markerStrength))
      .mul(mix(1, ring, this.ringStrength));
  }
}

export const DIAL_TEXTURES = ["sunray", "grain", "guilloche", "enamel"] as const;

/**
 * The dial. Its slow light is worked out on a fine polar mesh and only the
 * lines, grain and shadows are worked out per pixel.
 */
export class DialMaterial extends MeshBasicNodeMaterial {
  constructor(
    studio: StudioLight,
    shadows: DialShadows,
    kind: string,
    readonly colour: N,
    seconds: N,
    /** "seconds" is the small recessed dial, which is always cut with fine circles. */
    area: "face" | "seconds",
  ) {
    super();
    const p: N = (positionLocal as N).xy;
    const sub = p.sub(seconds.xy);
    const radius = length(p);
    const base: N = vec3(0, 0, 1);
    const flat: N = normalize(normalWorldGeometry);
    const outward = normalize(vec3(p, 0).add(vec3(1e-5, 0, 0)));
    const side = vec3(outward.y.negate(), outward.x, 0);
    const pixel = length(fwidth(p));
    const angle = atan(p.y, p.x).div(Math.PI * 2);

    /** Brushed light on the dial for a fixed tilt across the lines. */
    const fan = (tilt: number, lines: N, tiltTo: N, roughness: number, spread: number): N =>
      varying(
        studio.brushed(normalize(flat.add(tiltTo.mul(tilt))), lines, viewRay(), parallax(), vec3(1, roughness, spread)),
      );

    let surface: N;
    if (area === "seconds" && kind !== "enamel") {
      const ringward = normalize(vec3(sub.y.negate(), sub.x, 0).add(vec3(1e-5, 0, 0)));
      const across = normalize(vec3(sub, 0).add(vec3(1e-5, 0, 0)));
      const circles = sin(length(sub).mul(38)).mul(smoothstep(0.1, 0.03, pixel));
      surface = mix(
        fan(-0.13, ringward, across, 0.2, 0.45),
        fan(0.13, ringward, across, 0.2, 0.45),
        circles.mul(0.5).add(0.5),
      ).mul(this.colour.mul(1.4));
    } else if (kind === "sunray") {
      const lines = fineNoise(vec2(angle.mul(9), radius.mul(0.004))).x;
      const fine = fineNoise(vec2(angle.mul(23), radius.mul(0.007).add(0.4))).y;
      const streak = lines.add(fine.mul(0.8));
      const light = mix(
        fan(-0.11, outward, side, 0.17, 0.44),
        fan(0.11, outward, side, 0.17, 0.44),
        clamp(streak.mul(0.9).add(0.5), 0, 1),
      );
      surface = light.mul(this.colour.mul(1.5)).mul(streak.mul(0.3).add(1));
    } else if (kind === "grain") {
      const speck = fineNoise(p.mul(0.13)).x.add(fineNoise(p.mul(0.17).add(0.3)).z.mul(1.1));
      const light = varying(
        studio
          .diffuse(flat)
          .mul(0.75)
          .add(studio.reflect(reflect(viewRay(), flat), float(0.75)).mul(0.22)),
      );
      const lit = dFdx(speck)
        .sub(dFdy(speck))
        .mul(smoothstep(0.14, 0.05, pixel));
      surface = light.mul(this.colour.mul(1.5)).mul(speck.mul(0.2).add(1).add(lit.mul(0.45)));
    } else if (kind === "guilloche") {
      // Waves flow outward and tighten toward the centre.
      const sway = sin(radius.mul(2.1))
        .mul(0.075)
        .mul(smoothstep(1, 5, radius));
      const phase = atan(p.y, p.x).add(sway).mul(72);
      // The waves widen toward the edge, so each part of the dial fades by its own wave width.
      const wave = radius.mul((Math.PI * 2) / 72);
      const fade = smoothstep(0.5, 0.2, pixel.div(wave)).mul(smoothstep(0.8, 4, radius));
      const slope = cos(phase).mul(fade).mul(0.5).add(0.5);
      const light = mix(fan(-0.32, outward, side, 0.14, 0.24), fan(0.32, outward, side, 0.14, 0.24), slope);
      surface = light.mul(this.colour.mul(1.7)).mul(sin(phase).mul(0.16).mul(fade).add(0.94));
    } else {
      const wobble = fineNoise(p.mul(0.012)).w.mul(0.012);
      const normal = normalize(base.add(vec3(wobble, wobble.mul(0.7), 0)));
      const gloss = studio.reflect(normalize(reflect(viewRay(), normal).add(parallax())), float(0.03));
      const facing = clamp(dot(viewRay().negate(), normal), 0, 1);
      surface = varying(studio.diffuse(flat))
        .mul(this.colour.mul(1.25))
        .add(gloss.mul(float(0.05).add(pow(float(1).sub(facing), 5).mul(0.9))));
    }
    if (area === "seconds") {
      surface = surface.mul(smoothstep(seconds.z.add(0.05), seconds.z.sub(0.75), length(sub)).mul(0.55).add(0.45));
    }
    // Metallic dials darken toward the edge, as a sprayed dial does.
    const vignette = kind === "enamel" ? float(1) : mix(1, 0.62, smoothstep(5, 16, radius));
    // A thin clear lacquer over everything.
    const coat =
      kind === "grain" || kind === "enamel"
        ? float(0)
        : varying(studio.reflect(normalize(reflect(viewRay(), flat).add(parallax())), float(0.05)).mul(0.022));
    this.colorNode = vec4(
      surface.mul(vignette).add(coat).mul(shadows.node(p, seconds.xy)).mul(studio.depthFade()).add(studio.fadeOut()),
      1,
    );
  }
}

/** Printed ink, or any flat matt colour that sits in the dial's shade. */
export class InkMaterial extends MeshBasicNodeMaterial {
  readonly colour: N = uniform(new Color("#efe9dc"));
  constructor(studio: StudioLight, shadows: DialShadows, seconds: N, map?: CanvasTexture) {
    super();
    const p: N = (positionLocal as N).xy;
    const light = studio.diffuse(normalize(normalWorldGeometry)).mul(0.9).add(0.04);
    this.colorNode = vec4(
      light.mul(this.colour).mul(shadows.node(p, seconds.xy)).mul(studio.presence).add(studio.fadeOut()),
      1,
    );
    if (map) {
      this.opacityNode = texture(map, uv()).a;
      this.transparent = true;
      this.depthWrite = false;
    }
  }
}

/** Sapphire adds reflections and takes nothing away, so it is drawn additively. */
export class CrystalMaterial extends MeshBasicNodeMaterial {
  readonly strength: N = uniform(1);
  constructor(studio: StudioLight) {
    super();
    const normal: N = normalize(normalWorldGeometry);
    const facing = abs(dot(viewRay().negate(), normal));
    // The dome bends light so gently that its many vertices are enough.
    const light = varying(studio.reflect(normalize(reflect(viewRay(), normal).add(parallax())), float(0.02)));
    // An anti-reflective coat leaves about 1% of the light when seen from the front.
    const amount = float(0.007).add(pow(float(1).sub(facing), 5).mul(0.7));
    this.colorNode = vec4(
      light
        .mul(amount)
        .mul(vec3(0.93, 0.97, 1.08))
        .mul(this.strength)
        .mul(studio.presence),
      1,
    );
    this.blending = AdditiveBlending;
    this.transparent = true;
    this.depthWrite = false;
  }
}

export interface StrapLook {
  colour: string;
  thread: string;
  kind: "leather" | "canvas";
}
export const STRAPS: Record<string, StrapLook> = {
  tan: { colour: "#74401f", thread: "#d9c7a4", kind: "leather" },
  black: { colour: "#17130f", thread: "#2c2723", kind: "leather" },
  olive: { colour: "#4a4a31", thread: "#8d8a68", kind: "canvas" },
  navy: { colour: "#1b2742", thread: "#8f97a8", kind: "canvas" },
};

/** Leather and canvas. `uv` is the position on the strap in millimetres. */
export class StrapMaterial extends MeshBasicNodeMaterial {
  constructor(studio: StudioLight, look: StrapLook) {
    super();
    const colour = vec3(...new Color(look.colour).toArray());
    const at: N = uv();
    const brush: N = attribute("brush", "vec4");
    const normal: N = normalize(normalWorldGeometry);
    const tangentX: N = vec3(1, 0, 0);
    const tangentY = normalize(cross(normal, tangentX));
    const leather = look.kind === "leather";
    const relief: N = texture(
      leather ? leatherTexture() : canvasTexture(),
      at.div(leather ? LEATHER_TILE : CANVAS_TILE),
    );
    const cut = brush.x;
    const slope = relief.xy
      .sub(0.5)
      .mul(leather ? 1.5 : 2.2)
      .mul(float(1).sub(cut));
    const bumped = normalize(normal.sub(tangentX.mul(slope.x)).sub(tangentY.mul(slope.y)));
    const facing = clamp(dot(viewRay().negate(), bumped), 0, 1);
    const tone = relief.w.mul(0.3).add(0.85);
    const out = reflect(viewRay(), bumped);
    const gloss = studio.reflect(normalize(out), float(leather ? 0.34 : 0.8));
    const sheen = float(leather ? 0.035 : 0.02).add(pow(float(1).sub(facing), 4).mul(0.16));
    const cavity = mix(relief.z.mul(0.55).add(0.62), 1, cut);
    this.colorNode = vec4(
      studio
        .diffuse(bumped)
        .mul(colour)
        .mul(tone)
        .mul(cavity)
        .mul(mix(1.15, 0.6, cut))
        .add(gloss.mul(sheen))
        .mul(studio.open(brush.w))
        .mul(studio.depthFade())
        .add(studio.fadeOut()),
      1,
    );
  }
}

export class ThreadMaterial extends MeshBasicNodeMaterial {
  constructor(studio: StudioLight, colour: string) {
    super();
    const brush: N = attribute("brush", "vec4");
    const twist = sin(dot(positionLocal as N, vec3(9, 9, 9)))
      .mul(0.12)
      .add(0.95);
    this.colorNode = vec4(
      studio
        .diffuse(normalize(normalWorldGeometry))
        .mul(vec3(...new Color(colour).toArray()))
        .mul(twist)
        .mul(studio.open(brush.w))
        .mul(studio.depthFade())
        .add(studio.fadeOut()),
      1,
    );
  }
}

/** Shade for text cut into metal: dark inside, with a bright lower lip. */
export function engravedShade(map: Texture, size: number): N {
  const p: N = (positionLocal as N).xy;
  const at = vec2(float(0.5).sub(p.x.div(size)), p.y.div(size).add(0.5));
  const e = 0.0016;
  const depth = texture(map, at).r;
  const lip = texture(map, at.add(vec2(e, e))).r.sub(texture(map, at.sub(vec2(e, e))).r);
  return float(1).sub(depth.mul(0.82)).add(lip.mul(0.75)).max(0.03);
}

/** Winds and unwinds the hairspring with the balance; its outer end stays fixed. */
export function springTwist(swing: N): N {
  const p: N = positionLocal;
  const t = attribute("grain", "vec2").x;
  const angle = swing.mul(float(1).sub(t));
  const c = cos(angle);
  const s = sin(angle);
  const breathe = float(1).sub(swing.mul(0.035).mul(sin(t.mul(Math.PI))));
  return vec3(p.x.mul(c).sub(p.y.mul(s)).mul(breathe), p.x.mul(s).add(p.y.mul(c)).mul(breathe), p.z);
}
