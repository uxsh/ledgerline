import { describe, expect, it } from "vitest";
import { detectAnomalies } from "../src/lib/anomaly";

const shortSeriesCases: Array<{ values: number[] }> = [
  { values: [] },
  { values: [42] },
  { values: [42, 43] },
];

const constantSeriesCases: Array<{ values: number[] }> = [
  { values: [7, 7, 7] },
  { values: [0, 0, 0, 0] },
];

describe("detectAnomalies", () => {
  it("does not flag values in a normal distribution", () => {
    const results = detectAnomalies([10, 11, 12, 11, 10, 9, 10, 12, 11, 10]);

    expect(results).toHaveLength(10);
    expect(results.every((result) => !result.isAnomaly)).toBe(true);
    expect(results.every((result) => result.zScore !== null)).toBe(true);
  });

  it("flags an upward spike with a positive z-score", () => {
    const values = [...Array.from({ length: 20 }, () => 100), 2_000];
    const results = detectAnomalies(values);
    const spike = results[results.length - 1];

    expect(spike.isAnomaly).toBe(true);
    expect(spike.zScore).toBeGreaterThan(3);
    expect(results.slice(0, -1).every((result) => !result.isAnomaly)).toBe(true);
  });

  it("flags a downward drop with a negative z-score", () => {
    const values = [...Array.from({ length: 20 }, () => 100), 0];
    const results = detectAnomalies(values);
    const drop = results[results.length - 1];

    expect(drop.isAnomaly).toBe(true);
    expect(drop.zScore).toBeLessThan(-3);
    expect(results.slice(0, -1).every((result) => !result.isAnomaly)).toBe(true);
  });

  it.each(shortSeriesCases)(
    "returns no anomaly scores for a series shorter than three values",
    ({ values }) => {
      const results = detectAnomalies(values);

      expect(results).toHaveLength(values.length);
      expect(
        results.every(
          (result) => !result.isAnomaly && result.zScore === null,
        ),
      ).toBe(true);
    },
  );

  it.each(constantSeriesCases)(
    "returns no anomaly scores for a zero-variance series",
    ({ values }) => {
      const results = detectAnomalies(values);

      expect(results.every((result) => !result.isAnomaly)).toBe(true);
      expect(results.every((result) => result.zScore === null)).toBe(true);
    },
  );

  it("rejects a non-positive threshold", () => {
    expect(() => detectAnomalies([1, 2, 3], 0)).toThrow(RangeError);
  });
});
