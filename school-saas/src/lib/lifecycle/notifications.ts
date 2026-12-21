import type { Pool, PoolClient } from 'pg';

export interface LifecycleNotificationInput {
  tenantId: string;
  studentId: string;
  actorId: string | null;
  title: string;
  body: string;
  notificationType:
    | 'graduation_clearance_hold'
    | 'graduation_certificate_issued'
    | 'graduation_certificate_reissued'
    | 'graduation_certificate_revoked';
  priority?: 'normal' | 'high' | 'urgent';
  deepLink?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Best-effort in-app notification emitter reusing migration 029 tables
 * (`public.notifications` and `public.notification_recipients`).
 * Notifies the student's profile and any active linked parent profiles.
 * Never throws so primary graduation/clearance workflows cannot fail
 * if notification tables are unavailable in stripped environments.
 */
export async function emitStudentLifecycleNotification(
  db: Pool | PoolClient,
  input: LifecycleNotificationInput,
): Promise<{ sent: boolean; recipientCount: number }> {
  try {
    const recipientIds = new Set<string>();

    const studentRes = await db.query(
      `SELECT profile_id FROM public.students
        WHERE id = $1 AND tenant_id = $2
        LIMIT 1`,
      [input.studentId, input.tenantId],
    );
    const studentProfileId = studentRes.rows[0]?.profile_id as string | null | undefined;
    if (studentProfileId) {
      recipientIds.add(studentProfileId);
    }

    try {
      const parentRes = await db.query(
        `SELECT DISTINCT pa.profile_id
           FROM public.student_parents sp
           JOIN public.parents pa ON pa.id = sp.parent_id AND pa.tenant_id = sp.tenant_id
          WHERE sp.tenant_id = $1
            AND sp.student_id = $2
            AND COALESCE(pa.is_active, true) = true
            AND pa.profile_id IS NOT NULL`,
        [input.tenantId, input.studentId],
      );
      for (const row of parentRes.rows) {
        if (row.profile_id) recipientIds.add(String(row.profile_id));
      }
    } catch {
      // Optional parent link lookup — continue with student recipient only.
    }

    if (recipientIds.size === 0) {
      return { sent: false, recipientCount: 0 };
    }

    const notifRes = await db.query(
      `INSERT INTO public.notifications (
         tenant_id, title, body, notification_type, priority, audience_type,
         deep_link, created_by, sent_at, status, is_mandatory, metadata
       ) VALUES ($1, $2, $3, $4, $5, 'custom', $6, $7, NOW(), 'sent', false, $8::jsonb)
       RETURNING id`,
      [
        input.tenantId,
        input.title.trim().slice(0, 180),
        input.body.trim().slice(0, 1200),
        input.notificationType,
        input.priority || 'normal',
        input.deepLink || null,
        input.actorId,
        JSON.stringify(input.metadata || {}),
      ],
    );

    const notificationId = notifRes.rows[0]?.id as string | undefined;
    if (!notificationId) {
      return { sent: false, recipientCount: 0 };
    }

    const ids = [...recipientIds];
    for (const userId of ids) {
      await db.query(
        `INSERT INTO public.notification_recipients (notification_id, user_id, status)
         VALUES ($1, $2, 'unread')
         ON CONFLICT (notification_id, user_id) DO NOTHING`,
        [notificationId, userId],
      );
    }

    return { sent: true, recipientCount: ids.length };
  } catch {
    return { sent: false, recipientCount: 0 };
  }
}
