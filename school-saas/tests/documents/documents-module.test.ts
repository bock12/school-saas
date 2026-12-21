import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildTenantStoragePath,
  canTransitionDocumentStatus,
  csvEscapeCell,
  formatFileSize,
  isValidStoragePathForTenant,
  parseTagsList,
  sanitizeFileName,
  sanitizeSafeHttpUrl,
  validateUploadFileMetadata,
} from '../../src/lib/documents/validation';
import {
  getAssignmentGrants,
  getBaseRoleGrants,
  getPermissionDefinition,
  type BaseRole,
  type CanonicalPermission,
  type StaffAssignmentType,
} from '../../src/lib/auth/permissions-registry';

const ROOT = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

const DOCUMENT_PERMISSIONS: CanonicalPermission[] = [
  'documents.records.view',
  'documents.records.manage',
  'documents.records.verify',
  'documents.records.archive',
];

describe('Digital Document Vault Module — Schema, Security, RBAC & Workflows', () => {
  test('document status state machine enforces valid verification and archival transitions', () => {
    assert.equal(canTransitionDocumentStatus('pending_review', 'verified'), true);
    assert.equal(canTransitionDocumentStatus('pending_review', 'rejected'), true);
    assert.equal(canTransitionDocumentStatus('pending_review', 'archived'), true);
    assert.equal(canTransitionDocumentStatus('verified', 'expired'), true);
    assert.equal(canTransitionDocumentStatus('verified', 'archived'), true);
    assert.equal(canTransitionDocumentStatus('rejected', 'pending_review'), true);
    assert.equal(canTransitionDocumentStatus('archived', 'pending_review'), true);

    assert.equal(canTransitionDocumentStatus('archived', 'verified'), false);
    assert.equal(canTransitionDocumentStatus('verified', 'rejected'), false);
    assert.equal(canTransitionDocumentStatus('expired', 'verified'), false);
  });

  test('upload allowlist, storage path scoping, URL, filename, and CSV helpers validate safely', () => {
    assert.equal(
      validateUploadFileMetadata({ name: 'birth-cert.pdf', mimeType: 'application/pdf', sizeBytes: 1024 }).ok,
      true,
    );
    assert.equal(
      validateUploadFileMetadata({ name: 'photo.png', mimeType: 'image/png', sizeBytes: 2048 }).ok,
      true,
    );
    // Normalize empty/generic/alias MIME types for allowlisted extensions
    const emptyMimePdf = validateUploadFileMetadata({ name: 'scan.pdf', mimeType: '', sizeBytes: 1024 });
    assert.equal(emptyMimePdf.ok, true);
    assert.equal(emptyMimePdf.canonicalMimeType, 'application/pdf');
    const octetMimeDocx = validateUploadFileMetadata({
      name: 'letter.docx',
      mimeType: 'application/octet-stream',
      sizeBytes: 2048,
    });
    assert.equal(octetMimeDocx.ok, true);
    assert.equal(
      octetMimeDocx.canonicalMimeType,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    const aliasCsv = validateUploadFileMetadata({ name: 'roster.csv', mimeType: 'application/x-csv', sizeBytes: 512 });
    assert.equal(aliasCsv.ok, true);
    assert.equal(aliasCsv.canonicalMimeType, 'text/csv');
    // Reject dangerous XSS / executable formats
    assert.equal(
      validateUploadFileMetadata({ name: 'payload.svg', mimeType: 'image/svg+xml', sizeBytes: 512 }).ok,
      false,
    );
    assert.equal(
      validateUploadFileMetadata({ name: 'exploit.html', mimeType: 'text/html', sizeBytes: 512 }).ok,
      false,
    );
    assert.equal(
      validateUploadFileMetadata({ name: 'script.js', mimeType: 'application/javascript', sizeBytes: 512 }).ok,
      false,
    );
    // Reject oversized (>10 MB) and empty files
    assert.equal(
      validateUploadFileMetadata({ name: 'huge.pdf', mimeType: 'application/pdf', sizeBytes: 11 * 1024 * 1024 }).ok,
      false,
    );
    assert.equal(
      validateUploadFileMetadata({ name: 'empty.pdf', mimeType: 'application/pdf', sizeBytes: 0 }).ok,
      false,
    );

    assert.equal(sanitizeFileName('../../evil/path/my cert (1).pdf'), 'my_cert_1_.pdf');
    const storagePath = buildTenantStoragePath('tenant-abc', 'student', 'tok-123', '../report card.pdf');
    assert.equal(storagePath, 'tenant-abc/student/tok-123-report_card.pdf');
    assert.equal(isValidStoragePathForTenant('tenant-abc', storagePath), true);
    assert.equal(isValidStoragePathForTenant('tenant-xyz', storagePath), false);
    assert.equal(isValidStoragePathForTenant('tenant-abc', 'tenant-abc/../other/file.pdf'), false);

    assert.equal(sanitizeSafeHttpUrl('https://example.org/doc.pdf'), 'https://example.org/doc.pdf');
    assert.equal(sanitizeSafeHttpUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeSafeHttpUrl('data:text/html,<script>alert(1)</script>'), null);

    assert.equal(csvEscapeCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
    assert.equal(csvEscapeCell('hello, world'), '"hello, world"');
    assert.equal(formatFileSize(1536), '1.5 KB');
    assert.deepEqual(parseTagsList('Onboarding, VERIFIED, onboarding, 2026'), ['onboarding', 'verified', '2026']);
  });

  test('RBAC permissions enforce strict least-privilege across roles and assignments', () => {
    for (const perm of DOCUMENT_PERMISSIONS) {
      const def = getPermissionDefinition(perm);
      assert.equal(def.canonicalScope, 'school');
      assert.deepEqual(def.allowedScopes, ['platform', 'organization', 'school']);
    }

    for (const role of ['super_admin', 'org_admin', 'school_admin'] as BaseRole[]) {
      const grants = getBaseRoleGrants(role).map((g) => g.permission);
      for (const perm of DOCUMENT_PERMISSIONS) {
        assert.ok(grants.includes(perm), `${role} must hold ${perm}`);
      }
    }

    for (const role of ['teacher', 'student', 'parent'] as BaseRole[]) {
      const grants = getBaseRoleGrants(role).map((g) => g.permission);
      for (const perm of DOCUMENT_PERMISSIONS) {
        assert.equal(grants.includes(perm), false, `${role} must NOT hold ${perm}`);
      }
    }

    const vpGrants = getAssignmentGrants('vice_principal').map((g) => g.permission);
    assert.ok(vpGrants.includes('documents.records.view'));
    assert.equal(vpGrants.includes('documents.records.manage'), false);
    assert.equal(vpGrants.includes('documents.records.verify'), false);
    assert.equal(vpGrants.includes('documents.records.archive'), false);

    for (const assign of ['subject_teacher', 'form_master', 'hod', 'exam_officer'] as StaffAssignmentType[]) {
      const grants = getAssignmentGrants(assign).map((g) => g.permission);
      for (const perm of DOCUMENT_PERMISSIONS) {
        assert.equal(grants.includes(perm), false, `${assign} must NOT hold ${perm}`);
      }
    }
  });

  test('migration 058 creates tables with strict confidential RLS, cross-tenant triggers, ON DELETE RESTRICT, and append-only audit logs', () => {
    const sql = read('supabase/migrations/058_documents_module.sql');

    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.school_documents/);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.document_access_logs/);
    assert.match(sql, /chk_document_entity_owner/);
    assert.match(sql, /chk_document_storage_pair/);
    assert.match(sql, /validate_document_tenant_integrity/);
    assert.match(sql, /ON DELETE RESTRICT/g);
    assert.doesNotMatch(sql, /^\s+current_role\s+/m);
    assert.doesNotMatch(sql, /is_teacher\(\)/);

    // Append-only audit logs: SELECT + INSERT only, never UPDATE/DELETE/FOR ALL policy
    const logPolicies = sql.match(/CREATE POLICY[^;]*ON public\.document_access_logs[^;]*;/gi) || [];
    assert.equal(logPolicies.length, 2, 'document_access_logs must have exactly 2 policies (SELECT + INSERT)');
    for (const stmt of logPolicies) {
      assert.doesNotMatch(stmt, /FOR (ALL|UPDATE|DELETE)/i);
    }

    for (const perm of DOCUMENT_PERMISSIONS) {
      assert.ok(sql.includes(`'${perm}'`), `Migration 058 must seed ${perm}`);
    }
  });

  test('all three document routes replace mock arrays and server actions authorize every endpoint', () => {
    for (const pagePath of [
      'src/app/[tenant]/admin/students/documents/page.tsx',
      'src/app/[tenant]/admin/staff/documents/page.tsx',
      'src/app/[tenant]/admin/parents/documents/page.tsx',
    ]) {
      const content = read(pagePath);
      assert.doesNotMatch(content, /mockDocuments|mockStaffDocs|mockParentsDocs/);
      assert.match(content, /DocumentVaultView/);
    }

    const view = read('src/app/[tenant]/admin/_components/document-vault-view.tsx');
    assert.doesNotMatch(view, /dangerouslySetInnerHTML|window\.open|window\.alert|window\.confirm/);

    const actions = read('src/lib/actions/documents.ts');
    const authCalls = actions.match(/authorizeServerAction\(/g) || [];
    assert.ok(authCalls.length >= 6, `Expected >=6 authorizeServerAction calls in documents.ts, got ${authCalls.length}`);
  });
});
