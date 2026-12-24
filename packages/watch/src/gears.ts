/**
 * The going train. Every wheel turns only because the escape wheel lets it, and
 * all ratios come from tooth counts.
 *
 * Simplified on purpose: teeth are rounded rather than true cycloids, the
 * mainspring keeps constant force, the winding and setting works are left out,
 * and the balance swings as a pure sine.
 */
export const TEETH = {
  barrel: 90,
  centrePinion: 12,
  centre: 80,
  thirdPinion: 10,
  third: 75,
  fourthPinion: 10,
  fourth: 70,
  escapePinion: 7,
  escape: 15,
} as const;

/** 18,000 beats an hour, the slow rate used by many classic watches. */
export const BEATS_PER_SECOND = 5;
/** Half swing of the balance, in radians. */
export const BALANCE_SWING = (270 * Math.PI) / 180;
export const PALLET_SWING = (5 * Math.PI) / 180;
/** Part of each beat during which the escape wheel is free to move. */
const RELEASE = 0.16;

export interface Pivot {
  x: number;
  y: number;
}

const MODULE = { barrel: 0.14, centre: 0.115, third: 0.1153, fourth: 0.1 };
export const distanceFor = (module: number, a: number, b: number) => (module * (a + b)) / 2;

/** Where each wheel turns, for the 38 mm watch. The fourth wheel carries the seconds hand. */
export const PIVOTS = (() => {
  const centre: Pivot = { x: 0, y: 0 };
  const fourth: Pivot = { x: 0, y: -7.5 };
  const a = distanceFor(MODULE.centre, TEETH.centre, TEETH.thirdPinion);
  const b = distanceFor(MODULE.third, TEETH.third, TEETH.fourthPinion);
  const down = (a * a - b * b + 7.5 * 7.5) / 15;
  const third: Pivot = { x: -Math.sqrt(a * a - down * down), y: -down };
  const polar = (from: Pivot, distance: number, degrees: number): Pivot => ({
    x: from.x + distance * Math.cos((degrees * Math.PI) / 180),
    y: from.y + distance * Math.sin((degrees * Math.PI) / 180),
  });
  const barrel = polar(centre, distanceFor(MODULE.barrel, TEETH.barrel, TEETH.centrePinion), 80);
  const escape = polar(fourth, distanceFor(MODULE.fourth, TEETH.fourth, TEETH.escapePinion), -14);
  const pallet = polar(escape, 2.75, 56);
  const balance = polar(escape, 6.1, 56);
  return { barrel, centre, third, fourth, escape, pallet, balance };
})();

export const GEAR_MODULE = MODULE;

/**
 * Angle of a driven wheel so that its teeth fall into the gaps of the driver.
 * `phi` is the direction from the driver's centre to the driven centre.
 */
export function meshAngle(driver: number, driverTeeth: number, drivenTeeth: number, phi: number): number {
  const place = ((phi - driver) * driverTeeth) / (Math.PI * 2);
  return phi + Math.PI - ((Math.PI * 2) / drivenTeeth) * (0.5 - place);
}

const direction = (from: Pivot, to: Pivot) => Math.atan2(to.y - from.y, to.x - from.x);
const ease = (t: number) => t * t * (3 - 2 * t);

/** Beats completed at a time in seconds, moving only while the escapement is unlocked. */
export function beatsAt(seconds: number): number {
  const raw = seconds * BEATS_PER_SECOND;
  const whole = Math.floor(raw);
  return whole + ease(Math.min(1, (raw - whole) / RELEASE));
}

export interface TrainAngles {
  barrel: number;
  centre: number;
  third: number;
  fourth: number;
  escape: number;
  pallet: number;
  balance: number;
}

/** Every angle in the movement, in radians, seen from the dial side. */
export function trainAt(seconds: number): TrainAngles {
  const beats = beatsAt(seconds);
  // One tooth passes in two beats, so the fourth wheel turns once a minute.
  const fourth = -(beats / (BEATS_PER_SECOND * 60)) * Math.PI * 2;
  const P = PIVOTS;
  const escape = meshAngle(fourth, TEETH.fourth, TEETH.escapePinion, direction(P.fourth, P.escape));
  const third = meshAngle(fourth, TEETH.fourthPinion, TEETH.third, direction(P.fourth, P.third));
  const centre = meshAngle(third, TEETH.thirdPinion, TEETH.centre, direction(P.third, P.centre));
  const barrel = meshAngle(centre, TEETH.centrePinion, TEETH.barrel, direction(P.centre, P.barrel));
  // The balance passes its middle as each beat begins, which is what unlocks the wheel.
  const balance = BALANCE_SWING * Math.sin(Math.PI * seconds * BEATS_PER_SECOND);
  const whole = Math.floor(seconds * BEATS_PER_SECOND);
  const side = Math.abs(whole) % 2 === 0 ? 1 : -1;
  const pallet = PALLET_SWING * side * (2 * (beats - whole) - 1);
  return { barrel, centre, third, fourth, escape, pallet, balance };
}

/** Turns of each wheel for one turn of the centre wheel, from tooth counts only. */
export function ratios() {
  const T = TEETH;
  const third = T.centre / T.thirdPinion;
  const fourth = third * (T.third / T.fourthPinion);
  const escape = fourth * (T.fourth / T.escapePinion);
  return { barrel: T.centrePinion / T.barrel, centre: 1, third, fourth, escape };
}

/** Direction the pallet fork points at rest: from its own pivot to the balance. */
export const PALLET_LINE = { pivot: direction(PIVOTS.pallet, PIVOTS.balance) };
