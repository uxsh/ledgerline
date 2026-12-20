import { afterEach, describe, expect, it, vi } from "vitest";
import { createTriageResult, type AnomalyGroup } from "../src/lib/triage";

const anomalyGroup: AnomalyGroup = {
  metricKey: "revenue",
  observations: [
    {
      recordId: "metric-record-1",
      recordedAt: new Date("2026-12-19T00:00:00.000Z"),
      value: 24_000,
      anomalyScore: 4.2,
      severity: "HIGH",
    },
  ],
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createTriageResult", () => {
  it("uses the deterministic fallback when Gemini fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await createTriageResult(anomalyGroup, async () => {
      throw new Error("Gemini rate limit");
    });

    expect(result.source).toBe("fallback");
    expect(result.response).toMatchObject({
      title: "Revenue anomaly detected",
      severity: "HIGH",
      recommendedActions: [
        "Review campaign attribution, order volume, and order quality.",
      ],
    });
    expect(console.warn).toHaveBeenCalledOnce();
  });

  it("falls back when Gemini output fails Zod validation", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await createTriageResult(
      anomalyGroup,
      async () => ({ severity: "URGENT" }),
    );

    expect(result.source).toBe("fallback");
    expect(result.response.severity).toBe("HIGH");
  });

  it("accepts valid structured Gemini output", async () => {
    const result = await createTriageResult(anomalyGroup, async () => ({
      title: "Unexpected revenue increase",
      description: "The revenue change requires order and campaign review.",
      severity: "HIGH",
      recommendedActions: ["Check campaign attribution."],
      confidence: 0.9,
    }));

    expect(result.source).toBe("gemini");
    expect(result.response.confidence).toBe(0.9);
  });
});
