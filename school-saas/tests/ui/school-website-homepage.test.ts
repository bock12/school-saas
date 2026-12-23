import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { submitSchoolInquiry } from '../../src/app/actions/school-public';

const ROOT = path.resolve(process.cwd());
const CHROME_PATH = path.join(
  ROOT,
  'src/components/school-site/SchoolSiteChrome.tsx'
);
const HOMEPAGE_COMPONENT_PATH = path.join(
  ROOT,
  'src/components/school-site/SchoolWebsiteHomepage.tsx'
);
const ABOUT_COMPONENT_PATH = path.join(
  ROOT,
  'src/components/school-site/SchoolAboutPage.tsx'
);
const ACADEMICS_COMPONENT_PATH = path.join(
  ROOT,
  'src/components/school-site/SchoolAcademicsPage.tsx'
);
const ADMISSIONS_COMPONENT_PATH = path.join(
  ROOT,
  'src/components/school-site/SchoolAdmissionsPage.tsx'
);
const HOMEPAGE_PATH = path.join(ROOT, 'src/app/[tenant]/page.tsx');
const ABOUT_PAGE_PATH = path.join(ROOT, 'src/app/[tenant]/about/page.tsx');
const ACADEMICS_PAGE_PATH = path.join(
  ROOT,
  'src/app/[tenant]/academics/page.tsx'
);
const ADMISSIONS_PAGE_PATH = path.join(
  ROOT,
  'src/app/[tenant]/admissions/page.tsx'
);

test('individual school website pages use verified local image assets only', () => {
  const combinedSource = [
    fs.readFileSync(CHROME_PATH, 'utf8'),
    fs.readFileSync(HOMEPAGE_COMPONENT_PATH, 'utf8'),
    fs.readFileSync(ABOUT_COMPONENT_PATH, 'utf8'),
    fs.readFileSync(ACADEMICS_COMPONENT_PATH, 'utf8'),
    fs.readFileSync(ADMISSIONS_COMPONENT_PATH, 'utf8'),
  ].join('\n');

  const assetMatches = [
    ...combinedSource.matchAll(
      /['"](\/(?:school-site|hero)\/[^'"]+\.(?:jpg|jpeg|png|webp))['"]/g
    ),
  ];
  assert.ok(
    assetMatches.length >= 6,
    'Expected school website photography assets to be referenced'
  );

  for (const [, relAsset] of assetMatches) {
    const absPath = path.join(ROOT, 'public', relAsset.replace(/^\//, ''));
    assert.ok(
      fs.existsSync(absPath),
      `Missing static image asset under public/: ${relAsset}`
    );
  }

  assert.equal(
    combinedSource.includes('unsplash.com'),
    false,
    'Should not depend on external Unsplash URLs'
  );
  assert.equal(
    combinedSource.includes('picsum.photos'),
    false,
    'Should not depend on placeholder Picsum URLs'
  );
  assert.equal(
    combinedSource.includes('window.alert'),
    false,
    'Must not call window.alert inside iFrame'
  );
});

test('individual school homepage, about, academics, and admissions pages include all layout sections, full-width padding, and wiring', () => {
  const chromeSource = fs.readFileSync(CHROME_PATH, 'utf8');
  const homepageSource = fs.readFileSync(HOMEPAGE_COMPONENT_PATH, 'utf8');
  const aboutSource = fs.readFileSync(ABOUT_COMPONENT_PATH, 'utf8');
  const academicsSource = fs.readFileSync(ACADEMICS_COMPONENT_PATH, 'utf8');
  const admissionsSource = fs.readFileSync(ADMISSIONS_COMPONENT_PATH, 'utf8');
  const combined = `${chromeSource}\n${homepageSource}`;

  const requiredHomepageLabels = [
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

  for (const label of requiredHomepageLabels) {
    assert.ok(
      combined.includes(label),
      `Expected school homepage section/label: ${label}`
    );
  }

  const requiredAboutLabels = [
    'Our History, Mission &amp; Values',
    'Welcome from the Principal',
    'Principal&apos;s Welcome',
    'Our Mission, Vision &amp; Core Values',
    'Our Mission',
    'Our Vision',
    'Our Core Values',
    'Our History &amp; Heritage',
    'Leadership &amp; Administration',
    'Dr. Samuel K. Davies',
    'Mrs. Aminata Sesay',
    'Mr. Michael Koroma',
    'Mrs. Fatmata Bangura',
    'Join Our Community',
    'Admissions 2027',
    'Contact Us',
  ];

  for (const label of requiredAboutLabels) {
    assert.ok(
      aboutSource.includes(label),
      `Expected school About Us page section/label: ${label}`
    );
  }

  const requiredAcademicsLabels = [
    'Curriculum, Departments &amp; Academic Excellence',
    'Academic Pathways',
    'Junior Secondary',
    'Senior Sciences',
    'Arts & Commercial',
    'Academic Departments',
    'How We Support Every Learner',
    'Key Academic Dates',
    'View Full Calendar',
    'Contact Academic Office',
  ];

  for (const label of requiredAcademicsLabels) {
    assert.ok(
      academicsSource.includes(label),
      `Expected school Academics page section/label: ${label}`
    );
  }

  const requiredAdmissionsLabels = [
    'Admissions 2027',
    'Now Open',
    'Apply Online Now',
    'Download Prospectus',
    'Admission Process &amp; Steps',
    '1. Inquiry &amp; Campus Tour',
    '2. Application Form',
    '3. Entrance Assessment',
    '4. Interview &amp; Enrollment',
    'Entry Requirements &amp; Age Guidelines',
    'Junior Secondary School (JSS 1 - JSS 3)',
    'Senior Secondary School (SSS 1 - SSS 3)',
    'Important Dates &amp; Deadlines 2027',
    'Tuition, Fees &amp; Scholarships',
    'Online Application Inquiry',
    'Submit Application Inquiry',
  ];

  for (const label of requiredAdmissionsLabels) {
    assert.ok(
      admissionsSource.includes(label),
      `Expected school Admissions page section/label: ${label}`
    );
  }

  for (const fileText of [
    chromeSource,
    homepageSource,
    aboutSource,
    academicsSource,
    admissionsSource,
  ]) {
    assert.ok(
      fileText.includes('xl:px-16 2xl:px-20'),
      'Expected full-width responsive padding matching main landing page'
    );
  }

  const homePageSource = fs.readFileSync(HOMEPAGE_PATH, 'utf8');
  assert.ok(
    homePageSource.includes('SchoolWebsiteHomepage'),
    'Tenant landing page should render SchoolWebsiteHomepage for individual schools'
  );
  assert.ok(
    homePageSource.includes('getPublicSchoolCalendarHighlights'),
    'Tenant landing page should load public published calendar highlights safely'
  );

  const aboutPageSource = fs.readFileSync(ABOUT_PAGE_PATH, 'utf8');
  assert.ok(
    aboutPageSource.includes('SchoolAboutPage'),
    'Tenant about page should render SchoolAboutPage for individual schools'
  );
  assert.ok(
    aboutPageSource.includes('getPublicSchoolCalendarHighlights'),
    'Tenant about page should load public published calendar highlights safely'
  );

  const academicsPageSource = fs.readFileSync(ACADEMICS_PAGE_PATH, 'utf8');
  assert.ok(
    academicsPageSource.includes('SchoolAcademicsPage'),
    'Tenant academics page should render SchoolAcademicsPage for individual schools'
  );
  assert.ok(
    academicsPageSource.includes('getPublicAcademicOverview'),
    'Tenant academics page should load public departments and subjects safely'
  );

  const admissionsPageSource = fs.readFileSync(ADMISSIONS_PAGE_PATH, 'utf8');
  assert.ok(
    admissionsPageSource.includes('SchoolAdmissionsPage'),
    'Tenant admissions page should render SchoolAdmissionsPage for individual schools'
  );
  assert.ok(
    admissionsPageSource.includes('getPublicSchoolCalendarHighlights'),
    'Tenant admissions page should load public published calendar highlights safely'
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
