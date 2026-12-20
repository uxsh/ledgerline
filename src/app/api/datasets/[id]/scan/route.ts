import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse, ApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  createTriageResult,
  type AnomalyGroup,
  type TriageResult,
} from "@/lib/triage";
import {
  geminiTriageResponseSchema,
  metricKeySchema,
  resourceIdSchema,
  type Severity,
  type TicketStatus,
} from "@/lib/validators";

const GEMINI_MODEL = "gemini-3.8-flash";

type TriagePlan = {
  result: TriageResult;
  metricRecordId: string;
};

type ScannedTicket = {
  id: string;
  title: string;
  description: string;
  severity: Severity;
  status: TicketStatus;
  metricRecordId: string | null;
  createdAt: Date;
};

async function requestGeminiTriage(
  ai: GoogleGenAI,
  group: AnomalyGroup,
): Promise<unknown> {
  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: [
      "Create one concise operational triage ticket for these metric anomalies.",
      "Use only the supplied observations. Return only JSON matching the schema.",
      JSON.stringify({
        metricKey: group.metricKey,
        observations: group.observations.map((observation) => ({
          recordedAt: observation.recordedAt.toISOString(),
          value: observation.value,
          zScore: observation.anomalyScore,
          severity: observation.severity,
        })),
      }),
    ].join("\n"),
    config: {
      responseMimeType: "application/json",
      responseJsonSchema: z.toJSONSchema(geminiTriageResponseSchema),
      temperature: 0.1,
    },
  });

  if (!response.text) {
    throw new Error("Gemini returned an empty triage response.");
  }

  const parsedResponse: unknown = JSON.parse(response.text);
  return parsedResponse;
}

function primaryRecordId(group: AnomalyGroup): string {
  const [firstObservation, ...remainingObservations] = group.observations;

  if (!firstObservation) {
    throw new ApiError("Anomaly group contains no records.", 409);
  }

  const primaryObservation = remainingObservations.reduce(
    (primary, observation) =>
      Math.abs(observation.anomalyScore) > Math.abs(primary.anomalyScore)
        ? observation
        : primary,
    firstObservation,
  );

  return primaryObservation.recordId;
}

export async function POST(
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

    const dataset = await prisma.dataset.findUnique({
      where: { id: parsedId.data },
      select: { id: true },
    });

    if (!dataset) {
      throw new ApiError("Dataset was not found.", 404);
    }

    const records = await prisma.metricRecord.findMany({
      where: { datasetId: dataset.id, isAnomaly: true },
      orderBy: [{ metricKey: "asc" }, { recordedAt: "asc" }],
      select: {
        id: true,
        metricKey: true,
        value: true,
        recordedAt: true,
        anomalyScore: true,
        severity: true,
      },
    });

    const groupsByMetric = new Map<string, AnomalyGroup>();

    for (const record of records) {
      const metricKey = metricKeySchema.safeParse(record.metricKey);

      if (!metricKey.success) {
        throw new ApiError("Dataset contains an unsupported metric.", 409);
      }

      const group = groupsByMetric.get(metricKey.data) ?? {
        metricKey: metricKey.data,
        observations: [],
      };

      group.observations.push({
        recordId: record.id,
        recordedAt: record.recordedAt,
        value: record.value,
        anomalyScore: record.anomalyScore ?? 0,
        severity: record.severity ?? "MEDIUM",
      });
      groupsByMetric.set(metricKey.data, group);
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;
    const triagePlans: TriagePlan[] = [];

    for (const group of groupsByMetric.values()) {
      const result = await createTriageResult(group, async (currentGroup) => {
        if (!ai) {
          throw new Error("GEMINI_API_KEY is not configured.");
        }

        return requestGeminiTriage(ai, currentGroup);
      });

      triagePlans.push({
        result,
        metricRecordId: primaryRecordId(group),
      });
    }

    const tickets = await prisma.$transaction(async (transaction) => {
      const activeTickets = await transaction.ticket.findMany({
        where: {
          datasetId: dataset.id,
          metricRecordId: {
            in: triagePlans.map((plan) => plan.metricRecordId),
          },
          status: { in: ["OPEN", "IN_PROGRESS"] },
        },
        select: { id: true, metricRecordId: true },
      });
      const writtenTickets: ScannedTicket[] = [];
      let createdCount = 0;
      let updatedCount = 0;

      for (const plan of triagePlans) {
        const existingTicket = activeTickets.find(
          (ticket) => ticket.metricRecordId === plan.metricRecordId,
        );
        const description = [
          plan.result.response.description,
          "",
          "Recommended actions:",
          ...plan.result.response.recommendedActions.map(
            (action) => `- ${action}`,
          ),
          `Triage confidence: ${Math.round(plan.result.response.confidence * 100)}%.`,
        ].join("\n");
        const data = {
          title: plan.result.response.title,
          description,
          severity: plan.result.response.severity,
        };

        if (existingTicket) {
          writtenTickets.push(
            await transaction.ticket.update({
              where: { id: existingTicket.id },
              data,
              select: {
                id: true,
                title: true,
                description: true,
                severity: true,
                status: true,
                metricRecordId: true,
                createdAt: true,
              },
            }),
          );
          updatedCount += 1;
        } else {
          writtenTickets.push(
            await transaction.ticket.create({
              data: {
                ...data,
                datasetId: dataset.id,
                metricRecordId: plan.metricRecordId,
              },
              select: {
                id: true,
                title: true,
                description: true,
                severity: true,
                status: true,
                metricRecordId: true,
                createdAt: true,
              },
            }),
          );
          createdCount += 1;
        }
      }

      await transaction.auditLog.create({
        data: {
          actorId: session.userId,
          action: "DATASET_SCANNED",
          entityType: "DATASET",
          entityId: dataset.id,
          details: {
            anomalyCount: records.length,
            metricGroupCount: triagePlans.length,
            createdTicketCount: createdCount,
            updatedTicketCount: updatedCount,
            fallbackGroupCount: triagePlans.filter(
              (plan) => plan.result.source === "fallback",
            ).length,
          },
        },
      });

      return writtenTickets;
    });

    return NextResponse.json(
      { datasetId: dataset.id, anomalyCount: records.length, tickets },
      { status: 200 },
    );
  } catch (error) {
    return apiErrorResponse(error, "Dataset scan route");
  }
}
