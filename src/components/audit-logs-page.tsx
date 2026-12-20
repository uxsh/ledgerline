"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, FileClock } from "lucide-react";
import { apiRequest } from "@/lib/client-api";
import type { AuditLogItem, PageInfo } from "@/lib/ui-types";
import { useSession } from "./dashboard-shell";
import { EmptyState, ErrorState, PageSkeleton } from "./feedback";

interface AuditLogResponse {
  data: AuditLogItem[];
  pagination: PageInfo;
}

const pageSize = 20;

function formatDetails(details: unknown): string {
  if (details === null || details === undefined) return "—";

  if (typeof details === "string") return details;

  try {
    return JSON.stringify(details);
  } catch {
    return "Details are unavailable.";
  }
}

export function AuditLogsPage() {
  const { ready } = useSession();
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [pagination, setPagination] = useState<PageInfo>({
    page: 1,
    pageSize,
    total: 0,
    pageCount: 0,
  });
  const [entityType, setEntityType] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(
    async (signal?: AbortSignal) => {
      const params = new URLSearchParams({
        page: String(pagination.page),
        pageSize: String(pageSize),
      });

      if (entityType) params.set("entityType", entityType);

      try {
        const response = await apiRequest<AuditLogResponse>(
          `/api/audit-logs?${params.toString()}`,
          { signal },
        );
        setLogs(response.data);
        setPagination(response.pagination);
      } catch (requestError) {
        if (requestError instanceof DOMException && requestError.name === "AbortError") {
          return;
        }

        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load audit logs.",
        );
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [entityType, pagination.page],
  );

  useEffect(() => {
    if (!ready) return;

    const controller = new AbortController();
    void Promise.resolve().then(() => loadLogs(controller.signal));
    return () => controller.abort();
  }, [loadLogs, ready]);

  return (
    <div className="space-y-7">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-950">
            Audit logs
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            A traceable record of dataset and ticket activity.
          </p>
        </div>
        <label className="block min-w-44">
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">
            Entity type
          </span>
          <select
            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            onChange={(event) => {
              setEntityType(event.target.value);
              setLoading(true);
              setError(null);
              setPagination((current) => ({ ...current, page: 1 }));
            }}
            value={entityType}
          >
            <option value="">All activity</option>
            <option value="DATASET">Datasets</option>
            <option value="TICKET">Tickets</option>
          </select>
        </label>
      </div>

      {error ? (
        <ErrorState
          message={error}
          onRetry={() => {
            setLoading(true);
            setError(null);
            void loadLogs();
          }}
        />
      ) : null}
      {loading ? (
        <PageSkeleton />
      ) : error && logs.length === 0 ? null : logs.length === 0 ? (
        <EmptyState
          title="No audit activity found"
          description="Actions will appear here as datasets are uploaded and tickets are triaged."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-[900px] w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">User</th>
                  <th className="px-5 py-3.5">Action</th>
                  <th className="px-5 py-3.5">Entity</th>
                  <th className="px-5 py-3.5">Entity ID</th>
                  <th className="px-5 py-3.5">Details</th>
                  <th className="px-5 py-3.5">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr className="align-top" key={log.id}>
                    <td className="whitespace-nowrap px-5 py-4">
                      <p className="font-medium text-slate-900">
                        {log.actor?.name ?? "System"}
                      </p>
                      {log.actor ? (
                        <p className="mt-0.5 text-xs text-slate-500">
                          {log.actor.email}
                        </p>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4">
                      <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">
                        {log.action}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 text-slate-600">
                      {log.entityType}
                    </td>
                    <td className="max-w-40 truncate px-5 py-4 font-mono text-xs text-slate-600">
                      {log.entityId}
                    </td>
                    <td className="max-w-sm px-5 py-4 text-xs leading-5 text-slate-600">
                      <span className="line-clamp-3 break-all">
                        {formatDetails(log.details)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <FileClock aria-hidden="true" size={14} />
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col gap-3 border-t border-slate-200 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-500">
              Showing page {pagination.page} of {Math.max(pagination.pageCount, 1)} · {pagination.total.toLocaleString()} entries
            </p>
            <div className="flex gap-2">
              <button
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={pagination.page <= 1 || loading}
                onClick={() => {
                  setLoading(true);
                  setError(null);
                  setPagination((current) => ({
                    ...current,
                    page: Math.max(1, current.page - 1),
                  }));
                }}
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
                onClick={() => {
                  setLoading(true);
                  setError(null);
                  setPagination((current) => ({
                    ...current,
                    page: Math.min(current.pageCount, current.page + 1),
                  }));
                }}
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
