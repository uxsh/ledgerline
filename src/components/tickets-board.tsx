"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, MessageSquare, Search } from "lucide-react";
import { apiRequest } from "@/lib/client-api";
import type { PageInfo, TicketListItem } from "@/lib/ui-types";
import type { Severity, TicketStatus } from "@/lib/validators";
import { SeverityBadge, StatusBadge } from "./badges";
import { useSession } from "./dashboard-shell";
import { EmptyState, ErrorState, PageSkeleton } from "./feedback";

interface TicketListResponse {
  data: TicketListItem[];
  pagination: PageInfo;
}

const pageSize = 10;

export function TicketsBoard() {
  const { ready } = useSession();
  const [tickets, setTickets] = useState<TicketListItem[]>([]);
  const [pagination, setPagination] = useState<PageInfo>({
    page: 1,
    pageSize,
    total: 0,
    pageCount: 0,
  });
  const [status, setStatus] = useState<TicketStatus | "">("");
  const [severity, setSeverity] = useState<Severity | "">("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTickets = useCallback(
    async (signal?: AbortSignal) => {
      const params = new URLSearchParams({
        page: String(pagination.page),
        pageSize: String(pageSize),
      });

      if (status) params.set("status", status);
      if (severity) params.set("severity", severity);
      if (query) params.set("search", query);

      try {
        const response = await apiRequest<TicketListResponse>(
          `/api/tickets?${params.toString()}`,
          { signal },
        );
        setTickets(response.data);
        setPagination(response.pagination);
      } catch (requestError) {
        if (requestError instanceof DOMException && requestError.name === "AbortError") {
          return;
        }

        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load tickets.",
        );
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [pagination.page, query, severity, status],
  );

  useEffect(() => {
    if (!ready) return;

    const controller = new AbortController();
    void Promise.resolve().then(() => loadTickets(controller.signal));
    return () => controller.abort();
  }, [loadTickets, ready]);

  function applySearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setPagination((current) => ({ ...current, page: 1 }));
    setQuery(search.trim());
  }

  function changePage(nextPage: number) {
    setLoading(true);
    setError(null);
    setPagination((current) => ({
      ...current,
      page: Math.max(1, nextPage),
    }));
  }

  return (
    <div className="space-y-7">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-950">
            Ticket triage
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Review detected anomalies, prioritize response, and track resolution.
          </p>
        </div>
        <p className="text-sm text-slate-500">
          {pagination.total.toLocaleString()} total{" "}
          {pagination.total === 1 ? "ticket" : "tickets"}
        </p>
      </div>

      <section
        aria-label="Ticket filters"
        className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:flex-row lg:items-end"
      >
        <label className="block min-w-40">
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">
            Status
          </span>
          <select
            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            onChange={(event) => {
              setStatus(event.target.value as TicketStatus | "");
              setLoading(true);
              setError(null);
              setPagination((current) => ({ ...current, page: 1 }));
            }}
            value={status}
          >
            <option value="">All statuses</option>
            <option value="OPEN">Open</option>
            <option value="IN_PROGRESS">In progress</option>
            <option value="RESOLVED">Resolved</option>
            <option value="CLOSED">Closed</option>
          </select>
        </label>
        <label className="block min-w-40">
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">
            Severity
          </span>
          <select
            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            onChange={(event) => {
              setSeverity(event.target.value as Severity | "");
              setLoading(true);
              setError(null);
              setPagination((current) => ({ ...current, page: 1 }));
            }}
            value={severity}
          >
            <option value="">All severities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
        </label>
        <form className="flex min-w-0 flex-1 gap-2" onSubmit={applySearch}>
          <label className="sr-only" htmlFor="ticket-search">
            Search tickets
          </label>
          <div className="relative min-w-0 flex-1">
            <Search
              aria-hidden="true"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              size={16}
            />
            <input
              className="h-10 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              id="ticket-search"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search title or description"
              value={search}
            />
          </div>
          <button
            className="h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            type="submit"
          >
            Search
          </button>
        </form>
      </section>

      {error ? (
        <ErrorState
          message={error}
          onRetry={() => {
            setLoading(true);
            setError(null);
            void loadTickets();
          }}
        />
      ) : null}
      {loading ? (
        <PageSkeleton />
      ) : error && tickets.length === 0 ? null : tickets.length === 0 ? (
        <EmptyState
          title="No tickets match these filters"
          description="Adjust the severity or status filters, or try a different search."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-[900px] w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Ticket</th>
                  <th className="px-5 py-3.5">Severity</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Dataset</th>
                  <th className="px-5 py-3.5">Assignee</th>
                  <th className="px-5 py-3.5">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tickets.map((ticket) => (
                  <tr className="hover:bg-slate-50/70" key={ticket.id}>
                    <td className="max-w-[360px] px-5 py-4">
                      <Link
                        className="font-semibold text-slate-900 hover:text-indigo-700"
                        href={`/tickets/${encodeURIComponent(ticket.id)}`}
                      >
                        {ticket.title}
                      </Link>
                      <p className="mt-1 truncate text-xs text-slate-500">
                        {ticket.description.split("\n")[0]}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-5 py-4">
                      <SeverityBadge severity={ticket.severity} />
                    </td>
                    <td className="whitespace-nowrap px-5 py-4">
                      <StatusBadge status={ticket.status} />
                    </td>
                    <td className="max-w-48 truncate px-5 py-4 text-slate-600">
                      {ticket.dataset.name}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 text-slate-600">
                      {ticket.assignedTo?.name ?? "Unassigned"}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4">
                      <div className="text-slate-600">
                        {new Date(ticket.createdAt).toLocaleDateString()}
                      </div>
                      <div className="mt-1 inline-flex items-center gap-1 text-xs text-slate-500">
                        <MessageSquare aria-hidden="true" size={13} />
                        {ticket._count.comments}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col gap-3 border-t border-slate-200 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-500">
              Page {pagination.page} of {Math.max(pagination.pageCount, 1)}
            </p>
            <div className="flex gap-2">
              <button
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={pagination.page <= 1 || loading}
                onClick={() => changePage(pagination.page - 1)}
                type="button"
              >
                <ChevronLeft aria-hidden="true" size={16} />
                Previous
              </button>
              <button
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={
                  pagination.pageCount === 0 ||
                  pagination.page >= pagination.pageCount ||
                  loading
                }
                onClick={() => changePage(pagination.page + 1)}
                type="button"
              >
                Next
                <ChevronRight aria-hidden="true" size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
