export interface AnomalyResult {
  index: number;
  value: number;
  zScore: number | null;
  isAnomaly: boolean;
}

export function detectAnomalies(
  values: readonly number[],
  threshold = 3,
): AnomalyResult[] {
  if (!Number.isFinite(threshold) || threshold <= 0) {
    throw new RangeError("Anomaly threshold must be a positive finite number.");
  }

  values.forEach((value, index) => {
    if (!Number.isFinite(value)) {
      throw new RangeError(`Metric value at index ${index} must be finite.`);
    }
  });

  if (values.length < 3) {
    return values.map((value, index) => ({
      index,
      value,
      zScore: null,
      isAnomaly: false,
    }));
  }

  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance =
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
    values.length;
  const standardDeviation = Math.sqrt(variance);

  if (standardDeviation === 0) {
    return values.map((value, index) => ({
      index,
      value,
      zScore: null,
      isAnomaly: false,
    }));
  }

  return values.map((value, index) => {
    const zScore = (value - mean) / standardDeviation;

    return {
      index,
      value,
      zScore,
      isAnomaly: Math.abs(zScore) >= threshold,
    };
  });
}
