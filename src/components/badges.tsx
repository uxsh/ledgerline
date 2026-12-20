import type { Severity, TicketStatus } from "@/lib/validators";

const severityStyles: Record<Severity, string> = {
  LOW: "bg-slate-100 text-slate-700 ring-slate-200",
  MEDIUM: "bg-amber-50 text-amber-800 ring-amber-200",
  HIGH: "bg-orange-50 text-orange-800 ring-orange-200",
  CRITICAL: "bg-red-50 text-red-800 ring-red-200",
};

const statusStyles: Record<TicketStatus, string> = {
  OPEN: "bg-blue-50 text-blue-800 ring-blue-200",
  IN_PROGRESS: "bg-violet-50 text-violet-800 ring-violet-200",
  RESOLVED: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  CLOSED: "bg-slate-100 text-slate-700 ring-slate-200",
};

export function SeverityBadge({ severity }: { severity: Severity }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${severityStyles[severity]}`}
    >
      {severity}
    </span>
  );
}

export function StatusBadge({ status }: { status: TicketStatus }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${statusStyles[status]}`}
    >
      {status.replace("_", " ")}
    </span>
  );
}

export function RoleBadge({ role }: { role: "ADMIN" | "MEMBER" }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
        role === "ADMIN"
          ? "bg-indigo-50 text-indigo-800 ring-indigo-200"
          : "bg-slate-100 text-slate-700 ring-slate-200"
      }`}
    >
      {role}
    </span>
  );
}
