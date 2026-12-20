import type { Prisma } from "@/generated/prisma/client";
import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ticketFilterSchema } from "@/lib/validators";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    await requireAuth(request);

    const searchParams = new URL(request.url).searchParams;
    const filters = ticketFilterSchema.safeParse(
      Object.fromEntries(searchParams.entries()),
    );

    if (!filters.success) {
      return NextResponse.json(
        { error: "Ticket filters are invalid." },
        { status: 400 },
      );
    }

    const where: Prisma.TicketWhereInput = {};

    if (filters.data.status) {
      where.status = filters.data.status;
    }

    if (filters.data.severity) {
      where.severity = filters.data.severity;
    }

    if (filters.data.assignedToId) {
      where.assignedToId = filters.data.assignedToId;
    }

    if (filters.data.datasetId) {
      where.datasetId = filters.data.datasetId;
    }

    if (filters.data.search) {
      where.OR = [
        { title: { contains: filters.data.search, mode: "insensitive" } },
        { description: { contains: filters.data.search, mode: "insensitive" } },
      ];
    }

    const skip = (filters.data.page - 1) * filters.data.pageSize;
    const [tickets, total] = await Promise.all([
      prisma.ticket.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip,
        take: filters.data.pageSize,
        select: {
          id: true,
          title: true,
          description: true,
          severity: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          dataset: { select: { id: true, name: true } },
          metricRecord: {
            select: {
              id: true,
              metricKey: true,
              value: true,
              recordedAt: true,
              anomalyScore: true,
            },
          },
          assignedTo: {
            select: { id: true, name: true, email: true, role: true },
          },
          _count: { select: { comments: true } },
        },
      }),
      prisma.ticket.count({ where }),
    ]);

    return NextResponse.json({
      data: tickets,
      pagination: {
        page: filters.data.page,
        pageSize: filters.data.pageSize,
        total,
        pageCount: Math.ceil(total / filters.data.pageSize),
      },
    });
  } catch (error) {
    return apiErrorResponse(error, "Ticket list route");
  }
}
