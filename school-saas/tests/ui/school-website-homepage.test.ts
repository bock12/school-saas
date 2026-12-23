import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { submitSchoolInquiry } from '../../src/app/actions/school-public';

const ROOT = path.resolve(process.cwd());
const COMPONENT_PATH = path.join(
  ROOT,
  'src/components/school-site/SchoolWebsiteHomepage.tsx'
);
const PAGE_PATH = path.join(ROOT, 'src/app/[tenant]/page.tsx');

test('individual school homepage uses verified local image assets only', () => {
  const source = fs.readFileSync(COMPONENT_PATH, 'utf8');
  const assetMatches = [...source.matchAll(/['"](\/(?:school-site|hero)\/[^'"]+\.(?:jpg|jpeg|png|webp))['"]/g)];
  assert.ok(assetMatches.length >= 5, 'Expected school website photography assets to be referenced');

  for (const [, relAsset] of assetMatches) {
    const absPath = path.join(ROOT, 'public', relAsset.replace(/^\//, ''));
    assert.ok(fs.existsSync(absPath), `Missing static image asset under public/: ${relAsset}`);
  }

  assert.equal(source.includes('unsplash.com'), false, 'Should not depend on external Unsplash URLs');
  assert.equal(source.includes('picsum.photos'), false, 'Should not depend on placeholder Picsum URLs');
  assert.equal(source.includes('window.alert'), false, 'Must not call window.alert inside iFrame');
});

test('individual school homepage includes all layout sections and working interactive triggers', () => {
  const source = fs.readFileSync(COMPONENT_PATH, 'utf8');
  const requiredSections = [
    'Parent Portal',
    'Student Portal',
    'Staff Login',
    'Apply Now',
    'Explore Our School',
    'Admissions 2027',
    'Academic Calendar',
    'School News',
    'Contact the School',
    'Discover Our School',
    'News &amp; Events',
    'Our Core Values',
    'Educating Today. Empowering Tomorrow.',
  ];

  for (const label of requiredSections) {
    assert.ok(source.includes(label), `Expected school homepage section/label: ${label}`);
  }

  const pageSource = fs.readFileSync(PAGE_PATH, 'utf8');
  assert.ok(
    pageSource.includes('SchoolWebsiteHomepage'),
    'Tenant landing page should render SchoolWebsiteHomepage for individual schools'
  );
  assert.ok(
    pageSource.includes('getPublicSchoolCalendarHighlights'),
    'Tenant landing page should load public published calendar highlights safely'
  );
});

test('submitSchoolInquiry validates contact form input before persistence', async () => {
  const invalidName = await submitSchoolInquiry({
    tenantId: '00000000-0000-0000-0000-000000000001',
    tenantSlug: 'greenwood',
    senderName: 'A',
    senderEmail: 'parent@example.com',
    topic: 'Admissions 2027 Inquiry',
    message: 'Requesting prospectus and application dates.',
  });
  assert.equal(invalidName.success, false);
  assert.match(invalidName.error || '', /full name/i);

  const invalidEmail = await submitSchoolInquiry({
    tenantId: '00000000-0000-0000-0000-000000000001',
    tenantSlug: 'greenwood',
    senderName: 'Ibrahim Kamara',
    senderEmail: 'not-an-email',
    topic: 'Admissions 2027 Inquiry',
    message: 'Requesting prospectus and application dates.',
  });
  assert.equal(invalidEmail.success, false);
  assert.match(invalidEmail.error || '', /valid email/i);

  const shortMessage = await submitSchoolInquiry({
    tenantId: '00000000-0000-0000-0000-000000000001',
    tenantSlug: 'greenwood',
    senderName: 'Ibrahim Kamara',
    senderEmail: 'ibrahim@example.com',
    topic: 'General School Office',
    message: 'Hi',
  });
  assert.equal(shortMessage.success, false);
  assert.match(shortMessage.error || '', /at least 10 characters/i);
});
