import type { BufferGeometry } from "three";
import type { Dimensions } from "../dimensions.ts";
import { lathe } from "../mesh.ts";
import { finishAmounts } from "./case.ts";

/** The flat band that carries the engraving. */
export function engravingBand(d: Dimensions) {
  return { inner: d.caseRadius - 6.5, outer: d.caseRadius - 2.75, z: d.caseBottom - 1.18 };
}

export function buildBack(d: Dimensions, finish: string): BufferGeometry {
  const { broad, edge } = finishAmounts(finish);
  const R = d.caseRadius;
  const z = d.caseBottom;
  const band = engravingBand(d);
  return lathe(
    [
      { r: band.inner - 0.3, z: z - 0.3 },
      { r: band.inner - 0.3, z: band.z + 0.3, fillet: 0.05, brushed: 0 },
      { r: band.inner, z: band.z, fillet: 0.05, brushed: Math.max(broad, 0.55) },
      { r: band.outer, z: band.z, fillet: 0.12, brushed: edge },
      { r: R - 2.0, z: z - 0.55, fillet: 0.12, brushed: broad },
      { r: R - 1.75, z: z + 0.02, brushed: 0 },
      { r: R - 2.7, z: z + 0.02 },
      { r: R - 2.7, z: z + 0.5 },
      { r: band.inner - 0.3, z: z + 0.5 },
    ],
    { segments: 160 },
  );
}

export function buildBackCrystal(d: Dimensions): BufferGeometry {
  const r = engravingBand(d).inner - 0.28;
  const z = d.caseBottom - 0.95;
  return lathe(
    Array.from({ length: 10 }, (_, i) => ({ r: 0.001 + (r * i) / 9, z })),
    { segments: 96 },
  );
}
