import { NextResponse } from "next/server";
import { apiErrorResponse, ApiError, readJsonBody } from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  resourceIdSchema,
  ticketCommentSchema,
} from "@/lib/validators";

export async function POST(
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
    const parsedComment = ticketCommentSchema.safeParse(body);

    if (!parsedComment.success) {
      throw new ApiError("Comment is invalid.", 400);
    }

    const comment = await prisma.$transaction(async (transaction) => {
      const ticket = await transaction.ticket.findUnique({
        where: { id: parsedId.data },
        select: { id: true },
      });

      if (!ticket) {
        throw new ApiError("Ticket was not found.", 404);
      }

      const createdComment = await transaction.comment.create({
        data: {
          ticketId: ticket.id,
          authorId: session.userId,
          body: parsedComment.data.body,
        },
        select: {
          id: true,
          body: true,
          createdAt: true,
          author: {
            select: { id: true, name: true, email: true, role: true },
          },
        },
      });

      await transaction.auditLog.create({
        data: {
          actorId: session.userId,
          action: "TICKET_COMMENT_ADDED",
          entityType: "TICKET",
          entityId: ticket.id,
          details: { commentId: createdComment.id },
        },
      });

      return createdComment;
    });

    return NextResponse.json({ comment }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error, "Ticket comment route");
  }
}
