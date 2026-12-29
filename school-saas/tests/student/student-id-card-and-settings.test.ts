import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  evaluateAuthorization,
  createTestSecurityContext,
} from '@/lib/auth/authorization-engine';
import {
  requireServerActionAuthorizationWithDependencies,
  type ServerActionAuthorizationDependencies,
} from '@/lib/auth/server-action-authorization-core';
import type { TrustedResourceTarget } from '@/lib/auth/resource-resolver';
import {
  FACILITY_CHECKPOINT_NAMES,
  buildDefaultStudentIdCardConfig,
  normalizeStudentIdCardConfig,
} from '@/lib/types/student-id-card';
import {
  MAX_SIGNATURE_DATA_URL_LENGTH,
  OFFICER_SIGNATURE_ROLES,
  getSignatureRoleLabel,
  inferOfficerSignatureRole,
  isSignatureRequiredForRoleOrTitle,
  sanitizeSignatureDataUrl,
} from '@/lib/types/officer-signatures';
import {
  ID_CARD_THEME_PRESETS,
  getContrastRatio,
  normalizeHexColor,
  resolveIdCardTheme,
} from '@/components/shared/student-id-card/id-card-theme';
import {
  buildQrMatrix,
  buildStudentVerifyUrl,
  encodeCode39Bars,
  sanitizeCode39Value,
} from '@/components/shared/student-id-card/id-card-codes';
import { verifyPublicStudentIdCard } from '@/lib/actions/student-id-card';

const ROOT = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

describe('Tenant Settings Authorization & Persistence Boundaries', () => {
  const ORG_ID = 'org-albert-academy';
  const SCHOOL_A = 'school-albert-academy-pm';
  const SCHOOL_OTHER = 'school-foreign-tenant';

  test('saveOrgSettings uses tenant-scoped staff.accounts.manage instead of platform.tenants.manage', () => {
    const tenantActions = read('src/app/actions/tenant.ts');
    const saveOrgStart = tenantActions.indexOf('export async function saveOrgSettings(');
    assert.ok(saveOrgStart >= 0, 'saveOrgSettings must exist');
    const saveOrgBody = tenantActions.slice(saveOrgStart);

    assert.match(
      saveOrgBody,
      /requireTenantAuthorization\(tenantId,\s*'staff\.accounts\.manage'\)/,
      'saveOrgSettings must authorize via tenant-scoped staff.accounts.manage',
    );
    assert.doesNotMatch(
      saveOrgBody,
      /platform\.tenants\.manage/,
      'saveOrgSettings must not require super-admin-only platform.tenants.manage',
    );
    assert.match(
      saveOrgBody,
      /if\s*\(tenantError\)\s*\{\s*return\s*\{\s*success:\s*false,\s*error:\s*tenantError\.message\s*\}/,
      'saveOrgSettings must surface Supabase tenants update errors instead of failing silently',
    );
  });

  test('addSchoolToOrg authorizes org_admin and super_admin while blocking school_admin', () => {
    const tenantActions = read('src/app/actions/tenant.ts');
    const start = tenantActions.indexOf('export async function addSchoolToOrg(');
    const end = tenantActions.indexOf('export async function assignSchoolAdmin(');
    assert.ok(start >= 0 && end > start, 'addSchoolToOrg block must exist');
    const body = tenantActions.slice(start, end);

    assert.match(body, /requireTenantAuthorization\(orgId,\s*'staff\.accounts\.manage'\)/);
    assert.match(body, /baseRole !== 'org_admin'/);
    assert.match(body, /baseRole !== 'super_admin'/);
    assert.doesNotMatch(body, /platform\.tenants\.manage/);
  });

  test('settings page passes logo_url and renders inline errorMsg feedback', () => {
    const settingsPage = read('src/app/[tenant]/admin/settings/page.tsx');
    assert.match(settingsPage, /logo_url:\s*logoUrl \|\| null/);
    assert.match(settingsPage, /\{errorMsg\s*\?/);
  });

  test('staff.accounts.manage authorizes own-tenant school_admin, org_admin (org & child school), and super_admin while denying cross-tenant & non-admin roles', async () => {
    const schoolATarget = { tenantId: SCHOOL_A, organizationId: ORG_ID } as TrustedResourceTarget;
    const orgTarget = { tenantId: ORG_ID } as TrustedResourceTarget;
    const foreignTarget = { tenantId: SCHOOL_OTHER } as TrustedResourceTarget;

    // 1. Same-tenant school_admin -> ALLOWED
    const schoolAdminCtx = createTestSecurityContext({
      actorId: 'usr-school-admin',
      baseRole: 'school_admin',
      tenantId: SCHOOL_A,
    });
    assert.equal(evaluateAuthorization(schoolAdminCtx, 'staff.accounts.manage', schoolATarget).allowed, true);

    // 2. org_admin on own org AND on child school -> ALLOWED
    const orgAdminCtx = createTestSecurityContext({
      actorId: 'usr-org-admin',
      baseRole: 'org_admin',
      tenantId: ORG_ID,
      organizationSubtenantIds: [SCHOOL_A],
    });
    assert.equal(evaluateAuthorization(orgAdminCtx, 'staff.accounts.manage', orgTarget).allowed, true);
    assert.equal(evaluateAuthorization(orgAdminCtx, 'staff.accounts.manage', schoolATarget).allowed, true);

    // 3. super_admin -> ALLOWED
    const superAdminCtx = createTestSecurityContext({
      actorId: 'usr-super-admin',
      baseRole: 'super_admin',
      isSuperAdmin: true,
      tenantId: null,
    });
    assert.equal(evaluateAuthorization(superAdminCtx, 'staff.accounts.manage', schoolATarget).allowed, true);

    // 4. Cross-tenant school_admin & org_admin -> DENIED
    assert.equal(evaluateAuthorization(schoolAdminCtx, 'staff.accounts.manage', foreignTarget).allowed, false);
    assert.equal(evaluateAuthorization(orgAdminCtx, 'staff.accounts.manage', foreignTarget).allowed, false);

    // 5. Non-admin roles -> DENIED even on same tenant
    for (const role of ['teacher', 'student', 'parent'] as const) {
      const ctx = createTestSecurityContext({
        actorId: `usr-${role}`,
        baseRole: role,
        tenantId: SCHOOL_A,
      });
      assert.equal(
        evaluateAuthorization(ctx, 'staff.accounts.manage', schoolATarget).allowed,
        false,
        `Role [${role}] must be denied staff.accounts.manage`,
      );
    }

    // 6. Server Action boundary executes cleanly for same-tenant school_admin and rejects cross-tenant
    const fakeSupabase = {
      auth: {
        getUser: async () => ({ data: { user: { id: 'usr-school-admin' } }, error: null }),
      },
    };
    const depsAllowed = {
      resolveAuthorizationContext: async () => schoolAdminCtx,
      resolveTrustedTenantTarget: async () => schoolATarget,
      resolveTrustedResourceTarget: async () => schoolATarget,
    } as unknown as ServerActionAuthorizationDependencies;

    const okResult = await requireServerActionAuthorizationWithDependencies(
      { permission: 'staff.accounts.manage', requestedTenantSlug: 'albert-academy-pm' },
      fakeSupabase,
      depsAllowed,
    );
    assert.equal(okResult.ok, true);

    const depsCrossTenant = {
      ...depsAllowed,
      resolveTrustedTenantTarget: async () => foreignTarget,
    } as unknown as ServerActionAuthorizationDependencies;

    await assert.rejects(
      requireServerActionAuthorizationWithDependencies(
        { permission: 'staff.accounts.manage', requestedTenantSlug: 'other-school' },
        fakeSupabase,
        depsCrossTenant,
      ),
      /Cross-tenant access denied/,
    );
  });
});

describe('CR80 Student ID Card Generator, QR Codes, Bulk Export & Public Verification', () => {
  test('buildDefaultStudentIdCardConfig and normalizeStudentIdCardConfig sanitize fields and preserve hybrid theme modes', () => {
    const defaults = buildDefaultStudentIdCardConfig(
      {
        name: 'Greenwood International Academy',
        slug: 'albert-academy-pm',
        primaryColor: '#1e3a8a',
        secondaryColor: '#f59e0b',
      },
      '2026/2027',
    );
    assert.equal(defaults.activeOrientation, 'portrait');
    assert.equal(defaults.themeMode, 'branding');
    assert.equal(defaults.primaryColor, '#1E3A8A');
    assert.equal(defaults.accentColor, '#F59E0B');

    const normalized = normalizeStudentIdCardConfig(
      {
        activeOrientation: 'landscape',
        themeMode: 'logo',
        primaryColor: '#abc',
        accentColor: 'not-a-color',
        extractedSwatches: ['#112233', 'bad', '#445566'],
      },
      defaults,
    );
    assert.equal(normalized.activeOrientation, 'landscape');
    assert.equal(normalized.themeMode, 'logo');
    assert.equal(normalized.primaryColor, '#AABBCC');
    assert.equal(normalized.accentColor, '#F59E0B');
    assert.deepEqual(normalized.extractedSwatches, ['#112233', '#445566']);
  });

  test('resolveIdCardTheme resolves branding, preset, custom, and logo modes with legible contrast', () => {
    assert.equal(normalizeHexColor('#0f0', '#000000'), '#00FF00');

    const preset = ID_CARD_THEME_PRESETS[0];
    const presetTheme = resolveIdCardTheme({
      themeMode: 'preset',
      presetId: preset.id,
      primaryColor: preset.primary,
      accentColor: preset.accent,
    });
    assert.equal(presetTheme.primary, preset.primary);
    assert.equal(presetTheme.accent, preset.accent);
    assert.ok(getContrastRatio(presetTheme.labelColor, '#FFFFFF') >= 4.5);

    const identicalTheme = resolveIdCardTheme(
      { themeMode: 'branding' },
      { primaryColor: '#1E3A8A', secondaryColor: '#1E40AF' },
    );
    assert.notEqual(identicalTheme.accent, '#1E40AF', 'Near-identical branding colors should fall back to gold accent');

    const lowTitleContrastTheme = resolveIdCardTheme(
      { themeMode: 'branding' },
      { primaryColor: '#1E3A8A', secondaryColor: '#1D4ED8' },
    );
    assert.equal(lowTitleContrastTheme.headerTitleAutoWhite, true, 'Low-contrast accent should auto-switch header title to white');

    const customTheme = resolveIdCardTheme({
      themeMode: 'custom',
      primaryColor: '#065F46',
      accentColor: '#FDE047',
    });
    assert.equal(customTheme.primary, '#065F46');
    assert.equal(customTheme.accent, '#FDE047');
  });

  test('real ISO/IEC 18004 QR matrix, verification URL builder, and Code 39 barcode generation work cleanly', () => {
    const verifyUrl = buildStudentVerifyUrl(
      { slug: 'albert-academy-pm', domain: 'portal.greenwood.edu' },
      'GIA-2026-0042',
    );
    assert.equal(verifyUrl, 'https://portal.greenwood.edu/albert-academy-pm/verify?id=GIA-2026-0042');

    const matrix = buildQrMatrix(verifyUrl);
    assert.ok(matrix.length >= 21, 'QR matrix must be at least Version 1 (21x21)');
    assert.equal(matrix.length, matrix[0].length, 'QR matrix must be square');
    assert.equal(matrix[0][0], true, 'Top-left finder pattern corner must be dark');

    assert.equal(sanitizeCode39Value('gia-2026/42!'), 'GIA-2026/42');
    const barcode = encodeCode39Bars('GIA-2026-0042');
    assert.ok(barcode.bars.length > 20);
    assert.ok(barcode.totalWidth > 50);
  });

  test('verifyPublicStudentIdCard validates inputs fail-closed and exposes zero PII fields', async () => {
    const badSlug = await verifyPublicStudentIdCard('invalid slug!', 'GIA-2026-0042');
    assert.equal(badSlug.success, false);
    assert.equal(badSlug.found, false);

    const shortId = await verifyPublicStudentIdCard('albert-academy-pm', 'AB');
    assert.equal(shortId.success, false);
    assert.match(shortId.error || '', /Student ID/);

    const source = read('src/lib/actions/student-id-card.ts');
    const verifyStart = source.indexOf('export async function verifyPublicStudentIdCard(');
    const verifyBody = source.slice(verifyStart);
    assert.doesNotMatch(
      verifyBody,
      /\bs\.email\b|\bs\.phone\b|\bguardian_|\bblood_group\b|\bdate_of_birth\b|\bs\.address\b/,
      'Public ID verification query must never select student PII columns',
    );
  });

  test('bulk CR80 PDF export module and bulk operations UI wire A4 pairs, A4 duplex, CR80 exact deck, guilloche waves, and house icons', () => {
    const exporter = read('src/components/shared/student-id-card/cr80-export.ts');
    assert.match(exporter, /export async function downloadBulkCr80Pdf\(/);
    assert.match(exporter, /function drawGuillocheWaves\(/);
    assert.match(exporter, /function drawHouseIcon\(/);
    assert.match(exporter, /a4-pairs/);
    assert.match(exporter, /a4-duplex/);
    assert.match(exporter, /exact/);

    const bulkPage = read('src/app/[tenant]/admin/students/bulk/page.tsx');
    const bulkClient = read('src/app/[tenant]/admin/students/bulk/_components/bulk-operations-client.tsx');
    assert.match(bulkPage, /readStudentIdCardConfigByTenantId/);
    assert.match(bulkPage, /readStudentCardSummariesByTenantId/);
    assert.match(bulkPage, /school_houses/);
    assert.match(bulkClient, /downloadBulkCr80Pdf/);
    assert.match(bulkClient, /bulkIssueStudentIdCardsAction/);
    assert.match(bulkClient, /<StudentCr80IdCard/);
  });
});

describe('CR80 Student ID Card Issuance, Reissuance & Revocation Tracking', () => {
  test('migration 072_student_id_cards.sql defines unique serial constraint, RLS policies, and student ownership check', () => {
    const sql = read('supabase/migrations/072_student_id_cards.sql');
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.student_id_cards/i);
    assert.match(sql, /UNIQUE\s*\(\s*tenant_id,\s*card_serial\s*\)/i);
    assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
    assert.match(sql, /is_school_admin\(\)/i);
    assert.match(sql, /profile_id\s*=\s*auth\.uid\(\)/i);
  });

  test('buildStudentVerifyUrl embeds &card= serial param cleanly when issued serial is provided', () => {
    const urlWithSerial = buildStudentVerifyUrl(
      { slug: 'albert-academy-pm', domain: 'portal.greenwood.edu' },
      'GIA-2026-0042',
      null,
      'cid-2026-ab12cd',
    );
    assert.equal(
      urlWithSerial,
      'https://portal.greenwood.edu/albert-academy-pm/verify?id=GIA-2026-0042&card=CID-2026-AB12CD',
    );

    const qrWithSerial = buildQrMatrix(urlWithSerial);
    assert.ok(qrWithSerial.length >= 25);
  });

  test('issuance, bulk issuance, history, and revocation server actions enforce RBAC, crypto serials, transactions, and tenant isolation', () => {
    const source = read('src/lib/actions/student-id-card.ts');

    assert.match(source, /crypto\.randomBytes\(/);
    assert.doesNotMatch(source, /Math\.random\s*\(/);

    for (const [fnName, perm] of [
      ['getStudentIdCardHistoryAction', 'students.records.view'],
      ['issueStudentIdCardAction', 'students.records.manage'],
      ['bulkIssueStudentIdCardsAction', 'students.records.manage'],
      ['revokeStudentIdCardAction', 'students.records.manage'],
    ] as const) {
      const idx = source.indexOf(`export async function ${fnName}(`);
      assert.ok(idx >= 0, `${fnName} must exist`);
      const snippet = source.slice(idx, idx + 600);
      assert.match(
        snippet,
        new RegExp(`permission:\\s*'${perm}'`),
        `${fnName} must enforce ${perm}`,
      );
      assert.match(snippet, /if\s*\(!authorization\.ok\)/);
    }

    assert.match(source, /BEGIN/);
    assert.match(source, /COMMIT/);
    assert.match(source, /ROLLBACK/);
    assert.match(source, /status\s*=\s*'reissued'/);
    assert.match(source, /status\s*=\s*'revoked'/);
  });

  test('verifyPublicStudentIdCard detects revoked, reissued, expired, and inactive states without leaking PII', async () => {
    const badCard = await verifyPublicStudentIdCard('albert-academy-pm', 'GIA-2026-0042', 'X');
    assert.equal(badCard.success, false);
    assert.match(badCard.error || '', /Invalid card serial format/);

    const verifyPage = read('src/app/[tenant]/verify/page.tsx');
    assert.match(verifyPage, /card\?: string/);
    assert.match(verifyPage, /Card Revoked/);
    assert.match(verifyPage, /Superseded Card/);
    assert.match(verifyPage, /Card Expired/);
    assert.match(verifyPage, /revocation_reason/);

    const modal = read('src/app/[tenant]/admin/students/_components/student-id-card-modal.tsx');
    assert.match(modal, /issueStudentIdCardAction/);
    assert.match(modal, /revokeStudentIdCardAction/);
    assert.match(modal, /getStudentIdCardHistoryAction/);

    const studentTab = read('src/components/student/tabs/StudentProfileTab.tsx');
    assert.match(studentTab, /bundle\.idCardSummary/);
    assert.match(studentTab, /Pending Issuance/);
  });
});

describe('Missing ID Card Complaints, Campus/Facility Gate Flagging & Senior Officer Signatures', () => {
  test('migration 073 defines missing card incidents, facility access logs, and staff official signatures with RLS', () => {
    const sql = read('supabase/migrations/073_id_card_incidents_and_officer_signatures.sql');
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.student_id_card_incidents/i);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.student_id_card_access_logs/i);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.staff_official_signatures/i);
    assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
    assert.match(sql, /is_school_admin\(\)/i);
  });

  test('FACILITY_CHECKPOINT_NAMES and normalizeStudentIdCardConfig support principalSignatureUrl and checkpoints', () => {
    const typesSrc = read('src/lib/types/student-id-card.ts');
    assert.match(typesSrc, /FACILITY_CHECKPOINT_NAMES/);
    assert.match(typesSrc, /Main Campus Gate/);
    assert.match(typesSrc, /Examination Hall/);

    const defaults = buildDefaultStudentIdCardConfig({ name: 'Test Academy', slug: 'test-academy' });
    const cleanPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const valid = normalizeStudentIdCardConfig({ principalSignatureUrl: cleanPng }, defaults);
    assert.equal(valid.principalSignatureUrl, cleanPng);

    const rejectedSvg = normalizeStudentIdCardConfig(
      { principalSignatureUrl: 'data:image/svg+xml;base64,PHN2Zy8+' },
      defaults,
    );
    assert.equal(rejectedSvg.principalSignatureUrl, null);
  });

  test('missing card reporting, gate checkpoint scanning, and security desk actions enforce RBAC and zero PII on public verify', () => {
    const cardActions = read('src/lib/actions/student-id-card.ts');
    assert.match(cardActions, /export async function reportMissingStudentIdCardAction\(/);
    assert.match(cardActions, /export async function scanStudentIdForFacilityAccessAction\(/);
    assert.match(cardActions, /export async function getCardSecurityWorkspaceAction\(/);
    assert.match(cardActions, /export async function resolveIdCardIncidentAction\(/);
    assert.match(cardActions, /export async function readOpenIncidentForStudent\(/);
    assert.match(cardActions, /open_incident_alert/);

    const portalActions = read('src/lib/actions/student-portal.ts');
    assert.match(portalActions, /readOpenIncidentForStudent/);
    assert.match(portalActions, /openIdCardIncident/);

    const cardSecurityPage = read('src/app/[tenant]/admin/security/_components/security-dashboard-client.tsx');
    assert.match(cardSecurityPage, /scanStudentIdForFacilityAccessAction/);
    assert.match(cardSecurityPage, /reportMissingStudentIdCardAction/);
    assert.match(cardSecurityPage, /resolveIdCardIncidentAction/);

    const verifyPage = read('src/app/[tenant]/verify/page.tsx');
    assert.match(verifyPage, /open_incident_alert/);
    assert.match(cardActions, /SECURITY ALERT:/);

    const studentTab = read('src/components/student/tabs/StudentProfileTab.tsx');
    assert.match(studentTab, /Report Missing or Stolen ID Card/);
    assert.match(studentTab, /reportMissingStudentIdCardAction/);
  });

  test('sanitizeSignatureDataUrl rejects SVG/HTTP/oversized strings while inferOfficerSignatureRole detects senior officers', async () => {
    const sigTypes = await import('@/lib/types/officer-signatures');
    const cleanPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const cleanJpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/';

    assert.equal(sigTypes.sanitizeSignatureDataUrl(cleanPng), cleanPng);
    assert.equal(sigTypes.sanitizeSignatureDataUrl(cleanJpeg), cleanJpeg);
    assert.equal(sigTypes.sanitizeSignatureDataUrl('data:image/svg+xml;base64,PHN2Zz4='), null);
    assert.equal(sigTypes.sanitizeSignatureDataUrl('javascript:alert(1)'), null);
    assert.equal(sigTypes.sanitizeSignatureDataUrl('https://evil.example/sig.png'), null);
    assert.equal(
      sigTypes.sanitizeSignatureDataUrl(`data:image/png;base64,${'A'.repeat(sigTypes.MAX_SIGNATURE_DATA_URL_LENGTH + 10)}`),
      null,
    );

    assert.equal(sigTypes.inferOfficerSignatureRole('school_admin', 'Principal'), 'principal');
    assert.equal(sigTypes.inferOfficerSignatureRole('teacher', 'Vice Principal Academics'), 'vice_principal');
    assert.equal(sigTypes.inferOfficerSignatureRole('exam_officer', null), 'exam_officer');
    assert.equal(sigTypes.inferOfficerSignatureRole('teacher', 'Head of Department - Sciences'), 'hod');
    assert.equal(sigTypes.inferOfficerSignatureRole('teacher', 'Form Master JSS 2A'), 'form_master');
    assert.equal(sigTypes.isSignatureRequiredForRoleOrTitle('Mathematics Teacher', 'teacher'), false);
    assert.equal(sigTypes.isSignatureRequiredForRoleOrTitle('Exam Officer', 'teacher'), true);
  });

  test('staff onboarding, officer signature directory, CR80 ID cards, report cards, transcripts, and graduation wire official signatures', () => {
    const digitalModal = read('src/components/shared/DigitalSignatureModal.tsx');
    assert.match(digitalModal, /normalizeUploadedSignatureFile/);
    assert.match(digitalModal, /Upload Image/);

    const captureWidget = read('src/components/shared/OfficerSignatureCapture.tsx');
    assert.match(captureWidget, /SIGNATURE_ROLE_SPECS/);
    assert.match(captureWidget, /normalizeUploadedSignatureFile/);

    const userActions = read('src/app/actions/users.ts');
    assert.match(userActions, /upsertOfficerSignatureDirect/);
    assert.match(userActions, /officialSignature\?: OfficialSignaturePayload \| null/);

    const hcmActions = read('src/lib/actions/staff-hcm.ts');
    assert.match(hcmActions, /upsertOfficerSignatureDirect/);

    const createCredModal = read('src/app/[tenant]/admin/users-roles/_components/create-user-credentials-modal.tsx');
    const editUserModal = read('src/app/[tenant]/admin/users-roles/_components/edit-user-modal.tsx');
    const empPage = read('src/app/[tenant]/admin/staff/employees/page.tsx');
    const nonTeachingPage = read('src/app/[tenant]/admin/staff/non-teaching/page.tsx');
    const settingsPage = read('src/app/[tenant]/admin/settings/page.tsx');

    assert.match(createCredModal, /OfficerSignatureCapture/);
    assert.match(editUserModal, /OfficerSignatureCapture/);
    assert.match(empPage, /OfficerSignatureCapture/);
    assert.match(nonTeachingPage, /OfficerSignatureCapture/);
    assert.match(settingsPage, /Official Officer Signatures Directory/);
    assert.match(settingsPage, /saveOfficerSignatureAction/);

    const cr80Card = read('src/components/shared/student-id-card/StudentCr80IdCard.tsx');
    const cr80Export = read('src/components/shared/student-id-card/cr80-export.ts');
    const idCardModal = read('src/app/[tenant]/admin/students/_components/student-id-card-modal.tsx');
    assert.match(cr80Card, /principalSignatureUrl/);
    assert.match(cr80Export, /principalSigImg/);
    assert.match(idCardModal, /DigitalSignatureModal/);

    const examActions = read('src/lib/actions/examinations.ts');
    const reportCardsPage = read('src/app/[tenant]/admin/academics/examinations/report-cards/page.tsx');
    const transcriptsPage = read('src/app/[tenant]/admin/academics/examinations/transcripts/page.tsx');
    const graduationPage = read('src/app/[tenant]/admin/students/graduation/page.tsx');
    assert.match(examActions, /readOfficerSignaturesByTenantId/);
    assert.match(reportCardsPage, /exam_officer_signature_url/);
    assert.match(transcriptsPage, /registrar_signature_url/);
    assert.match(graduationPage, /getOfficerSignaturesAction/);
    assert.match(graduationPage, /sigImageUrl/);
  });
});


describe('Missing ID Card Complaints & Campus Gate Access Flagging', () => {
  test('migration 073 creates student_id_card_incidents, access logs, and official signatures tables with tenant RLS', () => {
    const sql = read('supabase/migrations/073_id_card_incidents_and_officer_signatures.sql');
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.student_id_card_incidents/i);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.student_id_card_access_logs/i);
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.staff_official_signatures/i);
    assert.match(sql, /flagged_access_attempt/);
    assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
    assert.match(sql, /tenant_id\s+(?:=\s*public\.get_my_tenant_id\(\)|IN\s*\(SELECT tenant_id FROM public\.profiles WHERE id = auth\.uid\(\)\))/i);
  });

  test('FACILITY_CHECKPOINT_NAMES includes campus gates, library, and exam hall checkpoints', () => {
    assert.ok(FACILITY_CHECKPOINT_NAMES.includes('Main Campus Gate'));
    assert.ok(FACILITY_CHECKPOINT_NAMES.includes('Library'));
    assert.ok(FACILITY_CHECKPOINT_NAMES.includes('Examination Hall'));
    assert.ok(FACILITY_CHECKPOINT_NAMES.length >= 5);
  });

  test('missing card reporting, gate scanning, and incident resolution enforce ownership, RBAC, and auto-revocation', () => {
    const source = read('src/lib/actions/student-id-card.ts');

    for (const fnName of [
      'readOpenIncidentForStudent',
      'reportMissingStudentIdCardAction',
      'scanStudentIdForFacilityAccessAction',
      'getCardSecurityWorkspaceAction',
      'resolveIdCardIncidentAction',
    ]) {
      assert.ok(
        source.includes(`export async function ${fnName}(`),
        `${fnName} must be exported`,
      );
    }

    const reportStart = source.indexOf('export async function reportMissingStudentIdCardAction(');
    const scanStart = source.indexOf('export async function scanStudentIdForFacilityAccessAction(');
    const reportBody = source.slice(reportStart, scanStart);
    assert.match(reportBody, /profile_id = \$2/, 'Student self-report must bind to authenticated profile_id');
    assert.match(reportBody, /permission:\s*'students\.records\.manage'/, 'Staff filing requires students.records.manage');
    assert.match(reportBody, /SET status = 'revoked'/, 'Lost or stolen report must auto-revoke active card');
    assert.match(reportBody, /BEGIN/);
    assert.match(reportBody, /COMMIT/);

    const scanBody = source.slice(scanStart);
    assert.match(scanBody, /permission:\s*'students\.records\.view'/);
    assert.match(scanBody, /flagged_access_attempt/);
    assert.match(source, /open_incident_alert/);

    const studentTab = read('src/components/student/tabs/StudentProfileTab.tsx');
    assert.match(studentTab, /reportMissingStudentIdCardAction/);
    assert.match(studentTab, /Report Missing or Stolen ID Card/);

    const securityClient = read(
      'src/app/[tenant]/admin/security/_components/security-dashboard-client.tsx',
    );
    assert.match(securityClient, /scanStudentIdForFacilityAccessAction/);
    assert.match(securityClient, /resolveIdCardIncidentAction/);
    assert.match(securityClient, /reportMissingStudentIdCardAction/);

    const verifyPage = read('src/app/[tenant]/verify/page.tsx');
    assert.match(verifyPage, /open_incident_alert/);
  });
});

describe('Senior Officer & Staff Official Signatures (Draw & Upload Onboarding)', () => {
  test('sanitizeSignatureDataUrl permits only bounded raster data URIs and blocks SVG or script payloads', () => {
    const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const validJpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD=';
    const validWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

    assert.equal(sanitizeSignatureDataUrl(validPng), validPng);
    assert.equal(sanitizeSignatureDataUrl(validJpeg), validJpeg);
    assert.equal(sanitizeSignatureDataUrl(validWebp), validWebp);

    // Strips embedded line breaks from base64 data URIs
    assert.equal(sanitizeSignatureDataUrl(`  ${validPng.slice(0, 30)}\n${validPng.slice(30)}  `), validPng);

    // Strictly rejects SVG, remote URLs, javascript URIs, and oversized payloads
    assert.equal(sanitizeSignatureDataUrl('data:image/svg+xml;base64,PHN2Zy8+'), null);
    assert.equal(sanitizeSignatureDataUrl('https://evil.example/sig.png'), null);
    assert.equal(sanitizeSignatureDataUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeSignatureDataUrl(''), null);
    assert.equal(sanitizeSignatureDataUrl(null), null);

    const oversized = `data:image/png;base64,${'A'.repeat(MAX_SIGNATURE_DATA_URL_LENGTH + 10)}`;
    assert.equal(sanitizeSignatureDataUrl(oversized), null);
  });

  test('inferOfficerSignatureRole and isSignatureRequiredForRoleOrTitle cover all required signatory roles', () => {
    assert.equal(OFFICER_SIGNATURE_ROLES.length, 8);
    assert.equal(inferOfficerSignatureRole('Principal'), 'principal');
    assert.equal(inferOfficerSignatureRole('Headmaster / Director'), 'principal');
    assert.equal(inferOfficerSignatureRole('Vice Principal (Academics)'), 'vice_principal');
    assert.equal(inferOfficerSignatureRole('Exam Officer'), 'exam_officer');
    assert.equal(inferOfficerSignatureRole('Chief Examinations Controller'), 'exam_officer');
    assert.equal(inferOfficerSignatureRole('HOD Science'), 'hod');
    assert.equal(inferOfficerSignatureRole('Head of Department - Mathematics'), 'hod');
    assert.equal(inferOfficerSignatureRole('Form Master JSS 2A'), 'form_master');
    assert.equal(inferOfficerSignatureRole('Senior Class Teacher'), 'form_master');
    assert.equal(inferOfficerSignatureRole('School Registrar'), 'registrar');
    assert.equal(inferOfficerSignatureRole('School Bursar'), 'bursar');
    assert.equal(inferOfficerSignatureRole('Administrative Staff', 'school_admin'), 'school_admin');

    assert.equal(isSignatureRequiredForRoleOrTitle('Principal'), true);
    assert.equal(isSignatureRequiredForRoleOrTitle('Bus Driver', 'teacher'), false);
    assert.equal(getSignatureRoleLabel('exam_officer'), 'Examination Officer');
  });

  test('normalizeStudentIdCardConfig validates principalSignatureUrl and rejects unsafe SVG strings', () => {
    const defaults = buildDefaultStudentIdCardConfig({ name: 'Test Academy', slug: 'test-academy' }, '2026/2027');
    const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    const withValidSig = normalizeStudentIdCardConfig({ principalSignatureUrl: validPng }, defaults);
    assert.equal(withValidSig.principalSignatureUrl, validPng);

    const withSvgSig = normalizeStudentIdCardConfig(
      { principalSignatureUrl: 'data:image/svg+xml;base64,PHN2Zy8+' },
      defaults,
    );
    assert.equal(withSvgSig.principalSignatureUrl, null);

    const withClearedSig = normalizeStudentIdCardConfig(
      { principalSignatureUrl: null },
      { ...defaults, principalSignatureUrl: validPng },
    );
    assert.equal(withClearedSig.principalSignatureUrl, null);
  });

  test('officer signature actions, onboarding forms, and document templates wire Draw/Upload capture & rendering', () => {
    const sigActions = read('src/lib/actions/officer-signatures.ts');
    assert.match(sigActions, /export async function getOfficerSignaturesAction\(/);
    assert.match(sigActions, /export async function saveOfficerSignatureAction\(/);
    assert.match(sigActions, /export async function deleteOfficerSignatureAction\(/);
    assert.match(sigActions, /sanitizeSignatureDataUrl/);
    assert.match(sigActions, /permission:\s*'staff\.accounts\.manage'/);

    const sigModal = read('src/components/shared/DigitalSignatureModal.tsx');
    assert.match(sigModal, /normalizeUploadedSignatureFile/);
    assert.match(sigModal, /Draw/);
    assert.match(sigModal, /Upload/);

    const sigCapture = read('src/components/shared/OfficerSignatureCapture.tsx');
    assert.match(sigCapture, /SIGNATURE_ROLE_SPECS/);
    assert.match(sigCapture, /normalizeUploadedSignatureFile/);

    for (const onboardingPath of [
      'src/app/[tenant]/admin/users-roles/_components/create-user-credentials-modal.tsx',
      'src/app/[tenant]/admin/users-roles/_components/edit-user-modal.tsx',
      'src/app/[tenant]/admin/staff/employees/page.tsx',
    ]) {
      const src = read(onboardingPath);
      assert.match(src, /OfficerSignatureCapture/, `${onboardingPath} must embed OfficerSignatureCapture`);
    }

    const reportCards = read('src/app/[tenant]/admin/academics/examinations/report-cards/page.tsx');
    const transcripts = read('src/app/[tenant]/admin/academics/examinations/transcripts/page.tsx');
    const graduation = read('src/app/[tenant]/admin/students/graduation/page.tsx');
    const cr80Card = read('src/components/shared/student-id-card/StudentCr80IdCard.tsx');
    const cr80Export = read('src/components/shared/student-id-card/cr80-export.ts');

    assert.match(reportCards, /principal_signature_url/);
    assert.match(reportCards, /exam_officer_signature_url/);
    assert.match(reportCards, /form_master_signature_url/);
    assert.match(transcripts, /principal_signature_url/);
    assert.match(transcripts, /registrar_signature_url/);
    assert.match(graduation, /getOfficerSignaturesAction/);
    assert.match(cr80Card, /principalSignatureUrl/);
    assert.match(cr80Export, /principalSignatureUrl/);
  });

  test('computeInkBoundingBox trims transparent and white margins and ID cards use auto-trimmed full-scale signatures', async () => {
    const { computeInkBoundingBox } = await import('@/lib/utils/signature-image');

    // Transparent 10x6 buffer with ink only at (3..6, 2..3)
    const trans = new Uint8ClampedArray(10 * 6 * 4);
    for (let y = 2; y <= 3; y += 1) {
      for (let x = 3; x <= 6; x += 1) {
        const i = (y * 10 + x) * 4;
        trans[i] = 15;
        trans[i + 1] = 23;
        trans[i + 2] = 42;
        trans[i + 3] = 255;
      }
    }
    assert.deepEqual(computeInkBoundingBox(trans, 10, 6), { x: 3, y: 2, width: 4, height: 2 });

    // Opaque white 10x6 scan with dark ink only at (2..7, 1..4)
    const white = new Uint8ClampedArray(10 * 6 * 4).fill(255);
    for (let y = 1; y <= 4; y += 1) {
      for (let x = 2; x <= 7; x += 1) {
        const i = (y * 10 + x) * 4;
        white[i] = 20;
        white[i + 1] = 20;
        white[i + 2] = 20;
        white[i + 3] = 255;
      }
    }
    assert.deepEqual(computeInkBoundingBox(white, 10, 6), { x: 2, y: 1, width: 6, height: 4 });

    // Blank buffer returns null
    assert.equal(computeInkBoundingBox(new Uint8ClampedArray(10 * 6 * 4), 10, 6), null);

    // Ensure capture & ID card renderers/exporters wire trimming
    assert.match(read('src/components/shared/DigitalSignatureModal.tsx'), /trimSignatureCanvas/);
    assert.match(read('src/components/shared/OfficerSignatureCapture.tsx'), /trimSignatureCanvas/);
    assert.match(read('src/components/shared/student-id-card/StudentCr80IdCard.tsx'), /AutoTrimmedSignatureImg/);
    assert.match(read('src/components/shared/staff-id-card/StaffCr80IdCard.tsx'), /AutoTrimmedSignatureImg/);
    assert.match(read('src/components/shared/student-id-card/cr80-export.ts'), /trimSignatureImageSource/);
    assert.match(read('src/components/shared/staff-id-card/staff-cr80-export.ts'), /trimSignatureImageSource/);
  });

  test('StudentCr80IdCard separates @container wrapper from capped cqw corner radius across all views', () => {
    const cr80 = read('src/components/shared/student-id-card/StudentCr80IdCard.tsx');
    const containerWrappers = cr80.match(/className=\{cn\('w-full @container', className\)\}/g) || [];
    assert.equal(containerWrappers.length, 4, 'All 4 StudentCr80IdCard views must wrap in outer @container');
    assert.doesNotMatch(
      cr80,
      /@container[^"']*rounded-\[[^"']*cqw/,
      '@container must not share the same className as a cqw border-radius',
    );
    assert.match(cr80, /rounded-\[clamp\(10px,4\.5cqw,16px\)\]/);
    assert.match(cr80, /rounded-\[clamp\(10px,3\.1cqw,16px\)\]/);
  });
});
