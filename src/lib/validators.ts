import { z } from "zod";

export const roleSchema = z.enum(["ADMIN", "MEMBER"]);
export const loginRequestSchema = z
  .object({
    email: z.string().trim().email().transform((email) => email.toLowerCase()),
    password: z.string().min(1).max(256),
  })
  .strict();

export const severitySchema = z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);
export const ticketStatusSchema = z.enum([
  "OPEN",
  "IN_PROGRESS",
  "RESOLVED",
  "CLOSED",
]);

export const metricKeySchema = z.enum([
  "revenue",
  "refund_rate",
  "conversion_rate",
]);

export const resourceIdSchema = z.string().trim().min(1).max(128);

const csvNumberSchema = z
  .string()
  .trim()
  .min(1)
  .transform(Number)
  .pipe(z.number().finite());

const rateSchema = csvNumberSchema.pipe(z.number().min(0).max(1));

export const csvRowSchema = z
  .object({
    date: z.iso.date(),
    revenue: csvNumberSchema.pipe(z.number().nonnegative()),
    refund_rate: rateSchema,
    conversion_rate: rateSchema,
  })
  .strict()
  .transform(({ date, revenue, refund_rate, conversion_rate }) => {
    const recordedAt = new Date(`${date}T00:00:00.000Z`);

    return [
      { metricKey: "revenue" as const, recordedAt, value: revenue },
      { metricKey: "refund_rate" as const, recordedAt, value: refund_rate },
      {
        metricKey: "conversion_rate" as const,
        recordedAt,
        value: conversion_rate,
      },
    ];
  });

export const csvRowsSchema = z
  .array(csvRowSchema)
  .min(1)
  .superRefine((rows, context) => {
    const seenDates = new Set<number>();

    rows.forEach((metrics, index) => {
      const firstMetric = metrics?.[0];

      if (!firstMetric) {
        return;
      }

      const date = firstMetric.recordedAt.getTime();

      if (seenDates.has(date)) {
        context.addIssue({
          code: "custom",
          path: [index, "date"],
          message: "Each date must appear only once in the CSV.",
        });
        return;
      }

      seenDates.add(date);
    });
  });

export const datasetUploadMetadataSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    originalFileName: z
      .string()
      .trim()
      .min(1)
      .max(255)
      .refine(
        (fileName) =>
          !fileName.includes("/") &&
          !fileName.includes("\\") &&
          fileName.toLowerCase().endsWith(".csv"),
        "A CSV file name without a path is required.",
      ),
  })
  .strict();

export const datasetUploadSchema = datasetUploadMetadataSchema
  .extend({ rows: csvRowsSchema })
  .strict();

export const ticketFilterSchema = z
  .object({
    status: ticketStatusSchema.optional(),
    severity: severitySchema.optional(),
    assignedToId: z.string().trim().min(1).optional(),
    datasetId: z.string().trim().min(1).optional(),
    search: z.string().trim().max(200).optional(),
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export const auditLogFilterSchema = z
  .object({
    entityType: z.string().trim().min(1).max(60).optional(),
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export const ticketUpdateSchema = z
  .object({
    status: ticketStatusSchema.optional(),
    assignedToId: z.string().trim().min(1).nullable().optional(),
  })
  .strict()
  .refine(
    (update) =>
      update.status !== undefined || update.assignedToId !== undefined,
    "At least one ticket field must be provided.",
  );

export const ticketCommentSchema = z
  .object({
    body: z.string().trim().min(1).max(5000),
  })
  .strict();

export const geminiTriageResponseSchema = z
  .object({
    title: z.string().trim().min(1).max(160),
    description: z.string().trim().min(1).max(4000),
    severity: severitySchema,
    recommendedActions: z
      .array(z.string().trim().min(1).max(500))
      .min(1)
      .max(5),
    confidence: z.number().min(0).max(1),
  })
  .strict();

export type CsvRow = z.input<typeof csvRowSchema>;
export type NormalizedCsvRow = z.output<typeof csvRowSchema>;
export type Role = z.infer<typeof roleSchema>;
export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type MetricKey = z.infer<typeof metricKeySchema>;
export type Severity = z.infer<typeof severitySchema>;
export type TicketStatus = z.infer<typeof ticketStatusSchema>;
export type DatasetUpload = z.infer<typeof datasetUploadSchema>;
export type TicketFilter = z.infer<typeof ticketFilterSchema>;
export type AuditLogFilter = z.infer<typeof auditLogFilterSchema>;
export type TicketUpdate = z.infer<typeof ticketUpdateSchema>;
export type TicketComment = z.infer<typeof ticketCommentSchema>;
export type GeminiTriageResponse = z.infer<typeof geminiTriageResponseSchema>;
