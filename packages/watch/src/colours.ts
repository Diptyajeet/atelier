/** Colours shared by the 3D materials, the drawings and the page. No Three.js here, so servers can use it. */
export const DIAL_COLOURS: Record<string, { tint: string; ink: string; accent: string }> = {
  petrol: { tint: "#1d5a66", ink: "#ece7da", accent: "#4f9aa8" },
  ivory: { tint: "#d9cdb2", ink: "#26221d", accent: "#b79d68" },
  slate: { tint: "#4a4e55", ink: "#ebe8e1", accent: "#8790a0" },
  copper: { tint: "#cd8d70", ink: "#2b1d17", accent: "#cd8d70" },
  oxblood: { tint: "#6d2224", ink: "#efe3d4", accent: "#b4595a" },
  moss: { tint: "#5c6540", ink: "#ece8d8", accent: "#8d9a62" },
};
export const METAL_COLOURS: Record<string, string> = {
  steel: "#b9bcbf",
  titanium: "#96928d",
  bronze: "#b4854f",
  rose: "#d3a184",
};
export const STRAP_COLOURS: Record<string, { colour: string; thread: string }> = {
  tan: { colour: "#8f5228", thread: "#d9c7a4" },
  black: { colour: "#211c18", thread: "#3a342f" },
  olive: { colour: "#55553a", thread: "#8d8a68" },
  navy: { colour: "#24324f", thread: "#8f97a8" },
};
