import type { MetricKey, Role, Severity, TicketStatus } from "./validators";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface DashboardSummary {
  openTickets: number;
  criticalAnomalies: number;
  datasetsIngested: number;
  resolvedTickets: number;
}

export interface TrendRecord {
  metricKey: MetricKey;
  value: number;
  recordedAt: string;
  isAnomaly: boolean;
  severity: Severity | null;
}

export interface DashboardResponse {
  summary: DashboardSummary;
  trend: TrendRecord[];
}

export interface DatasetSummary {
  id: string;
  name: string;
  originalFileName: string;
  uploadedAt: string;
  uploadedBy: { name: string };
  _count: { metricRecords: number; tickets: number };
  anomalyCount: number;
}

export interface PageInfo {
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
}

export interface TicketListItem {
  id: string;
  title: string;
  description: string;
  severity: Severity;
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
  dataset: { id: string; name: string };
  metricRecord: {
    id: string;
    metricKey: string;
    value: number;
    recordedAt: string;
    anomalyScore: number | null;
  } | null;
  assignedTo: { id: string; name: string; email: string; role: Role } | null;
  _count: { comments: number };
}

export interface TicketComment {
  id: string;
  body: string;
  createdAt: string;
  author: SessionUser;
}

export interface TicketDetail extends Omit<TicketListItem, "_count"> {
  assignedToId: string | null;
  dataset: { id: string; name: string; originalFileName: string };
  comments: TicketComment[];
}

export interface AvailableAssignee {
  id: string;
  name: string;
}

export interface AuditLogItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  details: unknown;
  createdAt: string;
  actor: SessionUser | null;
}
