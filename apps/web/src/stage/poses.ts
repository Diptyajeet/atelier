import { Matrix4, Quaternion, Vector3 } from "three";
import type { Held, PartId } from "@atelier/watch";

/** A camera position together with how the watch is arranged for it. */
export interface Pose {
  /** Camera and subject in millimetres, in watch coordinates. */
  eye: [number, number, number];
  target: [number, number, number];
  up: [number, number, number];
  /** Width of the subject that has to stay visible on a narrow screen. */
  width: number;
  /** Light falls away behind this distance past the subject. */
  depth: number;
  held?: Held;
  hidden?: readonly PartId[];
}

const pose = (
  eye: Pose["eye"],
  target: Pose["target"],
  up: Pose["up"],
  width: number,
  depth: number,
  more: Partial<Pose> = {},
): Pose => ({ eye, target, up, width, depth, ...more });

export const POSES = {
  /** The style frame. */
  hero: pose([62, -96, 88], [3.5, -1.5, -2.5], [0, 0, 1], 47, 17),
  crystal: pose([70, -196, 214], [0, 0, 47], [0, 0, 1], 58, 200),
  hands: pose([24, -104, 214], [0, -7, 46], [0, 1, 0.2], 58, 120),
  dial: pose([46, -112, 156], [1, -1, 33], [0, 0.3, 1], 46, 80),
  movement: pose([96, -118, 70], [0, 0, 13], [0, 0, 1], 46, 90),
  back: pose([205, -240, 156], [0, 0, 24], [0, 0, 1], 80, 260),
  /** Every part laid out above the case, for a watch in production. */
  laid: pose([262, -322, 214], [0, 0, 36], [0, 0, 1], 96, 380),
  studio: pose([30, -100, 128], [0, -1, -1], [0, 1, 0.1], 52, 26),
  case: pose([84, -84, 72], [7, -2, -2], [0, 0, 1], 44, 17),
  dialClose: pose([10, -52, 112], [0, -1, 0], [0, 1, 0], 38, 20),
  strap: pose([118, -122, 70], [0, -8, -16], [0, 0, 1], 72, 60),
  buckle: pose([-70, -60, -150], [0, 0, -40], [1, 0, 0], 48, 40),
  caseBack: pose([-34, -48, -150], [0, 0, -5], [0, 1, 0], 50, 40, { hidden: ["strap12", "strap6", "buckle"] }),
  movementView: pose([-26, -62, -112], [0, -2, -3.5], [0, 1, 0], 36, 60, {
    hidden: [
      "back",
      "case",
      "crown",
      "strap12",
      "strap6",
      "buckle",
      "dial",
      "ring",
      "bezel",
      "crystal",
      "hourHand",
      "minuteHand",
      "secondHand",
    ],
  }),
} satisfies Record<string, Pose>;
export type PoseId = keyof typeof POSES;

export interface CameraState {
  turn: Quaternion;
  target: Vector3;
  distance: number;
  width: number;
  depth: number;
}

const matrix = new Matrix4();
export function cameraFor(p: Pose): CameraState {
  const eye = new Vector3(...p.eye);
  const target = new Vector3(...p.target);
  matrix.lookAt(eye, target, new Vector3(...p.up).normalize());
  return {
    turn: new Quaternion().setFromRotationMatrix(matrix),
    target,
    distance: eye.distanceTo(target),
    width: p.width,
    depth: p.depth,
  };
}

export function blend(a: CameraState, b: CameraState, t: number, out: CameraState): CameraState {
  out.turn.slerpQuaternions(a.turn, b.turn, t);
  out.target.lerpVectors(a.target, b.target, t);
  out.distance = a.distance + (b.distance - a.distance) * t;
  out.width = a.width + (b.width - a.width) * t;
  out.depth = a.depth + (b.depth - a.depth) * t;
  return out;
}
