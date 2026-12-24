import type { Quality } from "@atelier/watch";

export type Tier = Quality | "still";
export const TIERS: Record<Tier, { name: string; detail: string }> = {
  high: { name: "High", detail: "Sharpest picture, for recent computers with a graphics card." },
  medium: { name: "Medium", detail: "For most laptops." },
  low: { name: "Low", detail: "For phones and older computers." },
  still: { name: "Still", detail: "Drawings instead of 3D. Everything else works the same." },
};

/** Pixel ratio limits. The picture is sharpened or softened between them while running. */
export const PIXEL_RATIO: Record<Quality, { min: number; max: number }> = {
  high: { min: 1, max: 2 },
  medium: { min: 0.85, max: 1.5 },
  low: { min: 0.7, max: 1 },
};

const KEY = "atelier-tier";
export const savedTier = (): Tier | null => {
  try {
    const value = localStorage.getItem(KEY);
    return value && value in TIERS ? (value as Tier) : null;
  } catch {
    return null;
  }
};
export const saveTier = (tier: Tier | null) => {
  try {
    if (tier) localStorage.setItem(KEY, tier);
    else localStorage.removeItem(KEY);
  } catch {
    // Private windows may refuse storage. The choice then lasts for this visit only.
  }
};

export interface Detected {
  tier: Tier;
  /**
   * WebGPU is used on graphics cards. On the Intel graphics this was built on,
   * WebGL 2 draws the same picture in less time. See docs/BENCHMARKS.md.
   */
  webgpu: boolean;
}

/** A first guess. The canvas measures real frames and corrects it. */
export async function detect(): Promise<Detected> {
  const probe = document.createElement("canvas");
  const gl = probe.getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  if (!gl) return { tier: "still", webgpu: false };
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  const phone = matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 820;
  if (phone) return { tier: "low", webgpu: false };
  const cores = navigator.hardwareConcurrency || 4;
  if (cores <= 4) return { tier: "low", webgpu: false };
  try {
    // Some drivers never answer, and the page must not wait for them.
    const adapter = await Promise.race([
      navigator.gpu?.requestAdapter(),
      new Promise<null>((resolve) => setTimeout(resolve, 1500, null)),
    ]);
    const vendor = adapter?.info.vendor ?? "";
    const card = /nvidia|apple/.test(vendor) || (vendor === "amd" && cores >= 12);
    if (card) return { tier: "high", webgpu: true };
  } catch {
    // No WebGPU: WebGL 2 is fine.
  }
  return { tier: "medium", webgpu: false };
}
