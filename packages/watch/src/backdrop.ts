import { Color } from "three";
import { tsl, type N } from "./tsl.ts";

const { hash, length, mix, screenCoordinate, screenUV, smoothstep, uniform, vec2 } = tsl;

export const THEMES = {
  // Brighter than it looks here, because tone mapping pulls whites down.
  dark: { centre: "#2a2521", edge: "#090807" },
  light: { centre: "#fff3df", edge: "#f3e4cb" },
} as const;
export type ThemeId = keyof typeof THEMES;

/** A soft pool of light on the wall behind the watch. */
export class Backdrop {
  readonly centre: N = uniform(new Color(THEMES.dark.centre));
  readonly edge: N = uniform(new Color(THEMES.dark.edge));
  readonly level: N = uniform(1);
  private target: { centre: Color; edge: Color } = {
    centre: new Color(THEMES.dark.centre),
    edge: new Color(THEMES.dark.edge),
  };

  readonly node: N = (() => {
    const d = length(screenUV.sub(vec2(0.42, 0.36)).mul(vec2(1.25, 1)));
    const glow = mix(this.centre, this.edge, smoothstep(0, 0.85, d));
    // A little noise hides the steps that dark gradients show on 8-bit screens.
    const noise = hash(screenCoordinate.x.add(screenCoordinate.y.mul(4096)))
      .sub(0.5)
      .mul(0.0022);
    return glow.mul(this.level).add(noise);
  })();

  setTheme(id: ThemeId, immediate = false) {
    const gain = id === "light" ? 1.7 : 1;
    this.target = {
      centre: new Color(THEMES[id].centre).multiplyScalar(gain),
      edge: new Color(THEMES[id].edge).multiplyScalar(gain * 0.8),
    };
    if (immediate) this.update(100);
  }

  /** Returns true while the colour is still changing. */
  update(delta: number): boolean {
    const k = 1 - Math.exp(-delta * 5);
    (this.centre.value as Color).lerp(this.target.centre, k);
    (this.edge.value as Color).lerp(this.target.edge, k);
    const c = this.centre.value as Color;
    return Math.abs(c.r - this.target.centre.r) + Math.abs(c.b - this.target.centre.b) > 0.002;
  }
}
