'use server';

import crypto from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { evaluateAuthorization } from '@/lib/auth/authorization-engine';
import { authorizeServerAction } from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  buildTenantStoragePath,
  canTransitionDocumentStatus,
  isValidStoragePathForTenant,
  MAX_DOCUMENT_FILE_BYTES,
  parseTagsList,
  sanitizeSafeHttpUrl,
  SCHOOL_DOCUMENTS_BUCKET,
  VALID_DOCUMENT_CATEGORIES,
  VALID_DOCUMENT_ENTITY_TYPES,
  VALID_DOCUMENT_STATUSES,
  VALID_DOCUMENT_VISIBILITIES,
  validateUploadFileMetadata,
  type DocumentCategory,
  type DocumentEntityType,
  type DocumentStatus,
  type DocumentVisibility,
} from '@/lib/documents/validation';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENTITY_SET = new Set<string>(VALID_DOCUMENT_ENTITY_TYPES);
const CATEGORY_SET = new Set<string>(VALID_DOCUMENT_CATEGORIES);
const STATUS_SET = new Set<string>(VALID_DOCUMENT_STATUSES);
const VISIBILITY_SET = new Set<string>(VALID_DOCUMENT_VISIBILITIES);

// ─────────────────────────────────────────────────────────────
// PUBLIC TYPES
// ─────────────────────────────────────────────────────────────

export interface DocumentOwnerOption {
  id: string;
  label: string;
  meta: string | null;
}

export interface SchoolDocumentRecord {
  id: string;
  tenant_id: string;
  document_number: string;
  title: string;
  description: string | null;
  entity_type: DocumentEntityType;
  student_id: string | null;
  teacher_id: string | null;
  parent_id: string | null;
  owner_name: string;
  owner_meta: string | null;
  category: DocumentCategory;
  file_name: string | null;
  file_url: string | null;
  storage_bucket: string | null;
  storage_path: string | null;
  mime_type: string | null;
  file_size_bytes: number | null;
  status: DocumentStatus;
  visibility: DocumentVisibility;
  is_confidential: boolean;
  issued_on: string | null;
  expires_on: string | null;
  verified_by: string | null;
  verified_at: string | null;
  rejection_reason: string | null;
  tags: string[];
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentAccessLogRecord {
  id: string;
  tenant_id: string;
  document_id: string;
  document_title?: string;
  document_number?: string;
  action: 'uploaded' | 'viewed' | 'downloaded' | 'verified' | 'rejected' | 'archived' | 'restored' | 'updated';
  actor_id: string | null;
  actor_name: string | null;
  notes: string | null;
  created_at: string;
}

export interface DocumentsPermissionsSummary {
  canManage: boolean;
  canVerify: boolean;
  canArchive: boolean;
}

export interface DocumentsOverviewData {
  documents: SchoolDocumentRecord[];
  accessLogs: DocumentAccessLogRecord[];
  students: DocumentOwnerOption[];
  teachers: DocumentOwnerOption[];
  parents: DocumentOwnerOption[];
  permissions: DocumentsPermissionsSummary;
}

function generateDocumentNumber(): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `DOC-${year}-${suffix}`;
}

function revalidateDocumentPaths(tenantSlug: string): void {
  revalidatePath(`/${tenantSlug}/admin/students/documents`);
  revalidatePath(`/${tenantSlug}/admin/staff/documents`);
  revalidatePath(`/${tenantSlug}/admin/parents/documents`);
}

function cleanText(raw: unknown, maxLen = 500): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, maxLen) : null;
}

function cleanIsoDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
}

function resolveActorName(authContext: { actorId: string | null }, user: { email?: string; user_metadata?: Record<string, unknown> }): string {
  const metaName =
    typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim()
      ? user.user_metadata.full_name.trim()
      : null;
  return metaName || user.email || authContext.actorId || 'Administrator';
}

async function appendAccessLog(params: {
  tenantId: string;
  documentId: string;
  action: DocumentAccessLogRecord['action'];
  actorId: string | null;
  actorName: string;
  notes?: string | null;
}): Promise<void> {
  try {
    const pool = getPgPool();
    if (pool) {
      await pool.query(
        `INSERT INTO public.document_access_logs
           (tenant_id, document_id, action, actor_id, actor_name, notes)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          params.tenantId,
          params.documentId,
          params.action,
          params.actorId,
          params.actorName,
          params.notes ?? null,
        ],
      );
      return;
    }
    const admin = createAdminClient();
    await admin.from('document_access_logs').insert({
      tenant_id: params.tenantId,
      document_id: params.documentId,
      action: params.action,
      actor_id: params.actorId,
      actor_name: params.actorName,
      notes: params.notes ?? null,
    });
  } catch {
    // Non-fatal: access logging must not crash callers after primary write succeeds.
  }
}

async function verifyOwnerBelongsToTenant(
  tenantId: string,
  entityType: DocumentEntityType,
  ownerId: string | null,
): Promise<{ ok: true; studentId: string | null; teacherId: string | null; parentId: string | null } | { ok: false; error: string }> {
  if (entityType === 'school') {
    return { ok: true, studentId: null, teacherId: null, parentId: null };
  }
  if (!ownerId || !UUID_PATTERN.test(ownerId)) {
    return { ok: false, error: `Please select a valid ${entityType} record.` };
  }

  const table = entityType === 'student' ? 'students' : entityType === 'staff' ? 'teachers' : 'parents';
  const pool = getPgPool();
  if (pool) {
    const res = await pool.query(
      `SELECT id FROM public.${table} WHERE id = $1 AND tenant_id = $2`,
      [ownerId, tenantId],
    );
    if (res.rowCount === 0) {
      return { ok: false, error: `Selected ${entityType} was not found in this school.` };
    }
  } else {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from(table)
      .select('id')
      .eq('id', ownerId)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (error || !data) {
      return { ok: false, error: `Selected ${entityType} was not found in this school.` };
    }
  }

  return {
    ok: true,
    studentId: entityType === 'student' ? ownerId : null,
    teacherId: entityType === 'staff' ? ownerId : null,
    parentId: entityType === 'parent' ? ownerId : null,
  };
}

// ─────────────────────────────────────────────────────────────
// 1. OVERVIEW
// ─────────────────────────────────────────────────────────────

export async function getDocumentsOverview(
  tenantSlug: string,
): Promise<{ success: boolean; data?: DocumentsOverviewData; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'documents.records.view',
    requestedTenantSlug: tenantSlug,
  });
  if (!authorization.ok) {
    return { success: false, error: authorization.error };
  }
  const tenantId = authorization.target.tenantId;
  if (!tenantId) return { success: false, error: 'Tenant not found.' };

  const permissions: DocumentsPermissionsSummary = {
    canManage: evaluateAuthorization(
      authorization.authContext,
      'documents.records.manage',
      authorization.target,
    ).allowed,
    canVerify: evaluateAuthorization(
      authorization.authContext,
      'documents.records.verify',
      authorization.target,
    ).allowed,
    canArchive: evaluateAuthorization(
      authorization.authContext,
      'documents.records.archive',
      authorization.target,
    ).allowed,
  };

  try {
    const pool = getPgPool();
    if (pool) {
      const [docsRes, logsRes, stuRes, tchRes, parRes] = await Promise.all([
        pool.query(
          `SELECT d.*,
                  CASE
                    WHEN d.entity_type = 'student' THEN TRIM(CONCAT(s.first_name, ' ', s.last_name))
                    WHEN d.entity_type = 'staff'   THEN TRIM(CONCAT(t.first_name, ' ', t.last_name))
                    WHEN d.entity_type = 'parent'  THEN TRIM(CONCAT(p.first_name, ' ', p.last_name))
                    ELSE 'School-Wide'
                  END AS owner_name,
                  CASE
                    WHEN d.entity_type = 'student' THEN s.admission_number
                    WHEN d.entity_type = 'staff'   THEN COALESCE(dept.name, t.employee_id)
                    WHEN d.entity_type = 'parent'  THEN p.phone
                    ELSE 'Institutional Policy / Record'
                  END AS owner_meta
             FROM public.school_documents d
             LEFT JOIN public.students s ON s.id = d.student_id AND s.tenant_id = d.tenant_id
             LEFT JOIN public.teachers t ON t.id = d.teacher_id AND t.tenant_id = d.tenant_id
             LEFT JOIN public.departments dept ON dept.id = t.department_id AND dept.tenant_id = d.tenant_id
             LEFT JOIN public.parents p ON p.id = d.parent_id AND p.tenant_id = d.tenant_id
            WHERE d.tenant_id = $1
            ORDER BY d.created_at DESC
            LIMIT 500`,
          [tenantId],
        ),
        pool.query(
          `SELECT l.*,
                  d.title AS document_title,
                  d.document_number AS document_number
             FROM public.document_access_logs l
             JOIN public.school_documents d ON d.id = l.document_id AND d.tenant_id = l.tenant_id
            WHERE l.tenant_id = $1
            ORDER BY l.created_at DESC
            LIMIT 120`,
          [tenantId],
        ),
        pool.query(
          `SELECT id, TRIM(CONCAT(first_name, ' ', last_name)) AS label, admission_number AS meta
             FROM public.students
            WHERE tenant_id = $1
            ORDER BY is_active DESC, last_name ASC, first_name ASC`,
          [tenantId],
        ),
        pool.query(
          `SELECT t.id,
                  TRIM(CONCAT(t.first_name, ' ', t.last_name)) AS label,
                  COALESCE(dept.name, t.employee_id) AS meta
             FROM public.teachers t
             LEFT JOIN public.departments dept ON dept.id = t.department_id AND dept.tenant_id = t.tenant_id
            WHERE t.tenant_id = $1
            ORDER BY t.is_active DESC, t.last_name ASC, t.first_name ASC`,
          [tenantId],
        ),
        pool.query(
          `SELECT id, TRIM(CONCAT(first_name, ' ', last_name)) AS label, phone AS meta
             FROM public.parents
            WHERE tenant_id = $1
            ORDER BY is_active DESC, last_name ASC, first_name ASC`,
          [tenantId],
        ),
      ]);

      return {
        success: true,
        data: {
          documents: docsRes.rows.map((r) => ({
            ...r,
            file_size_bytes: r.file_size_bytes !== null ? Number(r.file_size_bytes) : null,
            tags: Array.isArray(r.tags) ? r.tags : [],
            owner_name: r.owner_name || 'School-Wide',
            owner_meta: r.owner_meta ?? null,
          })),
          accessLogs: logsRes.rows,
          students: stuRes.rows,
          teachers: tchRes.rows,
          parents: parRes.rows,
          permissions,
        },
      };
    }

    const admin = createAdminClient();
    const [docQ, logQ, stuQ, tchQ, parQ] = await Promise.all([
      admin.from('school_documents').select('*').eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(500),
      admin.from('document_access_logs').select('*').eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(120),
      admin.from('students').select('id, first_name, last_name, admission_number').eq('tenant_id', tenantId).order('last_name', { ascending: true }),
      admin.from('teachers').select('id, first_name, last_name, employee_id').eq('tenant_id', tenantId).order('last_name', { ascending: true }),
      admin.from('parents').select('id, first_name, last_name, phone').eq('tenant_id', tenantId).order('last_name', { ascending: true }),
    ]);

    if (docQ.error) throw docQ.error;
    if (logQ.error) throw logQ.error;
    if (stuQ.error) throw stuQ.error;
    if (tchQ.error) throw tchQ.error;
    if (parQ.error) throw parQ.error;

    const students: DocumentOwnerOption[] = (stuQ.data || []).map((s: { id: string; first_name: string; last_name: string; admission_number: string | null }) => ({
      id: s.id,
      label: `${s.first_name} ${s.last_name}`.trim(),
      meta: s.admission_number ?? null,
    }));
    const teachers: DocumentOwnerOption[] = (tchQ.data || []).map((t: { id: string; first_name: string; last_name: string; employee_id: string | null }) => ({
      id: t.id,
      label: `${t.first_name} ${t.last_name}`.trim(),
      meta: t.employee_id ?? null,
    }));
    const parents: DocumentOwnerOption[] = (parQ.data || []).map((p: { id: string; first_name: string; last_name: string; phone: string | null }) => ({
      id: p.id,
      label: `${p.first_name} ${p.last_name}`.trim(),
      meta: p.phone ?? null,
    }));

    const stuMap = new Map(students.map((s) => [s.id, s]));
    const tchMap = new Map(teachers.map((t) => [t.id, t]));
    const parMap = new Map(parents.map((p) => [p.id, p]));

    const documents: SchoolDocumentRecord[] = (docQ.data || []).map((d: Record<string, unknown>) => {
      const entityType = String(d.entity_type) as DocumentEntityType;
      const owner =
        entityType === 'student'
          ? stuMap.get(String(d.student_id))
          : entityType === 'staff'
            ? tchMap.get(String(d.teacher_id))
            : entityType === 'parent'
              ? parMap.get(String(d.parent_id))
              : undefined;

      return {
        ...(d as unknown as SchoolDocumentRecord),
        file_size_bytes: d.file_size_bytes !== null && d.file_size_bytes !== undefined ? Number(d.file_size_bytes) : null,
        tags: Array.isArray(d.tags) ? (d.tags as string[]) : [],
        owner_name: owner?.label ?? (entityType === 'school' ? 'School-Wide' : 'Unknown'),
        owner_meta: owner?.meta ?? (entityType === 'school' ? 'Institutional Policy / Record' : null),
      };
    });

    const docMap = new Map(documents.map((d) => [d.id, d]));
    const accessLogs: DocumentAccessLogRecord[] = (logQ.data || []).map((l: Record<string, unknown>) => {
      const doc = docMap.get(String(l.document_id));
      return {
        ...(l as unknown as DocumentAccessLogRecord),
        document_title: doc?.title,
        document_number: doc?.document_number,
      };
    });

    return {
      success: true,
      data: {
        documents,
        accessLogs,
        students,
        teachers,
        parents,
        permissions,
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load documents.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 2. CREATE DOCUMENT RECORD (Metadata + Optional Safe External URL)
// ─────────────────────────────────────────────────────────────

export interface CreateDocumentInput {
  title: string;
  description?: string | null;
  entity_type: DocumentEntityType;
  owner_id?: string | null;
  category: DocumentCategory;
  file_name?: string | null;
  file_url?: string | null;
  visibility?: DocumentVisibility;
  is_confidential?: boolean;
  issued_on?: string | null;
  expires_on?: string | null;
  tags?: string | string[] | null;
}

export async function createDocumentRecord(
  tenantSlug: string,
  input: CreateDocumentInput,
): Promise<{ success: boolean; documentId?: string; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'documents.records.manage',
    requestedTenantSlug: tenantSlug,
  });
  if (!authorization.ok) {
    return { success: false, error: authorization.error };
  }
  const tenantId = authorization.target.tenantId;
  if (!tenantId) return { success: false, error: 'Tenant not found.' };

  const title = cleanText(input.title, 200);
  if (!title) return { success: false, error: 'Document title is required.' };
  if (!ENTITY_SET.has(input.entity_type)) return { success: false, error: 'Invalid document owner type.' };
  if (!CATEGORY_SET.has(input.category)) return { success: false, error: 'Invalid document category.' };

  const visibility: DocumentVisibility =
    input.visibility && VISIBILITY_SET.has(input.visibility) ? input.visibility : 'admin_only';

  const rawUrl = cleanText(input.file_url, 1000);
  const safeUrl = rawUrl ? sanitizeSafeHttpUrl(rawUrl) : null;
  if (rawUrl && !safeUrl) {
    return { success: false, error: 'Document link must be a valid http:// or https:// URL.' };
  }

  const issuedOn = cleanIsoDate(input.issued_on);
  const expiresOn = cleanIsoDate(input.expires_on);
  if (issuedOn && expiresOn && expiresOn < issuedOn) {
    return { success: false, error: 'Expiry date cannot be earlier than the issue date.' };
  }

  const ownerCheck = await verifyOwnerBelongsToTenant(tenantId, input.entity_type, input.owner_id ?? null);
  if (!ownerCheck.ok) return { success: false, error: ownerCheck.error };

  const documentNumber = generateDocumentNumber();
  const description = cleanText(input.description, 2000);
  const fileName = cleanText(input.file_name, 200);
  const tags = parseTagsList(input.tags);
  const isConfidential = Boolean(input.is_confidential);
  const actorName = resolveActorName(authorization.authContext, authorization.user);

  try {
    let documentId: string;
    const pool = getPgPool();
    if (pool) {
      const res = await pool.query(
        `INSERT INTO public.school_documents (
           tenant_id, document_number, title, description, entity_type,
           student_id, teacher_id, parent_id, category, file_name, file_url,
           visibility, is_confidential, issued_on, expires_on, tags, uploaded_by
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8, $9, $10, $11,
           $12, $13, $14, $15, $16, $17
         )
         RETURNING id`,
        [
          tenantId,
          documentNumber,
          title,
          description,
          input.entity_type,
          ownerCheck.studentId,
          ownerCheck.teacherId,
          ownerCheck.parentId,
          input.category,
          fileName,
          safeUrl,
          visibility,
          isConfidential,
          issuedOn,
          expiresOn,
          tags,
          authorization.authContext.actorId,
        ],
      );
      documentId = String(res.rows[0].id);
    } else {
      const admin = createAdminClient();
      const { data, error } = await admin
        .from('school_documents')
        .insert({
          tenant_id: tenantId,
          document_number: documentNumber,
          title,
          description,
          entity_type: input.entity_type,
          student_id: ownerCheck.studentId,
          teacher_id: ownerCheck.teacherId,
          parent_id: ownerCheck.parentId,
          category: input.category,
          file_name: fileName,
          file_url: safeUrl,
          visibility,
          is_confidential: isConfidential,
          issued_on: issuedOn,
          expires_on: expiresOn,
          tags,
          uploaded_by: authorization.authContext.actorId,
        })
        .select('id')
        .single();
      if (error) throw error;
      documentId = String(data.id);
    }

    await appendAccessLog({
      tenantId,
      documentId,
      action: 'uploaded',
      actorId: authorization.authContext.actorId,
      actorName,
      notes: safeUrl ? 'Registered external document link' : 'Registered document metadata',
    });

    revalidateDocumentPaths(tenantSlug);
    return { success: true, documentId };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to create document record.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 3. UPLOAD FILE TO PRIVATE STORAGE BUCKET
// ─────────────────────────────────────────────────────────────

export async function uploadDocumentFile(
  tenantSlug: string,
  formData: FormData,
): Promise<{ success: boolean; documentId?: string; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'documents.records.manage',
    requestedTenantSlug: tenantSlug,
  });
  if (!authorization.ok) {
    return { success: false, error: authorization.error };
  }
  const tenantId = authorization.target.tenantId;
  if (!tenantId) return { success: false, error: 'Tenant not found.' };

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return { success: false, error: 'Please choose a file to upload.' };
  }

  const validation = validateUploadFileMetadata({
    name: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
  });
  if (!validation.ok) {
    return { success: false, error: validation.error };
  }

  const title = cleanText(formData.get('title'), 200) || validation.safeName;
  const description = cleanText(formData.get('description'), 2000);
  const entityTypeRaw = String(formData.get('entity_type') ?? '');
  const categoryRaw = String(formData.get('category') ?? '');
  const visibilityRaw = String(formData.get('visibility') ?? 'admin_only');
  const ownerId = cleanText(formData.get('owner_id'), 80);
  const issuedOn = cleanIsoDate(formData.get('issued_on'));
  const expiresOn = cleanIsoDate(formData.get('expires_on'));
  const isConfidential = formData.get('is_confidential') === 'true';
  const tags = parseTagsList(cleanText(formData.get('tags'), 400));

  if (!ENTITY_SET.has(entityTypeRaw)) return { success: false, error: 'Invalid document owner type.' };
  if (!CATEGORY_SET.has(categoryRaw)) return { success: false, error: 'Invalid document category.' };
  if (issuedOn && expiresOn && expiresOn < issuedOn) {
    return { success: false, error: 'Expiry date cannot be earlier than the issue date.' };
  }

  const entityType = entityTypeRaw as DocumentEntityType;
  const category = categoryRaw as DocumentCategory;
  const visibility: DocumentVisibility = VISIBILITY_SET.has(visibilityRaw)
    ? (visibilityRaw as DocumentVisibility)
    : 'admin_only';

  const ownerCheck = await verifyOwnerBelongsToTenant(tenantId, entityType, ownerId);
  if (!ownerCheck.ok) return { success: false, error: ownerCheck.error };

  const uniqueToken = crypto.randomUUID();
  const storagePath = buildTenantStoragePath(tenantId, entityType, uniqueToken, validation.safeName);
  const documentNumber = generateDocumentNumber();
  const actorName = resolveActorName(authorization.authContext, authorization.user);

  const admin = createAdminClient();
  let uploadedToStorage = false;

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    let { error: uploadError } = await admin.storage
      .from(SCHOOL_DOCUMENTS_BUCKET)
      .upload(storagePath, buffer, {
        contentType: validation.canonicalMimeType,
        upsert: false,
      });

    // If migration 058 ran without storage schema permissions, lazily create the private bucket once.
    if (uploadError && /bucket not found/i.test(uploadError.message)) {
      const { error: bucketErr } = await admin.storage.createBucket(SCHOOL_DOCUMENTS_BUCKET, {
        public: false,
        fileSizeLimit: MAX_DOCUMENT_FILE_BYTES,
        allowedMimeTypes: [...ALLOWED_DOCUMENT_MIME_TYPES],
      });
      if (!bucketErr || /already exists/i.test(bucketErr.message)) {
        const retry = await admin.storage
          .from(SCHOOL_DOCUMENTS_BUCKET)
          .upload(storagePath, buffer, {
            contentType: validation.canonicalMimeType,
            upsert: false,
          });
        uploadError = retry.error;
      }
    }

    if (uploadError) {
      return {
        success: false,
        error: `File upload failed: ${uploadError.message}. Ensure Supabase Storage is configured or switch to External Link mode.`,
      };
    }
    uploadedToStorage = true;

    let documentId: string;
    const pool = getPgPool();
    if (pool) {
      const res = await pool.query(
        `INSERT INTO public.school_documents (
           tenant_id, document_number, title, description, entity_type,
           student_id, teacher_id, parent_id, category,
           file_name, storage_bucket, storage_path, mime_type, file_size_bytes,
           visibility, is_confidential, issued_on, expires_on, tags, uploaded_by
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8, $9,
           $10, $11, $12, $13, $14,
           $15, $16, $17, $18, $19, $20
         )
         RETURNING id`,
        [
          tenantId,
          documentNumber,
          title,
          description,
          entityType,
          ownerCheck.studentId,
          ownerCheck.teacherId,
          ownerCheck.parentId,
          category,
          validation.safeName,
          SCHOOL_DOCUMENTS_BUCKET,
          storagePath,
          validation.canonicalMimeType,
          file.size,
          visibility,
          isConfidential,
          issuedOn,
          expiresOn,
          tags,
          authorization.authContext.actorId,
        ],
      );
      documentId = String(res.rows[0].id);
    } else {
      const { data, error } = await admin
        .from('school_documents')
        .insert({
          tenant_id: tenantId,
          document_number: documentNumber,
          title,
          description,
          entity_type: entityType,
          student_id: ownerCheck.studentId,
          teacher_id: ownerCheck.teacherId,
          parent_id: ownerCheck.parentId,
          category,
          file_name: validation.safeName,
          storage_bucket: SCHOOL_DOCUMENTS_BUCKET,
          storage_path: storagePath,
          mime_type: validation.canonicalMimeType,
          file_size_bytes: file.size,
          visibility,
          is_confidential: isConfidential,
          issued_on: issuedOn,
          expires_on: expiresOn,
          tags,
          uploaded_by: authorization.authContext.actorId,
        })
        .select('id')
        .single();
      if (error) throw error;
      documentId = String(data.id);
    }

    await appendAccessLog({
      tenantId,
      documentId,
      action: 'uploaded',
      actorId: authorization.authContext.actorId,
      actorName,
      notes: `Uploaded ${validation.safeName} (${file.size} bytes)`,
    });

    revalidateDocumentPaths(tenantSlug);
    return { success: true, documentId };
  } catch (err: unknown) {
    if (uploadedToStorage) {
      await admin.storage.from(SCHOOL_DOCUMENTS_BUCKET).remove([storagePath]).catch(() => {});
    }
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to upload document.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 4. UPDATE DOCUMENT METADATA
// ─────────────────────────────────────────────────────────────

export interface UpdateDocumentInput {
  title: string;
  description?: string | null;
  category: DocumentCategory;
  file_url?: string | null;
  visibility?: DocumentVisibility;
  is_confidential?: boolean;
  issued_on?: string | null;
  expires_on?: string | null;
  tags?: string | string[] | null;
}

export async function updateDocumentMetadata(
  tenantSlug: string,
  documentId: string,
  input: UpdateDocumentInput,
): Promise<{ success: boolean; error?: string }> {
  if (!UUID_PATTERN.test(documentId)) {
    return { success: false, error: 'Invalid document identifier.' };
  }
  const authorization = await authorizeServerAction({
    permission: 'documents.records.manage',
    requestedTenantSlug: tenantSlug,
    resolveResource: { type: 'school_document', id: documentId },
  });
  if (!authorization.ok) {
    return { success: false, error: authorization.error };
  }
  const tenantId = authorization.target.tenantId;
  if (!tenantId) return { success: false, error: 'Tenant not found.' };

  const title = cleanText(input.title, 200);
  if (!title) return { success: false, error: 'Document title is required.' };
  if (!CATEGORY_SET.has(input.category)) return { success: false, error: 'Invalid document category.' };

  const visibility: DocumentVisibility =
    input.visibility && VISIBILITY_SET.has(input.visibility) ? input.visibility : 'admin_only';
  const rawUrl = cleanText(input.file_url, 1000);
  const safeUrl = rawUrl ? sanitizeSafeHttpUrl(rawUrl) : null;
  if (rawUrl && !safeUrl) {
    return { success: false, error: 'Document link must be a valid http:// or https:// URL.' };
  }

  const issuedOn = cleanIsoDate(input.issued_on);
  const expiresOn = cleanIsoDate(input.expires_on);
  if (issuedOn && expiresOn && expiresOn < issuedOn) {
    return { success: false, error: 'Expiry date cannot be earlier than the issue date.' };
  }

  const description = cleanText(input.description, 2000);
  const tags = parseTagsList(input.tags);
  const isConfidential = Boolean(input.is_confidential);
  const actorName = resolveActorName(authorization.authContext, authorization.user);

  try {
    const pool = getPgPool();
    if (pool) {
      const res = await pool.query(
        `UPDATE public.school_documents
            SET title = $1,
                description = $2,
                category = $3,
                file_url = COALESCE($4, file_url),
                visibility = $5,
                is_confidential = $6,
                issued_on = $7,
                expires_on = $8,
                tags = $9
          WHERE id = $10 AND tenant_id = $11`,
        [
          title,
          description,
          input.category,
          safeUrl,
          visibility,
          isConfidential,
          issuedOn,
          expiresOn,
          tags,
          documentId,
          tenantId,
        ],
      );
      if (res.rowCount === 0) return { success: false, error: 'Document not found.' };
    } else {
      const admin = createAdminClient();
      const updatePayload: Record<string, unknown> = {
        title,
        description,
        category: input.category,
        visibility,
        is_confidential: isConfidential,
        issued_on: issuedOn,
        expires_on: expiresOn,
        tags,
      };
      if (safeUrl) updatePayload.file_url = safeUrl;
      const { error } = await admin
        .from('school_documents')
        .update(updatePayload)
        .eq('id', documentId)
        .eq('tenant_id', tenantId);
      if (error) throw error;
    }

    await appendAccessLog({
      tenantId,
      documentId,
      action: 'updated',
      actorId: authorization.authContext.actorId,
      actorName,
      notes: 'Updated document metadata',
    });

    revalidateDocumentPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update document.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 5. VERIFY / REJECT / ARCHIVE / RESTORE WORKFLOW
// ─────────────────────────────────────────────────────────────

export async function transitionDocumentStatus(
  tenantSlug: string,
  documentId: string,
  nextStatus: DocumentStatus,
  notes?: string | null,
): Promise<{ success: boolean; error?: string }> {
  if (!UUID_PATTERN.test(documentId)) {
    return { success: false, error: 'Invalid document identifier.' };
  }
  if (!STATUS_SET.has(nextStatus)) {
    return { success: false, error: 'Invalid document status.' };
  }

  const requiredPermission =
    nextStatus === 'archived' ? 'documents.records.archive' : 'documents.records.verify';

  const authorization = await authorizeServerAction({
    permission: requiredPermission,
    requestedTenantSlug: tenantSlug,
    resolveResource: { type: 'school_document', id: documentId },
  });
  if (!authorization.ok) {
    return { success: false, error: authorization.error };
  }
  const tenantId = authorization.target.tenantId;
  if (!tenantId) return { success: false, error: 'Tenant not found.' };

  const cleanNotes = cleanText(notes, 1000);
  if (nextStatus === 'rejected' && !cleanNotes) {
    return { success: false, error: 'Please provide a rejection reason.' };
  }

  const actorName = resolveActorName(authorization.authContext, authorization.user);

  try {
    let currentStatus: DocumentStatus | null = null;
    const pool = getPgPool();
    if (pool) {
      const current = await pool.query(
        `SELECT status FROM public.school_documents WHERE id = $1 AND tenant_id = $2`,
        [documentId, tenantId],
      );
      if (current.rowCount === 0) return { success: false, error: 'Document not found.' };
      currentStatus = String(current.rows[0].status) as DocumentStatus;
    } else {
      const admin = createAdminClient();
      const { data, error } = await admin
        .from('school_documents')
        .select('status')
        .eq('id', documentId)
        .eq('tenant_id', tenantId)
        .maybeSingle();
      if (error || !data) return { success: false, error: 'Document not found.' };
      currentStatus = String(data.status) as DocumentStatus;
    }

    if (!canTransitionDocumentStatus(currentStatus, nextStatus)) {
      return {
        success: false,
        error: `Cannot transition document from ${currentStatus.replace(/_/g, ' ')} to ${nextStatus.replace(/_/g, ' ')}.`,
      };
    }

    // Restoring from archived requires archive permission as well.
    if (currentStatus === 'archived') {
      const archiveAllowed = evaluateAuthorization(
        authorization.authContext,
        'documents.records.archive',
        authorization.target,
      ).allowed;
      if (!archiveAllowed) {
        return { success: false, error: 'You do not have permission to restore archived documents.' };
      }
    }

    const isVerified = nextStatus === 'verified';
    const isRejected = nextStatus === 'rejected';
    const auditAction: DocumentAccessLogRecord['action'] =
      currentStatus === 'archived'
        ? 'restored'
        : nextStatus === 'verified'
          ? 'verified'
          : nextStatus === 'rejected'
            ? 'rejected'
            : nextStatus === 'archived'
              ? 'archived'
              : 'updated';

    if (pool) {
      await pool.query(
        `UPDATE public.school_documents
            SET status = $1,
                verified_by = CASE WHEN $2 THEN $3::uuid ELSE verified_by END,
                verified_at = CASE WHEN $2 THEN NOW() ELSE verified_at END,
                rejection_reason = CASE WHEN $4 THEN $5 WHEN $2 THEN NULL ELSE rejection_reason END
          WHERE id = $6 AND tenant_id = $7`,
        [
          nextStatus,
          isVerified,
          authorization.authContext.actorId,
          isRejected,
          cleanNotes,
          documentId,
          tenantId,
        ],
      );
    } else {
      const admin = createAdminClient();
      const payload: Record<string, unknown> = { status: nextStatus };
      if (isVerified) {
        payload.verified_by = authorization.authContext.actorId;
        payload.verified_at = new Date().toISOString();
        payload.rejection_reason = null;
      } else if (isRejected) {
        payload.rejection_reason = cleanNotes;
      }
      const { error } = await admin
        .from('school_documents')
        .update(payload)
        .eq('id', documentId)
        .eq('tenant_id', tenantId);
      if (error) throw error;
    }

    await appendAccessLog({
      tenantId,
      documentId,
      action: auditAction,
      actorId: authorization.authContext.actorId,
      actorName,
      notes: cleanNotes || `Status updated to ${nextStatus.replace(/_/g, ' ')}`,
    });

    revalidateDocumentPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update document status.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 6. SAFE SIGNED DOWNLOAD LINK + AUDIT LOG
// ─────────────────────────────────────────────────────────────

export async function getDocumentDownloadLink(
  tenantSlug: string,
  documentId: string,
): Promise<{ success: boolean; url?: string; fileName?: string | null; error?: string }> {
  if (!UUID_PATTERN.test(documentId)) {
    return { success: false, error: 'Invalid document identifier.' };
  }
  const authorization = await authorizeServerAction({
    permission: 'documents.records.view',
    requestedTenantSlug: tenantSlug,
    resolveResource: { type: 'school_document', id: documentId },
  });
  if (!authorization.ok) {
    return { success: false, error: authorization.error };
  }
  const tenantId = authorization.target.tenantId;
  if (!tenantId) return { success: false, error: 'Tenant not found.' };

  const actorName = resolveActorName(authorization.authContext, authorization.user);

  try {
    let doc: {
      storage_bucket: string | null;
      storage_path: string | null;
      file_url: string | null;
      file_name: string | null;
    } | null = null;

    const pool = getPgPool();
    if (pool) {
      const res = await pool.query(
        `SELECT storage_bucket, storage_path, file_url, file_name
           FROM public.school_documents
          WHERE id = $1 AND tenant_id = $2`,
        [documentId, tenantId],
      );
      if (res.rowCount && res.rowCount > 0) doc = res.rows[0];
    } else {
      const admin = createAdminClient();
      const { data, error } = await admin
        .from('school_documents')
        .select('storage_bucket, storage_path, file_url, file_name')
        .eq('id', documentId)
        .eq('tenant_id', tenantId)
        .maybeSingle();
      if (error) throw error;
      doc = data;
    }

    if (!doc) return { success: false, error: 'Document not found.' };

    let resolvedUrl: string | null = null;

    if (doc.storage_bucket && doc.storage_path) {
      if (
        doc.storage_bucket !== SCHOOL_DOCUMENTS_BUCKET ||
        !isValidStoragePathForTenant(tenantId, doc.storage_path)
      ) {
        return { success: false, error: 'Invalid document storage reference.' };
      }
      const admin = createAdminClient();
      const { data: signed, error: signError } = await admin.storage
        .from(SCHOOL_DOCUMENTS_BUCKET)
        .createSignedUrl(doc.storage_path, 300); // 5-minute signed link
      if (signError || !signed?.signedUrl) {
        return { success: false, error: 'Could not generate a secure download link.' };
      }
      resolvedUrl = signed.signedUrl;
    } else if (doc.file_url) {
      resolvedUrl = sanitizeSafeHttpUrl(doc.file_url);
    }

    if (!resolvedUrl) {
      return { success: false, error: 'No file or link is attached to this document record.' };
    }

    await appendAccessLog({
      tenantId,
      documentId,
      action: 'downloaded',
      actorId: authorization.authContext.actorId,
      actorName,
      notes: doc.file_name || 'Opened document link',
    });

    return { success: true, url: resolvedUrl, fileName: doc.file_name };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to retrieve document link.',
    };
  }
}
