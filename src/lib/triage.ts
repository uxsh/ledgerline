import {
  geminiTriageResponseSchema,
  type GeminiTriageResponse,
  type MetricKey,
  type Severity,
} from "./validators";

export interface AnomalyGroup {
  metricKey: MetricKey;
  observations: Array<{
    recordId: string;
    recordedAt: Date;
    value: number;
    anomalyScore: number;
    severity: Severity;
  }>;
}

export interface TriageResult {
  response: GeminiTriageResponse;
  source: "gemini" | "fallback";
}

const metricLabels: Record<MetricKey, string> = {
  revenue: "Revenue",
  refund_rate: "Refund rate",
  conversion_rate: "Conversion rate",
};

const recommendedActions: Record<MetricKey, string> = {
  revenue: "Review campaign attribution, order volume, and order quality.",
  refund_rate: "Review recent fulfillment issues and product complaints.",
  conversion_rate: "Review checkout performance, payment errors, and traffic quality.",
};

const severityRank: Record<Severity, number> = {
  LOW: 0,
  MEDIUM: 1,
  HIGH: 2,
  CRITICAL: 3,
};

function deterministicFallback(group: AnomalyGroup): GeminiTriageResponse {
  if (group.observations.length === 0) {
    throw new RangeError("Cannot create triage for an empty anomaly group.");
  }

  const highestSeverity = group.observations.reduce((current, observation) =>
    severityRank[observation.severity] > severityRank[current]
      ? observation.severity
      : current,
  group.observations[0].severity);
  const latestObservation = group.observations.reduce((latest, observation) =>
    observation.recordedAt > latest.recordedAt ? observation : latest,
  group.observations[0]);
  const highestScore = Math.max(
    ...group.observations.map((observation) =>
      Math.abs(observation.anomalyScore),
    ),
  );
  const label = metricLabels[group.metricKey];

  return {
    title: `${label} anomaly detected`,
    description:
      `${group.observations.length} anomalous ${label.toLowerCase()} ` +
      `reading(s) were detected. The latest value was ${latestObservation.value} ` +
      `on ${latestObservation.recordedAt.toISOString().slice(0, 10)}, ` +
      `${Math.abs(latestObservation.anomalyScore).toFixed(2)} standard deviations ` +
      "from the baseline.",
    severity: highestSeverity,
    recommendedActions: [recommendedActions[group.metricKey]],
    confidence: Math.min(
      0.95,
      Math.max(0.65, 0.65 + (highestScore - 3) * 0.05),
    ),
  };
}

export async function createTriageResult(
  group: AnomalyGroup,
  generate: (group: AnomalyGroup) => Promise<unknown>,
): Promise<TriageResult> {
  try {
    const result = await generate(group);
    const parsedResult = geminiTriageResponseSchema.safeParse(result);

    if (!parsedResult.success) {
      throw new Error("Gemini returned a response that failed validation.");
    }

    return { response: parsedResult.data, source: "gemini" };
  } catch (error) {
    console.warn("Gemini triage failed; using deterministic fallback.", error);
    return { response: deterministicFallback(group), source: "fallback" };
  }
}
