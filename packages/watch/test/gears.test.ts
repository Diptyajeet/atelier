import { describe, expect, it } from "vitest";
import { BEATS_PER_SECOND, distanceFor, GEAR_MODULE, meshAngle, PIVOTS, ratios, TEETH, trainAt } from "../src/gears.ts";

const TURN = Math.PI * 2;

describe("going train", () => {
  it("turns the seconds wheel 60 times for each turn of the centre wheel", () => {
    expect(ratios().fourth).toBe(60);
  });

  it("lets the escape wheel pass 18,000 beats an hour", () => {
    expect(ratios().escape * TEETH.escape * 2).toBe(18_000);
    expect(BEATS_PER_SECOND * 3600).toBe(18_000);
  });

  it("moves every wheel by its ratio over ten minutes", () => {
    const a = trainAt(0);
    const b = trainAt(600);
    const turns = (id: "barrel" | "centre" | "third" | "fourth" | "escape") => Math.abs(b[id] - a[id]) / TURN;
    expect(turns("fourth")).toBeCloseTo(10, 6);
    expect(turns("centre")).toBeCloseTo(10 / 60, 6);
    expect(turns("third")).toBeCloseTo(10 / 7.5, 6);
    expect(turns("escape")).toBeCloseTo(100, 5);
    expect(turns("barrel")).toBeCloseTo((10 / 60) * (12 / 90), 6);
  });

  it("turns neighbouring wheels in opposite directions, and the seconds hand clockwise", () => {
    const a = trainAt(0);
    const b = trainAt(20);
    const sign = (id: "barrel" | "centre" | "third" | "fourth" | "escape") => Math.sign(b[id] - a[id]);
    expect(sign("fourth")).toBe(-1);
    expect([sign("barrel"), sign("centre"), sign("third"), sign("fourth"), sign("escape")]).toEqual([1, -1, 1, -1, 1]);
  });

  it("spaces pivots so that pitch circles touch", () => {
    const gap = (a: keyof typeof PIVOTS, b: keyof typeof PIVOTS) =>
      Math.hypot(PIVOTS[a].x - PIVOTS[b].x, PIVOTS[a].y - PIVOTS[b].y);
    expect(gap("barrel", "centre")).toBeCloseTo(distanceFor(GEAR_MODULE.barrel, TEETH.barrel, TEETH.centrePinion), 9);
    expect(gap("centre", "third")).toBeCloseTo(distanceFor(GEAR_MODULE.centre, TEETH.centre, TEETH.thirdPinion), 9);
    expect(gap("third", "fourth")).toBeCloseTo(distanceFor(GEAR_MODULE.third, TEETH.third, TEETH.fourthPinion), 9);
    expect(gap("fourth", "escape")).toBeCloseTo(distanceFor(GEAR_MODULE.fourth, TEETH.fourth, TEETH.escapePinion), 9);
  });

  it("puts a tooth of one wheel into a gap of the next", () => {
    for (const driver of [0, 0.37, 2.9]) {
      const phi = 1.1;
      const driven = meshAngle(driver, 80, 10, phi);
      const a = ((phi - driver) * 80) / TURN;
      const b = ((phi + Math.PI - driven) * 10) / TURN;
      const sum = (((a + b) % 1) + 1) % 1;
      expect(sum).toBeCloseTo(0.5, 9);
    }
  });

  it("unlocks the wheel as the balance passes its middle", () => {
    for (let beat = 0; beat < 10; beat++) {
      const at = beat / BEATS_PER_SECOND;
      expect(Math.abs(trainAt(at).balance)).toBeLessThan(1e-9);
      // Halfway through a beat the wheel is locked and the balance is at its far point.
      const middle = at + 0.5 / BEATS_PER_SECOND;
      expect(trainAt(middle).escape).toBeCloseTo(trainAt(middle + 0.05).escape, 9);
      expect(Math.abs(trainAt(middle).balance)).toBeGreaterThan(4.7);
    }
  });
});
