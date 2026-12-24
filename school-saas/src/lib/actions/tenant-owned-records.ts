import 'server-only';

export type TenantOwnedTable =
  | 'academic_years'
  | 'terms'
  | 'subjects'
  | 'sections'
  | 'curriculum_streams'
  | 'teachers'
  | 'curriculum_versions'
  | 'departments'
  | 'stream_subject_rules'
  | 'subject_selection_rules'
  | 'students'
  | 'parents'
  | 'student_stream_assignments'
  | 'subject_offerings'
  | 'notifications'
  | 'notification_templates'
  | 'notification_rules';

export interface TenantOwnershipQueryClient {
  query(queryText: string, parameters: unknown[]): Promise<{ rows: unknown[] }>;
}

/**
 * Verifies every supplied foreign key belongs to the authorized tenant.
 * Table identifiers are a closed union; caller values are always SQL parameters.
 */
export async function assertTenantOwnedRecords(
  pool: TenantOwnershipQueryClient,
  tenantId: string,
  records: Array<{ table: TenantOwnedTable; id?: string | null; label: string }>,
): Promise<void> {
  for (const record of records) {
    if (!record.id) continue;

    const result = await pool.query(
      `SELECT id FROM public.${record.table} WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [record.id, tenantId],
    );

    if (result.rows.length === 0) {
      throw new Error(`${record.label} does not belong to the authorized school.`);
    }
  }
}
