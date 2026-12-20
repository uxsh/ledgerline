import "dotenv/config";
import { randomBytes, scrypt } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const datasetId = "demo-ecommerce-dataset";
const adminId = "demo-admin";
const memberId = "demo-member";

const metricDefinitions = [
  { key: "revenue", baseline: 12_400, variation: 0.045, trend: 0.0012 },
  { key: "refund_rate", baseline: 0.032, variation: 0.07, trend: 0.0006 },
  { key: "conversion_rate", baseline: 0.041, variation: 0.055, trend: 0.0008 },
] as const;

type MetricKey = (typeof metricDefinitions)[number]["key"];

const anomalies = [
  {
    metricKey: "revenue",
    dayOffset: 6,
    value: 26_450,
    score: 4.4,
    severity: "HIGH",
    title: "Revenue spike above expected range",
    description:
      "Daily revenue nearly doubled against the recent baseline. Review campaign attribution and order quality.",
  },
  {
    metricKey: "refund_rate",
    dayOffset: 15,
    value: 0.079,
    score: 5.1,
    severity: "CRITICAL",
    title: "Refund rate increased sharply",
    description:
      "Refunds rose well above the normal range. Check recent fulfillment issues and product complaints.",
  },
  {
    metricKey: "conversion_rate",
    dayOffset: 23,
    value: 0.019,
    score: 3.8,
    severity: "MEDIUM",
    title: "Conversion rate dropped below baseline",
    description:
      "Conversion fell by more than half. Review checkout performance, payment errors, and traffic quality.",
  },
] as const;

type AnomalyDefinition = (typeof anomalies)[number];

function requiredPassword(variableName: string): string {
  const password = process.env[variableName];

  if (!password || password.length < 12) {
    throw new Error(`${variableName} must be set to at least 12 characters.`);
  }

  return password;
}

function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");

  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(`scrypt$${salt}$${derivedKey.toString("hex")}`);
    });
  });
}

function utcDay(date: Date, offset: number): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + offset),
  );
}

function metricValue(
  metricIndex: number,
  dayOffset: number,
  metric: (typeof metricDefinitions)[number],
  anomaly: AnomalyDefinition | undefined,
): number {
  if (anomaly) {
    return anomaly.value;
  }

  const wave = Math.sin((dayOffset + metricIndex * 3) * 1.17) * metric.variation;
  const trend = (dayOffset - 14.5) * metric.trend;
  const value = metric.baseline * (1 + wave + trend);

  return Math.round(value * 10_000) / 10_000;
}

function metricRecordId(metricKey: MetricKey, dayOffset: number): string {
  return `demo-record-${metricKey}-${dayOffset}`;
}

async function seed(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error("DATABASE_URL must be set before seeding.");
  }

  const adminPasswordHash = await hashPassword(
    requiredPassword("DEMO_ADMIN_PASSWORD"),
  );
  const memberPasswordHash = await hashPassword(
    requiredPassword("DEMO_MEMBER_PASSWORD"),
  );
  const adapter = new PrismaPg({ connectionString: databaseUrl });
  const prisma = new PrismaClient({ adapter });
  const today = new Date();
  const records = metricDefinitions.flatMap((metric, metricIndex) =>
    Array.from({ length: 30 }, (_, dayOffset) => {
      const anomaly = anomalies.find(
        (candidate) =>
          candidate.metricKey === metric.key &&
          candidate.dayOffset === dayOffset,
      );

      return {
        id: metricRecordId(metric.key, dayOffset),
        datasetId,
        metricKey: metric.key,
        value: metricValue(metricIndex, dayOffset, metric, anomaly),
        recordedAt: utcDay(today, dayOffset - 29),
        isAnomaly: anomaly !== undefined,
        anomalyScore: anomaly?.score,
        severity: anomaly?.severity,
      };
    }),
  );

  try {
    await prisma.$transaction(async (transaction) => {
      const admin = await transaction.user.upsert({
        where: { email: "admin@ledgerline.local" },
        create: {
          id: adminId,
          email: "admin@ledgerline.local",
          name: "Demo Admin",
          passwordHash: adminPasswordHash,
          role: "ADMIN",
        },
        update: {
          name: "Demo Admin",
          passwordHash: adminPasswordHash,
          role: "ADMIN",
        },
      });

      const member = await transaction.user.upsert({
        where: { email: "member@ledgerline.local" },
        create: {
          id: memberId,
          email: "member@ledgerline.local",
          name: "Demo Member",
          passwordHash: memberPasswordHash,
          role: "MEMBER",
        },
        update: {
          name: "Demo Member",
          passwordHash: memberPasswordHash,
          role: "MEMBER",
        },
      });

      await transaction.dataset.upsert({
        where: { id: datasetId },
        create: {
          id: datasetId,
          name: "Demo E-commerce Metrics",
          originalFileName: "daily-ecommerce-metrics.csv",
          uploadedById: admin.id,
        },
        update: {
          name: "Demo E-commerce Metrics",
          originalFileName: "daily-ecommerce-metrics.csv",
          uploadedById: admin.id,
          uploadedAt: new Date(),
        },
      });

      const ticketIds = anomalies.map(
        (anomaly) => `demo-ticket-${anomaly.metricKey}`,
      );

      await transaction.auditLog.deleteMany({
        where: {
          action: { in: ["DEMO_DATASET_SEEDED", "DEMO_TICKET_SEEDED"] },
          entityId: { in: [datasetId, ...ticketIds] },
        },
      });
      await transaction.ticket.deleteMany({ where: { datasetId } });
      await transaction.metricRecord.deleteMany({ where: { datasetId } });
      await transaction.metricRecord.createMany({ data: records });

      await transaction.ticket.createMany({
        data: anomalies.map((anomaly, index) => ({
          id: ticketIds[index],
          datasetId,
          metricRecordId: metricRecordId(anomaly.metricKey, anomaly.dayOffset),
          assignedToId: index === 1 ? member.id : null,
          title: anomaly.title,
          description: anomaly.description,
          severity: anomaly.severity,
          status: index === 1 ? "IN_PROGRESS" : "OPEN",
        })),
      });

      await transaction.auditLog.createMany({
        data: [
          {
            id: "demo-audit-dataset-seeded",
            actorId: admin.id,
            action: "DEMO_DATASET_SEEDED",
            entityType: "DATASET",
            entityId: datasetId,
            details: { metricRecordCount: records.length, anomalyCount: anomalies.length },
          },
          ...anomalies.map((anomaly, index) => ({
            id: `demo-audit-ticket-${anomaly.metricKey}`,
            actorId: admin.id,
            action: "DEMO_TICKET_SEEDED",
            entityType: "TICKET",
            entityId: ticketIds[index],
            details: {
              metricKey: anomaly.metricKey,
              severity: anomaly.severity,
              recordedAt: utcDay(today, anomaly.dayOffset - 29).toISOString(),
            },
          })),
        ],
      });
    });
  } finally {
    await prisma.$disconnect();
  }
}

seed().catch((error: unknown) => {
  console.error("Database seed failed:", error);
  process.exitCode = 1;
});
