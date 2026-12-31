'use server';

import { authorizeServerAction } from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';

const ADMIN_AUDIT_ROLES = new Set(['super_admin', 'org_admin', 'school_admin']);
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export type AuditStream = 'platform' | 'academic' | 'ai';

export interface AuditLogEntry {
  id: string;
  source: AuditStream;
  action: string;
  entity_type: string;
  entity_id: string | null;
  actor_id: string | null;
  actor_name: string;
  actor_role: string;
  ip_address: string | null;
  summary: string;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  status: 'success' | 'error' | 'rate_limited' | 'info';
  created_at: string;
}

export interface AuditLogsSummary {
  totalEvents: number;
  last24hCount: number;
  platformEventsCount: number;
  academicChangesCount: number;
  aiOperationsCount: number;
  uniqueActorsCount: number;
}

export interface AuditLogsWorkspaceData {
  logs: AuditLogEntry[];
  summary: AuditLogsSummary;
  availableEntityTypes: string[];
  availableTables: {
    platform: boolean;
    academic: boolean;
    ai: boolean;
  };
}

export interface AuditLogsFilterInput {
  stream?: 'all' | AuditStream;
  search?: string;
  entityType?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
}

function asJsonRecord(raw: unknown): Record<string, unknown> | null {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  return null;
}

function summarizePlatformLog(
  action: string,
  entityType: string | null,
  entityId: string | null,
  metadata: Record<string, unknown> | null,
): string {
  const parts: string[] = [action];
  if (entityType) {
    parts.push(`on ${entityType}${entityId ? ` (${entityId.slice(0, 8)})` : ''}`);
  }
  if (metadata) {
    const keys = Object.keys(metadata).slice(0, 3);
    if (keys.length > 0) {
      const preview = keys
        .map((k) => `${k}=${String(metadata[k]).slice(0, 40)}`)
        .join(', ');
      parts.push(`· ${preview}`);
    }
  }
  return parts.join(' ');
}

function summarizeAcademicLog(
  action: string,
  entity: string,
  oldVals: Record<string, unknown> | null,
  newVals: Record<string, unknown> | null,
): string {
  const changedKeys = new Set([
    ...Object.keys(oldVals ?? {}),
    ...Object.keys(newVals ?? {}),
  ]);
  const keyPreview = [...changedKeys].slice(0, 4).join(', ');
  return keyPreview
    ? `${action} on ${entity} (${keyPreview})`
    : `${action} on ${entity}`;
}

export async function getAuditLogsWorkspace(
  tenantSlug: string,
  filters?: AuditLogsFilterInput,
): Promise<{ success: boolean; data?: AuditLogsWorkspaceData; error?: string }> {
  const auth = await authorizeServerAction({
    requestedTenantSlug: tenantSlug,
    permission: 'staff.directory.view',
  });

  if (!auth.ok || !auth.target.tenantId) {
    return { success: false, error: auth.ok ? 'Tenant context missing.' : auth.error };
  }

  if (!ADMIN_AUDIT_ROLES.has(auth.authContext.baseRole)) {
    return {
      success: false,
      error: 'Administrator privileges are required to view tenant audit logs.',
    };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, error: 'Database pool is unavailable.' };
  }

  const tenantId = auth.target.tenantId;
  const stream = filters?.stream ?? 'all';
  const search = typeof filters?.search === 'string' ? filters.search.trim().toLowerCase() : '';
  const entityTypeFilter =
    typeof filters?.entityType === 'string' && filters.entityType !== 'all'
      ? filters.entityType.trim()
      : '';
  const dateFrom =
    typeof filters?.dateFrom === 'string' && DATE_REGEX.test(filters.dateFrom.trim())
      ? filters.dateFrom.trim()
      : '';
  const dateTo =
    typeof filters?.dateTo === 'string' && DATE_REGEX.test(filters.dateTo.trim())
      ? filters.dateTo.trim()
      : '';
  const limit = Math.max(25, Math.min(300, Math.trunc(filters?.limit ?? 150)));

  try {
    const tablesRes = await pool.query<{
      has_platform: boolean;
      has_academic: boolean;
      has_ai: boolean;
    }>(
      `SELECT
         EXISTS (
           SELECT 1 FROM information_schema.tables
           WHERE table_schema = 'public' AND table_name = 'audit_logs'
         ) AS has_platform,
         EXISTS (
           SELECT 1 FROM information_schema.tables
           WHERE table_schema = 'public' AND table_name = 'academic_audit_logs'
         ) AS has_academic,
         EXISTS (
           SELECT 1 FROM information_schema.tables
           WHERE table_schema = 'public' AND table_name = 'ai_usage_logs'
         ) AS has_ai`,
    );

    const availableTables = {
      platform: Boolean(tablesRes.rows[0]?.has_platform),
      academic: Boolean(tablesRes.rows[0]?.has_academic),
      ai: Boolean(tablesRes.rows[0]?.has_ai),
    };

    const [
      platformStats,
      academicStats,
      aiStats,
      platformRowsRes,
      academicRowsRes,
      aiRowsRes,
    ] = await Promise.all([
      availableTables.platform
        ? pool.query<{ total: number; last24: number; actor_ids: string[] }>(
            `SELECT COUNT(*)::int AS total,
                    COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours')::int AS last24,
                    COALESCE(ARRAY_AGG(DISTINCT actor_id::text) FILTER (WHERE actor_id IS NOT NULL), ARRAY[]::text[]) AS actor_ids
               FROM public.audit_logs
              WHERE tenant_id = $1`,
            [tenantId],
          )
        : Promise.resolve({ rows: [{ total: 0, last24: 0, actor_ids: [] }] }),

      availableTables.academic
        ? pool.query<{ total: number; last24: number; actor_ids: string[] }>(
            `SELECT COUNT(*)::int AS total,
                    COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours')::int AS last24,
                    COALESCE(ARRAY_AGG(DISTINCT actor_id::text) FILTER (WHERE actor_id IS NOT NULL), ARRAY[]::text[]) AS actor_ids
               FROM public.academic_audit_logs
              WHERE tenant_id = $1`,
            [tenantId],
          )
        : Promise.resolve({ rows: [{ total: 0, last24: 0, actor_ids: [] }] }),

      availableTables.ai
        ? pool.query<{ total: number; last24: number; actor_ids: string[] }>(
            `SELECT COUNT(*)::int AS total,
                    COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours')::int AS last24,
                    COALESCE(ARRAY_AGG(DISTINCT user_id::text) FILTER (WHERE user_id IS NOT NULL), ARRAY[]::text[]) AS actor_ids
               FROM public.ai_usage_logs
              WHERE tenant_id = $1`,
            [tenantId],
          )
        : Promise.resolve({ rows: [{ total: 0, last24: 0, actor_ids: [] }] }),

      availableTables.platform && (stream === 'all' || stream === 'platform')
        ? pool.query<{
            id: string;
            actor_id: string | null;
            actor_name: string | null;
            actor_role: string | null;
            action: string;
            entity_type: string | null;
            entity_id: string | null;
            metadata: unknown;
            ip_address: string | null;
            created_at: string;
          }>(
            `SELECT al.id,
                    al.actor_id,
                    p.full_name AS actor_name,
                    p.role::text AS actor_role,
                    al.action,
                    al.entity_type,
                    al.entity_id,
                    al.metadata,
                    al.ip_address::text AS ip_address,
                    al.created_at::text AS created_at
               FROM public.audit_logs al
               LEFT JOIN public.profiles p ON p.id = al.actor_id
              WHERE al.tenant_id = $1
                AND ($2::date IS NULL OR al.created_at::date >= $2::date)
                AND ($3::date IS NULL OR al.created_at::date <= $3::date)
              ORDER BY al.created_at DESC
              LIMIT $4`,
            [tenantId, dateFrom || null, dateTo || null, limit],
          )
        : Promise.resolve({ rows: [] }),

      availableTables.academic && (stream === 'all' || stream === 'academic')
        ? pool.query<{
            id: string;
            actor_id: string | null;
            actor_name: string | null;
            actor_role: string | null;
            action: string;
            entity: string;
            entity_id: string | null;
            old_values: unknown;
            new_values: unknown;
            ip_address: string | null;
            created_at: string;
          }>(
            `SELECT aal.id,
                    aal.actor_id,
                    p.full_name AS actor_name,
                    p.role::text AS actor_role,
                    aal.action,
                    aal.entity,
                    aal.entity_id::text AS entity_id,
                    aal.old_values,
                    aal.new_values,
                    aal.ip_address::text AS ip_address,
                    aal.created_at::text AS created_at
               FROM public.academic_audit_logs aal
               LEFT JOIN public.profiles p ON p.id = aal.actor_id
              WHERE aal.tenant_id = $1
                AND ($2::date IS NULL OR aal.created_at::date >= $2::date)
                AND ($3::date IS NULL OR aal.created_at::date <= $3::date)
              ORDER BY aal.created_at DESC
              LIMIT $4`,
            [tenantId, dateFrom || null, dateTo || null, limit],
          )
        : Promise.resolve({ rows: [] }),

      availableTables.ai && (stream === 'all' || stream === 'ai')
        ? pool.query<{
            id: string;
            user_id: string | null;
            actor_name: string | null;
            actor_role: string | null;
            feature: string;
            model: string | null;
            subject_id: string | null;
            input_tokens: number | null;
            output_tokens: number | null;
            status: string;
            error_message: string | null;
            created_at: string;
          }>(
            `SELECT ai.id,
                    ai.user_id,
                    p.full_name AS actor_name,
                    p.role::text AS actor_role,
                    ai.feature,
                    ai.model,
                    ai.subject_id::text AS subject_id,
                    ai.input_tokens,
                    ai.output_tokens,
                    ai.status,
                    ai.error_message,
                    ai.created_at::text AS created_at
               FROM public.ai_usage_logs ai
               LEFT JOIN public.profiles p ON p.id = ai.user_id
              WHERE ai.tenant_id = $1
                AND ($2::date IS NULL OR ai.created_at::date >= $2::date)
                AND ($3::date IS NULL OR ai.created_at::date <= $3::date)
              ORDER BY ai.created_at DESC
              LIMIT $4`,
            [tenantId, dateFrom || null, dateTo || null, limit],
          )
        : Promise.resolve({ rows: [] }),
    ]);

    const merged: AuditLogEntry[] = [];

    for (const r of platformRowsRes.rows) {
      const metadata = asJsonRecord(r.metadata);
      const entityType = r.entity_type || 'system';
      merged.push({
        id: r.id,
        source: 'platform',
        action: r.action,
        entity_type: entityType,
        entity_id: r.entity_id,
        actor_id: r.actor_id,
        actor_name: r.actor_name?.trim() || (r.actor_id ? `User ${r.actor_id.slice(0, 8)}` : 'System'),
        actor_role: r.actor_role || 'system',
        ip_address: r.ip_address,
        summary: summarizePlatformLog(r.action, r.entity_type, r.entity_id, metadata),
        old_values: null,
        new_values: null,
        metadata,
        status: r.action.includes('fail') || r.action.includes('error') ? 'error' : 'success',
        created_at: r.created_at,
      });
    }

    for (const r of academicRowsRes.rows) {
      const oldValues = asJsonRecord(r.old_values);
      const newValues = asJsonRecord(r.new_values);
      merged.push({
        id: r.id,
        source: 'academic',
        action: r.action,
        entity_type: r.entity || 'academic',
        entity_id: r.entity_id,
        actor_id: r.actor_id,
        actor_name: r.actor_name?.trim() || (r.actor_id ? `User ${r.actor_id.slice(0, 8)}` : 'System'),
        actor_role: r.actor_role || 'staff',
        ip_address: r.ip_address,
        summary: summarizeAcademicLog(r.action, r.entity, oldValues, newValues),
        old_values: oldValues,
        new_values: newValues,
        metadata: null,
        status: 'success',
        created_at: r.created_at,
      });
    }

    for (const r of aiRowsRes.rows) {
      const inTok = Number(r.input_tokens ?? 0);
      const outTok = Number(r.output_tokens ?? 0);
      const statusNorm: AuditLogEntry['status'] =
        r.status === 'error'
          ? 'error'
          : r.status === 'rate_limited'
            ? 'rate_limited'
            : 'success';
      merged.push({
        id: r.id,
        source: 'ai',
        action: `ai.${r.feature}`,
        entity_type: 'ai_generation',
        entity_id: r.subject_id,
        actor_id: r.user_id,
        actor_name: r.actor_name?.trim() || (r.user_id ? `User ${r.user_id.slice(0, 8)}` : 'User'),
        actor_role: r.actor_role || 'staff',
        ip_address: null,
        summary: `${r.feature}${r.model ? ` (${r.model})` : ''} · ${inTok + outTok} tokens${
          r.error_message ? ` · ${r.error_message}` : ''
        }`,
        old_values: null,
        new_values: null,
        metadata: {
          feature: r.feature,
          model: r.model,
          input_tokens: inTok,
          output_tokens: outTok,
          subject_id: r.subject_id,
          error_message: r.error_message,
        },
        status: statusNorm,
        created_at: r.created_at,
      });
    }

    merged.sort((a, b) => b.created_at.localeCompare(a.created_at));

    const availableEntityTypes = Array.from(new Set(merged.map((m) => m.entity_type))).sort();

    const filtered = merged
      .filter((entry) => {
        if (entityTypeFilter && entry.entity_type !== entityTypeFilter) return false;
        if (!search) return true;
        return (
          entry.action.toLowerCase().includes(search) ||
          entry.entity_type.toLowerCase().includes(search) ||
          entry.actor_name.toLowerCase().includes(search) ||
          entry.summary.toLowerCase().includes(search) ||
          (entry.entity_id || '').toLowerCase().includes(search) ||
          (entry.ip_address || '').toLowerCase().includes(search)
        );
      })
      .slice(0, limit);

    const pStat = platformStats.rows[0] ?? { total: 0, last24: 0, actor_ids: [] };
    const aStat = academicStats.rows[0] ?? { total: 0, last24: 0, actor_ids: [] };
    const aiStat = aiStats.rows[0] ?? { total: 0, last24: 0, actor_ids: [] };

    const uniqueActors = new Set([
      ...(pStat.actor_ids ?? []),
      ...(aStat.actor_ids ?? []),
      ...(aiStat.actor_ids ?? []),
    ]);

    return {
      success: true,
      data: {
        logs: filtered,
        summary: {
          totalEvents: pStat.total + aStat.total + aiStat.total,
          last24hCount: pStat.last24 + aStat.last24 + aiStat.last24,
          platformEventsCount: pStat.total,
          academicChangesCount: aStat.total,
          aiOperationsCount: aiStat.total,
          uniqueActorsCount: uniqueActors.size,
        },
        availableEntityTypes,
        availableTables,
      },
    };
  } catch (err) {
    console.error('[getAuditLogsWorkspace]', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load audit logs workspace.',
    };
  }
}
