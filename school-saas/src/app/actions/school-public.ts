'use server';

import { randomBytes } from 'crypto';
import { getPgPool } from '@/lib/db/pg-fallback';
import { createAdminClient } from '@/lib/supabase/admin';

export interface SchoolInquiryInput {
  tenantId: string;
  tenantSlug: string;
  senderName: string;
  senderEmail: string;
  senderPhone?: string;
  topic: string;
  message: string;
}

export interface SchoolInquiryResult {
  success: boolean;
  referenceCode?: string;
  error?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function ensureSchoolInquiriesTable() {
  const pool = getPgPool();
  if (!pool) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.school_inquiries (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
      sender_name TEXT NOT NULL,
      sender_email TEXT NOT NULL,
      sender_phone TEXT,
      topic TEXT NOT NULL DEFAULT 'General Inquiry',
      message TEXT NOT NULL,
      reference_code TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_school_inquiries_tenant
      ON public.school_inquiries(tenant_id, created_at DESC);
  `);
}

export async function submitSchoolInquiry(
  input: SchoolInquiryInput
): Promise<SchoolInquiryResult> {
  const senderName = input.senderName.trim();
  const senderEmail = input.senderEmail.trim().toLowerCase();
  const senderPhone = input.senderPhone?.trim() || null;
  const topic = input.topic.trim() || 'General Inquiry';
  const message = input.message.trim();

  if (senderName.length < 2) {
    return { success: false, error: 'Please enter your full name.' };
  }
  if (!EMAIL_RE.test(senderEmail)) {
    return { success: false, error: 'Please enter a valid email address.' };
  }
  if (message.length < 10) {
    return {
      success: false,
      error: 'Please enter a brief message (at least 10 characters).',
    };
  }
  if (!input.tenantId) {
    return { success: false, error: 'School record could not be verified.' };
  }

  const referenceCode = `INQ-${randomBytes(3).toString('hex').toUpperCase()}`;

  const pool = getPgPool();
  if (pool) {
    try {
      await ensureSchoolInquiriesTable();
      const tenantCheck = await pool.query(
        `SELECT id FROM public.tenants WHERE id = $1 AND slug = $2 LIMIT 1`,
        [input.tenantId, input.tenantSlug]
      );
      if (tenantCheck.rows.length === 0) {
        return { success: false, error: 'Unable to find the selected school.' };
      }

      await pool.query(
        `INSERT INTO public.school_inquiries
          (tenant_id, sender_name, sender_email, sender_phone, topic, message, reference_code)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [input.tenantId, senderName, senderEmail, senderPhone, topic, message, referenceCode]
      );
      return { success: true, referenceCode };
    } catch (err) {
      console.warn('[submitSchoolInquiry] PG insert failed, trying Supabase fallback:', err);
    }
  }

  try {
    const supabase = createAdminClient();
    const { data: tenantRow } = await supabase
      .from('tenants')
      .select('id')
      .eq('id', input.tenantId)
      .eq('slug', input.tenantSlug)
      .maybeSingle();

    if (!tenantRow) {
      return { success: false, error: 'Unable to find the selected school.' };
    }

    const { error } = await supabase.from('school_inquiries').insert({
      tenant_id: input.tenantId,
      sender_name: senderName,
      sender_email: senderEmail,
      sender_phone: senderPhone,
      topic,
      message,
      reference_code: referenceCode,
    });

    if (error) {
      console.warn('[submitSchoolInquiry] Supabase insert error:', error.message);
      return {
        success: false,
        error: 'We could not send your message right now. Please try calling or emailing the school office.',
      };
    }

    return { success: true, referenceCode };
  } catch (err) {
    console.warn('[submitSchoolInquiry] Unexpected error:', err);
    return {
      success: false,
      error: 'We could not send your message right now. Please try again shortly.',
    };
  }
}
