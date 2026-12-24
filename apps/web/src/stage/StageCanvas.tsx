"use client";

import { useEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { AgXToneMapping, type PerspectiveCamera } from "three";
import { WebGPURenderer } from "three/webgpu";
import type { Quality, Watch } from "@atelier/watch";
import { director } from "./director";
import { PIXEL_RATIO } from "./tiers";

interface Props {
  quality: Quality;
  webgpu: boolean;
  onReady: () => void;
  /** Drawing failed or stayed too slow. */
  onTrouble: (reason: "lost" | "slow") => void;
}

export default function StageCanvas({ quality, webgpu, onReady, onTrouble }: Props) {
  const { min, max } = PIXEL_RATIO[quality];
  // Drawing waits until every program is built. A frame in between would build them twice.
  const [built, setBuilt] = useState(false);
  return (
    <Canvas
      frameloop={built ? "demand" : "never"}
      dpr={[min, max]}
      camera={{ fov: 17, near: 8, far: 1400, position: [62, -96, 88] }}
      gl={async (props) => {
        const renderer = new WebGPURenderer({
          canvas: props.canvas as HTMLCanvasElement,
          antialias: true,
          alpha: false,
          forceWebGL: !webgpu,
        });
        await renderer.init();
        renderer.toneMapping = AgXToneMapping;
        renderer.toneMappingExposure = 1.25;
        return renderer;
      }}
      onCreated={({ gl }) => {
        gl.toneMapping = AgXToneMapping;
        gl.toneMappingExposure = 1.25;
      }}
      style={{ position: "absolute", inset: 0 }}
      aria-hidden
    >
      <Scene quality={quality} onBuilt={setBuilt} onReady={onReady} onTrouble={onTrouble} />
    </Canvas>
  );
}

function Scene({
  quality,
  onBuilt,
  onReady,
  onTrouble,
}: Omit<Props, "webgpu"> & { onBuilt: (built: boolean) => void }) {
  const { scene, camera, gl, invalidate, setDpr } = useThree();
  const [watch, setWatch] = useState<Watch | null>(null);

  // Made and disposed by the same effect, because development mode runs effects twice.
  useEffect(() => {
    let cancelled = false;
    const font = getComputedStyle(document.documentElement).getPropertyValue("--font-serif") || "Georgia, serif";
    // The name on the dial is drawn into a texture, so its font has to be there first.
    void document.fonts.load(`40px ${font}`).then(() => {
      if (!cancelled) setWatch(director.attach({ quality, font }));
    });
    return () => {
      cancelled = true;
      director.detach();
      setWatch(null);
    };
  }, [quality]);

  useEffect(() => {
    if (!watch) return;
    let cancelled = false;
    (scene as unknown as { backgroundNode: unknown }).backgroundNode = director.backdrop.node;
    director.wake = invalidate;
    director.compile = (parts) => (gl as unknown as WebGPURenderer).compileAsync(parts, camera, scene);
    const renderer = gl as unknown as WebGPURenderer;
    // Draws one frame and counts what it took. Used by scripts/measure.ts.
    director.stats = () => {
      const { info } = renderer;
      const { autoReset } = info;
      info.autoReset = false;
      info.reset();
      renderer.render(scene, camera);
      const { drawCalls, triangles } = info.render;
      info.autoReset = autoReset;
      return { drawCalls, triangles, geometries: info.memory.geometries, textures: info.memory.textures };
    };
    director.snapshot = async () => {
      for (let i = 0; i < 40 && director.changing; i++) await new Promise((r) => setTimeout(r, 100));
      if (cancelled || director.changing) return null;
      const copy = document.createElement("canvas");
      copy.width = 1200;
      copy.height = 630;
      const lens = (camera as PerspectiveCamera).clone();
      lens.aspect = copy.width / copy.height;
      director.portrait(lens, () => {
        lens.updateMatrixWorld();
        renderer.render(scene, lens);
        // Drawn squeezed into the page's canvas and stretched back here, all before the browser shows a frame.
        copy.getContext("2d")!.drawImage(renderer.domElement, 0, 0, copy.width, copy.height);
      });
      director.update(0, camera as PerspectiveCamera);
      renderer.render(scene, camera);
      return new Promise((done) => copy.toBlob(done, "image/jpeg", 0.92));
    };
    director.update(0, camera as PerspectiveCamera);
    // Programs are built before the first picture, off the main thread where possible.
    void renderer.compileAsync(scene, camera).then(() => {
      if (cancelled) return;
      onBuilt(true);
      requestAnimationFrame(() => {
        invalidate();
        requestAnimationFrame(onReady);
      });
    });
    return () => {
      cancelled = true;
      director.wake = () => {};
      director.compile = async () => {};
      director.snapshot = async () => null;
      onBuilt(false);
    };
  }, [scene, camera, gl, invalidate, onBuilt, onReady, watch]);

  // Visual tests hold the clock still through this handle.
  useEffect(() => {
    (window as unknown as { atelier?: unknown }).atelier = director;
  }, []);

  // A closed watch asks for a frame five times a second, when its hand moves.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && !director.frozen) invalidate();
    }, 200);
    return () => clearInterval(timer);
  }, [invalidate]);

  useEffect(() => {
    const canvas = gl.domElement;
    const lost = (event: Event) => {
      event.preventDefault();
      onTrouble("lost");
    };
    canvas.addEventListener("webglcontextlost", lost);
    return () => canvas.removeEventListener("webglcontextlost", lost);
  }, [gl, onTrouble]);

  const pace = useRef({ last: 0, times: [] as number[], ratio: PIXEL_RATIO[quality].max, slow: 0 });
  useFrame((_, delta) => {
    const busy = director.update(delta, camera as PerspectiveCamera);
    if (busy) invalidate();
    requestAnimationFrame(() => director.afterRender());
    adapt(busy);
  });

  /** Watches frames that follow each other directly and trades sharpness for speed. */
  function adapt(busy: boolean) {
    const p = pace.current;
    const now = performance.now();
    const gap = now - p.last;
    p.last = now;
    if (!busy || gap > 250 || director.frozen) {
      p.times.length = 0;
      return;
    }
    p.times.push(gap);
    if (p.times.length < 30) return;
    const middle = p.times.sort((a, b) => a - b)[15]!;
    p.times.length = 0;
    const { min, max } = PIXEL_RATIO[quality];
    const goal = quality === "low" ? 34 : 17.6;
    if (middle > goal * 1.12) {
      if (p.ratio <= min) {
        if (++p.slow >= 4) onTrouble("slow");
        return;
      }
      p.ratio = Math.max(min, p.ratio * 0.88);
      setDpr(Math.min(p.ratio, window.devicePixelRatio));
    } else if (middle < goal * 0.8 && p.ratio < max) {
      p.ratio = Math.min(max, p.ratio * 1.06);
      setDpr(Math.min(p.ratio, window.devicePixelRatio));
    }
  }

  return watch ? <primitive object={watch.root} dispose={null} /> : null;
}
