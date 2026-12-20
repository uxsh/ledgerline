"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  LoaderCircle,
  Send,
  UserRound,
} from "lucide-react";
import { apiRequest } from "@/lib/client-api";
import type {
  AvailableAssignee,
  TicketComment,
  TicketDetail as TicketDetailData,
} from "@/lib/ui-types";
import type { TicketStatus } from "@/lib/validators";
import { useSession } from "./dashboard-shell";
import { SeverityBadge, StatusBadge } from "./badges";
import { EmptyState, ErrorState, PageSkeleton } from "./feedback";

interface TicketDetailResponse {
  ticket: TicketDetailData;
  availableAssignees: AvailableAssignee[];
}

interface TicketUpdateResponse {
  ticket: Pick<
    TicketDetailData,
    | "id"
    | "title"
    | "description"
    | "severity"
    | "status"
    | "assignedToId"
    | "createdAt"
    | "updatedAt"
    | "assignedTo"
  >;
}

interface CommentResponse {
  comment: TicketComment;
}

function parseDescription(description: string) {
  const lines = description.split("\n");
  const actionsStart = lines.findIndex(
    (line) => line.trim().toLowerCase() === "recommended actions:",
  );

  if (actionsStart < 0) {
    return { summary: description, actions: [] as string[], confidence: null };
  }

  const summary = lines.slice(0, actionsStart).join("\n").trim();
  const actionLines = lines
    .slice(actionsStart + 1)
    .filter((line) => !line.trim().toLowerCase().startsWith("triage confidence:"))
    .map((line) => line.replace(/^\s*-\s*/, "").trim())
    .filter(Boolean);
  const confidenceLine = lines.find((line) =>
    line.trim().toLowerCase().startsWith("triage confidence:"),
  );

  return {
    summary,
    actions: actionLines,
    confidence: confidenceLine?.replace(/^Triage confidence:\s*/i, "").replace(/\.$/, "") ?? null,
  };
}

function metricValue(metricKey: string, value: number): string {
  if (metricKey === "refund_rate" || metricKey === "conversion_rate") {
    return `${(value * 100).toFixed(2)}%`;
  }

  if (metricKey === "revenue") {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 2,
    }).format(value);
  }

  return value.toLocaleString();
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function TicketDetail({ ticketId }: { ticketId: string }) {
  const { user, ready } = useSession();
  const [ticket, setTicket] = useState<TicketDetailData | null>(null);
  const [availableAssignees, setAvailableAssignees] = useState<
    AvailableAssignee[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [commentBody, setCommentBody] = useState("");
  const [savingUpdate, setSavingUpdate] = useState(false);
  const [postingComment, setPostingComment] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadTicket = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await apiRequest<TicketDetailResponse>(
        `/api/tickets/${encodeURIComponent(ticketId)}`,
        { signal },
      );
      setTicket(response.ticket);
      setAvailableAssignees(response.availableAssignees);
    } catch (requestError) {
      if (requestError instanceof DOMException && requestError.name === "AbortError") {
        return;
      }

      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load this ticket.",
      );
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    if (!ready) return;

    const controller = new AbortController();
    void Promise.resolve().then(() => loadTicket(controller.signal));
    return () => controller.abort();
  }, [loadTicket, ready]);

  const parsedDescription = useMemo(
    () => (ticket ? parseDescription(ticket.description) : null),
    [ticket],
  );

  async function updateTicket(update: {
    status?: TicketStatus;
    assignedToId?: string | null;
  }) {
    if (!ticket) return;

    const previousTicket = ticket;
    setSavingUpdate(true);
    setError(null);
    setNotice(null);

    if (update.status) {
      setTicket({ ...ticket, status: update.status });
    } else if (update.assignedToId !== undefined) {
      const selectedAssignee =
        availableAssignees.find(
          (assignee) => assignee.id === update.assignedToId,
        ) ?? null;
      setTicket({
        ...ticket,
        assignedToId: update.assignedToId,
        assignedTo: selectedAssignee
          ? {
              ...selectedAssignee,
              email: "",
              role: "MEMBER",
            }
          : null,
      });
    }

    try {
      const result = await apiRequest<TicketUpdateResponse>(
        `/api/tickets/${encodeURIComponent(ticket.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(update),
        },
      );
      setTicket((current) =>
        current ? { ...current, ...result.ticket } : current,
      );
      setNotice("Ticket changes saved.");
    } catch (updateError) {
      setTicket(previousTicket);
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Unable to update this ticket.",
      );
    } finally {
      setSavingUpdate(false);
    }
  }

  async function handleComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ticket) return;

    setPostingComment(true);
    setError(null);

    try {
      const result = await apiRequest<CommentResponse>(
        `/api/tickets/${encodeURIComponent(ticket.id)}/comments`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body: commentBody }),
        },
      );
      setTicket((current) =>
        current
          ? { ...current, comments: [...current.comments, result.comment] }
          : current,
      );
      setCommentBody("");
    } catch (commentError) {
      setError(
        commentError instanceof Error
          ? commentError.message
          : "Unable to add this comment.",
      );
    } finally {
      setPostingComment(false);
    }
  }

  if (loading) return <PageSkeleton />;

  if (error && !ticket) {
    if (error === "Ticket was not found.") {
      return (
        <EmptyState
          title="Ticket not found"
          description="This ticket may have been removed or is no longer available."
          action={
            <Link
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              href="/tickets"
            >
              Return to tickets
            </Link>
          }
        />
      );
    }

    return (
      <div className="space-y-5">
        <Link
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-950"
          href="/tickets"
        >
          <ArrowLeft aria-hidden="true" size={16} />
          Back to tickets
        </Link>
        <ErrorState
          message={error}
          onRetry={() => {
            setLoading(true);
            setError(null);
            void loadTicket();
          }}
        />
      </div>
    );
  }

  if (!ticket || !parsedDescription) {
    return (
      <EmptyState
        title="Ticket not found"
        description="This ticket may have been removed or is no longer available."
        action={
          <Link
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            href="/tickets"
          >
            Return to tickets
          </Link>
        }
      />
    );
  }

  const canEdit =
    user?.role === "ADMIN" ||
    (user !== null && ticket.assignedToId === user.id);

  return (
    <div className="space-y-6">
      <Link
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-950"
        href="/tickets"
      >
        <ArrowLeft aria-hidden="true" size={16} />
        Back to tickets
      </Link>

      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
        <div className="max-w-3xl">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <SeverityBadge severity={ticket.severity} />
            <StatusBadge status={ticket.status} />
            <span className="text-xs text-slate-500">
              Ticket {ticket.id}
            </span>
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-950">
            {ticket.title}
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Created {new Date(ticket.createdAt).toLocaleString()}
          </p>
        </div>

        <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:min-w-[370px]">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-600">
              Status
            </span>
            <select
              aria-label="Ticket status"
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm disabled:bg-slate-100 disabled:text-slate-500"
              disabled={!canEdit || savingUpdate}
              onChange={(event) =>
                void updateTicket({ status: event.target.value as TicketStatus })
              }
              value={ticket.status}
            >
              <option value="OPEN">Open</option>
              <option value="IN_PROGRESS">In progress</option>
              <option value="RESOLVED">Resolved</option>
              <option value="CLOSED">Closed</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-600">
              Assignee
            </span>
            {user?.role === "ADMIN" ? (
              <select
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm disabled:bg-slate-100"
                disabled={savingUpdate}
                onChange={(event) =>
                  void updateTicket({
                    assignedToId: event.target.value || null,
                  })
                }
                value={ticket.assignedToId ?? ""}
              >
                <option value="">Unassigned</option>
                {availableAssignees.map((assignee) => (
                  <option key={assignee.id} value={assignee.id}>
                    {assignee.name}
                  </option>
                ))}
              </select>
            ) : (
              <div className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700">
                <UserRound aria-hidden="true" size={15} />
                {ticket.assignedTo?.name ?? "Unassigned"}
              </div>
            )}
          </label>
          {!canEdit ? (
            <p className="text-xs text-slate-500 sm:col-span-2">
              Members can update tickets assigned to them. Ask an admin to assign this ticket.
            </p>
          ) : null}
          {savingUpdate ? (
            <p className="inline-flex items-center gap-2 text-xs text-slate-500 sm:col-span-2">
              <LoaderCircle aria-hidden="true" className="animate-spin" size={14} />
              Saving changes...
            </p>
          ) : null}
        </section>
      </div>

      {error ? <ErrorState message={error} /> : null}
      {notice ? (
        <p
          className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
          role="status"
        >
          <CheckCircle2 aria-hidden="true" size={16} />
          {notice}
        </p>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(300px,0.7fr)]">
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <h3 className="font-semibold text-slate-950">Triage summary</h3>
            <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-700">
              {parsedDescription.summary || ticket.description}
            </p>
            {parsedDescription.confidence ? (
              <p className="mt-4 text-xs text-slate-500">
                Triage confidence: {parsedDescription.confidence}
              </p>
            ) : null}
            {parsedDescription.actions.length > 0 ? (
              <div className="mt-6 border-t border-slate-100 pt-5">
                <h4 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <ClipboardCheck aria-hidden="true" className="text-indigo-600" size={17} />
                  Recommended actions
                </h4>
                <ul className="mt-3 space-y-2.5">
                  {parsedDescription.actions.map((action, index) => (
                    <li
                      className="flex gap-2.5 text-sm leading-5 text-slate-700"
                      key={`${index}-${action}`}
                    >
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                      {action}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-slate-950">Comments</h3>
                <p className="mt-1 text-sm text-slate-500">
                  Context and progress from the response team.
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                {ticket.comments.length}
              </span>
            </div>

            {ticket.comments.length === 0 ? (
              <div className="mb-5">
                <EmptyState
                  title="No comments yet"
                  description="Add a note to share investigation progress or next steps."
                />
              </div>
            ) : (
              <ol className="mb-6 space-y-5">
                {ticket.comments.map((comment) => (
                  <li className="flex gap-3" key={comment.id}>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700">
                      {initials(comment.author.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <span className="text-sm font-semibold text-slate-900">
                          {comment.author.name}
                        </span>
                        <span className="text-xs text-slate-500">
                          {new Date(comment.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-700">
                        {comment.body}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}

            <form className="space-y-3 border-t border-slate-100 pt-5" onSubmit={handleComment}>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-700">
                  Add a comment
                </span>
                <textarea
                  className="min-h-24 w-full resize-y rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                  maxLength={5000}
                  onChange={(event) => setCommentBody(event.target.value)}
                  placeholder="Share an update or investigation note..."
                  required
                  value={commentBody}
                />
              </label>
              <div className="flex justify-end">
                <button
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-indigo-600 px-3.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={postingComment || !commentBody.trim()}
                  type="submit"
                >
                  {postingComment ? (
                    <LoaderCircle aria-hidden="true" className="animate-spin" size={15} />
                  ) : (
                    <Send aria-hidden="true" size={15} />
                  )}
                  {postingComment ? "Posting..." : "Post comment"}
                </button>
              </div>
            </form>
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="font-semibold text-slate-950">Linked dataset</h3>
            <Link
              className="mt-3 block rounded-lg border border-slate-200 p-3 hover:border-indigo-300 hover:bg-indigo-50/40"
              href="/datasets"
            >
              <p className="text-sm font-semibold text-slate-900">
                {ticket.dataset.name}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {ticket.dataset.originalFileName}
              </p>
            </Link>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="font-semibold text-slate-950">Anomaly details</h3>
            {ticket.metricRecord ? (
              <dl className="mt-4 space-y-4">
                <div>
                  <dt className="text-xs font-medium text-slate-500">Metric</dt>
                  <dd className="mt-1 text-sm font-semibold text-slate-900">
                    {ticket.metricRecord.metricKey.replaceAll("_", " ")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Observed value</dt>
                  <dd className="mt-1 text-sm font-semibold text-slate-900">
                    {metricValue(ticket.metricRecord.metricKey, ticket.metricRecord.value)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Anomaly score</dt>
                  <dd className="mt-1 text-sm font-semibold text-slate-900">
                    {ticket.metricRecord.anomalyScore === null
                      ? "Not available"
                      : `${ticket.metricRecord.anomalyScore.toFixed(2)} z-score`}
                  </dd>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <CalendarDays aria-hidden="true" size={14} />
                  {new Date(ticket.metricRecord.recordedAt).toLocaleDateString()}
                </div>
              </dl>
            ) : (
              <p className="mt-3 text-sm text-slate-500">
                No metric record is linked to this ticket.
              </p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
