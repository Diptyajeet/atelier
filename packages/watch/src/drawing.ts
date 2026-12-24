import type { Design } from "@atelier/domain";
import { dimensions } from "./dimensions.ts";
import { DIAL_COLOURS, METAL_COLOURS, STRAP_COLOURS } from "./colours.ts";

const f = (n: number) => String(Math.round(n * 100) / 100);
const mix = (a: string, b: string, t: number) => {
  const read = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [x, y] = [read(a), read(b)];
  return `#${x
    .map((v, i) =>
      Math.round(v + (y[i]! - v) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
};

export interface DrawingOptions {
  /** Makes gradient names unique when several drawings share a page. */
  id?: string;
  time?: [hours: number, minutes: number, seconds: number];
  title?: string;
  /** Leave out for a transparent background. */
  background?: string;
}

/**
 * The watch from the front as SVG, drawn from the same dimensions as the 3D
 * model. It stands in where 3D cannot run: the Still tier, previews and email.
 */
export function drawWatch(design: Design, options: DrawingOptions = {}): string {
  const { id = "w", time = [10, 8, 36], title, background } = options;
  const d = dimensions(design.size);
  const s = d.scale;
  const R = d.caseRadius;
  const metal = METAL_COLOURS[design.metal]!;
  const dial = DIAL_COLOURS[design.dialColour]!;
  const strap = design.strap === "links" ? { colour: metal, thread: metal } : STRAP_COLOURS[design.strap]!;
  const light = mix(metal, "#ffffff", 0.55);
  const dark = mix(metal, "#000000", 0.62);
  const gold = design.metal === "rose" || (design.metal === "bronze" && design.dialColour === "ivory");
  const steel = gold ? metal : "#c9cbce";
  const enamel = design.dialTexture === "enamel";
  const out: string[] = [];
  const turn = (hour: number) => `rotate(${f(hour)})`;

  out.push(`<defs>
<linearGradient id="${id}m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${light}"/><stop offset=".32" stop-color="${metal}"/><stop offset=".55" stop-color="${dark}"/><stop offset=".78" stop-color="${metal}"/><stop offset="1" stop-color="${mix(metal, "#000000", 0.35)}"/></linearGradient>
<linearGradient id="${id}l" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${metal}"/><stop offset=".7" stop-color="${mix(metal, "#000000", 0.25)}"/><stop offset=".75" stop-color="${light}"/><stop offset="1" stop-color="${metal}"/></linearGradient>
<radialGradient id="${id}d" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="${mix(dial.tint, "#ffffff", enamel ? 0.12 : 0.3)}"/><stop offset=".5" stop-color="${dial.tint}"/><stop offset="1" stop-color="${mix(dial.tint, "#000000", enamel ? 0.12 : 0.55)}"/></radialGradient>
<linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${mix(strap.colour, "#000000", 0.5)}"/><stop offset=".12" stop-color="${strap.colour}"/><stop offset=".5" stop-color="${mix(strap.colour, "#ffffff", 0.1)}"/><stop offset=".88" stop-color="${strap.colour}"/><stop offset="1" stop-color="${mix(strap.colour, "#000000", 0.5)}"/></linearGradient>
<linearGradient id="${id}h" x1="0" y1="0" x2="1" y2="0"><stop offset=".5" stop-color="${mix(steel, "#ffffff", 0.5)}"/><stop offset=".5" stop-color="${mix(steel, "#000000", 0.45)}"/></linearGradient>
</defs>`);

  // Strap, seen from the front, turns away at the top and bottom.
  const w = d.strapWidth / 2 - 0.15;
  for (const side of [-1, 1]) {
    const y0 = side * (d.lugToLug / 2 - 4.2);
    const y1 = side * (d.lugToLug / 2 + 7);
    const top = Math.min(y0, y1);
    out.push(
      `<rect x="${f(-w)}" y="${f(top)}" width="${f(w * 2)}" height="${f(Math.abs(y1 - y0))}" rx=".6" fill="url(#${id}s)"/>`,
    );
    if (design.strap === "links") {
      for (let i = 0; i < 3; i++) {
        const y = y0 + side * (i * 3.7 + 1.8);
        out.push(
          `<path d="M${f(-w)} ${f(y)}H${f(w)}M${f(-w * 0.44)} ${f(y)}v${f(side * 3.7)}M${f(w * 0.44)} ${f(y)}v${f(side * 3.7)}" stroke="${dark}" stroke-width=".18" fill="none"/>`,
        );
      }
    } else {
      const a = y0 + side * 2.6;
      out.push(
        `<path d="M${f(-w + 1.9)} ${f(a)}V${f(y1)}M${f(w - 1.9)} ${f(a)}V${f(y1)}" stroke="${strap.thread}" stroke-width=".36" stroke-dasharray="1.7 .6" fill="none"/>`,
      );
    }
  }
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    const x = sx > 0 ? d.strapWidth / 2 + 0.15 : -d.strapWidth / 2 - 0.15 - d.lugWidth;
    const y = sy > 0 ? 12 * s : -d.lugToLug / 2;
    out.push(
      `<rect x="${f(x)}" y="${f(y)}" width="${d.lugWidth}" height="${f(d.lugToLug / 2 - 12 * s)}" rx=".7" fill="url(#${id}l)"/>`,
    );
  }
  out.push(`<rect x="${f(R - 0.3)}" y="-2.95" width="3.6" height="5.9" rx=".5" fill="url(#${id}m)"/>`);
  for (let i = 0; i < 9; i++)
    out.push(`<path d="M${f(R + 0.7)} ${f(-2.5 + i * 0.62)}h2.4" stroke="${dark}" stroke-width=".16"/>`);
  out.push(
    `<circle r="${f(R)}" fill="url(#${id}m)"/><circle r="${f(R - 0.75)}" fill="${dark}"/><circle r="${f(R - 0.95)}" fill="url(#${id}m)" transform="rotate(200)"/>`,
  );
  if (design.bezel === "stepped")
    out.push(
      `<circle r="${f(R - 1.4)}" fill="none" stroke="${dark}" stroke-width=".14"/><circle r="${f(R - 1.75)}" fill="none" stroke="${dark}" stroke-width=".14"/>`,
    );
  if (design.bezel === "coin")
    out.push(`<circle r="${f(R - 1.05)}" fill="none" stroke="${dark}" stroke-width=".5" stroke-dasharray=".42 .42"/>`);
  out.push(`<circle r="${f(d.crystalRadius)}" fill="#0b0a09"/><circle r="${f(d.opening)}" fill="url(#${id}d)"/>`);

  if (design.dialTexture === "sunray") {
    for (let i = 0; i < 72; i++)
      out.push(
        `<path d="M0 0V${f(-d.opening)}" stroke="#fff" stroke-opacity="${i % 3 ? 0.025 : 0.06}" stroke-width=".22" transform="${turn(i * 5)}"/>`,
      );
  } else if (design.dialTexture === "guilloche") {
    for (let i = 0; i < 60; i++) {
      let path = "M0 0";
      for (let r = 1; r <= d.opening; r += 1) path += `L${f(Math.sin(r * 2.1) * 0.07 * r)} ${f(-r)}`;
      out.push(
        `<path d="${path}" stroke="#fff" stroke-opacity=".13" stroke-width=".14" fill="none" transform="${turn(i * 6)}"/>`,
      );
    }
  }

  const { x: sx, y: sy, r: sr } = d.seconds;
  out.push(
    `<circle cx="${f(sx)}" cy="${f(-sy)}" r="${f(sr)}" fill="${mix(dial.tint, "#000000", enamel ? 0.06 : 0.28)}" stroke="#000" stroke-opacity=".3" stroke-width=".12"/>`,
  );
  for (let i = 0; i < 60; i++) {
    const hour = i % 5 === 0;
    const o = d.opening - 0.5 * s;
    out.push(
      `<path d="M0 ${f(-o)}V${f(-o + (hour ? 0.95 : 0.7) * s)}" stroke="${dial.ink}" stroke-width="${hour ? 0.16 : 0.08}" transform="${turn(i * 6)}"/>`,
    );
    if (hour)
      out.push(
        `<path d="M0 ${f(-sr + 0.42 * s)}v${f(0.6 * s)}" stroke="${dial.ink}" stroke-width=".1" transform="translate(${f(sx)} ${f(-sy)}) ${turn(i * 6)}"/>`,
      );
  }
  out.push(
    `<text y="${f(-5.0 * s)}" text-anchor="middle" font-family="'Libre Caslon Display',Georgia,serif" font-size="${f(1.15 * s)}" letter-spacing=".24" fill="${dial.ink}">ATELIER</text>`,
  );

  const outer = d.opening - 1.85 * s;
  for (let h = 1; h <= 12; h++) {
    if (h === 6) continue;
    const quarter = h % 3 === 0;
    const at = turn(h * 30);
    if (design.markers === "printed") {
      const long = quarter ? 3.4 : 2.7;
      out.push(
        `<rect x="${quarter ? -0.31 : -0.21}" y="${f(-d.opening + 2.1 * s)}" width="${quarter ? 0.62 : 0.42}" height="${f(long * s)}" fill="${dial.ink}" transform="${at}"/>`,
      );
    } else if (design.markers === "roman") {
      const numeral = ["I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"][h - 1]!;
      out.push(
        `<text y="${f(-outer + 2.6 * s)}" text-anchor="middle" font-family="Georgia,serif" font-size="${f(3.5 * s)}" fill="${steel}" stroke="#000" stroke-opacity=".35" stroke-width=".06" transform="${at}">${numeral}</text>`,
      );
    } else if (design.markers === "wedge") {
      const long = (quarter ? 4 : 3.3) * s;
      const half = ((h === 12 ? 1.75 : quarter ? 1.3 : 1.05) * s) / 2;
      out.push(
        `<path d="M${f(-half)} ${f(-outer)}H${f(half)}L.1 ${f(-outer + long)}H-.1Z" fill="url(#${id}h)" transform="${at}"/>`,
      );
    } else {
      const long = (quarter ? 3.5 : 2.9) * s;
      for (const x of h === 12 ? [-0.52 * s, 0.52 * s] : [0]) {
        out.push(
          `<rect x="${f(x - 0.37 * s)}" y="${f(-outer)}" width="${f(0.74 * s)}" height="${f(long)}" fill="${steel}" stroke="#000" stroke-opacity=".45" stroke-width=".12" transform="${at}"/>`,
        );
      }
    }
  }

  const hand = (length: number, tail: number, half: number, angle: number, shadow: number) => {
    const shape =
      design.hands === "baton"
        ? `M${f(-half)} ${f(tail)}H${f(half)}L${f(half * 0.86)} ${f(-length + half * 1.6)}L0 ${f(-length)}L${f(-half * 0.86)} ${f(-length + half * 1.6)}Z`
        : design.hands === "leaf"
          ? `M-.1 ${f(tail)}H.1L.14 ${f(-1.2)}Q${f(half * 1.9)} ${f(-length * 0.5)} 0 ${f(-length)}Q${f(-half * 1.9)} ${f(-length * 0.5)} -.14 ${f(-1.2)}Z`
          : `M-.1 ${f(tail)}H.1L${f(half)} ${f(-1.35 * s)}L0 ${f(-length)}L${f(-half)} ${f(-1.35 * s)}Z`;
    out.push(
      `<path d="${shape}" fill="#000" fill-opacity=".28" transform="translate(${shadow} ${shadow}) ${turn(angle)}"/><path d="${shape}" fill="url(#${id}h)" transform="${turn(angle)}"/>`,
    );
  };
  const [hours, minutes, seconds] = time;
  const width = design.hands === "dauphine" ? [0.98, 0.78] : design.hands === "leaf" ? [0.92, 0.72] : [0.52, 0.44];
  out.push(
    `<g transform="translate(${f(sx)} ${f(-sy)}) ${turn(seconds * 6)}"><path d="M0 ${f(1.1 * s)}V${f(-3.1 * s)}" stroke="${steel}" stroke-width=".18"/><circle r=".42" fill="${steel}"/></g>`,
  );
  hand(8.7 * s, 2.2 * s, width[0]! * s, ((hours % 12) + minutes / 60) * 30, 0.35);
  hand(13.3 * s, 2.6 * s, width[1]! * s, (minutes + seconds / 60) * 6, 0.55);
  out.push(
    `<circle r="${f(1.1 * s)}" fill="${steel}"/><circle r="${f(0.52 * s)}" fill="${mix(steel, "#ffffff", 0.6)}" stroke="${dark}" stroke-width=".08"/>`,
  );

  const half = { w: R + 7, h: d.lugToLug / 2 + 7 };
  const box = `${f(-half.w)} ${f(-half.h)} ${f(half.w * 2)} ${f(half.h * 2)}`;
  const name = title ? `<title>${escape(title)}</title>` : "";
  const wall = background ? `<rect x="-200" y="-200" width="400" height="400" fill="${background}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}"${title ? ' role="img"' : ' aria-hidden="true"'}>${name}${wall}${out.join("")}</svg>`;
}

const escape = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
