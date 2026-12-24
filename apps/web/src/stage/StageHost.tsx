"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { MoodId } from "@atelier/watch";
import { DIAL_COLOURS } from "@atelier/watch/colours";
import { DEFAULT_DESIGN, type Design } from "@atelier/domain";
import { detect, savedTier, saveTier, type Tier } from "./tiers";
import { Picture, Still, type SceneId } from "./Still";

const StageCanvas = dynamic(() => import("./StageCanvas"), { ssr: false });

interface StageState {
  tier: Tier | null;
  /** True once the 3D watch has been drawn. */
  live: boolean;
  chooseTier: (tier: Tier | null) => void;
  mood: MoodId;
  setMood: (mood: MoodId) => void;
  design: Design;
  /** Shows a design on the stage, in 3D or as a drawing. */
  show: (design: Design, immediate?: boolean) => void;
  reduced: boolean;
  notice: string;
  /** The still picture that stands for what the page shows now. */
  setScene: (scene: SceneId) => void;
}
const StageContext = createContext<StageState | null>(null);

export function useStage(): StageState {
  const value = useContext(StageContext);
  if (!value) throw new Error("useStage needs a StageHost above it");
  return value;
}

let open3D: () => void = () => {};
const allowed = new Promise<void>((resolve) => (open3D = resolve));
/**
 * The director is loaded with the canvas. Pages may ask for it at any time, but
 * nothing is downloaded until the page is quiet, and never in the Still tier.
 */
export const withDirector = () => allowed.then(() => import("./director")).then((m) => m.director);

export function StageHost({ children }: { children: ReactNode }) {
  const [tier, setTier] = useState<Tier | null>(null);
  const [webgpu, setWebgpu] = useState(false);
  const [live, setLive] = useState(false);
  const [mood, setMoodState] = useState<MoodId>("bench");
  const [design, setDesign] = useState<Design>(DEFAULT_DESIGN);
  const [reduced, setReduced] = useState(false);
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [scene, setScene] = useState<SceneId>(usePathname() === "/" ? "hero" : "studio");

  useEffect(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => {
      setReduced(query.matches);
      void withDirector().then((d) => (d.reduced = query.matches));
    };
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    let cancelled = false;
    // Text and the still picture come first; 3D starts once the page is quiet.
    const begin = () =>
      void detect().then((found) => {
        if (cancelled) return;
        setWebgpu(found.webgpu);
        const next = found.tier === "still" ? "still" : (savedTier() ?? found.tier);
        if (next !== "still") open3D();
        setTier(next);
      });
    const idle = window.requestIdleCallback?.(begin, { timeout: 1200 }) ?? window.setTimeout(begin, 200);
    return () => {
      cancelled = true;
      (window.cancelIdleCallback ?? window.clearTimeout)(idle);
    };
  }, []);

  const chooseTier = useCallback((next: Tier | null) => {
    saveTier(next);
    setLive(false);
    setNotice("");
    if (next !== "still") open3D();
    if (next) setTier(next);
    else void detect().then((found) => setTier(found.tier));
  }, []);

  const setMood = useCallback((next: MoodId) => {
    setMoodState(next);
    void withDirector().then((d) => d.setMood(next));
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = mood === "daylight" ? "light" : "dark";
    return () => {
      document.documentElement.dataset.theme = "dark";
    };
  }, [mood]);

  const show = useCallback((next: Design, immediate = false) => {
    setDesign(next);
    document.documentElement.style.setProperty("--accent", DIAL_COLOURS[next.dialColour]!.accent);
    void withDirector().then((d) => d.setDesign(next, immediate));
  }, []);

  const trouble = useCallback(
    (reason: "lost" | "slow") => {
      setLive(false);
      if (reason === "lost" && attempt < 2) {
        setAttempt((n) => n + 1);
        setNotice("The graphics driver restarted, so the watch was drawn again.");
        return;
      }
      setTier((now) => (now === "high" ? "medium" : now === "medium" ? "low" : "still"));
      setNotice("Graphics quality was lowered to keep things smooth. You can change it under View.");
    },
    [attempt],
  );
  const ready = useCallback(() => setLive(true), []);

  const value = useMemo(
    () => ({ tier, live, chooseTier, mood, setMood, design, show, reduced, notice, setScene }),
    [tier, live, chooseTier, mood, setMood, design, show, reduced, notice],
  );
  return (
    <StageContext value={value}>
      <div
        id="stage"
        className="fixed inset-0 h-lvh overflow-hidden bg-ground"
        data-live={live}
        data-tier={tier ?? "pending"}
      >
        {tier === "still" ? <Still scene={scene} design={design} /> : null}
        {tier && tier !== "still" ? (
          <StageCanvas key={`${tier}-${attempt}`} quality={tier} webgpu={webgpu} onReady={ready} onTrouble={trouble} />
        ) : null}
        {tier === "still" ? null : (
          <div
            className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${live ? "opacity-0" : "opacity-100"}`}
            aria-hidden
          >
            {scene === "shared" ? null : <Picture scene={scene === "hero" && !reduced ? "first-light" : scene} eager />}
          </div>
        )}
      </div>
      {children}
    </StageContext>
  );
}
