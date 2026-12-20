import { NextResponse } from "next/server";
import { apiErrorResponse, ApiError, readJsonBody } from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { assertTicketUpdateAllowed } from "@/lib/ticket-permissions";
import {
  resourceIdSchema,
  ticketUpdateSchema,
} from "@/lib/validators";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const session = await requireAuth(request);
    const { id } = await context.params;
    const parsedId = resourceIdSchema.safeParse(id);

    if (!parsedId.success) {
      throw new ApiError("Ticket identifier is invalid.", 400);
    }

    const ticket = await prisma.ticket.findUnique({
      where: { id: parsedId.data },
      select: {
        id: true,
        title: true,
        description: true,
        severity: true,
        status: true,
        assignedToId: true,
        createdAt: true,
        updatedAt: true,
        dataset: { select: { id: true, name: true, originalFileName: true } },
        metricRecord: {
          select: {
            id: true,
            metricKey: true,
            value: true,
            recordedAt: true,
            anomalyScore: true,
          },
        },
        assignedTo: { select: { id: true, name: true, email: true, role: true } },
        comments: {
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: {
            id: true,
            body: true,
            createdAt: true,
            author: { select: { id: true, name: true, email: true, role: true } },
          },
        },
      },
    });

    if (!ticket) {
      throw new ApiError("Ticket was not found.", 404);
    }

    const availableAssignees =
      session.role === "ADMIN"
        ? await prisma.user.findMany({
            where: { role: "MEMBER" },
            orderBy: [{ name: "asc" }, { id: "asc" }],
            select: { id: true, name: true },
          })
        : [];

    return NextResponse.json({ ticket, availableAssignees });
  } catch (error) {
    return apiErrorResponse(error, "Ticket detail route");
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const session = await requireAuth(request);
    const { id } = await context.params;
    const parsedId = resourceIdSchema.safeParse(id);

    if (!parsedId.success) {
      throw new ApiError("Ticket identifier is invalid.", 400);
    }

    const body = await readJsonBody(request);
    const parsedUpdate = ticketUpdateSchema.safeParse(body);

    if (!parsedUpdate.success) {
      throw new ApiError("Ticket update is invalid.", 400);
    }

    const updatedTicket = await prisma.$transaction(async (transaction) => {
      const currentTicket = await transaction.ticket.findUnique({
        where: { id: parsedId.data },
        select: {
          id: true,
          status: true,
          assignedToId: true,
        },
      });

      if (!currentTicket) {
        throw new ApiError("Ticket was not found.", 404);
      }

      assertTicketUpdateAllowed(
        session,
        currentTicket.assignedToId,
        parsedUpdate.data,
      );

      if (
        parsedUpdate.data.assignedToId &&
        parsedUpdate.data.assignedToId !== currentTicket.assignedToId
      ) {
        const assignee = await transaction.user.findUnique({
          where: { id: parsedUpdate.data.assignedToId },
          select: { role: true },
        });

        if (!assignee) {
          throw new ApiError("Assignee was not found.", 404);
        }

        if (assignee.role !== "MEMBER") {
          throw new ApiError("Tickets can only be assigned to members.", 400);
        }
      }

      const updated = await transaction.ticket.update({
        where: { id: currentTicket.id },
        data: {
          ...(parsedUpdate.data.status !== undefined
            ? { status: parsedUpdate.data.status }
            : {}),
          ...(parsedUpdate.data.assignedToId !== undefined
            ? { assignedToId: parsedUpdate.data.assignedToId }
            : {}),
        },
        select: {
          id: true,
          title: true,
          description: true,
          severity: true,
          status: true,
          assignedToId: true,
          createdAt: true,
          updatedAt: true,
          assignedTo: {
            select: { id: true, name: true, email: true, role: true },
          },
        },
      });

      await transaction.auditLog.create({
        data: {
          actorId: session.userId,
          action: "TICKET_UPDATED",
          entityType: "TICKET",
          entityId: updated.id,
          details: {
            previousStatus: currentTicket.status,
            status: updated.status,
            previousAssignedToId: currentTicket.assignedToId,
            assignedToId: updated.assignedToId,
          },
        },
      });

      return updated;
    });

    return NextResponse.json({ ticket: updatedTicket });
  } catch (error) {
    return apiErrorResponse(error, "Ticket update route");
  }
}
