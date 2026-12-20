import { expect, test } from "@playwright/test";
import type { TicketDetail } from "../../src/lib/ui-types";

const ticketId = "e2e-ticket-refund-rate-001";
const demoUser = {
  id: "e2e-admin-user",
  email: "admin@ledgerline.local",
  name: "E2E Admin",
  role: "ADMIN" as const,
};

test("triage a ticket by updating its status and adding a comment", async ({
  page,
}) => {
  const comment = {
    id: "e2e-comment-investigation-update",
    body: "Reviewed the fulfillment alerts and assigned a follow-up.",
    createdAt: "2026-03-15T12:30:00.000Z",
    author: demoUser,
  };
  const member = {
    id: "e2e-member-user",
    name: "E2E Member",
  };
  let ticket: TicketDetail = {
    id: ticketId,
    title: "Refund rate increased sharply",
    description: [
      "Refunds rose well above the normal range.",
      "",
      "Recommended actions:",
      "- Check recent fulfillment issues.",
      "- Review customer complaint volume.",
      "AI confidence: 91%.",
    ].join("\n"),
    severity: "CRITICAL",
    status: "OPEN",
    assignedToId: null,
    createdAt: "2026-03-15T10:00:00.000Z",
    updatedAt: "2026-03-15T10:00:00.000Z",
    dataset: {
      id: "e2e-dataset-retail-metrics",
      name: "Retail performance metrics",
      originalFileName: "retail-metrics.csv",
    },
    metricRecord: {
      id: "e2e-record-refund-rate",
      metricKey: "refund_rate",
      value: 0.079,
      recordedAt: "2026-03-14T00:00:00.000Z",
      anomalyScore: 5.1,
    },
    assignedTo: null,
    comments: [] as typeof comment[],
  };

  await page.route("**/api/auth/me", async (route) => {
    await route.fulfill({ json: { user: demoUser } });
  });

  await page.route("**/api/tickets**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (request.method() === "GET" && url.pathname === "/api/tickets") {
      await route.fulfill({
        json: {
          data: [
            {
              ...ticket,
              _count: { comments: ticket.comments.length },
              metricRecord: ticket.metricRecord
                ? { ...ticket.metricRecord }
                : null,
              assignedTo: ticket.assignedTo
                ? { ...ticket.assignedTo, role: "MEMBER" }
                : null,
            },
          ],
          pagination: { page: 1, pageSize: 10, total: 1, pageCount: 1 },
        },
      });
      return;
    }

    if (
      request.method() === "GET" &&
      url.pathname === `/api/tickets/${ticketId}`
    ) {
      await route.fulfill({
        json: { ticket, availableAssignees: [member] },
      });
      return;
    }

    if (
      request.method() === "PATCH" &&
      url.pathname === `/api/tickets/${ticketId}`
    ) {
      const update = request.postDataJSON() as {
        status?: "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";
        assignedToId?: string | null;
      };

      ticket = {
        ...ticket,
        ...update,
        assignedTo:
          update.assignedToId === member.id
            ? {
                id: member.id,
                name: member.name,
                email: "member@ledgerline.local",
                role: "MEMBER",
              }
            : update.assignedToId === null
              ? null
              : ticket.assignedTo,
        updatedAt: "2026-03-15T12:25:00.000Z",
      };

      await route.fulfill({
        json: {
          ticket: {
            id: ticket.id,
            title: ticket.title,
            description: ticket.description,
            severity: ticket.severity,
            status: ticket.status,
            assignedToId: ticket.assignedToId,
            assignedTo: ticket.assignedTo,
            createdAt: ticket.createdAt,
            updatedAt: ticket.updatedAt,
          },
        },
      });
      return;
    }

    if (
      request.method() === "POST" &&
      url.pathname === `/api/tickets/${ticketId}/comments`
    ) {
      const requestBody = request.postDataJSON() as { body: string };
      const newComment = { ...comment, body: requestBody.body };
      ticket = { ...ticket, comments: [...ticket.comments, newComment] };
      await route.fulfill({ status: 201, json: { comment: newComment } });
      return;
    }

    await route.continue();
  });

  await page.goto("/tickets");
  await expect(
    page.getByRole("link", { name: "Refund rate increased sharply" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Refund rate increased sharply" }).click();

  await expect(
    page.getByRole("heading", { name: "Refund rate increased sharply" }),
  ).toBeVisible();
  await expect(page.getByText("Check recent fulfillment issues.")).toBeVisible();

  await page.getByLabel("Ticket status").selectOption("RESOLVED");
  await expect(page.getByLabel("Ticket status")).toHaveValue("RESOLVED");
  await expect(page.getByRole("status")).toContainText("Ticket changes saved.");

  await page
    .getByLabel("Add a comment")
    .fill("Reviewed the fulfillment alerts and assigned a follow-up.");
  await page.getByRole("button", { name: "Post comment" }).click();
  await expect(
    page.getByText("Reviewed the fulfillment alerts and assigned a follow-up."),
  ).toBeVisible();
});
