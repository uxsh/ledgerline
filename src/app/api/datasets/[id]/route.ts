import { NextResponse } from "next/server";
import { apiErrorResponse, ApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { resourceIdSchema } from "@/lib/validators";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const session = await requireRole(request, "ADMIN");
    const { id } = await context.params;
    const parsedId = resourceIdSchema.safeParse(id);

    if (!parsedId.success) {
      throw new ApiError("Dataset identifier is invalid.", 400);
    }

    const deletedDataset = await prisma.$transaction(async (transaction) => {
      const dataset = await transaction.dataset.findUnique({
        where: { id: parsedId.data },
        select: { id: true, name: true, originalFileName: true },
      });

      if (!dataset) {
        throw new ApiError("Dataset was not found.", 404);
      }

      await transaction.auditLog.create({
        data: {
          actorId: session.userId,
          action: "DATASET_DELETED",
          entityType: "DATASET",
          entityId: dataset.id,
          details: {
            name: dataset.name,
            originalFileName: dataset.originalFileName,
          },
        },
      });

      await transaction.dataset.delete({ where: { id: dataset.id } });
      return dataset;
    });

    return NextResponse.json({
      success: true,
      deletedDatasetId: deletedDataset.id,
    });
  } catch (error) {
    return apiErrorResponse(error, "Dataset delete route");
  }
}
