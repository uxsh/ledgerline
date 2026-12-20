import type { Prisma } from "@/generated/prisma/client";
import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { auditLogFilterSchema } from "@/lib/validators";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const session = await requireAuth(request);
    const searchParams = new URL(request.url).searchParams;
    const filters = auditLogFilterSchema.safeParse(
      Object.fromEntries(searchParams.entries()),
    );

    if (!filters.success) {
      return NextResponse.json(
        { error: "Audit log filters are invalid." },
        { status: 400 },
      );
    }

    const where: Prisma.AuditLogWhereInput = {};

    if (session.role !== "ADMIN") {
      where.actorId = session.userId;
    }

    if (filters.data.entityType) {
      where.entityType = filters.data.entityType;
    }

    const skip = (filters.data.page - 1) * filters.data.pageSize;
    const [auditLogs, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip,
        take: filters.data.pageSize,
        select: {
          id: true,
          action: true,
          entityType: true,
          entityId: true,
          details: true,
          createdAt: true,
          actor: {
            select: { id: true, name: true, email: true, role: true },
          },
        },
      }),
      prisma.auditLog.count({ where }),
    ]);

    return NextResponse.json({
      data: auditLogs,
      pagination: {
        page: filters.data.page,
        pageSize: filters.data.pageSize,
        total,
        pageCount: Math.ceil(total / filters.data.pageSize),
      },
    });
  } catch (error) {
    return apiErrorResponse(error, "Audit log route");
  }
}
