import { describe, expect, it } from "vitest";
import {
  apiErrorResponse,
  ApiError,
  readJsonBody,
} from "../src/lib/api-response";
import {
  csvRowsSchema,
  datasetUploadSchema,
  ticketCommentSchema,
  ticketFilterSchema,
  ticketUpdateSchema,
} from "../src/lib/validators";
import { assertTicketUpdateAllowed } from "../src/lib/ticket-permissions";
import { AuthError, type Session } from "../src/lib/auth";

const validCsvRows = [
  {
    date: "2026-12-01",
    revenue: "12500.25",
    refund_rate: "0.03",
    conversion_rate: "0.04",
  },
  {
    date: "2026-12-02",
    revenue: "12900",
    refund_rate: "0.025",
    conversion_rate: "0.045",
  },
];

describe("dataset upload validation", () => {
  it("normalizes CSV strings into dated metric records", () => {
    const parsedRows = csvRowsSchema.parse(validCsvRows);

    expect(parsedRows).toHaveLength(2);
    expect(parsedRows[0]).toHaveLength(3);
    expect(parsedRows[0][0]).toEqual({
      metricKey: "revenue",
      recordedAt: new Date("2026-12-01T00:00:00.000Z"),
      value: 12_500.25,
    });
  });

  it("rejects duplicate dates and out-of-range rates", () => {
    expect(csvRowsSchema.safeParse([validCsvRows[0], validCsvRows[0]]).success)
      .toBe(false);
    expect(
      csvRowsSchema.safeParse([
        { ...validCsvRows[0], refund_rate: "1.2" },
      ]).success,
    ).toBe(false);
  });

  it("validates dataset metadata and parsed CSV rows together", () => {
    const parsedPayload = datasetUploadSchema.safeParse({
      name: "  Daily e-commerce metrics  ",
      originalFileName: "metrics.csv",
      rows: validCsvRows,
    });

    expect(parsedPayload.success).toBe(true);

    const invalidFileName = datasetUploadSchema.safeParse({
      name: "Daily e-commerce metrics",
      originalFileName: "..\\metrics.csv",
      rows: validCsvRows,
    });

    expect(invalidFileName.success).toBe(false);
  });
});

describe("ticket request validation", () => {
  it("coerces and bounds pagination filters", () => {
    expect(
      ticketFilterSchema.parse({
        status: "OPEN",
        severity: "HIGH",
        page: "2",
        pageSize: "50",
      }),
    ).toMatchObject({ page: 2, pageSize: 50 });

    expect(ticketFilterSchema.safeParse({ pageSize: "500" }).success).toBe(
      false,
    );
  });

  it("requires a meaningful update and comment body", () => {
    expect(ticketUpdateSchema.safeParse({}).success).toBe(false);
    expect(ticketUpdateSchema.safeParse({ assignedToId: null }).success).toBe(
      true,
    );
    expect(ticketCommentSchema.safeParse({ body: "   " }).success).toBe(false);
  });

  it("maps malformed JSON request bodies to a client error", async () => {
    const request = new Request("http://localhost/api/tickets", {
      method: "POST",
      body: "{",
    });

    const body = readJsonBody(request);

    await expect(body).rejects.toBeInstanceOf(ApiError);
    await expect(body).rejects.toMatchObject({ status: 400 });
  });

  it("preserves not-found and conflict response statuses", () => {
    expect(apiErrorResponse(new ApiError("Missing record.", 404), "Test").status)
      .toBe(404);
    expect(apiErrorResponse(new ApiError("Conflicting record.", 409), "Test").status)
      .toBe(409);
  });
});

describe("ticket update permissions", () => {
  const memberSession: Session = {
    userId: "member-user",
    role: "MEMBER",
  };
  const adminSession: Session = {
    userId: "admin-user",
    role: "ADMIN",
  };

  it("lets a member update a ticket assigned to them", () => {
    expect(() =>
      assertTicketUpdateAllowed(memberSession, "member-user", {
        status: "IN_PROGRESS",
      }),
    ).not.toThrow();
  });

  it("rejects member assignment changes and updates to unassigned tickets", () => {
    expect(() =>
      assertTicketUpdateAllowed(memberSession, "member-user", {
        assignedToId: null,
      }),
    ).toThrow(AuthError);
    expect(() =>
      assertTicketUpdateAllowed(memberSession, null, {
        status: "RESOLVED",
      }),
    ).toThrow(AuthError);
  });

  it("lets admins update assignment and status", () => {
    expect(() =>
      assertTicketUpdateAllowed(adminSession, null, {
        assignedToId: "member-user",
        status: "IN_PROGRESS",
      }),
    ).not.toThrow();
  });
});
