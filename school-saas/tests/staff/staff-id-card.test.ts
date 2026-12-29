import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildDefaultStaffIdCardConfig,
  buildStaffVerifyUrl,
  normalizeStaffIdCardConfig,
} from '../../src/lib/types/staff-id-card';

const ROOT = path.resolve(__dirname, '../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('buildDefaultStaffIdCardConfig sets landscape default and school metadata', () => {
  const cfg = buildDefaultStaffIdCardConfig(
    {
      name: 'Albert Academy',
      slug: 'albert-academy',
      primaryColor: '#0D2C68',
      secondaryColor: '#F4C129',
      contactEmail: 'hr@albert.edu',
      contactPhone: '+232 76 555 000',
    },
    '2026/2027',
  );

  assert.equal(cfg.activeOrientation, 'landscape');
  assert.equal(cfg.academicYear, '2026/2027');
  assert.equal(cfg.primaryColor, '#0D2C68');
  assert.equal(cfg.accentColor, '#F4C129');
  assert.equal(cfg.schoolEmail, 'hr@albert.edu');
  assert.ok(cfg.verifiedPrefix.endsWith('-STF'));
});

test('normalizeStaffIdCardConfig strips unsafe SVG signatures and normalizes fields', () => {
  const fallback = buildDefaultStaffIdCardConfig({ name: 'Test High', slug: 'test-high' });
  const normalized = normalizeStaffIdCardConfig(
    {
      activeOrientation: 'portrait',
      themeMode: 'custom',
      primaryColor: '#123',
      accentColor: 'invalid-color',
      authorizedSignatureUrl: 'data:image/svg+xml;base64,PHN2Zz48c2NyaXB0PmFsZXJ0KDEpPC9zY3JpcHQ+PC9zdmc+',
      showDepartment: false,
      extractedSwatches: ['#112233', 'bad', '#aabbcc'],
    },
    fallback,
  );

  assert.equal(normalized.activeOrientation, 'portrait');
  assert.equal(normalized.themeMode, 'custom');
  assert.equal(normalized.primaryColor, '#112233');
  assert.equal(normalized.accentColor, fallback.accentColor);
  assert.equal(normalized.authorizedSignatureUrl, null);
  assert.equal(normalized.showDepartment, false);
  assert.deepEqual(normalized.extractedSwatches, ['#112233', '#AABBCC']);
});

test('buildStaffVerifyUrl includes type=staff and encoded serial', () => {
  const url = buildStaffVerifyUrl(
    { slug: 'albert-academy', domain: 'portal.albert.edu' },
    'EMP 1042',
    null,
    'STF-2026-000042-V1',
  );

  assert.equal(
    url,
    'https://portal.albert.edu/albert-academy/verify?type=staff&id=EMP%201042&card=STF-2026-000042-V1',
  );
});

test('migration 074 defines staff ID card tables, unique active index, and tenant RLS', () => {
  const sql = readRepoFile('supabase/migrations/074_staff_id_cards.sql');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.staff_id_cards/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.staff_id_card_incidents/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.staff_id_card_access_logs/i);
  assert.match(sql, /idx_staff_id_cards_one_active_per_staff/i);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /tenant_id IN \(SELECT tenant_id FROM public\.profiles WHERE id = auth\.uid\(\)\)/i);
});

test('staff-id-card server actions enforce RBAC, auto-revocation, and zero-PII verify', () => {
  const src = readRepoFile('src/lib/actions/staff-id-card.ts');
  for (const fn of [
    'getStaffIdCardConfigAction',
    'saveStaffIdCardConfigAction',
    'getStaffIdCardSummariesAction',
    'getStaffIdCardHistoryAction',
    'issueStaffIdCardAction',
    'bulkIssueStaffIdCardsAction',
    'revokeStaffIdCardAction',
    'verifyPublicStaffIdCard',
    'reportMissingStaffIdCardAction',
    'scanStaffIdForFacilityAccessAction',
    'getStaffCardSecurityWorkspaceAction',
    'resolveStaffIdCardIncidentAction',
  ]) {
    assert.ok(src.includes(`export async function ${fn}`), `Missing export ${fn}`);
  }
  assert.ok(src.includes('crypto.randomInt'), 'Serial generation must use crypto.randomInt');
  assert.ok(src.includes('Auto-revoked: Reported Stolen'), 'Missing stolen auto-revocation');
  assert.ok(src.includes('flagged_access_attempt'), 'Missing flagged access attempt logging');

  // Ensure verifyPublicStaffIdCard result object never exposes sensitive fields
  const verifyStart = src.indexOf('export async function verifyPublicStaffIdCard');
  const resultStart = src.indexOf('result: {', verifyStart);
  const resultEnd = src.indexOf('},', resultStart);
  const verifySlice = src.slice(resultStart, resultEnd);
  assert.ok(!/\b(email|phone|address|salary|emergency)\b/i.test(verifySlice), 'Public verify must remain zero-PII');
});

test('Staff ID Card UI components, hub route, staff page buttons, and verify page are wired', () => {
  const cardSrc = readRepoFile('src/components/shared/staff-id-card/StaffCr80IdCard.tsx');
  assert.ok(cardSrc.includes('STAFF VERIFICATION'));
  assert.ok(cardSrc.includes('sanitizeSignatureDataUrl'));
  assert.ok(cardSrc.includes('TEACHING FACULTY'));
  assert.ok(cardSrc.includes('SUPPORT STAFF'));

  const modalSrc = readRepoFile('src/app/[tenant]/admin/staff/_components/staff-id-card-modal.tsx');
  assert.ok(modalSrc.includes('downloadStaffCr80Png'));
  assert.ok(modalSrc.includes('downloadStaffCr80Pdf'));
  assert.ok(modalSrc.includes('DigitalSignatureModal'));

  const hcmHeader = readRepoFile('src/app/[tenant]/admin/staff/_components/hcm-header.tsx');
  assert.ok(hcmHeader.includes('/admin/staff/id-cards'));

  for (const pagePath of [
    'src/app/[tenant]/admin/staff/employees/page.tsx',
    'src/app/[tenant]/admin/staff/teachers/page.tsx',
    'src/app/[tenant]/admin/staff/non-teaching/page.tsx',
  ]) {
    const pageSrc = readRepoFile(pagePath);
    assert.ok(pageSrc.includes('StaffIdCardModal'), `${pagePath} must mount StaffIdCardModal`);
    assert.ok(pageSrc.includes('ID Card'), `${pagePath} must include ID Card button`);
  }

  const bulkSrc = readRepoFile('src/app/[tenant]/admin/staff/bulk/page.tsx');
  assert.ok(bulkSrc.includes('bulkIssueStaffIdCardsAction'));
  assert.ok(bulkSrc.includes('downloadBulkStaffCr80Pdf'));

  const verifySrc = readRepoFile('src/app/[tenant]/verify/page.tsx');
  assert.ok(verifySrc.includes('verifyPublicStaffIdCard'));
  assert.ok(verifySrc.includes('type=staff'));
  assert.ok(verifySrc.includes('Staff Identity Verification'));

  const containerWrappers = cardSrc.match(/className=\{cn\('w-full @container', className\)\}/g) || [];
  assert.equal(containerWrappers.length, 4, 'All 4 StaffCr80IdCard views must wrap in outer @container');
  assert.ok(
    !/@container[^"']*rounded-\[[^"']*cqw/.test(cardSrc),
    '@container must not share the same className as a cqw border-radius',
  );
  assert.ok(cardSrc.includes('rounded-[clamp(10px,4.5cqw,16px)]'));
  assert.ok(cardSrc.includes('rounded-[clamp(10px,3.1cqw,16px)]'));

  const staffActionsSrc = readRepoFile('src/lib/actions/staff-id-card.ts');
  assert.ok(!/INSERT INTO public\.audit_logs[^)]*\buser_id\b/i.test(staffActionsSrc), 'audit_logs uses actor_id, not user_id');
  assert.ok(/INSERT INTO public\.audit_logs[^)]*\bactor_id\b/i.test(staffActionsSrc), 'audit_logs inserts must specify actor_id');
});
