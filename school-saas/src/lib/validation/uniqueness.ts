'use server';

import { getPgPool } from '@/lib/db/pg-fallback';
import { createAdminClient } from '@/lib/supabase/admin';

export interface ContactCheck {
  email?: string | null;
  phone?: string | null;
  excludeId?: string;
  excludeType?: 'student' | 'teacher' | 'parent' | 'profile';
}

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  conflictWith?: 'student' | 'teacher' | 'parent';
  conflictId?: string;
}

export async function checkDuplicateContact(
  tenantId: string,
  contact: ContactCheck
): Promise<DuplicateCheckResult> {
  const email = contact.email?.trim().toLowerCase();
  const phone = contact.phone?.trim();
  const excludeId = contact.excludeId;
  const excludeType = contact.excludeType;

  if (!email && !phone) {
    return { isDuplicate: false };
  }

  const pool = getPgPool();
  if (pool) {
    if (email) {
      // Check all relevant tables for duplicate email
      const tables: { table: 'students' | 'teachers' | 'parents' | 'profiles'; type: 'student' | 'teacher' | 'parent' }[] = [
        { table: 'students', type: 'student' },
        { table: 'teachers', type: 'teacher' },
        { table: 'parents', type: 'parent' },
        { table: 'profiles', type: 'parent' },
      ];

      for (const { table, type } of tables) {
        const whereExclude = excludeId && excludeType === type ? ` AND id != '${excludeId}'` : '';
        try {
          const result = await pool.query(
            `SELECT id, email FROM ${table} WHERE tenant_id = $1 AND LOWER(COALESCE(email, '')) = LOWER($2)${whereExclude} LIMIT 1`,
            [tenantId, email]
          );
          if (result.rows.length > 0) {
            return { isDuplicate: true, conflictWith: type, conflictId: result.rows[0].id };
          }
        } catch (e) {
          // Continue checking other tables
        }
      }
    }

    if (phone) {
      const normalizedPhone = phone.replace(/\s+/g, '');
      const tables: { table: 'students' | 'teachers' | 'parents'; type: 'student' | 'teacher' | 'parent' }[] = [
        { table: 'students', type: 'student' },
        { table: 'teachers', type: 'teacher' },
        { table: 'parents', type: 'parent' },
      ];

      for (const { table, type } of tables) {
        const whereExclude = excludeId && excludeType === type ? ` AND id != '${excludeId}'` : '';
        try {
          const result = await pool.query(
            `SELECT id, phone FROM ${table} WHERE tenant_id = $1 AND REPLACE(phone, ' ', '') = $2${whereExclude} LIMIT 1`,
            [tenantId, normalizedPhone]
          );
          if (result.rows.length > 0) {
            return { isDuplicate: true, conflictWith: type, conflictId: result.rows[0].id };
          }
        } catch (e) {
          // Continue checking other tables
        }
      }
    }
  }

  // Fallback to Supabase client if pool not available
  try {
    const supabase = createAdminClient();

    if (email) {
      const tables: [string, 'student' | 'teacher' | 'parent'][] = [
        ['students', 'student'],
        ['teachers', 'teacher'],
        ['parents', 'parent'],
        ['profiles', 'parent'],
      ];

      for (const [table, type] of tables) {
        const query = supabase.from(table as any)
          .select('id')
          .eq('tenant_id', tenantId)
          .ilike('email', email);

        if (excludeId && type === excludeType) {
          query.neq('id', excludeId);
        }

        const { data, error } = await query.limit(1);
        if (!error && data && data.length > 0) {
          return { isDuplicate: true, conflictWith: type, conflictId: data[0].id };
        }
      }
    }

    if (phone) {
      const tables: [string, 'student' | 'teacher' | 'parent'][] = [
        ['students', 'student'],
        ['teachers', 'teacher'],
        ['parents', 'parent'],
      ];

      for (const [table, type] of tables) {
        const query = supabase.from(table as any)
          .select('id')
          .eq('tenant_id', tenantId)
          .eq('phone', phone);

        if (excludeId && type === excludeType) {
          query.neq('id', excludeId);
        }

        const { data, error } = await query.limit(1);
        if (!error && data && data.length > 0) {
          return { isDuplicate: true, conflictWith: type, conflictId: data[0].id };
        }
      }
    }
  } catch (e) {
    console.error('Duplicate check error:', e);
  }

  return { isDuplicate: false };
}