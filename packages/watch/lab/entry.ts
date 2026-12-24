/** A bare page used to photograph the watch while working on its look. */
import { DEFAULT_DESIGN, type Design } from "@atelier/domain";
import { AgXToneMapping, PerspectiveCamera, Scene } from "three";
import { WebGPURenderer } from "three/webgpu";
import { Backdrop, Watch, type MoodId, type PartId, type Quality, type ThemeId } from "../src/index.ts";

export interface Shot {
  width: number;
  height: number;
  dpr?: number;
  gl?: boolean;
  quality?: Quality;
  design?: Partial<Design>;
  eye: [number, number, number];
  target: [number, number, number];
  up?: [number, number, number];
  fov?: number;
  mood?: MoodId;
  drift?: number;
  theme?: ThemeId;
  exposure?: number;
  focus?: [number, number];
  antialias?: boolean;
  hide?: PartId[];
  open?: number;
  movement?: number;
  time?: [number, number, number];
  frames?: number;
}

declare global {
  interface Window {
    shoot: (shot: Shot) => Promise<Record<string, unknown>>;
  }
}

let last: { renderer: WebGPURenderer; watch: Watch } | null = null;

window.shoot = async (shot) => {
  last?.watch.dispose();
  last?.renderer.dispose();
  document.body.replaceChildren();
  const t0 = performance.now();
  const renderer = new WebGPURenderer({ antialias: shot.antialias ?? true, forceWebGL: shot.gl ?? false });
  await renderer.init();
  renderer.setPixelRatio(shot.dpr ?? 1);
  renderer.setSize(shot.width, shot.height);
  renderer.toneMapping = AgXToneMapping;
  renderer.toneMappingExposure = shot.exposure ?? 1.25;
  document.body.append(renderer.domElement);
  const t1 = performance.now();
  const scene = new Scene();
  const backdrop = new Backdrop();
  backdrop.setTheme(shot.theme ?? "dark", true);
  (scene as unknown as { backgroundNode: unknown }).backgroundNode = backdrop.node;
  const watch = new Watch({ ...DEFAULT_DESIGN, ...shot.design }, { quality: shot.quality ?? "medium" });
  watch.setOpen(shot.open ?? 0);
  watch.setMovement(shot.movement ?? 0.31);
  if (shot.time) watch.setTime(...shot.time);
  if (shot.mood) watch.studio.setMood(shot.mood, true);
  watch.studio.follow(shot.eye[2] - shot.target[2], Math.hypot(...shot.eye.map((v, i) => v - shot.target[i]!)));
  watch.studio.update(1, shot.drift ?? 0);
  for (const id of shot.hide ?? []) watch.parts[id].visible = false;
  scene.add(watch.root);
  if (shot.focus) watch.studio.focus.value.set(...shot.focus);
  const camera = new PerspectiveCamera(shot.fov ?? 20, shot.width / shot.height, 5, 900);
  camera.position.set(...shot.eye);
  if (shot.up) camera.up.set(...shot.up);
  camera.lookAt(...shot.target);
  const t2 = performance.now();
  await renderer.compileAsync(scene, camera);
  const t3 = performance.now();
  renderer.render(scene, camera);
  await gpuDone(renderer);
  const t4 = performance.now();
  last = { renderer, watch };
  const info: Record<string, unknown> = {
    backend: (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? "webgpu" : "webgl2",
    startMs: { init: round(t1 - t0), build: round(t2 - t1), compile: round(t3 - t2), first: round(t4 - t3) },
    calls: renderer.info.render.drawCalls,
    triangles: renderer.info.render.triangles,
  };
  if (shot.frames) {
    // Waiting for the GPU after each small batch measures the real cost of a frame.
    const batch = 4;
    const times: number[] = [];
    for (let i = -2; i < shot.frames / batch; i++) {
      const before = performance.now();
      for (let k = 0; k < batch; k++) {
        watch.studio.update(0.016, (i * batch + k) * 0.01);
        watch.setTime(10, 8, k);
        watch.setMovement(k * 0.016);
        renderer.render(scene, camera);
      }
      await gpuDone(renderer);
      if (i >= 0) times.push((performance.now() - before) / batch);
    }
    times.sort((a, b) => a - b);
    info.medianMs = round(times[Math.floor(times.length / 2)]!);
    info.p95Ms = round(times[Math.floor(times.length * 0.95)]!);
  } else {
    await new Promise(requestAnimationFrame);
  }
  return info;
};

const round = (ms: number) => Math.round(ms * 10) / 10;

async function gpuDone(renderer: WebGPURenderer) {
  const backend = renderer.backend as unknown as { device?: GPUDevice; gl?: WebGL2RenderingContext };
  if (backend.device) await backend.device.queue.onSubmittedWorkDone();
  else if (backend.gl) {
    const gl = backend.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }
}
