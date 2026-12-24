import {
  Group,
  Matrix4,
  Quaternion,
  Ray,
  Raycaster,
  Vector2,
  Vector3,
  type InstancedMesh,
  type Mesh,
  type Object3D,
  type PerspectiveCamera,
} from "three";
import {
  Backdrop,
  BEATS_PER_SECOND,
  changedParts,
  PART_IDS,
  STAGE_SPANS,
  Watch,
  type Held,
  type MoodId,
  type PartId,
  type StageId,
  type ThemeId,
  type WatchOptions,
} from "@atelier/watch";
import { DEFAULT_DESIGN, type Design } from "@atelier/domain";
import { blend, cameraFor, POSES, type CameraState, type Pose, type PoseId } from "./poses";

/** One scene in the scroll story. */
export interface StoryPoint {
  pose: PoseId;
  /** How far the watch is open at the middle of this scene. */
  open: number;
}

const pauseOf = (stage: StageId) => {
  const span = STAGE_SPANS.find((s) => s.stage === stage)!;
  return (span.arrive + span.to) / 2;
};

export const STORY: readonly StoryPoint[] = [
  { pose: "hero", open: 0 },
  { pose: "crystal", open: pauseOf("crystal") },
  { pose: "hands", open: pauseOf("hands") },
  { pose: "dial", open: pauseOf("dial") },
  { pose: "movement", open: pauseOf("movement") },
  { pose: "back", open: 1 },
  { pose: "studio", open: 0 },
];

export const THEME_FOR: Record<MoodId, ThemeId> = { bench: "dark", daylight: "light", evening: "dark" };

type Mode = "story" | "pose";
/** How much of a part shows while it is still being made. */
const GHOST = 0.13;
const OUT = 0.24;
const IN = 0.5;
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/**
 * Decides what the one canvas shows. Pages talk to it directly and it never
 * touches React state, so nothing renders in React while the watch moves.
 */
export class Director {
  watch: Watch | null = null;
  readonly backdrop = new Backdrop();
  /** Asks the canvas for another frame. Set by the canvas. */
  wake: () => void = () => {};
  /** Compiles shaders for parts that are not on screen yet. Set by the canvas. */
  compile: (parts: Group) => Promise<unknown> = async () => {};
  /** Takes a picture of the closed watch for sharing. Set by the canvas. */
  snapshot: () => Promise<Blob | null> = async () => null;
  /** What the last frame cost. Set by the canvas. */
  stats: () => { drawCalls: number; triangles: number; geometries: number; textures: number } | null = () => null;
  reduced = false;
  design: Design = DEFAULT_DESIGN;
  mood: MoodId = "bench";
  /** Shows the visitor's own time when true, otherwise 10:08. */
  localTime = false;
  /** Runs the movement slowly enough to follow with the eye. 1 is real speed. */
  movementSpeed = 1;

  private mode: Mode = "pose";
  private story = 0;
  private storyTo = 0;
  private from: CameraState = cameraFor(POSES.hero);
  private to: CameraState = cameraFor(POSES.hero);
  private readonly now: CameraState = cameraFor(POSES.hero);
  private travel = 1;
  private travelTime = 1.1;
  private held: Held = {};
  private heldNow: Held = {};
  private hidden: readonly PartId[] = [];
  /** A watch in production: how far it is open, and which parts are not made yet. */
  private build: { open: number; missing: readonly PartId[] } = { open: 0, missing: [] };
  private readonly presence = new Map<PartId, number>();
  private poseId: PoseId = "hero";
  /** Turning by hand, on top of the pose. */
  private yaw = 0;
  private pitch = 0;
  private spinYaw = 0;
  private spinPitch = 0;
  private dragging = false;
  private zoom = 1;
  private zoomTo = 1;
  /** Space taken by panels, as a share of the screen. */
  private inset = { right: 0, bottom: 0 };
  private insetNow = { right: 0, bottom: 0 };
  private readonly leaving = new Map<PartId, number>();
  private readonly seating = new Map<PartId, number>();
  /** New parts being built, one each frame, while the old ones lift out. */
  private readonly toBuild = new Set<PartId>();
  private built = new Group();
  private order = 0;
  private fitting = true;
  private engraveTimer: ReturnType<typeof setTimeout> | undefined;
  private clock = 0;
  private lastBeat = -1;
  private introRunning = false;
  private readonly listeners = new Set<() => void>();
  /** Fixed values for screenshots and visual tests. */
  frozen = false;

  /** True while parts are being replaced. */
  get changing() {
    return this.leaving.size > 0 || this.seating.size > 0 || this.toBuild.size > 0 || !this.fitting;
  }

  /** Puts the whole watch in front of another camera, does the work, and puts everything back. */
  portrait(camera: PerspectiveCamera, work: () => void) {
    const watch = this.watch;
    if (!watch) return;
    const kept = { now: copy(this.now), inset: this.insetNow, yaw: this.yaw, pitch: this.pitch, zoom: this.zoom };
    const open = watch.open;
    Object.assign(this.now, cameraFor(POSES.studio), { width: 56 });
    this.insetNow = { right: 0, bottom: 0 };
    this.yaw = this.pitch = 0;
    this.zoom = 0.84;
    watch.setOpen(0, {});
    for (const [part, value] of this.presence) if (value < 1) watch.setPresence(part, 1);
    this.placeCamera(camera);
    try {
      work();
    } finally {
      Object.assign(this.now, kept.now);
      this.insetNow = kept.inset;
      this.yaw = kept.yaw;
      this.pitch = kept.pitch;
      this.zoom = kept.zoom;
      watch.setOpen(open, {});
      for (const [part, value] of this.presence) if (value < 1) watch.setPresence(part, value);
      this.wake();
    }
  }

  attach(options: WatchOptions): Watch {
    this.watch?.dispose();
    this.watch = new Watch(this.design, options);
    this.watch.studio.setMood(this.mood, true);
    this.backdrop.setTheme(THEME_FOR[this.mood], true);
    this.leaving.clear();
    this.seating.clear();
    this.lastBeat = -1;
    return this.watch;
  }

  detach() {
    this.watch?.dispose();
    this.watch = null;
  }

  /** Called after each drawn frame, used to keep pointers and labels in place. */
  onFrame(listener: () => void) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  // ---- what the pages ask for

  /** Position in the story: whole numbers are the middle of a scene. */
  setStory(position: number) {
    const next = clamp(position, 0, STORY.length - 1);
    if (this.mode === "story" && next === this.storyTo) return;
    // Coming from the studio, the story takes over where the page now stands.
    if (this.mode !== "story") this.story = next;
    this.mode = "story";
    this.storyTo = next;
    this.held = {};
    this.hidden = [];
    this.wake();
  }

  setPose(id: PoseId, immediate = false) {
    if (this.mode === "pose" && id === this.poseId) return;
    const p: Pose = POSES[id];
    this.from = copy(this.now);
    this.to = cameraFor(p);
    this.travel = immediate || this.reduced ? 1 : 0;
    this.mode = "pose";
    this.poseId = id;
    this.held = p.held ?? {};
    this.hidden = p.hidden ?? [];
    this.yaw = this.pitch = this.spinYaw = this.spinPitch = 0;
    this.zoomTo = 1;
    this.wake();
  }

  /** Shows a watch that is still being made. Without arguments it is whole again. */
  setBuild(open = 0, missing: readonly PartId[] = [], immediate = false) {
    this.build = { open, missing };
    if (immediate && this.watch) {
      this.watch.setOpen(open, {});
      for (const part of PART_IDS) {
        const value = missing.includes(part) ? GHOST : 1;
        this.presence.set(part, value);
        this.watch.setPresence(part, value);
      }
    }
    this.wake();
  }

  /** Positive `right` keeps the right side free, negative keeps the left side free. */
  setInset(right: number, bottom: number, immediate = false) {
    this.inset = { right, bottom };
    if (immediate) this.insetNow = { right, bottom };
    this.wake();
  }

  setMood(mood: MoodId, immediate = false) {
    this.mood = mood;
    this.watch?.studio.setMood(mood, immediate || this.reduced);
    this.backdrop.setTheme(THEME_FOR[mood], immediate || this.reduced);
    this.wake();
  }

  setLocalTime(on: boolean) {
    this.localTime = on;
    this.lastBeat = -1;
    this.wake();
  }

  /** Replaces the parts that differ. Can be called again before it has finished. */
  setDesign(next: Design, immediate = false) {
    const parts = changedParts(this.design, next);
    const text = next.engraving !== this.design.engraving;
    this.design = next;
    if (!this.watch || parts.size === 0) return;
    if (text && parts.size === 1) {
      // Typing cuts letters into the back that is already there.
      clearTimeout(this.engraveTimer);
      this.engraveTimer = setTimeout(() => {
        this.watch?.setEngraving(this.design.engraving);
        this.wake();
      }, 90);
      return;
    }
    if (immediate || this.reduced || this.frozen) {
      this.leaving.clear();
      this.seating.clear();
      this.toBuild.clear();
      for (const id of PART_IDS) this.watch.setLift(id, 0);
      this.watch.setDesign(next, parts);
    } else {
      for (const part of parts) {
        // A part that is on its way back in turns around where it is.
        this.leaving.set(part, this.leaving.get(part) ?? 1 - (this.seating.get(part) ?? 1));
        this.seating.delete(part);
        this.toBuild.add(part);
      }
      this.fitting = false;
      this.order++;
    }
    this.wake();
  }

  /** First light of the story. It runs by itself and never blocks scrolling. */
  startIntro() {
    if (!this.watch || this.reduced || this.frozen) return;
    // Where the still picture on the page leaves off.
    this.watch.studio.reveal = 0.3;
    this.introRunning = true;
    this.wake();
  }

  drag(dx: number, dy: number) {
    this.dragging = true;
    this.yaw += dx * 0.006;
    this.pitch = clamp(this.pitch + dy * 0.006, -1.1, 1.1);
    this.spinYaw = dx * 0.006;
    this.spinPitch = dy * 0.006;
    this.wake();
  }
  release() {
    this.dragging = false;
    this.wake();
  }
  zoomBy(factor: number) {
    this.zoomTo = clamp(this.zoomTo * factor, 0.62, 1.5);
    this.wake();
  }
  turn(yaw: number, pitch: number) {
    this.spinYaw = 0;
    this.yaw += yaw;
    this.pitch = clamp(this.pitch + pitch, -1.1, 1.1);
    this.wake();
  }
  resetView() {
    this.from = copy(this.now);
    this.travel = 0;
    this.yaw = this.pitch = this.spinYaw = this.spinPitch = 0;
    this.zoomTo = 1;
    this.wake();
  }

  // ---- once per frame

  /** Moves everything forward. Returns true while another frame is needed. */
  update(delta: number, camera: PerspectiveCamera): boolean {
    const watch = this.watch;
    if (!watch) return false;
    const dt = this.frozen ? 1 : Math.min(delta, 0.05);
    let busy = false;

    if (this.introRunning) {
      watch.studio.reveal = Math.min(1, watch.studio.reveal + dt / 3.2);
      this.introRunning = watch.studio.reveal < 1;
      busy = true;
    }

    let open = 0;
    if (this.mode === "story") {
      // Follows the page closely. The trace of easing only hides the steps of a mouse wheel.
      const gap = this.storyTo - this.story;
      if (this.frozen || this.reduced || Math.abs(gap) < 1e-4) this.story = this.storyTo;
      else {
        this.story += gap * (1 - Math.exp(-dt * 16));
        busy = true;
      }
      const i = Math.min(STORY.length - 2, Math.floor(this.story));
      const t = this.story - i;
      const a = STORY[i]!;
      const b = STORY[i + 1]!;
      open = a.open + (b.open - a.open) * t;
      // The camera rests around the middle of each scene and travels between them.
      const move = smooth(clamp((t - 0.12) / 0.76, 0, 1));
      blend(cameraFor(POSES[a.pose]), cameraFor(POSES[b.pose]), move, this.now);
      this.from = copy(this.now);
      this.poseId = "hero";
    } else {
      if (this.travel < 1) {
        this.travel = Math.min(1, this.travel + dt / this.travelTime);
        busy = true;
      }
      const t = 1 - (1 - this.travel) ** 3;
      blend(this.from, this.to, t, this.now);
      // Arriving from the middle of the story closes the watch first.
      open = this.frozen || this.reduced ? this.build.open : approach(watch.open, this.build.open, dt * 0.9);
      busy ||= open !== this.build.open;
    }

    // Stages held open by the pose, such as the strap in the back view.
    const held: Held = {};
    for (const stage of ["strap"] as const) {
      const goal = this.held[stage] ?? 0;
      const value = approach(this.heldNow[stage] ?? 0, goal, dt * (this.reduced ? 100 : 1.8));
      held[stage] = smooth(value);
      this.heldNow = { ...this.heldNow, [stage]: value };
      busy ||= value !== goal;
    }
    watch.setOpen(open, held);

    for (const part of PART_IDS) {
      const goal = this.hidden.includes(part)
        ? 0
        : this.mode === "pose" && this.build.missing.includes(part)
          ? GHOST
          : 1;
      const value = this.presence.get(part) ?? 1;
      if (value === goal) continue;
      const next = approach(value, goal, dt * (this.reduced ? 100 : 2.2));
      this.presence.set(part, next);
      watch.setPresence(part, next);
      busy = true;
    }

    busy = this.replaceParts(dt) || busy;

    // Turning by hand keeps a little momentum and then stops.
    if (!this.dragging && (Math.abs(this.spinYaw) > 1e-4 || Math.abs(this.spinPitch) > 1e-4)) {
      const slow = Math.exp(-dt * 6);
      this.yaw += this.spinYaw * slow;
      this.pitch = clamp(this.pitch + this.spinPitch * slow, -1.1, 1.1);
      this.spinYaw *= slow;
      this.spinPitch *= slow;
      busy = true;
    }
    if (Math.abs(this.zoom - this.zoomTo) > 1e-3) {
      this.zoom += (this.zoomTo - this.zoom) * (1 - Math.exp(-dt * 9));
      busy = true;
    }
    for (const side of ["right", "bottom"] as const) {
      const gap = this.inset[side] - this.insetNow[side];
      if (Math.abs(gap) > 1e-3) {
        this.insetNow[side] += this.reduced || this.frozen ? gap : gap * (1 - Math.exp(-dt * 6));
        busy = true;
      }
    }

    busy = this.tick(dt) || busy;
    this.placeCamera(camera);
    // Light drifts as the visitor moves, so metal is never seen under still light.
    const drift = this.mode === "story" ? this.story * 1.1 : this.yaw * 1.6 + this.pitch;
    busy = watch.studio.update(dt, drift) || busy;
    busy = this.backdrop.update(dt) || busy;
    watch.studio.wall.value.lerpColors(this.backdrop.centre.value, this.backdrop.edge.value, 0.3);
    return busy;
  }

  afterRender() {
    for (const listener of this.listeners) listener();
  }

  private replaceParts(dt: number): boolean {
    const watch = this.watch!;
    const ready = new Set<PartId>();
    const [build] = this.toBuild;
    if (build) {
      this.toBuild.delete(build);
      this.built.add(watch.prepare(this.design, build));
      if (this.toBuild.size === 0) {
        const parts = this.built;
        const order = this.order;
        this.built = new Group();
        void this.compile(parts).finally(() => {
          // A newer choice may have replaced this one in the meantime.
          if (order === this.order) this.fitting = true;
          this.wake();
        });
      }
    }
    for (const [part, t] of this.leaving) {
      const next = Math.min(1, t + dt / OUT);
      this.leaving.set(part, next);
      watch.setLift(part, next * next);
      if (next >= 1 && this.fitting) ready.add(part);
    }
    if (ready.size) {
      watch.setDesign(this.design, ready);
      for (const part of ready) {
        this.leaving.delete(part);
        this.seating.set(part, 0);
        watch.setLift(part, 1);
      }
    }
    for (const [part, t] of this.seating) {
      if (ready.has(part)) continue;
      const next = Math.min(1, t + dt / IN);
      watch.setLift(part, (1 - next) ** 3);
      if (next >= 1) this.seating.delete(part);
      else this.seating.set(part, next);
    }
    return this.leaving.size > 0 || this.seating.size > 0;
  }

  /** Runs the hands and the movement. A closed watch only needs frames when it beats. */
  private tick(dt: number): boolean {
    const watch = this.watch!;
    const visible = watch.open > 0.3 || this.poseId === "movementView" || this.poseId === "caseBack";
    this.clock += this.frozen ? 0 : dt * this.movementSpeed;
    if (visible) watch.setMovement(this.frozen ? 0.31 : this.clock);
    let hours = 10;
    let minutes = 8;
    let seconds = 36;
    if (!this.frozen) {
      const date = new Date();
      const exact = date.getSeconds() + date.getMilliseconds() / 1000;
      if (this.localTime) {
        hours = date.getHours();
        minutes = date.getMinutes();
      }
      seconds = Math.floor(exact * BEATS_PER_SECOND) / BEATS_PER_SECOND;
    }
    const beat = seconds + minutes * 60 + hours * 3600;
    if (beat !== this.lastBeat) {
      this.lastBeat = beat;
      watch.setTime(hours, minutes, seconds);
    }
    return visible && !this.frozen && !this.reduced;
  }

  private lens: PerspectiveCamera | null = null;
  private readonly ray = new Raycaster();

  /** What lies under a place on the screen, given from -1 to 1. Glass is looked through. */
  pick(x: number, y: number): { part: PartId; at: [number, number, number] } | null {
    if (!this.watch || !this.lens) return null;
    this.ray.setFromCamera(new Vector2(x, y), this.lens);
    const hit = this.firstHit();
    if (!hit) return null;
    const at = this.watch.parts[hit.part].worldToLocal(hit.point);
    const round = (n: number) => Math.round(n * 20) / 20;
    return { part: hit.part, at: [round(at.x), round(at.y), round(at.z)] };
  }

  /** Where a point on a part is on the screen now. `check` also finds out whether something lies in front of it. */
  locate(
    part: string,
    at: readonly [number, number, number],
    check: boolean,
  ): { x: number; y: number; hidden: boolean | null } | null {
    const group = this.watch?.parts[part as PartId];
    if (!group || !this.lens) return null;
    const point = group.localToWorld(new Vector3(...at));
    let hidden: boolean | null = null;
    if (check) {
      const away = point.distanceTo(this.lens.position);
      this.ray.set(this.lens.position, point.clone().sub(this.lens.position).normalize());
      const front = this.firstHit();
      hidden = front !== null && front.distance < away - 1;
    }
    const place = point.project(this.lens);
    return { x: place.x, y: place.y, hidden };
  }

  /** Goes through the meshes from front to back and stops at the first one hit, so hidden parts cost nothing. */
  private firstHit(): { part: PartId; point: Vector3; distance: number } | null {
    const { ray } = this.ray;
    const inside = new Ray();
    const entry = new Vector3();
    const waiting: { part: PartId; mesh: Mesh; from: number }[] = [];
    const collect = (object: Object3D, part: PartId) => {
      if (!object.visible) return;
      if ((object as Mesh).isMesh) {
        const mesh = object as Mesh | InstancedMesh;
        const holder = "isInstancedMesh" in mesh ? mesh : mesh.geometry;
        if (!holder.boundingBox) holder.computeBoundingBox();
        inside.copy(ray).applyMatrix4(this.back.copy(mesh.matrixWorld).invert());
        if (inside.intersectBox(holder.boundingBox!, entry))
          waiting.push({ part, mesh, from: entry.applyMatrix4(mesh.matrixWorld).distanceTo(ray.origin) });
      }
      for (const child of object.children) collect(child, part);
    };
    for (const [id, group] of Object.entries(this.watch!.parts)) collect(group, id as PartId);
    // Glass is looked through, and only counts when nothing lies behind it.
    const glass = (part: PartId) => (part === "crystal" ? 1 : 0);
    waiting.sort((a, b) => glass(a.part) - glass(b.part) || a.from - b.from);
    let best: { part: PartId; point: Vector3; distance: number } | null = null;
    for (const { part, mesh, from } of waiting) {
      if (best && (part === "crystal" || from > best.distance)) break;
      const hit = this.ray.intersectObject(mesh, false)[0];
      if (hit && (!best || hit.distance < best.distance)) best = { part, point: hit.point, distance: hit.distance };
    }
    return best;
  }
  private readonly back = new Matrix4();

  private readonly eye = new Vector3();
  private readonly hand = new Quaternion();
  private readonly axis = new Vector3();

  private placeCamera(camera: PerspectiveCamera) {
    const { turn, target, distance, width, depth } = this.now;
    // Dragging turns around the watch: sideways about the screen's up, then up and down.
    const q = turn.clone();
    if (this.yaw || this.pitch) {
      this.hand.setFromAxisAngle(this.axis.set(0, 1, 0), -this.yaw);
      q.multiply(this.hand);
      this.hand.setFromAxisAngle(this.axis.set(1, 0, 0), -this.pitch);
      q.multiply(this.hand);
    }
    const free = 1 - Math.abs(this.insetNow.right);
    const freeHeight = 1 - this.insetNow.bottom;
    // Step back until the subject fits the free part of the screen.
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const seen = 2 * half * distance * camera.aspect * free;
    const needed = Math.max(width / seen, freeHeight < 1 ? 0.92 / freeHeight : 1, free < 1 ? 1.12 : 1, 1);
    const away = distance * needed * this.zoom;
    camera.quaternion.copy(q);
    this.eye.set(0, 0, away).applyQuaternion(q).add(target);
    camera.position.copy(this.eye);
    const { right, bottom } = this.insetNow;
    if (Math.abs(right) > 0.001 || bottom > 0.001) {
      camera.setViewOffset(
        1000 * camera.aspect,
        1000,
        right * 500 * camera.aspect,
        bottom * 500,
        1000 * camera.aspect,
        1000,
      );
    } else if (camera.view?.enabled) camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.lens = camera;
    const studio = this.watch!.studio;
    studio.follow(this.eye.z - target.z, away);
    studio.focus.value.set(away, depth);
  }
}

const copy = (c: CameraState): CameraState => ({ ...c, turn: c.turn.clone(), target: c.target.clone() });
const approach = (value: number, goal: number, step: number) =>
  value < goal ? Math.min(goal, value + step) : Math.max(goal, value - step);

/** One director for the whole visit, so moving between pages never cuts the scene. */
export const director = new Director();
