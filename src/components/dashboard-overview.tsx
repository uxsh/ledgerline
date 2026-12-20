"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Database,
  Ticket,
} from "lucide-react";
import { apiRequest } from "@/lib/client-api";
import type {
  DashboardResponse,
  DashboardSummary,
  TrendRecord,
} from "@/lib/ui-types";
import { useSession } from "./dashboard-shell";
import { EmptyState, ErrorState, PageSkeleton } from "./feedback";

interface ChartDatum {
  x: number;
  date: string;
  revenue?: number;
  refund_rate?: number;
  conversion_rate?: number;
}

interface AnomalyDatum {
  x: number;
  y: number;
}

const emptySummary: DashboardSummary = {
  openTickets: 0,
  criticalAnomalies: 0,
  datasetsIngested: 0,
  resolvedTickets: 0,
};

function makeChartData(records: TrendRecord[]): {
  data: ChartDatum[];
  anomalies: Record<"revenue" | "refund_rate" | "conversion_rate", AnomalyDatum[]>;
} {
  const rowsByDate = new Map<string, ChartDatum>();
  const anomalies = {
    revenue: [] as AnomalyDatum[],
    refund_rate: [] as AnomalyDatum[],
    conversion_rate: [] as AnomalyDatum[],
  };

  for (const record of records) {
    const date = record.recordedAt.slice(0, 10);
    const timestamp = Date.parse(`${date}T00:00:00.000Z`);
    const row = rowsByDate.get(date) ?? { x: timestamp, date };

    row[record.metricKey] = record.value;
    rowsByDate.set(date, row);

    if (record.isAnomaly) {
      anomalies[record.metricKey].push({ x: timestamp, y: record.value });
    }
  }

  return {
    data: [...rowsByDate.values()].sort((first, second) => first.x - second.x),
    anomalies,
  };
}

function StatCard({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: number;
  icon: typeof Ticket;
  tone: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-600">{label}</p>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">
            {value.toLocaleString()}
          </p>
        </div>
        <span className={`rounded-lg p-2.5 ${tone}`}>
          <Icon aria-hidden="true" size={19} />
        </span>
      </div>
      <div className="mt-4 flex items-center gap-1 text-xs text-slate-500">
        <ArrowUpRight aria-hidden="true" size={14} />
        <span>Current workspace</span>
      </div>
    </div>
  );
}

function DashboardLoading() {
  return <PageSkeleton />;
}

export function DashboardOverview() {
  const { ready } = useSession();
  const [response, setResponse] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await apiRequest<DashboardResponse>("/api/dashboard", {
        signal,
      });
      setResponse(result);
    } catch (requestError) {
      if (requestError instanceof DOMException && requestError.name === "AbortError") {
        return;
      }

      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load operational metrics.",
      );
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;

    const controller = new AbortController();
    void Promise.resolve().then(() => loadDashboard(controller.signal));
    return () => controller.abort();
  }, [loadDashboard, ready]);

  const chart = useMemo(
    () => makeChartData(response?.trend ?? []),
    [response?.trend],
  );

  if (loading) return <DashboardLoading />;
  if (error) {
    return (
      <ErrorState
        message={error}
        onRetry={() => {
          setLoading(true);
          setError(null);
          void loadDashboard();
        }}
      />
    );
  }

  const summary = response?.summary ?? emptySummary;

  return (
    <div className="space-y-7">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-950">
            Operational overview
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Anomaly signals and triage activity across your workspace.
          </p>
        </div>
        <p className="text-xs font-medium text-slate-500">Last 30 days</p>
      </div>

      <section
        aria-label="Key performance indicators"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <StatCard
          icon={Ticket}
          label="Open tickets"
          tone="bg-blue-50 text-blue-700"
          value={summary.openTickets}
        />
        <StatCard
          icon={AlertTriangle}
          label="Critical anomalies"
          tone="bg-red-50 text-red-700"
          value={summary.criticalAnomalies}
        />
        <StatCard
          icon={Database}
          label="Datasets ingested"
          tone="bg-indigo-50 text-indigo-700"
          value={summary.datasetsIngested}
        />
        <StatCard
          icon={CheckCircle2}
          label="Resolved tickets"
          tone="bg-emerald-50 text-emerald-700"
          value={summary.resolvedTickets}
        />
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5">
          <h3 className="text-base font-semibold text-slate-950">
            Metric trends
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Revenue and conversion metrics with detected anomalies highlighted.
          </p>
        </div>
        {chart.data.length === 0 ? (
          <EmptyState
            title="No metric history yet"
            description="Upload a dataset to populate metric trends and anomaly signals."
          />
        ) : (
          <div className="h-[340px] w-full" role="img" aria-label="Metric trends over time with anomaly points">
            <ResponsiveContainer height="100%" width="100%">
              <ComposedChart
                data={chart.data}
                margin={{ top: 10, right: 12, bottom: 4, left: 0 }}
              >
                <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                <XAxis
                  dataKey="x"
                  domain={["dataMin", "dataMax"]}
                  minTickGap={32}
                  tick={{ fill: "#64748b", fontSize: 12 }}
                  tickFormatter={(value: number) =>
                    new Date(value).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      timeZone: "UTC",
                    })
                  }
                  type="number"
                />
                <YAxis
                  axisLine={false}
                  domain={[0, "auto"]}
                  tick={{ fill: "#64748b", fontSize: 12 }}
                  tickFormatter={(value: number) => `${(value * 100).toFixed(0)}%`}
                  yAxisId="rate"
                />
                <YAxis
                  axisLine={false}
                  orientation="right"
                  tick={{ fill: "#64748b", fontSize: 12 }}
                  tickFormatter={(value: number) => `$${Math.round(value / 1000)}k`}
                  yAxisId="revenue"
                />
                <Tooltip
                  labelFormatter={(value) =>
                    new Date(Number(value)).toLocaleDateString(undefined, {
                      dateStyle: "medium",
                      timeZone: "UTC",
                    })
                  }
                />
                <Line
                  connectNulls
                  dataKey="refund_rate"
                  dot={false}
                  name="Refund rate"
                  stroke="#d97706"
                  strokeWidth={2}
                  type="monotone"
                  yAxisId="rate"
                />
                <Line
                  connectNulls
                  dataKey="conversion_rate"
                  dot={false}
                  name="Conversion rate"
                  stroke="#4f46e5"
                  strokeWidth={2}
                  type="monotone"
                  yAxisId="rate"
                />
                <Line
                  connectNulls
                  dataKey="revenue"
                  dot={false}
                  name="Revenue"
                  stroke="#0f766e"
                  strokeWidth={2}
                  type="monotone"
                  yAxisId="revenue"
                />
                <Scatter
                  data={chart.anomalies.refund_rate}
                  dataKey="y"
                  fill="#dc2626"
                  name="Refund rate anomaly"
                  yAxisId="rate"
                />
                <Scatter
                  data={chart.anomalies.conversion_rate}
                  dataKey="y"
                  fill="#dc2626"
                  name="Conversion rate anomaly"
                  yAxisId="rate"
                />
                <Scatter
                  data={chart.anomalies.revenue}
                  dataKey="y"
                  fill="#dc2626"
                  name="Revenue anomaly"
                  yAxisId="revenue"
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
        {chart.data.length > 0 ? (
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-100 pt-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-teal-700" />
              Revenue
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-amber-600" />
              Refund rate
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-indigo-600" />
              Conversion rate
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-red-600" />
              Anomaly
            </span>
          </div>
        ) : null}
      </section>
    </div>
  );
}
