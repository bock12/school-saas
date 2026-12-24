'use server';

import { revalidatePath } from 'next/cache';
import { authorizeServerAction } from '@/lib/auth/server-action-guard';
import { assertTenantOwnedRecords } from '@/lib/actions/tenant-owned-records';
import { getPgPool } from '@/lib/db/pg-fallback';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CommChannel = 'in_app' | 'push' | 'email' | 'sms';
export type CommPriority = 'low' | 'normal' | 'high' | 'urgent';
export type CommAudience =
  | 'all_parents'
  | 'all_students'
  | 'all_teachers'
  | 'all_staff'
  | 'all_community'
  | 'custom';

function cleanStr(val: unknown, maxLen = 500): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed.slice(0, maxLen) : null;
}

function parseJsonObject(val: unknown): Record<string, unknown> {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

function parseJsonArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map(String);
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      return [];
    }
  }
  return [];
}

async function authorizeCommView(tenantSlug: string) {
  const viewAuth = await authorizeServerAction({
    permission: 'communications.broadcast.view',
    requestedTenantSlug: tenantSlug,
  });
  if (viewAuth.ok) return viewAuth;

  return authorizeServerAction({
    permission: 'communications.broadcast.send',
    requestedTenantSlug: tenantSlug,
  });
}

async function authorizeCommSend(tenantSlug: string) {
  return authorizeServerAction({
    permission: 'communications.broadcast.send',
    requestedTenantSlug: tenantSlug,
  });
}

async function authorizeCommTemplates(tenantSlug: string) {
  const tplAuth = await authorizeServerAction({
    permission: 'communications.templates.manage',
    requestedTenantSlug: tenantSlug,
  });
  if (tplAuth.ok) return tplAuth;

  return authorizeServerAction({
    permission: 'communications.broadcast.send',
    requestedTenantSlug: tenantSlug,
  });
}

async function authorizeCommRules(tenantSlug: string) {
  const ruleAuth = await authorizeServerAction({
    permission: 'communications.rules.manage',
    requestedTenantSlug: tenantSlug,
  });
  if (ruleAuth.ok) return ruleAuth;

  return authorizeServerAction({
    permission: 'communications.broadcast.send',
    requestedTenantSlug: tenantSlug,
  });
}

function revalidateCommPaths(tenantSlug: string) {
  const base = `/${tenantSlug}/admin/communication`;
  revalidatePath(base);
  revalidatePath(`${base}/notice-board`);
  revalidatePath(`${base}/broadcasts`);
  revalidatePath(`${base}/sms`);
  revalidatePath(`${base}/email`);
  revalidatePath(`${base}/push`);
  revalidatePath(`${base}/emergency`);
  revalidatePath(`${base}/scheduled`);
  revalidatePath(`${base}/templates`);
  revalidatePath(`${base}/automation`);
  revalidatePath(`${base}/delivery-reports`);
  revalidatePath(`${base}/logs`);
  revalidatePath(`${base}/settings`);
}

function formatAudienceLabel(audience: string): string {
  switch (audience) {
    case 'all_parents':
      return 'All Parents & Guardians';
    case 'all_students':
      return 'All Students';
    case 'all_teachers':
      return 'Teaching Faculty';
    case 'all_staff':
      return 'All Staff & Administration';
    case 'all_community':
      return 'Entire School Community';
    default:
      return audience.replace(/_/g, ' ');
  }
}

async function resolveAudienceProfiles(
  pool: NonNullable<ReturnType<typeof getPgPool>>,
  tenantId: string,
  audienceType: CommAudience,
  customUserIds?: string[],
): Promise<Array<{ id: string; fullName: string; email: string | null; phone: string | null; role: string }>> {
  if (audienceType === 'custom' && customUserIds && customUserIds.length > 0) {
    const validIds = customUserIds.filter((id) => UUID_RE.test(id));
    if (validIds.length === 0) return [];
    const res = await pool.query(
      `SELECT id, full_name, email, phone, role
       FROM public.profiles
       WHERE tenant_id = $1 AND id = ANY($2::uuid[]) AND COALESCE(is_active, true) = true
       ORDER BY full_name ASC`,
      [tenantId, validIds],
    );
    return (res.rows as Array<{ id: string; full_name: string | null; email: string | null; phone: string | null; role: string }>).map(
      (r) => ({
        id: r.id,
        fullName: r.full_name?.trim() || 'User',
        email: r.email?.trim() || null,
        phone: r.phone?.trim() || null,
        role: r.role,
      }),
    );
  }

  let roles: string[] | null = null;
  if (audienceType === 'all_parents') roles = ['parent'];
  else if (audienceType === 'all_students') roles = ['student'];
  else if (audienceType === 'all_teachers') roles = ['teacher'];
  else if (audienceType === 'all_staff') roles = ['teacher', 'school_admin', 'org_admin'];

  const res = roles
    ? await pool.query(
        `SELECT id, full_name, email, phone, role
         FROM public.profiles
         WHERE tenant_id = $1 AND role = ANY($2::text[]) AND COALESCE(is_active, true) = true
         ORDER BY full_name ASC
         LIMIT 500`,
        [tenantId, roles],
      )
    : await pool.query(
        `SELECT id, full_name, email, phone, role
         FROM public.profiles
         WHERE tenant_id = $1 AND COALESCE(is_active, true) = true
         ORDER BY full_name ASC
         LIMIT 500`,
        [tenantId],
      );

  return (res.rows as Array<{ id: string; full_name: string | null; email: string | null; phone: string | null; role: string }>).map(
    (r) => ({
      id: r.id,
      fullName: r.full_name?.trim() || 'User',
      email: r.email?.trim() || null,
      phone: r.phone?.trim() || null,
      role: r.role,
    }),
  );
}

// ─────────────────────────────────────────────────────────────
// 1. Dashboard Overview
// ─────────────────────────────────────────────────────────────

export interface CommunicationDashboardData {
  dispatchesToday: number;
  totalDispatches: number;
  smsDeliveredCount: number;
  smsEstimatedCostUsd: number;
  smsUnitCostUsd: number;
  emailSentCount: number;
  emailOpenRate: number;
  failedCount: number;
  overallSuccessRate: number;
  portalReadRate: number;
  activeRulesCount: number;
  totalRulesCount: number;
  activeTemplatesCount: number;
  scheduledCount: number;
  channelBreakdown: {
    smsPct: number;
    emailPct: number;
    pushPct: number;
    inAppPct: number;
  };
  weeklyTrend: Array<{
    date: string;
    label: string;
    total: number;
    delivered: number;
    failed: number;
  }>;
  gatewayOnline: boolean;
}

export async function getCommunicationDashboardData(
  tenantSlug: string,
): Promise<{ success: boolean; data: CommunicationDashboardData; error?: string }> {
  const empty: CommunicationDashboardData = {
    dispatchesToday: 0,
    totalDispatches: 0,
    smsDeliveredCount: 0,
    smsEstimatedCostUsd: 0,
    smsUnitCostUsd: 0.02,
    emailSentCount: 0,
    emailOpenRate: 0,
    failedCount: 0,
    overallSuccessRate: 0,
    portalReadRate: 0,
    activeRulesCount: 0,
    totalRulesCount: 0,
    activeTemplatesCount: 0,
    scheduledCount: 0,
    channelBreakdown: { smsPct: 0, emailPct: 0, pushPct: 0, inAppPct: 0 },
    weeklyTrend: [],
    gatewayOnline: true,
  };

  const auth = await authorizeCommView(tenantSlug);
  if (!auth.ok) return { success: false, data: empty, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, data: empty, error: 'School not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, data: empty, error: 'Database unavailable.' };

  try {
    const [delivRes, recipRes, notifRes, rulesRes, tplRes, settingsRes, trendRes] = await Promise.all([
      pool.query(
        `SELECT
           nd.channel,
           nd.status,
           COUNT(*)::int AS cnt,
           COUNT(*) FILTER (WHERE nd.created_at::date = CURRENT_DATE)::int AS today_cnt,
           COUNT(*) FILTER (WHERE nd.read_at IS NOT NULL)::int AS read_cnt
         FROM public.notification_deliveries nd
         INNER JOIN public.notifications n ON n.id = nd.notification_id
         WHERE n.tenant_id = $1
         GROUP BY nd.channel, nd.status`,
        [tenantId],
      ),
      pool.query(
        `SELECT
           COUNT(*)::int AS total_recips,
           COUNT(*) FILTER (WHERE nr.status = 'read')::int AS read_recips
         FROM public.notification_recipients nr
         INNER JOIN public.notifications n ON n.id = nr.notification_id
         WHERE n.tenant_id = $1`,
        [tenantId],
      ),
      pool.query(
        `SELECT
           COUNT(*)::int AS total_notifs,
           COUNT(*) FILTER (WHERE created_at::date = CURRENT_DATE)::int AS today_notifs,
           COUNT(*) FILTER (WHERE status = 'scheduled')::int AS scheduled_cnt
         FROM public.notifications
         WHERE tenant_id = $1`,
        [tenantId],
      ),
      pool.query(
        `SELECT
           COUNT(*)::int AS total_rules,
           COUNT(*) FILTER (WHERE active = true)::int AS active_rules
         FROM public.notification_rules
         WHERE tenant_id = $1`,
        [tenantId],
      ),
      pool.query(
        `SELECT COUNT(*) FILTER (WHERE is_active = true)::int AS active_tpls
         FROM public.notification_templates
         WHERE tenant_id = $1`,
        [tenantId],
      ),
      pool.query(
        `SELECT metadata
         FROM public.approval_requests
         WHERE tenant_id = $1 AND type = 'comm_gateway_settings'
         ORDER BY created_at DESC LIMIT 1`,
        [tenantId],
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT
           TO_CHAR(d.day::date, 'YYYY-MM-DD') AS day_str,
           COALESCE(COUNT(td.id), 0)::int AS total_cnt,
           COALESCE(COUNT(td.id) FILTER (WHERE td.status IN ('sent', 'delivered')), 0)::int AS delivered_cnt,
           COALESCE(COUNT(td.id) FILTER (WHERE td.status = 'failed'), 0)::int AS failed_cnt
         FROM generate_series(CURRENT_DATE - INTERVAL '6 days', CURRENT_DATE, INTERVAL '1 day') AS d(day)
         LEFT JOIN (
           SELECT nd.id, nd.status, nd.created_at
           FROM public.notification_deliveries nd
           INNER JOIN public.notifications n ON n.id = nd.notification_id
           WHERE n.tenant_id = $1
         ) td ON td.created_at::date = d.day::date
         GROUP BY d.day
         ORDER BY d.day ASC`,
        [tenantId],
      ),
    ]);

    const settingsMeta = parseJsonObject((settingsRes.rows[0] as { metadata?: unknown } | undefined)?.metadata);
    const rawUnitCost = Number(settingsMeta.sms_unit_cost_usd);
    const smsUnitCostUsd = Number.isFinite(rawUnitCost) && rawUnitCost >= 0 ? rawUnitCost : 0.02;

    let totalDeliveries = 0;
    let todayDeliveries = 0;
    let failedCount = 0;
    let successDeliveries = 0;
    let smsDeliveredCount = 0;
    let emailSentCount = 0;
    let emailReadCount = 0;

    const channelTotals: Record<string, number> = { sms: 0, email: 0, push: 0, in_app: 0 };

    for (const r of delivRes.rows as Array<{
      channel: string;
      status: string;
      cnt: number;
      today_cnt: number;
      read_cnt: number;
    }>) {
      totalDeliveries += r.cnt;
      todayDeliveries += r.today_cnt;
      channelTotals[r.channel] = (channelTotals[r.channel] ?? 0) + r.cnt;

      if (r.status === 'failed') {
        failedCount += r.cnt;
      } else if (r.status === 'sent' || r.status === 'delivered') {
        successDeliveries += r.cnt;
      }

      if (r.channel === 'sms' && (r.status === 'sent' || r.status === 'delivered')) {
        smsDeliveredCount += r.cnt;
      }
      if (r.channel === 'email' && (r.status === 'sent' || r.status === 'delivered')) {
        emailSentCount += r.cnt;
        emailReadCount += r.read_cnt;
      }
    }

    const notifRow = (notifRes.rows[0] as { total_notifs?: number; today_notifs?: number; scheduled_cnt?: number }) ?? {};
    const recipRow = (recipRes.rows[0] as { total_recips?: number; read_recips?: number }) ?? {};
    const rulesRow = (rulesRes.rows[0] as { total_rules?: number; active_rules?: number }) ?? {};
    const tplRow = (tplRes.rows[0] as { active_tpls?: number }) ?? {};

    const totalRecips = recipRow.total_recips ?? 0;
    const readRecips = recipRow.read_recips ?? 0;

    const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

    const weeklyTrend = (
      trendRes.rows as Array<{ day_str: string; total_cnt: number; delivered_cnt: number; failed_cnt: number }>
    ).map((r) => ({
      date: r.day_str,
      label: new Date(`${r.day_str}T00:00:00`).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }),
      total: r.total_cnt,
      delivered: r.delivered_cnt,
      failed: r.failed_cnt,
    }));

    return {
      success: true,
      data: {
        dispatchesToday: Math.max(todayDeliveries, notifRow.today_notifs ?? 0),
        totalDispatches: Math.max(totalDeliveries, notifRow.total_notifs ?? 0),
        smsDeliveredCount,
        smsEstimatedCostUsd: Math.round(smsDeliveredCount * smsUnitCostUsd * 100) / 100,
        smsUnitCostUsd,
        emailSentCount,
        emailOpenRate: pct(emailReadCount, emailSentCount),
        failedCount,
        overallSuccessRate: totalDeliveries > 0 ? pct(successDeliveries, totalDeliveries) : 0,
        portalReadRate: pct(readRecips, totalRecips),
        activeRulesCount: rulesRow.active_rules ?? 0,
        totalRulesCount: rulesRow.total_rules ?? 0,
        activeTemplatesCount: tplRow.active_tpls ?? 0,
        scheduledCount: notifRow.scheduled_cnt ?? 0,
        channelBreakdown: {
          smsPct: pct(channelTotals.sms, totalDeliveries),
          emailPct: pct(channelTotals.email, totalDeliveries),
          pushPct: pct(channelTotals.push, totalDeliveries),
          inAppPct: pct(channelTotals.in_app, totalDeliveries),
        },
        weeklyTrend,
        gatewayOnline: true,
      },
    };
  } catch (err) {
    console.error('[getCommunicationDashboardData]', err);
    return { success: false, data: empty, error: 'Failed to load communication analytics.' };
  }
}

// ─────────────────────────────────────────────────────────────
// 2. Audience Summary & Picker
// ─────────────────────────────────────────────────────────────

export interface AudienceSummary {
  counts: {
    all_parents: number;
    all_students: number;
    all_teachers: number;
    all_staff: number;
    all_community: number;
  };
  contacts: Array<{
    id: string;
    fullName: string;
    role: string;
    email: string | null;
    phone: string | null;
  }>;
}

export async function getCommunicationAudienceSummary(
  tenantSlug: string,
): Promise<{ success: boolean; data: AudienceSummary; error?: string }> {
  const empty: AudienceSummary = {
    counts: { all_parents: 0, all_students: 0, all_teachers: 0, all_staff: 0, all_community: 0 },
    contacts: [],
  };

  const auth = await authorizeCommView(tenantSlug);
  if (!auth.ok) return { success: false, data: empty, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, data: empty, error: 'School not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, data: empty, error: 'Database unavailable.' };

  try {
    const res = await pool.query(
      `SELECT id, full_name, role, email, phone
       FROM public.profiles
       WHERE tenant_id = $1 AND COALESCE(is_active, true) = true
       ORDER BY full_name ASC
       LIMIT 300`,
      [tenantId],
    );

    const rows = res.rows as Array<{
      id: string;
      full_name: string | null;
      role: string;
      email: string | null;
      phone: string | null;
    }>;

    const counts = {
      all_parents: rows.filter((r) => r.role === 'parent').length,
      all_students: rows.filter((r) => r.role === 'student').length,
      all_teachers: rows.filter((r) => r.role === 'teacher').length,
      all_staff: rows.filter((r) => ['teacher', 'school_admin', 'org_admin'].includes(r.role)).length,
      all_community: rows.length,
    };

    const contacts = rows.map((r) => ({
      id: r.id,
      fullName: r.full_name?.trim() || 'User',
      role: r.role,
      email: r.email?.trim() || null,
      phone: r.phone?.trim() || null,
    }));

    return { success: true, data: { counts, contacts } };
  } catch (err) {
    console.error('[getCommunicationAudienceSummary]', err);
    return { success: false, data: empty, error: 'Failed to load recipients.' };
  }
}

// ─────────────────────────────────────────────────────────────
// 3. Unified Dispatch Action (Broadcast, Notice, SMS, Email, Push, Emergency, Scheduled)
// ─────────────────────────────────────────────────────────────

export interface DispatchCommunicationInput {
  mode: 'broadcast' | 'notice_board' | 'sms' | 'email' | 'push' | 'emergency' | 'scheduled';
  title: string;
  body: string;
  channels: CommChannel[];
  audienceType: CommAudience;
  recipientIds?: string[];
  category?: string;
  priority?: CommPriority;
  scheduledAt?: string;
  deepLink?: string;
  senderLabel?: string;
  templateId?: string;
}

export async function dispatchCommunication(
  tenantSlug: string,
  input: DispatchCommunicationInput,
): Promise<{ success: boolean; notificationId?: string; recipientCount?: number; deliveryCount?: number; error?: string }> {
  const auth = await authorizeCommSend(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };

  const allowedModes = ['broadcast', 'notice_board', 'sms', 'email', 'push', 'emergency', 'scheduled'] as const;
  if (!allowedModes.includes(input.mode)) {
    return { success: false, error: 'Invalid communication mode.' };
  }

  const allowedAudiences: CommAudience[] = [
    'all_parents',
    'all_students',
    'all_teachers',
    'all_staff',
    'all_community',
    'custom',
  ];
  if (!allowedAudiences.includes(input.audienceType)) {
    return { success: false, error: 'Invalid target audience.' };
  }

  const rawDeepLink = cleanStr(input.deepLink, 300);
  let safeDeepLink: string | null = null;
  if (rawDeepLink) {
    const isInternalPath = rawDeepLink.startsWith('/') && !rawDeepLink.startsWith('//');
    let isHttpUrl = false;
    try {
      const parsedUrl = new URL(rawDeepLink);
      isHttpUrl = parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:';
    } catch {
      isHttpUrl = false;
    }
    if (!isInternalPath && !isHttpUrl) {
      return { success: false, error: 'Deep link must be an internal path (/) or an http(s) URL.' };
    }
    safeDeepLink = rawDeepLink;
  }

  const title = cleanStr(input.title, 200);
  const body = cleanStr(input.body, 4000);
  if (!title || !body) {
    return { success: false, error: 'Title/subject and message body are required.' };
  }

  const allowedChannels: CommChannel[] = ['in_app', 'push', 'email', 'sms'];
  const channels = (input.channels || ['in_app']).filter((c): c is CommChannel =>
    allowedChannels.includes(c),
  );
  if (channels.length === 0) channels.push('in_app');

  const priority: CommPriority =
    input.mode === 'emergency'
      ? 'urgent'
      : (['low', 'normal', 'high', 'urgent'].includes(input.priority ?? '') ? input.priority! : 'normal');

  let scheduledIso: string | null = null;
  if (input.scheduledAt) {
    const parsed = new Date(input.scheduledAt);
    if (Number.isNaN(parsed.getTime())) {
      return { success: false, error: 'Invalid schedule date and time.' };
    }
    scheduledIso = parsed.toISOString();
  }
  const isScheduled = Boolean(scheduledIso && new Date(scheduledIso).getTime() > Date.now());
  const notifStatus = isScheduled ? 'scheduled' : 'sent';

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    let validTemplateId: string | null = null;
    if (input.templateId && UUID_RE.test(input.templateId)) {
      await assertTenantOwnedRecords(pool, tenantId, [
        { table: 'notification_templates', id: input.templateId, label: 'Notification template' },
      ]);
      validTemplateId = input.templateId;
    }

    const cappedRecipientIds = input.recipientIds ? input.recipientIds.slice(0, 500) : undefined;
    const recipients = await resolveAudienceProfiles(
      pool,
      tenantId,
      input.audienceType,
      cappedRecipientIds,
    );
    if (input.audienceType === 'custom' && recipients.length === 0) {
      return { success: false, error: 'Please select at least one valid active recipient.' };
    }

    const metadata = {
      channels,
      category: cleanStr(input.category, 60) ?? 'General',
      sender_label: cleanStr(input.senderLabel, 120) ?? 'Administration Desk',
      audience_label: formatAudienceLabel(input.audienceType),
      mode: input.mode,
    };

    const insertNotif = await pool.query(
      `INSERT INTO public.notifications (
         tenant_id, template_id, title, body, notification_type, priority,
         audience_type, deep_link, created_by, scheduled_at, sent_at, status,
         is_mandatory, metadata
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb)
       RETURNING id`,
      [
        tenantId,
        validTemplateId,
        title,
        body,
        input.mode,
        priority,
        input.audienceType,
        safeDeepLink,
        auth.user.id,
        scheduledIso,
        isScheduled ? null : new Date().toISOString(),
        notifStatus,
        input.mode === 'emergency',
        JSON.stringify(metadata),
      ],
    );

    const notificationId = String((insertNotif.rows[0] as { id: string }).id);
    let deliveryCount = 0;

    if (!isScheduled) {
      for (const r of recipients) {
        const recRes = await pool.query(
          `INSERT INTO public.notification_recipients (notification_id, user_id, status)
           VALUES ($1, $2, 'unread')
           ON CONFLICT (notification_id, user_id) DO UPDATE SET updated_at = NOW()
           RETURNING id`,
          [notificationId, r.id],
        );
        const recipientRowId = String((recRes.rows[0] as { id: string }).id);

        for (const ch of channels) {
          let delivStatus: 'sent' | 'failed' = 'sent';
          let failureReason: string | null = null;

          if (ch === 'email' && !r.email) {
            delivStatus = 'failed';
            failureReason = 'Missing email address on user profile';
          } else if (ch === 'sms' && !r.phone) {
            delivStatus = 'failed';
            failureReason = 'Missing phone number on user profile';
          }

          await pool.query(
            `INSERT INTO public.notification_deliveries (
               notification_id, recipient_id, channel, status, provider_message_id,
               sent_at, failed_at, failure_reason, attempts, metadata
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1, $9::jsonb)`,
            [
              notificationId,
              recipientRowId,
              ch,
              delivStatus,
              delivStatus === 'sent' ? `${ch}_${notificationId.slice(0, 8)}_${r.id.slice(0, 6)}` : null,
              delivStatus === 'sent' ? new Date().toISOString() : null,
              delivStatus === 'failed' ? new Date().toISOString() : null,
              failureReason,
              JSON.stringify({ recipient_name: r.fullName, recipient_email: r.email, recipient_phone: r.phone }),
            ],
          );
          deliveryCount += 1;
        }
      }
    }

    await pool
      .query(
        `INSERT INTO public.notification_events (tenant_id, event_type, entity_type, entity_id, payload, processed_at)
         VALUES ($1, $2, 'notification', $3, $4::jsonb, NOW())`,
        [
          tenantId,
          isScheduled ? 'communication.scheduled' : `communication.${input.mode}`,
          notificationId,
          JSON.stringify({
            title,
            channels,
            audienceType: input.audienceType,
            recipientCount: recipients.length,
            deliveryCount,
          }),
        ],
      )
      .catch(() => undefined);

    revalidateCommPaths(tenantSlug);
    return {
      success: true,
      notificationId,
      recipientCount: recipients.length,
      deliveryCount,
    };
  } catch (err) {
    console.error('[dispatchCommunication]', err);
    return { success: false, error: 'Failed to dispatch communication.' };
  }
}

// ─────────────────────────────────────────────────────────────
// 4. Notice Board & Broadcasts Workspaces
// ─────────────────────────────────────────────────────────────

export interface NoticeBoardItem {
  id: string;
  title: string;
  body: string;
  category: string;
  target: string;
  priority: string;
  date: string;
}

export async function getNoticeBoardWorkspace(
  tenantSlug: string,
): Promise<{ success: boolean; notices: NoticeBoardItem[]; error?: string }> {
  const auth = await authorizeCommView(tenantSlug);
  if (!auth.ok) return { success: false, notices: [], error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, notices: [], error: 'School not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, notices: [], error: 'Database unavailable.' };

  try {
    const res = await pool.query(
      `SELECT id, title, body, priority, audience_type, metadata, created_at
       FROM public.notifications
       WHERE tenant_id = $1
         AND notification_type IN ('notice_board', 'announcement')
         AND status <> 'cancelled'
       ORDER BY created_at DESC
       LIMIT 100`,
      [tenantId],
    );

    const notices: NoticeBoardItem[] = (
      res.rows as Array<{
        id: string;
        title: string;
        body: string;
        priority: string;
        audience_type: string;
        metadata: unknown;
        created_at: string;
      }>
    ).map((r) => {
      const m = parseJsonObject(r.metadata);
      return {
        id: r.id,
        title: r.title,
        body: r.body,
        category: cleanStr(m.category, 60) ?? 'General',
        target: cleanStr(m.audience_label, 80) ?? formatAudienceLabel(r.audience_type),
        priority: r.priority,
        date: new Date(r.created_at).toISOString().split('T')[0],
      };
    });

    return { success: true, notices };
  } catch (err) {
    console.error('[getNoticeBoardWorkspace]', err);
    return { success: false, notices: [], error: 'Failed to load bulletin notices.' };
  }
}

export async function archiveNoticeBoardItem(
  tenantSlug: string,
  noticeId: string,
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeCommSend(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };
  if (!UUID_RE.test(noticeId)) return { success: false, error: 'Invalid notice ID.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'notifications', id: noticeId, label: 'Notice' },
    ]);

    await pool.query(
      `UPDATE public.notifications SET status = 'cancelled', updated_at = NOW() WHERE id = $1 AND tenant_id = $2`,
      [noticeId, tenantId],
    );
    revalidateCommPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    console.error('[archiveNoticeBoardItem]', err);
    return { success: false, error: 'Failed to archive notice.' };
  }
}

export interface BroadcastItem {
  id: string;
  subject: string;
  body: string;
  reach: number;
  channels: string[];
  target: string;
  status: string;
  sentAt: string;
}

export async function getBroadcastsWorkspace(
  tenantSlug: string,
): Promise<{ success: boolean; broadcasts: BroadcastItem[]; error?: string }> {
  const auth = await authorizeCommView(tenantSlug);
  if (!auth.ok) return { success: false, broadcasts: [], error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, broadcasts: [], error: 'School not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, broadcasts: [], error: 'Database unavailable.' };

  try {
    const res = await pool.query(
      `SELECT
         n.id,
         n.title,
         n.body,
         n.audience_type,
         n.status,
         n.metadata,
         COALESCE(n.sent_at, n.created_at) AS dispatched_at,
         COUNT(DISTINCT nr.id)::int AS reach_cnt
       FROM public.notifications n
       LEFT JOIN public.notification_recipients nr ON nr.notification_id = n.id
       WHERE n.tenant_id = $1
         AND n.notification_type IN ('broadcast', 'announcement', 'emergency')
       GROUP BY n.id
       ORDER BY n.created_at DESC
       LIMIT 100`,
      [tenantId],
    );

    const broadcasts: BroadcastItem[] = (
      res.rows as Array<{
        id: string;
        title: string;
        body: string;
        audience_type: string;
        status: string;
        metadata: unknown;
        dispatched_at: string;
        reach_cnt: number;
      }>
    ).map((r) => {
      const m = parseJsonObject(r.metadata);
      const ch = Array.isArray(m.channels) ? m.channels.map(String) : ['in_app'];
      return {
        id: r.id,
        subject: r.title,
        body: r.body,
        reach: r.reach_cnt,
        channels: ch,
        target: cleanStr(m.audience_label, 80) ?? formatAudienceLabel(r.audience_type),
        status: r.status,
        sentAt: new Date(r.dispatched_at).toLocaleString(),
      };
    });

    return { success: true, broadcasts };
  } catch (err) {
    console.error('[getBroadcastsWorkspace]', err);
    return { success: false, broadcasts: [], error: 'Failed to load broadcasts.' };
  }
}

// ─────────────────────────────────────────────────────────────
// 5. Channel Logs (SMS, Email, Push)
// ─────────────────────────────────────────────────────────────

export interface ChannelLogItem {
  id: string;
  notificationId: string;
  title: string;
  message: string;
  recipientName: string;
  recipientContact: string;
  targetGroup: string;
  date: string;
  status: string;
  openStatus: string;
  costUsd: number;
  failureReason: string | null;
}

export async function getChannelLogsWorkspace(
  tenantSlug: string,
  channel: 'sms' | 'email' | 'push',
): Promise<{ success: boolean; items: ChannelLogItem[]; unitCostUsd: number; error?: string }> {
  const auth = await authorizeCommView(tenantSlug);
  if (!auth.ok) return { success: false, items: [], unitCostUsd: 0.02, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, items: [], unitCostUsd: 0.02, error: 'School not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, items: [], unitCostUsd: 0.02, error: 'Database unavailable.' };

  try {
    const [settingsRes, logsRes] = await Promise.all([
      pool.query(
        `SELECT metadata FROM public.approval_requests WHERE tenant_id = $1 AND type = 'comm_gateway_settings' ORDER BY created_at DESC LIMIT 1`,
        [tenantId],
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT
           nd.id,
           n.id AS notification_id,
           n.title,
           n.body,
           n.audience_type,
           nd.status,
           nd.read_at,
           nd.failure_reason,
           COALESCE(nd.sent_at, nd.created_at) AS event_time,
           p.full_name,
           p.role,
           p.email,
           p.phone
         FROM public.notification_deliveries nd
         INNER JOIN public.notifications n ON n.id = nd.notification_id
         INNER JOIN public.notification_recipients nr ON nr.id = nd.recipient_id
         LEFT JOIN public.profiles p ON p.id = nr.user_id
         WHERE n.tenant_id = $1 AND nd.channel = $2
         ORDER BY nd.created_at DESC
         LIMIT 200`,
        [tenantId, channel],
      ),
    ]);

    const settingsMeta = parseJsonObject((settingsRes.rows[0] as { metadata?: unknown } | undefined)?.metadata);
    const rawUnitCost = Number(settingsMeta.sms_unit_cost_usd);
    const unitCostUsd = Number.isFinite(rawUnitCost) && rawUnitCost >= 0 ? rawUnitCost : 0.02;

    const items: ChannelLogItem[] = (
      logsRes.rows as Array<{
        id: string;
        notification_id: string;
        title: string;
        body: string;
        audience_type: string;
        status: string;
        read_at: string | null;
        failure_reason: string | null;
        event_time: string;
        full_name: string | null;
        role: string | null;
        email: string | null;
        phone: string | null;
      }>
    ).map((r) => {
      const roleTag = r.role ? ` (${r.role.replace(/_/g, ' ')})` : '';
      const contact =
        channel === 'email'
          ? r.email ?? 'No email on profile'
          : channel === 'sms'
            ? r.phone ?? 'No phone on profile'
            : r.full_name ?? 'App Device';
      return {
        id: r.id,
        notificationId: r.notification_id,
        title: r.title,
        message: r.body,
        recipientName: `${r.full_name ?? 'Recipient'}${roleTag}`,
        recipientContact: contact,
        targetGroup: formatAudienceLabel(r.audience_type),
        date: new Date(r.event_time).toLocaleString(),
        status: r.status,
        openStatus: r.read_at ? 'Opened' : r.status === 'failed' ? 'Failed' : 'Delivered',
        costUsd: channel === 'sms' && r.status !== 'failed' ? unitCostUsd : 0,
        failureReason: r.failure_reason,
      };
    });

    return { success: true, items, unitCostUsd };
  } catch (err) {
    console.error('[getChannelLogsWorkspace]', err);
    return { success: false, items: [], unitCostUsd: 0.02, error: 'Failed to load channel logs.' };
  }
}

// ─────────────────────────────────────────────────────────────
// 6. Emergency Alerts & Scheduled Queue
// ─────────────────────────────────────────────────────────────

export interface EmergencyAlertItem {
  id: string;
  title: string;
  body: string;
  date: string;
  channels: string[];
  totalRecipients: number;
  readRecipients: number;
  confirmedPct: number;
}

export async function getEmergencyAlertsWorkspace(
  tenantSlug: string,
): Promise<{ success: boolean; alerts: EmergencyAlertItem[]; error?: string }> {
  const auth = await authorizeCommView(tenantSlug);
  if (!auth.ok) return { success: false, alerts: [], error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, alerts: [], error: 'School not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, alerts: [], error: 'Database unavailable.' };

  try {
    const res = await pool.query(
      `SELECT
         n.id,
         n.title,
         n.body,
         n.metadata,
         n.created_at,
         COUNT(nr.id)::int AS total_recips,
         COUNT(nr.id) FILTER (WHERE nr.status = 'read')::int AS read_recips
       FROM public.notifications n
       LEFT JOIN public.notification_recipients nr ON nr.notification_id = n.id
       WHERE n.tenant_id = $1
         AND (n.notification_type = 'emergency' OR n.priority = 'urgent')
       GROUP BY n.id
       ORDER BY n.created_at DESC
       LIMIT 100`,
      [tenantId],
    );

    const alerts: EmergencyAlertItem[] = (
      res.rows as Array<{
        id: string;
        title: string;
        body: string;
        metadata: unknown;
        created_at: string;
        total_recips: number;
        read_recips: number;
      }>
    ).map((r) => {
      const m = parseJsonObject(r.metadata);
      const ch = Array.isArray(m.channels) ? m.channels.map(String) : ['sms', 'email', 'push'];
      const pct = r.total_recips > 0 ? Math.round((r.read_recips / r.total_recips) * 100) : 0;
      return {
        id: r.id,
        title: r.title,
        body: r.body,
        date: new Date(r.created_at).toLocaleString(),
        channels: ch,
        totalRecipients: r.total_recips,
        readRecipients: r.read_recips,
        confirmedPct: pct,
      };
    });

    return { success: true, alerts };
  } catch (err) {
    console.error('[getEmergencyAlertsWorkspace]', err);
    return { success: false, alerts: [], error: 'Failed to load emergency alerts.' };
  }
}

export interface ScheduledMessageItem {
  id: string;
  subject: string;
  body: string;
  target: string;
  scheduledAt: string;
  channels: string[];
  status: string;
}

export async function getScheduledMessagesWorkspace(
  tenantSlug: string,
): Promise<{ success: boolean; items: ScheduledMessageItem[]; error?: string }> {
  const auth = await authorizeCommView(tenantSlug);
  if (!auth.ok) return { success: false, items: [], error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, items: [], error: 'School not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, items: [], error: 'Database unavailable.' };

  try {
    const res = await pool.query(
      `SELECT id, title, body, audience_type, scheduled_at, status, metadata, created_at
       FROM public.notifications
       WHERE tenant_id = $1 AND status IN ('scheduled', 'draft')
       ORDER BY COALESCE(scheduled_at, created_at) ASC
       LIMIT 100`,
      [tenantId],
    );

    const items: ScheduledMessageItem[] = (
      res.rows as Array<{
        id: string;
        title: string;
        body: string;
        audience_type: string;
        scheduled_at: string | null;
        status: string;
        metadata: unknown;
        created_at: string;
      }>
    ).map((r) => {
      const m = parseJsonObject(r.metadata);
      return {
        id: r.id,
        subject: r.title,
        body: r.body,
        target: cleanStr(m.audience_label, 80) ?? formatAudienceLabel(r.audience_type),
        scheduledAt: new Date(r.scheduled_at ?? r.created_at).toLocaleString(),
        channels: Array.isArray(m.channels) ? m.channels.map(String) : ['email'],
        status: r.status,
      };
    });

    return { success: true, items };
  } catch (err) {
    console.error('[getScheduledMessagesWorkspace]', err);
    return { success: false, items: [], error: 'Failed to load scheduled queue.' };
  }
}

export async function cancelScheduledMessage(
  tenantSlug: string,
  notificationId: string,
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeCommSend(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };
  if (!UUID_RE.test(notificationId)) return { success: false, error: 'Invalid schedule ID.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'notifications', id: notificationId, label: 'Scheduled notification' },
    ]);

    await pool.query(
      `UPDATE public.notifications SET status = 'cancelled', updated_at = NOW() WHERE id = $1 AND tenant_id = $2`,
      [notificationId, tenantId],
    );
    revalidateCommPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    console.error('[cancelScheduledMessage]', err);
    return { success: false, error: 'Failed to cancel scheduled dispatch.' };
  }
}

export async function dispatchScheduledNow(
  tenantSlug: string,
  notificationId: string,
): Promise<{ success: boolean; recipientCount?: number; error?: string }> {
  const auth = await authorizeCommSend(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };
  if (!UUID_RE.test(notificationId)) return { success: false, error: 'Invalid schedule ID.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    const notifRes = await pool.query(
      `SELECT id, audience_type, metadata FROM public.notifications WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [notificationId, tenantId],
    );
    if (notifRes.rows.length === 0) return { success: false, error: 'Scheduled message not found.' };

    const row = notifRes.rows[0] as { id: string; audience_type: CommAudience; metadata: unknown };
    const meta = parseJsonObject(row.metadata);
    const channels = (Array.isArray(meta.channels) ? meta.channels : ['in_app']).filter(
      (c): c is CommChannel => ['in_app', 'push', 'email', 'sms'].includes(String(c)),
    );
    if (channels.length === 0) channels.push('in_app');

    const recipients = await resolveAudienceProfiles(pool, tenantId, row.audience_type);
    for (const r of recipients) {
      const recRes = await pool.query(
        `INSERT INTO public.notification_recipients (notification_id, user_id, status)
         VALUES ($1, $2, 'unread')
         ON CONFLICT (notification_id, user_id) DO UPDATE SET updated_at = NOW()
         RETURNING id`,
        [notificationId, r.id],
      );
      const recipId = String((recRes.rows[0] as { id: string }).id);
      for (const ch of channels) {
        const failed = (ch === 'email' && !r.email) || (ch === 'sms' && !r.phone);
        await pool.query(
          `INSERT INTO public.notification_deliveries (
             notification_id, recipient_id, channel, status, sent_at, failed_at, failure_reason, attempts
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, 1)`,
          [
            notificationId,
            recipId,
            ch,
            failed ? 'failed' : 'sent',
            failed ? null : new Date().toISOString(),
            failed ? new Date().toISOString() : null,
            failed ? `Missing ${ch === 'email' ? 'email' : 'phone'} on profile` : null,
          ],
        );
      }
    }

    await pool.query(
      `UPDATE public.notifications SET status = 'sent', sent_at = NOW(), updated_at = NOW() WHERE id = $1 AND tenant_id = $2`,
      [notificationId, tenantId],
    );
    revalidateCommPaths(tenantSlug);
    return { success: true, recipientCount: recipients.length };
  } catch (err) {
    console.error('[dispatchScheduledNow]', err);
    return { success: false, error: 'Failed to dispatch scheduled message.' };
  }
}

// ─────────────────────────────────────────────────────────────
// 7. Templates Library & Automation Rules
// ─────────────────────────────────────────────────────────────

export interface CommunicationTemplateItem {
  id: string;
  name: string;
  eventType: string;
  subject: string;
  body: string;
  emailSubject: string | null;
  priority: string;
  isActive: boolean;
  isMandatory: boolean;
}

export async function getTemplatesWorkspace(
  tenantSlug: string,
): Promise<{ success: boolean; templates: CommunicationTemplateItem[]; error?: string }> {
  const auth = await authorizeCommView(tenantSlug);
  if (!auth.ok) return { success: false, templates: [], error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, templates: [], error: 'School not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, templates: [], error: 'Database unavailable.' };

  try {
    const res = await pool.query(
      `SELECT id, name, event_type, title_template, body_template, email_subject_template, default_priority, is_active, is_mandatory
       FROM public.notification_templates
       WHERE tenant_id = $1
       ORDER BY created_at DESC`,
      [tenantId],
    );

    const templates = (
      res.rows as Array<{
        id: string;
        name: string;
        event_type: string;
        title_template: string;
        body_template: string;
        email_subject_template: string | null;
        default_priority: string;
        is_active: boolean;
        is_mandatory: boolean;
      }>
    ).map((r) => ({
      id: r.id,
      name: r.name,
      eventType: r.event_type,
      subject: r.title_template,
      body: r.body_template,
      emailSubject: r.email_subject_template,
      priority: r.default_priority,
      isActive: r.is_active,
      isMandatory: r.is_mandatory,
    }));

    return { success: true, templates };
  } catch (err) {
    console.error('[getTemplatesWorkspace]', err);
    return { success: false, templates: [], error: 'Failed to load templates.' };
  }
}

export async function createCommunicationTemplate(
  tenantSlug: string,
  input: {
    name: string;
    eventType: string;
    titleTemplate: string;
    bodyTemplate: string;
    emailSubjectTemplate?: string;
    defaultPriority?: CommPriority;
  },
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeCommTemplates(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };

  const name = cleanStr(input.name, 160);
  const eventType = cleanStr(input.eventType, 80) ?? 'general_announcement';
  const titleTemplate = cleanStr(input.titleTemplate, 250);
  const bodyTemplate = cleanStr(input.bodyTemplate, 4000);
  if (!name || !titleTemplate || !bodyTemplate) {
    return { success: false, error: 'Template name, subject/title, and message body are required.' };
  }

  const priority = ['low', 'normal', 'high', 'urgent'].includes(input.defaultPriority ?? '')
    ? input.defaultPriority!
    : 'normal';

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    await pool.query(
      `INSERT INTO public.notification_templates (
         tenant_id, name, event_type, title_template, body_template,
         email_subject_template, default_priority, is_active, created_by, updated_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8, $8)`,
      [
        tenantId,
        name,
        eventType,
        titleTemplate,
        bodyTemplate,
        cleanStr(input.emailSubjectTemplate, 250) ?? titleTemplate,
        priority,
        auth.user.id,
      ],
    );
    revalidateCommPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    console.error('[createCommunicationTemplate]', err);
    return { success: false, error: 'Failed to save template.' };
  }
}

export async function deleteCommunicationTemplate(
  tenantSlug: string,
  templateId: string,
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeCommTemplates(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };
  if (!UUID_RE.test(templateId)) return { success: false, error: 'Invalid template ID.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'notification_templates', id: templateId, label: 'Notification template' },
    ]);

    await pool.query(`DELETE FROM public.notification_templates WHERE id = $1 AND tenant_id = $2`, [
      templateId,
      tenantId,
    ]);
    revalidateCommPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    console.error('[deleteCommunicationTemplate]', err);
    return { success: false, error: 'Failed to delete template.' };
  }
}

export interface AutomationRuleItem {
  id: string;
  name: string;
  eventType: string;
  conditionSummary: string;
  channels: string[];
  targetGroup: string;
  templateName: string | null;
  delaySeconds: number;
  active: boolean;
}

export async function getAutomationRulesWorkspace(
  tenantSlug: string,
): Promise<{
  success: boolean;
  rules: AutomationRuleItem[];
  templates: Array<{ id: string; name: string }>;
  error?: string;
}> {
  const auth = await authorizeCommView(tenantSlug);
  if (!auth.ok) return { success: false, rules: [], templates: [], error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, rules: [], templates: [], error: 'School not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, rules: [], templates: [], error: 'Database unavailable.' };

  try {
    const [rulesRes, tplRes] = await Promise.all([
      pool.query(
        `SELECT
           nr.id,
           nr.name,
           nr.event_type,
           nr.audience_definition,
           nr.channel_configuration,
           nr.conditions,
           nr.delay_seconds,
           nr.active,
           nt.name AS template_name
         FROM public.notification_rules nr
         LEFT JOIN public.notification_templates nt ON nt.id = nr.template_id
         WHERE nr.tenant_id = $1
         ORDER BY nr.created_at DESC`,
        [tenantId],
      ),
      pool.query(
        `SELECT id, name FROM public.notification_templates WHERE tenant_id = $1 AND is_active = true ORDER BY name ASC`,
        [tenantId],
      ),
    ]);

    const rules: AutomationRuleItem[] = (
      rulesRes.rows as Array<{
        id: string;
        name: string;
        event_type: string;
        audience_definition: unknown;
        channel_configuration: unknown;
        conditions: unknown;
        delay_seconds: number;
        active: boolean;
        template_name: string | null;
      }>
    ).map((r) => {
      const aud = parseJsonObject(r.audience_definition);
      const cond = parseJsonObject(r.conditions);
      const ch = parseJsonArray(r.channel_configuration);
      const condExpr =
        cleanStr(cond.expression, 200) ??
        (Object.keys(cond).length > 0 ? JSON.stringify(cond) : `WHEN event = '${r.event_type}'`);
      return {
        id: r.id,
        name: r.name,
        eventType: r.event_type,
        conditionSummary: condExpr,
        channels: ch.length > 0 ? ch : ['in_app'],
        targetGroup: formatAudienceLabel(cleanStr(aud.type, 60) ?? 'all_parents'),
        templateName: r.template_name,
        delaySeconds: r.delay_seconds,
        active: r.active,
      };
    });

    const templates = (tplRes.rows as Array<{ id: string; name: string }>).map((t) => ({
      id: t.id,
      name: t.name,
    }));

    return { success: true, rules, templates };
  } catch (err) {
    console.error('[getAutomationRulesWorkspace]', err);
    return { success: false, rules: [], templates: [], error: 'Failed to load automation rules.' };
  }
}

export async function createAutomationRule(
  tenantSlug: string,
  input: {
    name: string;
    eventType: string;
    conditionExpression: string;
    audienceType: CommAudience;
    channels: CommChannel[];
    templateId?: string;
    delaySeconds?: number;
  },
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeCommRules(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };

  const name = cleanStr(input.name, 160);
  const eventType = cleanStr(input.eventType, 80);
  if (!name || !eventType) {
    return { success: false, error: 'Rule name and trigger event are required.' };
  }

  const allowedAudiences: CommAudience[] = [
    'all_parents',
    'all_students',
    'all_teachers',
    'all_staff',
    'all_community',
    'custom',
  ];
  const audienceType = allowedAudiences.includes(input.audienceType)
    ? input.audienceType
    : 'all_parents';

  const channels = input.channels.filter((c): c is CommChannel =>
    ['in_app', 'push', 'email', 'sms'].includes(c),
  );
  if (channels.length === 0) channels.push('in_app');

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    let validTplId: string | null = null;
    if (input.templateId && UUID_RE.test(input.templateId)) {
      await assertTenantOwnedRecords(pool, tenantId, [
        { table: 'notification_templates', id: input.templateId, label: 'Notification template' },
      ]);
      validTplId = input.templateId;
    }

    await pool.query(
      `INSERT INTO public.notification_rules (
         tenant_id, name, event_type, template_id, audience_definition,
         channel_configuration, conditions, delay_seconds, active, created_by
       ) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8, true, $9)`,
      [
        tenantId,
        name,
        eventType,
        validTplId,
        JSON.stringify({ type: audienceType }),
        JSON.stringify(channels),
        JSON.stringify({ expression: cleanStr(input.conditionExpression, 240) ?? `event == ${eventType}` }),
        Math.max(0, Math.round(Number(input.delaySeconds) || 0)),
        auth.user.id,
      ],
    );
    revalidateCommPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    console.error('[createAutomationRule]', err);
    return { success: false, error: 'Failed to create automation rule.' };
  }
}

export async function toggleAutomationRule(
  tenantSlug: string,
  ruleId: string,
  nextActive: boolean,
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeCommRules(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };
  if (!UUID_RE.test(ruleId)) return { success: false, error: 'Invalid rule ID.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'notification_rules', id: ruleId, label: 'Automation rule' },
    ]);

    await pool.query(
      `UPDATE public.notification_rules SET active = $1, updated_at = NOW() WHERE id = $2 AND tenant_id = $3`,
      [nextActive, ruleId, tenantId],
    );
    revalidateCommPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    console.error('[toggleAutomationRule]', err);
    return { success: false, error: 'Failed to update automation rule.' };
  }
}

// ─────────────────────────────────────────────────────────────
// 8. Delivery Reports & Audit Logs
// ─────────────────────────────────────────────────────────────

export interface DeliveryReportDailyRow {
  date: string;
  label: string;
  totalSent: number;
  delivered: number;
  failed: number;
  successRate: number;
  smsDeliveredRate: number;
  emailOpenRate: number;
}

export interface DeliveryReportsWorkspace {
  daily: DeliveryReportDailyRow[];
  channelSummary: Array<{ channel: string; total: number; sent: number; failed: number; rate: number }>;
  overallRate: number;
  totalDeliveries: number;
}

export async function getDeliveryReportsWorkspace(
  tenantSlug: string,
): Promise<{ success: boolean; data: DeliveryReportsWorkspace; error?: string }> {
  const empty: DeliveryReportsWorkspace = {
    daily: [],
    channelSummary: [],
    overallRate: 0,
    totalDeliveries: 0,
  };

  const auth = await authorizeCommView(tenantSlug);
  if (!auth.ok) return { success: false, data: empty, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, data: empty, error: 'School not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, data: empty, error: 'Database unavailable.' };

  try {
    const [dailyRes, chRes] = await Promise.all([
      pool.query(
        `SELECT
           TO_CHAR(nd.created_at::date, 'YYYY-MM-DD') AS day_str,
           COUNT(*)::int AS total_cnt,
           COUNT(*) FILTER (WHERE nd.status IN ('sent', 'delivered'))::int AS ok_cnt,
           COUNT(*) FILTER (WHERE nd.status = 'failed')::int AS fail_cnt,
           COUNT(*) FILTER (WHERE nd.channel = 'sms')::int AS sms_total,
           COUNT(*) FILTER (WHERE nd.channel = 'sms' AND nd.status IN ('sent', 'delivered'))::int AS sms_ok,
           COUNT(*) FILTER (WHERE nd.channel = 'email')::int AS email_total,
           COUNT(*) FILTER (WHERE nd.channel = 'email' AND nd.read_at IS NOT NULL)::int AS email_read
         FROM public.notification_deliveries nd
         INNER JOIN public.notifications n ON n.id = nd.notification_id
         WHERE n.tenant_id = $1
         GROUP BY nd.created_at::date
         ORDER BY nd.created_at::date DESC
         LIMIT 14`,
        [tenantId],
      ),
      pool.query(
        `SELECT
           nd.channel,
           COUNT(*)::int AS total_cnt,
           COUNT(*) FILTER (WHERE nd.status IN ('sent', 'delivered'))::int AS ok_cnt,
           COUNT(*) FILTER (WHERE nd.status = 'failed')::int AS fail_cnt
         FROM public.notification_deliveries nd
         INNER JOIN public.notifications n ON n.id = nd.notification_id
         WHERE n.tenant_id = $1
         GROUP BY nd.channel
         ORDER BY total_cnt DESC`,
        [tenantId],
      ),
    ]);

    const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);

    const daily: DeliveryReportDailyRow[] = (
      dailyRes.rows as Array<{
        day_str: string;
        total_cnt: number;
        ok_cnt: number;
        fail_cnt: number;
        sms_total: number;
        sms_ok: number;
        email_total: number;
        email_read: number;
      }>
    ).map((r) => ({
      date: r.day_str,
      label: new Date(`${r.day_str}T00:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric' }),
      totalSent: r.total_cnt,
      delivered: r.ok_cnt,
      failed: r.fail_cnt,
      successRate: pct(r.ok_cnt, r.total_cnt),
      smsDeliveredRate: pct(r.sms_ok, r.sms_total),
      emailOpenRate: pct(r.email_read, r.email_total),
    }));

    let totalAll = 0;
    let totalOk = 0;
    const channelSummary = (
      chRes.rows as Array<{ channel: string; total_cnt: number; ok_cnt: number; fail_cnt: number }>
    ).map((c) => {
      totalAll += c.total_cnt;
      totalOk += c.ok_cnt;
      return {
        channel: c.channel.toUpperCase(),
        total: c.total_cnt,
        sent: c.ok_cnt,
        failed: c.fail_cnt,
        rate: pct(c.ok_cnt, c.total_cnt),
      };
    });

    return {
      success: true,
      data: {
        daily,
        channelSummary,
        overallRate: pct(totalOk, totalAll),
        totalDeliveries: totalAll,
      },
    };
  } catch (err) {
    console.error('[getDeliveryReportsWorkspace]', err);
    return { success: false, data: empty, error: 'Failed to load delivery reports.' };
  }
}

export interface CommunicationAuditLogItem {
  id: string;
  sender: string;
  recipient: string;
  channel: string;
  title: string;
  time: string;
  status: string;
  reason: string;
}

export async function getCommunicationAuditLogs(
  tenantSlug: string,
): Promise<{ success: boolean; logs: CommunicationAuditLogItem[]; error?: string }> {
  const auth = await authorizeCommView(tenantSlug);
  if (!auth.ok) return { success: false, logs: [], error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, logs: [], error: 'School not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, logs: [], error: 'Database unavailable.' };

  try {
    const res = await pool.query(
      `SELECT
         nd.id,
         n.title,
         n.metadata,
         nd.channel,
         nd.status,
         nd.failure_reason,
         nd.created_at,
         sender.full_name AS sender_name,
         rec.full_name AS recipient_name,
         rec.role AS recipient_role
       FROM public.notification_deliveries nd
       INNER JOIN public.notifications n ON n.id = nd.notification_id
       INNER JOIN public.notification_recipients nr ON nr.id = nd.recipient_id
       LEFT JOIN public.profiles sender ON sender.id = n.created_by
       LEFT JOIN public.profiles rec ON rec.id = nr.user_id
       WHERE n.tenant_id = $1
       ORDER BY nd.created_at DESC
       LIMIT 250`,
      [tenantId],
    );

    const logs: CommunicationAuditLogItem[] = (
      res.rows as Array<{
        id: string;
        title: string;
        metadata: unknown;
        channel: string;
        status: string;
        failure_reason: string | null;
        created_at: string;
        sender_name: string | null;
        recipient_name: string | null;
        recipient_role: string | null;
      }>
    ).map((r) => {
      const m = parseJsonObject(r.metadata);
      const roleSuffix = r.recipient_role ? ` (${r.recipient_role.replace(/_/g, ' ')})` : '';
      return {
        id: r.id,
        sender: r.sender_name?.trim() || cleanStr(m.sender_label, 80) || 'Communication Desk',
        recipient: `${r.recipient_name?.trim() || 'Recipient'}${roleSuffix}`,
        channel: r.channel.toUpperCase(),
        title: r.title,
        time: new Date(r.created_at).toLocaleString(),
        status: r.status === 'failed' ? 'Failed' : r.status === 'delivered' ? 'Delivered' : 'Sent',
        reason: r.failure_reason ?? '-',
      };
    });

    return { success: true, logs };
  } catch (err) {
    console.error('[getCommunicationAuditLogs]', err);
    return { success: false, logs: [], error: 'Failed to load communication audit logs.' };
  }
}

export async function retryFailedDelivery(
  tenantSlug: string,
  deliveryId: string,
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeCommSend(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };
  if (!UUID_RE.test(deliveryId)) return { success: false, error: 'Invalid delivery record ID.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    const checkRes = await pool.query(
      `SELECT nd.id, nd.channel, p.email, p.phone
       FROM public.notification_deliveries nd
       INNER JOIN public.notifications n ON n.id = nd.notification_id
       INNER JOIN public.notification_recipients nr ON nr.id = nd.recipient_id
       LEFT JOIN public.profiles p ON p.id = nr.user_id
       WHERE nd.id = $1 AND n.tenant_id = $2
       LIMIT 1`,
      [deliveryId, tenantId],
    );
    if (checkRes.rows.length === 0) return { success: false, error: 'Delivery record not found.' };

    const row = checkRes.rows[0] as { channel: string; email: string | null; phone: string | null };
    if (row.channel === 'email' && !row.email) {
      return { success: false, error: 'Cannot retry email: recipient profile has no email address.' };
    }
    if (row.channel === 'sms' && !row.phone) {
      return { success: false, error: 'Cannot retry SMS: recipient profile has no phone number.' };
    }

    await pool.query(
      `UPDATE public.notification_deliveries nd
       SET status = 'sent', sent_at = NOW(), failed_at = NULL, failure_reason = NULL,
           attempts = attempts + 1, updated_at = NOW()
       FROM public.notifications n
       WHERE nd.id = $1 AND nd.notification_id = n.id AND n.tenant_id = $2`,
      [deliveryId, tenantId],
    );
    revalidateCommPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    console.error('[retryFailedDelivery]', err);
    return { success: false, error: 'Failed to retry delivery.' };
  }
}

// ─────────────────────────────────────────────────────────────
// 9. Gateway Settings
// ─────────────────────────────────────────────────────────────

export interface CommunicationGatewaySettings {
  smsSenderId: string;
  smsUnitCostUsd: number;
  emailSenderName: string;
  emailReplyTo: string;
  smtpHost: string;
  smtpPort: number;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  hasTwilioEnvConfigured: boolean;
  hasSmtpEnvConfigured: boolean;
}

export async function getCommunicationGatewaySettings(
  tenantSlug: string,
): Promise<{ success: boolean; settings: CommunicationGatewaySettings; error?: string }> {
  const defaults: CommunicationGatewaySettings = {
    smsSenderId: '',
    smsUnitCostUsd: 0.02,
    emailSenderName: '',
    emailReplyTo: '',
    smtpHost: '',
    smtpPort: 587,
    quietHoursEnabled: false,
    quietHoursStart: '21:00',
    quietHoursEnd: '07:00',
    hasTwilioEnvConfigured: Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN),
    hasSmtpEnvConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER),
  };

  const auth = await authorizeCommView(tenantSlug);
  if (!auth.ok) return { success: false, settings: defaults, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, settings: defaults, error: 'School not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, settings: defaults, error: 'Database unavailable.' };

  try {
    const [tenantRes, reqRes] = await Promise.all([
      pool.query(
        `SELECT name, email_sender_name, email_reply_to, contact_email
         FROM public.tenants WHERE id = $1 LIMIT 1`,
        [tenantId],
      ),
      pool.query(
        `SELECT metadata FROM public.approval_requests
         WHERE tenant_id = $1 AND type = 'comm_gateway_settings'
         ORDER BY created_at DESC LIMIT 1`,
        [tenantId],
      ).catch(() => ({ rows: [] })),
    ]);

    const t = tenantRes.rows[0] as
      | { name?: string; email_sender_name?: string; email_reply_to?: string; contact_email?: string }
      | undefined;
    const m = parseJsonObject((reqRes.rows[0] as { metadata?: unknown } | undefined)?.metadata);

    return {
      success: true,
      settings: {
        smsSenderId: cleanStr(m.sms_sender_id, 40) ?? t?.name?.slice(0, 11) ?? '',
        smsUnitCostUsd: Math.max(0, Number(m.sms_unit_cost_usd ?? 0.02) || 0.02),
        emailSenderName: t?.email_sender_name ?? t?.name ?? '',
        emailReplyTo: t?.email_reply_to ?? t?.contact_email ?? '',
        smtpHost: cleanStr(m.smtp_host, 120) ?? '',
        smtpPort: Math.max(1, Number(m.smtp_port ?? 587) || 587),
        quietHoursEnabled: Boolean(m.quiet_hours_enabled),
        quietHoursStart: cleanStr(m.quiet_hours_start, 10) ?? '21:00',
        quietHoursEnd: cleanStr(m.quiet_hours_end, 10) ?? '07:00',
        hasTwilioEnvConfigured: defaults.hasTwilioEnvConfigured,
        hasSmtpEnvConfigured: defaults.hasSmtpEnvConfigured,
      },
    };
  } catch (err) {
    console.error('[getCommunicationGatewaySettings]', err);
    return { success: false, settings: defaults, error: 'Failed to load gateway settings.' };
  }
}

export async function saveCommunicationGatewaySettings(
  tenantSlug: string,
  input: {
    smsSenderId: string;
    smsUnitCostUsd: number;
    emailSenderName: string;
    emailReplyTo: string;
    smtpHost: string;
    smtpPort: number;
    quietHoursEnabled: boolean;
    quietHoursStart: string;
    quietHoursEnd: string;
  },
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeCommRules(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };

  const emailReplyTo = cleanStr(input.emailReplyTo, 160);
  if (emailReplyTo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailReplyTo)) {
    return { success: false, error: 'Please enter a valid verified sender/reply-to email address.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    await pool.query(
      `UPDATE public.tenants
       SET email_sender_name = $1, email_reply_to = $2, updated_at = NOW()
       WHERE id = $3`,
      [cleanStr(input.emailSenderName, 120), emailReplyTo, tenantId],
    );

    const existing = await pool.query(
      `SELECT id FROM public.approval_requests
       WHERE tenant_id = $1 AND type = 'comm_gateway_settings'
       ORDER BY created_at DESC LIMIT 1`,
      [tenantId],
    );

    const rawUnitCost = Number(input.smsUnitCostUsd);
    const smsUnitCostUsd = Number.isFinite(rawUnitCost) && rawUnitCost >= 0 ? rawUnitCost : 0.02;
    const timeRe = /^\d{2}:\d{2}$/;
    const quietStart = cleanStr(input.quietHoursStart, 10);
    const quietEnd = cleanStr(input.quietHoursEnd, 10);

    const payload = JSON.stringify({
      sms_sender_id: cleanStr(input.smsSenderId, 40) ?? '',
      sms_unit_cost_usd: smsUnitCostUsd,
      smtp_host: cleanStr(input.smtpHost, 120) ?? '',
      smtp_port: Math.min(65535, Math.max(1, Math.round(Number(input.smtpPort) || 587))),
      quiet_hours_enabled: Boolean(input.quietHoursEnabled),
      quiet_hours_start: quietStart && timeRe.test(quietStart) ? quietStart : '21:00',
      quiet_hours_end: quietEnd && timeRe.test(quietEnd) ? quietEnd : '07:00',
    });

    if (existing.rows.length > 0) {
      await pool.query(
        `UPDATE public.approval_requests SET metadata = $1::jsonb, updated_at = NOW() WHERE id = $2 AND tenant_id = $3`,
        [payload, String((existing.rows[0] as { id: string }).id), tenantId],
      );
    } else {
      await pool.query(
        `INSERT INTO public.approval_requests (
           tenant_id, title, type, status, requester_id, metadata
         ) VALUES ($1, 'Communication Gateway Settings', 'comm_gateway_settings', 'approved', $2, $3::jsonb)`,
        [tenantId, auth.user.id, payload],
      );
    }

    revalidateCommPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    console.error('[saveCommunicationGatewaySettings]', err);
    return { success: false, error: 'Failed to save gateway settings.' };
  }
}
