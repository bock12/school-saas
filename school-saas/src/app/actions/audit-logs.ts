'use server';

import { getAuditLogsWorkspace } from '@/lib/actions/audit-logs';

export type {
  AuditLogEntry,
  AuditLogsFilterInput,
  AuditLogsSummary,
  AuditLogsWorkspaceData,
  AuditStream,
} from '@/lib/actions/audit-logs';

export { getAuditLogsWorkspace };
