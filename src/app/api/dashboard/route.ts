import { NextResponse } from "next/server";
import { apiErrorResponse, ApiError } from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { metricKeySchema } from "@/lib/validators";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    await requireAuth(request);
    const since = new Date();
    since.setUTCHours(0, 0, 0, 0);
    since.setUTCDate(since.getUTCDate() - 29);

    const [
      openTickets,
      criticalAnomalies,
      datasetsIngested,
      resolvedTickets,
      metricRecords,
    ] = await Promise.all([
      prisma.ticket.count({
        where: { status: { in: ["OPEN", "IN_PROGRESS"] } },
      }),
      prisma.metricRecord.count({
        where: { isAnomaly: true, severity: "CRITICAL" },
      }),
      prisma.dataset.count(),
      prisma.ticket.count({ where: { status: "RESOLVED" } }),
      prisma.metricRecord.findMany({
        where: { recordedAt: { gte: since } },
        orderBy: [{ recordedAt: "asc" }, { metricKey: "asc" }],
        select: {
          metricKey: true,
          value: true,
          recordedAt: true,
          isAnomaly: true,
          severity: true,
        },
      }),
    ]);
    const trend = metricRecords.map((record) => {
      const metricKey = metricKeySchema.safeParse(record.metricKey);

      if (!metricKey.success) {
        throw new ApiError("A metric record has an unsupported metric key.", 409);
      }

      return { ...record, metricKey: metricKey.data };
    });

    return NextResponse.json({
      summary: {
        openTickets,
        criticalAnomalies,
        datasetsIngested,
        resolvedTickets,
      },
      trend,
    });
  } catch (error) {
    return apiErrorResponse(error, "Dashboard summary route");
  }
}
