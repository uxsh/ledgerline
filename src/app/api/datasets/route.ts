import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    await requireAuth(request);

    const [datasets, anomalyCounts] = await Promise.all([
      prisma.dataset.findMany({
        orderBy: [{ uploadedAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          name: true,
          originalFileName: true,
          uploadedAt: true,
          uploadedBy: { select: { name: true } },
          _count: { select: { metricRecords: true, tickets: true } },
        },
      }),
      prisma.metricRecord.groupBy({
        by: ["datasetId"],
        where: { isAnomaly: true },
        _count: { _all: true },
      }),
    ]);
    const anomaliesByDataset = new Map(
      anomalyCounts.map((entry) => [entry.datasetId, entry._count._all]),
    );

    return NextResponse.json({
      data: datasets.map((dataset) => ({
        ...dataset,
        anomalyCount: anomaliesByDataset.get(dataset.id) ?? 0,
      })),
    });
  } catch (error) {
    return apiErrorResponse(error, "Dataset list route");
  }
}
