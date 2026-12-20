import Papa from "papaparse";
import { NextResponse } from "next/server";
import { apiErrorResponse, ApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/auth";
import { detectAnomalies } from "@/lib/anomaly";
import { prisma } from "@/lib/db";
import {
  datasetUploadSchema,
  type MetricKey,
  type Severity,
} from "@/lib/validators";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_CSV_ROWS = 10_000;

function severityFromZScore(zScore: number): Severity {
  if (Math.abs(zScore) >= 5) {
    return "CRITICAL";
  }

  if (Math.abs(zScore) >= 4) {
    return "HIGH";
  }

  return "MEDIUM";
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const session = await requireRole(request, "ADMIN");
    let formData: FormData;

    try {
      formData = await request.formData();
    } catch {
      throw new ApiError("Request must contain valid form data.", 400);
    }

    const name = formData.get("name");
    const file = formData.get("file");

    if (typeof name !== "string" || !(file instanceof File)) {
      throw new ApiError("A dataset name and CSV file are required.", 400);
    }

    if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
      throw new ApiError(
        "CSV file must be non-empty and no larger than 5 MB.",
        400,
      );
    }

    const csvContent = await file.text();
    const parsedCsv = Papa.parse<Record<string, string>>(csvContent, {
      header: true,
      skipEmptyLines: "greedy",
      dynamicTyping: false,
    });

    if (
      parsedCsv.errors.length > 0 ||
      parsedCsv.data.length === 0 ||
      parsedCsv.data.length > MAX_CSV_ROWS
    ) {
      throw new ApiError("CSV contains malformed or unsupported rows.", 400);
    }

    const payload = datasetUploadSchema.safeParse({
      name,
      originalFileName: file.name,
      rows: parsedCsv.data,
    });

    if (!payload.success) {
      throw new ApiError("CSV data or dataset metadata is invalid.", 400);
    }

    const metricRows = payload.data.rows.flat();
    const rowsByMetric = new Map<
      MetricKey,
      (typeof metricRows)[number][]
    >();

    for (const row of metricRows) {
      const metricGroup = rowsByMetric.get(row.metricKey) ?? [];
      metricGroup.push(row);
      rowsByMetric.set(row.metricKey, metricGroup);
    }

    const records: Array<{
      metricKey: MetricKey;
      value: number;
      recordedAt: Date;
      isAnomaly: boolean;
      anomalyScore: number | null;
      severity: Severity | null;
    }> = [];

    for (const [metricKey, groupedRows] of rowsByMetric) {
      const detections = detectAnomalies(
        groupedRows.map((row) => row.value),
      );

      for (const detection of detections) {
        const row = groupedRows[detection.index];

        if (!row) {
          throw new ApiError("CSV normalization produced inconsistent rows.", 409);
        }

        records.push({
          metricKey,
          value: row.value,
          recordedAt: row.recordedAt,
          isAnomaly: detection.isAnomaly,
          anomalyScore: detection.zScore,
          severity: detection.isAnomaly && detection.zScore !== null
            ? severityFromZScore(detection.zScore)
            : null,
        });
      }
    }

    const anomalyCount = records.filter((record) => record.isAnomaly).length;
    const dataset = await prisma.$transaction(async (transaction) => {
      const createdDataset = await transaction.dataset.create({
        data: {
          name: payload.data.name,
          originalFileName: payload.data.originalFileName,
          uploadedById: session.userId,
        },
      });

      await transaction.metricRecord.createMany({
        data: records.map((record) => ({
          ...record,
          datasetId: createdDataset.id,
        })),
      });

      await transaction.auditLog.create({
        data: {
          actorId: session.userId,
          action: "DATASET_UPLOADED",
          entityType: "DATASET",
          entityId: createdDataset.id,
          details: {
            metricRecordCount: records.length,
            anomalyCount,
            originalFileName: payload.data.originalFileName,
          },
        },
      });

      return createdDataset;
    });

    return NextResponse.json(
      { dataset, metricRecordCount: records.length, anomalyCount },
      { status: 201 },
    );
  } catch (error) {
    return apiErrorResponse(error, "Dataset upload route");
  }
}
