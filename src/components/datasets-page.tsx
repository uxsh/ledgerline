"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Database, LoaderCircle, Search, Trash2, Upload } from "lucide-react";
import { apiRequest } from "@/lib/client-api";
import type { DatasetSummary } from "@/lib/ui-types";
import { useSession } from "./dashboard-shell";
import { EmptyState, ErrorState, PageSkeleton } from "./feedback";

interface DatasetListResponse {
  data: DatasetSummary[];
}

interface UploadResponse {
  dataset: { id: string; name: string };
  metricRecordCount: number;
  anomalyCount: number;
}

interface ScanResponse {
  tickets: Array<{ id: string }>;
  anomalyCount: number;
}

export function DatasetsPage() {
  const { user, ready } = useSession();
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploadName, setUploadName] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [activeDatasetId, setActiveDatasetId] = useState<string | null>(null);

  const loadDatasets = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await apiRequest<DatasetListResponse>("/api/datasets", {
        signal,
      });
      setDatasets(response.data);
    } catch (requestError) {
      if (requestError instanceof DOMException && requestError.name === "AbortError") {
        return;
      }

      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load datasets.",
      );
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;

    const controller = new AbortController();
    void Promise.resolve().then(() => loadDatasets(controller.signal));
    return () => controller.abort();
  }, [loadDatasets, ready]);

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;

    if (!uploadFile) {
      setError("Choose a CSV file to upload.");
      return;
    }

    setUploading(true);
    setError(null);
    setNotice(null);
    const formData = new FormData();
    formData.set("name", uploadName);
    formData.set("file", uploadFile);

    try {
      const result = await apiRequest<UploadResponse>("/api/datasets/upload", {
        method: "POST",
        body: formData,
      });
      setNotice(
        `${result.dataset.name} uploaded with ${result.metricRecordCount.toLocaleString()} metric records and ${result.anomalyCount} detected anomalies.`,
      );
      setUploadName("");
      setUploadFile(null);
      formElement.reset();
      await loadDatasets();
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "Unable to upload this dataset.",
      );
    } finally {
      setUploading(false);
    }
  }

  async function runScan(dataset: DatasetSummary) {
    setActiveDatasetId(dataset.id);
    setError(null);
    setNotice(null);

    try {
      const result = await apiRequest<ScanResponse>(
        `/api/datasets/${encodeURIComponent(dataset.id)}/scan`,
        { method: "POST" },
      );
      setNotice(
        `Scan completed for ${dataset.name}: ${result.anomalyCount} anomalies reviewed and ${result.tickets.length} tickets created or updated.`,
      );
      await loadDatasets();
    } catch (scanError) {
      setError(
        scanError instanceof Error
          ? scanError.message
          : "Unable to scan this dataset.",
      );
    } finally {
      setActiveDatasetId(null);
    }
  }

  async function deleteDataset(dataset: DatasetSummary) {
    const confirmed = window.confirm(
      `Delete "${dataset.name}" and its associated tickets and metric records? This cannot be undone.`,
    );

    if (!confirmed) return;

    setActiveDatasetId(dataset.id);
    setError(null);
    setNotice(null);

    try {
      await apiRequest<{ success: boolean }>(
        `/api/datasets/${encodeURIComponent(dataset.id)}`,
        { method: "DELETE" },
      );
      setNotice(`${dataset.name} was deleted.`);
      await loadDatasets();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Unable to delete this dataset.",
      );
    } finally {
      setActiveDatasetId(null);
    }
  }

  return (
    <div className="space-y-7">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-950">
          Datasets
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Upload daily metrics and review the data used for anomaly triage.
        </p>
      </div>

      {user?.role === "ADMIN" ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex items-start gap-3">
            <span className="rounded-lg bg-indigo-50 p-2.5 text-indigo-700">
              <Upload aria-hidden="true" size={18} />
            </span>
            <div>
              <h3 className="font-semibold text-slate-950">Upload a CSV</h3>
              <p className="mt-1 text-sm text-slate-500">
                Use columns date, revenue, refund_rate, and conversion_rate. Rates must be between 0 and 1.
              </p>
            </div>
          </div>
          <form
            className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto] md:items-end"
            onSubmit={handleUpload}
          >
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-700">
                Dataset name
              </span>
              <input
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                maxLength={120}
                onChange={(event) => setUploadName(event.target.value)}
                placeholder="Daily store metrics"
                required
                value={uploadName}
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-700">
                CSV file
              </span>
              <input
                accept=".csv,text/csv"
                className="block h-10 w-full rounded-lg border border-slate-300 bg-white text-sm text-slate-600 file:mr-3 file:h-full file:border-0 file:border-r file:border-slate-300 file:bg-slate-50 file:px-3 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-100"
                onChange={(event) => setUploadFile(event.target.files?.[0] ?? null)}
                required
                type="file"
              />
            </label>
            <button
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={uploading}
              type="submit"
            >
              {uploading ? (
                <LoaderCircle aria-hidden="true" className="animate-spin" size={16} />
              ) : (
                <Upload aria-hidden="true" size={16} />
              )}
              {uploading ? "Uploading..." : "Upload CSV"}
            </button>
          </form>
        </section>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-sm text-slate-700">
          Read-only access: dataset upload, Gemini-assisted scanning, and deletion are restricted to admins.
        </div>
      )}

      {notice ? (
        <p
          className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
          role="status"
        >
          <CheckCircle2 aria-hidden="true" className="mt-0.5 shrink-0" size={16} />
          {notice}
        </p>
      ) : null}
      {error ? (
        <ErrorState
          message={error}
          onRetry={() => {
            setLoading(true);
            setError(null);
            void loadDatasets();
          }}
        />
      ) : null}

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-950">
              Dataset history
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              {datasets.length} {datasets.length === 1 ? "dataset" : "datasets"} available
            </p>
          </div>
          <span className="hidden items-center gap-2 text-sm text-slate-500 sm:inline-flex">
            <Search aria-hidden="true" size={16} />
            Newest first
          </span>
        </div>

        {loading ? (
          <PageSkeleton />
        ) : error && datasets.length === 0 ? null : datasets.length === 0 ? (
          <EmptyState
            title="No datasets uploaded"
            description={
              user?.role === "ADMIN"
                ? "Upload a CSV with daily operational metrics to start detecting anomalies."
                : "No datasets are available in this workspace yet."
            }
          />
        ) : (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-[760px] w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Dataset</th>
                    <th className="px-5 py-3.5">Uploaded</th>
                    <th className="px-5 py-3.5">Records</th>
                    <th className="px-5 py-3.5">Anomalies</th>
                    <th className="px-5 py-3.5">Tickets</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {datasets.map((dataset) => {
                    const busy = activeDatasetId === dataset.id;

                    return (
                      <tr className="align-middle" key={dataset.id}>
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <span className="rounded-lg bg-slate-100 p-2 text-slate-600">
                              <Database aria-hidden="true" size={16} />
                            </span>
                            <div>
                              <p className="font-semibold text-slate-900">
                                {dataset.name}
                              </p>
                              <p className="mt-0.5 text-xs text-slate-500">
                                {dataset.originalFileName} · by {dataset.uploadedBy.name}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-slate-600">
                          {new Date(dataset.uploadedAt).toLocaleDateString()}
                        </td>
                        <td className="px-5 py-4 tabular-nums text-slate-700">
                          {dataset._count.metricRecords.toLocaleString()}
                        </td>
                        <td className="px-5 py-4 tabular-nums text-slate-700">
                          {dataset.anomalyCount.toLocaleString()}
                        </td>
                        <td className="px-5 py-4 tabular-nums text-slate-700">
                          {dataset._count.tickets.toLocaleString()}
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex justify-end gap-2">
                            {user?.role === "ADMIN" ? (
                              <>
                                <button
                                  className="whitespace-nowrap rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                                  disabled={busy}
                                  onClick={() => void runScan(dataset)}
                                  type="button"
                                >
                                  {busy ? "Working..." : "Run Gemini scan"}
                                </button>
                                <button
                                  aria-label={`Delete ${dataset.name}`}
                                  className="rounded-md border border-slate-300 p-1.5 text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                                  disabled={busy}
                                  onClick={() => void deleteDataset(dataset)}
                                  type="button"
                                >
                                  <Trash2 aria-hidden="true" size={15} />
                                </button>
                              </>
                            ) : (
                              <span className="text-xs text-slate-400">Read only</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
