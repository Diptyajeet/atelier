import { Color, Vector2, Vector3, Vector4, type Object3D } from "three";
import { tsl, type N } from "./tsl.ts";

const {
  cameraPosition,
  cross,
  distance,
  dot,
  exp,
  float,
  Fn,
  int,
  Loop,
  max,
  mix,
  normalize,
  positionWorld,
  reflect,
  smoothstep,
  uniform,
  uniformArray,
  vec2,
  vec3,
} = tsl;

/**
 * The studio is described by a few large soft panels and evaluated inside the
 * shader. There is no environment texture, so reflections stay sharp at any
 * zoom, panels can move for free, and WebGPU and WebGL 2 give the same picture.
 */
export interface Panel {
  /** Direction from the watch. */
  at: [number, number, number];
  /** Which way the long side points. */
  up: [number, number, number];
  /** Half width and half height, as the tangent of the angle. */
  size: [number, number];
  /** Width of the soft border. */
  soft: number;
  colour: string;
  power: number;
  /** How much dimmer the panel is at its lower end, from 0 to 1. */
  falloff: number;
}

export interface Mood {
  panels: Panel[];
  /** Light from above, level with the dial, and from below. */
  sky: string;
  horizon: string;
  ground: string;
  ambient: number;
  /** Light from the room itself, which reaches the far side of the strap. */
  fill: number;
}

const panel = (
  at: Panel["at"],
  up: Panel["up"],
  size: Panel["size"],
  power: number,
  colour = "#ffffff",
  soft = 0.12,
  falloff = 0.5,
): Panel => ({ at, up, size, power, colour, soft, falloff });

export const PANEL_COUNT = 6;

export const MOODS: Record<"bench" | "daylight" | "evening", Mood> = {
  bench: {
    panels: [
      panel([-0.98, 0.3, 0.5], [0.35, 0.8, 0], [0.3, 0.62], 6.4, "#fff1df", 0.16, 0.6),
      panel([0.95, 0.12, 0.42], [0, 1, 0.1], [0.13, 0.95], 4.4, "#eef3ff", 0.07, 0.35),
      panel([0.15, -0.85, 0.5], [1, 0, 0], [0.1, 0.9], 1.5, "#ffe9d2", 0.1, 0.2),
      panel([-0.95, -0.3, 0.2], [0, 1, 0], [0.1, 0.8], 3.2, "#f4f6ff", 0.08, 0.3),
      panel([0.1, 0.3, 1], [1, 0.2, 0], [0.16, 0.5], 1.1, "#fff8ef", 0.22, 0.4),
      panel([0.35, -0.75, -0.5], [1, 0.3, 0], [0.22, 1.0], 1.5, "#ffe6cc", 0.3, 0.3),
    ],
    sky: "#2b2926",
    horizon: "#12100f",
    ground: "#0b0908",
    ambient: 0.55,
    fill: 0,
  },
  daylight: {
    panels: [
      panel([-0.85, 0.55, 0.5], [0.4, 0.8, 0], [0.55, 0.8], 3.4, "#f3f7ff", 0.35, 0.45),
      panel([0.95, 0.2, 0.4], [0, 1, 0], [0.28, 1.1], 2.4, "#ffffff", 0.2, 0.3),
      panel([0.1, -0.85, 0.45], [1, 0, 0], [0.16, 1.1], 1.1, "#fff3e2", 0.18, 0.2),
      panel([-0.95, -0.3, 0.2], [0, 1, 0], [0.18, 0.9], 2.0, "#eaf1ff", 0.15, 0.3),
      panel([0.2, 0.2, 1], [1, 0, 0], [0.4, 0.6], 0.7, "#ffffff", 0.4, 0.3),
      panel([0.3, -0.7, -0.55], [1, 0.3, 0], [0.4, 1.1], 1.1, "#f4ece0", 0.4, 0.3),
    ],
    sky: "#777d84",
    horizon: "#45433f",
    ground: "#2a2724",
    ambient: 0.8,
    fill: 0.8,
  },
  evening: {
    panels: [
      panel([-0.98, 0.28, 0.45], [0.35, 0.8, 0], [0.22, 0.45], 7.4, "#ffc98d", 0.14, 0.5),
      panel([0.95, 0.25, 0.3], [0, 1, 0], [0.07, 0.9], 2.8, "#a9c1ff", 0.06, 0.4),
      panel([0.2, -0.9, 0.35], [1, 0, 0], [0.07, 0.8], 0.9, "#ff9d5c", 0.1, 0.2),
      panel([-0.95, -0.4, 0.15], [0, 1, 0], [0.06, 0.8], 2.0, "#ffd6a6", 0.06, 0.3),
      panel([0.3, 0.3, 1], [1, 0, 0], [0.12, 0.4], 0.5, "#ffdcb5", 0.2, 0.4),
      panel([0.35, -0.75, -0.5], [1, 0.3, 0], [0.14, 0.9], 1.0, "#ff9a5a", 0.25, 0.3),
    ],
    sky: "#1c1512",
    horizon: "#0c0807",
    ground: "#070504",
    ambient: 0.45,
    fill: 0,
  },
};
export type MoodId = keyof typeof MOODS;

/** Rows per panel: direction + softness, right + half width, up + half height, colour + falloff. */
const ROWS = 4;

export class StudioLight {
  private readonly rows = Array.from({ length: PANEL_COUNT * ROWS }, () => new Vector4());
  private readonly data: N = uniformArray(this.rows, "vec4");
  readonly sky: N = uniform(new Color());
  readonly horizon: N = uniform(new Color());
  readonly ground: N = uniform(new Color());
  readonly ambient: N = uniform(0.5);
  private readonly fill: N = uniform(0);
  /** Overall light, raised from 0 at the start of the story. */
  readonly level: N = uniform(1);
  /** Distance from the camera where light starts to fall away, and how fast. */
  readonly focus: N = uniform(new Vector2(1000, 40));
  /** cos and sin of the angle by which the whole rig is turned about 12 to 6. */
  private readonly turn: N = uniform(new Vector2(1, 0));
  private turned(d: N): N {
    return vec3(d.x.mul(this.turn.x).sub(d.z.mul(this.turn.y)), d.y, d.x.mul(this.turn.y).add(d.z.mul(this.turn.x)));
  }
  /** Walks the lights around to the case back when the camera goes there. */
  follow(cameraZ: number, distance: number) {
    const t = Math.min(1, Math.max(0, 0.5 - (cameraZ / distance) * 1.6));
    const angle = Math.PI * t * t * (3 - 2 * t);
    this.turn.value.set(Math.cos(angle), Math.sin(angle));
  }

  private readonly keyDirection: N = uniform(new Vector3(0, 0, 1));
  private mood: Mood = MOODS.bench;
  private from: Mood = MOODS.bench;
  private blend = 1;

  constructor(samples = 5) {
    this.brushed = this.makeBrushed(samples);
    this.write(this.mood, 0);
  }

  setMood(id: MoodId, immediate = false) {
    const next = MOODS[id];
    if (next === this.mood) return;
    this.from = this.mood;
    this.mood = next;
    this.blend = immediate ? 1 : 0;
  }

  /**
   * The first light of the story, from 0 (dark) to 1. One narrow panel travels
   * around the case before the others come up.
   */
  reveal = 1;

  /** Advances a mood change and the slow drift. Returns true while changing. */
  update(delta: number, drift: number): boolean {
    this.blend = Math.min(1, this.blend + delta / 0.9);
    this.write(this.mood, drift);
    return this.blend < 1;
  }

  private write(mood: Mood, drift: number) {
    const t = this.blend * this.blend * (3 - 2 * this.blend);
    const swing = Math.sin(drift) * 0.1;
    const spin = new Vector3(0, 0, 1);
    this.from.panels.forEach((_, i) => {
      const a = this.from.panels[i]!;
      const b = mood.panels[i]!;
      const dir = new Vector3(...a.at)
        .normalize()
        .lerp(new Vector3(...b.at).normalize(), t)
        .normalize();
      dir.applyAxisAngle(spin, swing * (i % 2 ? -0.6 : 1));
      const r = this.reveal;
      if (r < 1 && i === 1) dir.applyAxisAngle(spin, (1 - r) ** 2 * -4.2);
      const shown = i === 1 ? smooth(r / 0.12) : smooth((r - 0.35 - i * 0.05) / 0.45);
      const up = new Vector3(...a.up).normalize().lerp(new Vector3(...b.up).normalize(), t);
      const v = up.addScaledVector(dir, -up.dot(dir)).normalize();
      const u = new Vector3().crossVectors(v, dir);
      const row = (k: number) => this.rows[i * ROWS + k]!;
      row(0).set(dir.x, dir.y, dir.z, lerp(a.soft, b.soft, t));
      row(1).set(u.x, u.y, u.z, lerp(a.size[0], b.size[0], t));
      row(2).set(v.x, v.y, v.z, lerp(a.size[1], b.size[1], t));
      const colour = new Color(a.colour).lerp(new Color(b.colour), t);
      const power = lerp(a.power, b.power, t) * shown;
      row(3).set(colour.r * power, colour.g * power, colour.b * power, lerp(a.falloff, b.falloff, t));
      if (i === 0) this.keyDirection.value.copy(dir);
    });
    const calm = smooth((this.reveal - 0.4) / 0.6);
    this.sky.value.set(this.from.sky).lerp(new Color(mood.sky), t).multiplyScalar(calm);
    this.horizon.value.set(this.from.horizon).lerp(new Color(mood.horizon), t).multiplyScalar(calm);
    this.ground.value.set(this.from.ground).lerp(new Color(mood.ground), t);
    this.ambient.value = lerp(this.from.ambient, mood.ambient, t);
    this.fill.value = lerp(this.from.fill, mood.fill, t);
  }

  /**
   * Light arriving from a direction, blurred by roughness. A real shader function
   * with a loop, because writing it out for every sample took seconds to compile.
   */
  readonly reflect: (direction: N, roughness: N) => N = Fn(([towardsLight, roughness]: N[]) => {
    const direction = this.turned(towardsLight).toVar();
    const up = direction.z;
    const light = mix(
      mix(this.ground, this.horizon, smoothstep(-0.55, 0.02, up)),
      this.sky,
      smoothstep(0.0, 0.9, up),
    ).toVar();
    // The bench below returns a little light to the case back and clasp.
    light.addAssign(this.sky.mul(smoothstep(-0.55, -1, up).mul(3)));
    Loop({ start: int(0), end: int(PANEL_COUNT), type: "int" }, ({ i }: N) => {
      const at = i.mul(ROWS);
      const facing = this.data.element(at);
      const right = this.data.element(at.add(1));
      const above = this.data.element(at.add(2));
      const colour = this.data.element(at.add(3));
      const towards = dot(direction, facing.xyz);
      const depth = max(towards, 0.05);
      const place = vec2(dot(direction, right.xyz), dot(direction, above.xyz)).div(depth);
      const size = vec2(right.w, above.w);
      const blur = facing.w.add(roughness.mul(1.15));
      // A blurred small panel is also a dimmer one.
      const edge = smoothstep(size.add(blur), size.sub(blur), place.abs()).mul(size.div(size.add(roughness.mul(0.55))));
      const slope = float(1).sub(colour.w.mul(smoothstep(size.y, size.y.negate(), place.y)));
      light.addAssign(
        colour.xyz.mul(
          edge.x
            .mul(edge.y)
            .mul(slope)
            .mul(smoothstep(0.05, 0.25, towards)),
        ),
      );
    });
    return light.mul(this.level);
  }).setLayout({
    name: "studioReflect",
    type: "vec3",
    inputs: [
      { name: "direction", type: "vec3" },
      { name: "roughness", type: "float" },
    ],
  });

  /** Total soft light on a matt surface. */
  readonly diffuse: (normal: N) => N = Fn(([surface]: N[]) => {
    const normal = this.turned(surface).toVar();
    const light = mix(this.ground, this.sky, normal.z.mul(0.5).add(0.5)).mul(this.ambient).mul(2).toVar();
    Loop({ start: int(0), end: int(PANEL_COUNT), type: "int" }, ({ i }: N) => {
      const at = i.mul(ROWS);
      const facing = this.data.element(at);
      const area = this.data
        .element(at.add(1))
        .w.mul(this.data.element(at.add(2)).w)
        .mul(0.75);
      const wrap = max(dot(normal, facing.xyz).add(0.12), 0).div(1.12);
      light.addAssign(this.data.element(at.add(3)).xyz.mul(area.mul(wrap)));
    });
    return light.mul(this.level);
  }).setLayout({ name: "studioDiffuse", type: "vec3", inputs: [{ name: "normal", type: "vec3" }] });

  /**
   * Metal with brushing lines. Grooves scatter light across their length, so the
   * reflection is averaged over normals fanned out at right angles to the lines.
   * `fan` holds amount, roughness and spread.
   */
  readonly brushed: (normal: N, lines: N, ray: N, place: N, fan: N) => N;

  private makeBrushed(samples: number) {
    return Fn(([normal, lines, ray, place, fan]: N[]) => {
      const across = normalize(cross(lines, normal).add(vec3(1e-5, 0, 0)));
      const total = vec3(0).toVar();
      const weights = float(0).toVar();
      Loop({ start: int(0), end: int(samples), type: "int" }, ({ i }: N) => {
        const at = float(i)
          .div(samples - 1)
          .mul(2)
          .sub(1);
        const weight = exp(at.mul(at).mul(-2));
        const tilted = normalize(normal.add(across.mul(fan.x.mul(at).mul(fan.z))));
        total.addAssign(this.reflect(normalize(reflect(ray, tilted).add(place)), fan.y).mul(weight));
        weights.addAssign(weight);
      });
      return total.div(weights);
    }).setLayout({
      name: "studioBrushed",
      type: "vec3",
      inputs: ["normal", "lines", "ray", "place", "fan"].map((name) => ({ name, type: "vec3" })),
    });
  }

  /** Darkens what lies well behind the subject, as a photographer's flags would. */
  /** Brightness of one part, set through `userData.presence` while it is being replaced. */
  readonly presence: N = uniform(1).onObjectUpdate(
    ({ object }: { object: Object3D }) => (object.userData.presence as number | undefined) ?? 1,
  );

  /** Colour of the wall behind the watch. Parts that come and go fade into it. */
  readonly wall: N = uniform(new Color(0, 0, 0));
  fadeOut(): N {
    return this.wall.mul(float(1).sub(this.presence));
  }

  depthFade(): N {
    const away = distance(positionWorld, cameraPosition).sub(this.focus.x).max(0);
    return max(exp(away.div(this.focus.y).pow(2).negate()), this.fill).mul(this.presence);
  }

  /** How open a place is to light, softened when the whole room is bright. */
  open(openness: N): N {
    return mix(openness, 1, this.fill.mul(0.45));
  }

  /** Where a point `height` above a surface throws its key shadow. */
  shadowOffset(height: N): N {
    const key = this.keyDirection;
    return vec2(key.x, key.y).div(max(key.z, 0.2)).negate().mul(height);
  }
}

const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
