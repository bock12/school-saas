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
const STUDENT_LIFE_COMPONENT_PATH = path.join(
  ROOT,
  'src/components/school-site/SchoolStudentLifePage.tsx'
);
const NEWS_COMPONENT_PATH = path.join(
  ROOT,
  'src/components/school-site/SchoolNewsPage.tsx'
);
const CONTACT_COMPONENT_PATH = path.join(
  ROOT,
  'src/components/school-site/SchoolContactPage.tsx'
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
const STUDENT_LIFE_PAGE_PATH = path.join(
  ROOT,
  'src/app/[tenant]/student-life/page.tsx'
);
const NEWS_PAGE_PATH = path.join(ROOT, 'src/app/[tenant]/news/page.tsx');
const CONTACT_PAGE_PATH = path.join(
  ROOT,
  'src/app/[tenant]/contact/page.tsx'
);

test('individual school website pages use verified local image assets only', () => {
  const combinedSource = [
    fs.readFileSync(CHROME_PATH, 'utf8'),
    fs.readFileSync(HOMEPAGE_COMPONENT_PATH, 'utf8'),
    fs.readFileSync(ABOUT_COMPONENT_PATH, 'utf8'),
    fs.readFileSync(ACADEMICS_COMPONENT_PATH, 'utf8'),
    fs.readFileSync(ADMISSIONS_COMPONENT_PATH, 'utf8'),
    fs.readFileSync(STUDENT_LIFE_COMPONENT_PATH, 'utf8'),
    fs.readFileSync(NEWS_COMPONENT_PATH, 'utf8'),
    fs.readFileSync(CONTACT_COMPONENT_PATH, 'utf8'),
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

test('individual school homepage, about, academics, admissions, student life, news, and contact pages include all layout sections, full-width padding, and wiring', () => {
  const chromeSource = fs.readFileSync(CHROME_PATH, 'utf8');
  const homepageSource = fs.readFileSync(HOMEPAGE_COMPONENT_PATH, 'utf8');
  const aboutSource = fs.readFileSync(ABOUT_COMPONENT_PATH, 'utf8');
  const academicsSource = fs.readFileSync(ACADEMICS_COMPONENT_PATH, 'utf8');
  const admissionsSource = fs.readFileSync(ADMISSIONS_COMPONENT_PATH, 'utf8');
  const studentLifeSource = fs.readFileSync(STUDENT_LIFE_COMPONENT_PATH, 'utf8');
  const newsSource = fs.readFileSync(NEWS_COMPONENT_PATH, 'utf8');
  const contactSource = fs.readFileSync(CONTACT_COMPONENT_PATH, 'utf8');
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

  const requiredStudentLifeLabels = [
    'Life Beyond the Classroom',
    'Explore Activities',
    'Download Student Handbook',
    'Student Clubs',
    'Competitive Sports',
    'House System Competition',
    'Sports &amp; Athletics',
    'Student Clubs &amp; Societies',
    'The Inter-House Tradition',
    'Kono House',
    'Bonthe House',
    'Gola House',
    'Loko House',
    'Student Council &amp; Leadership Council',
    'Schedule a Campus Visit',
    'View School Calendar',
  ];

  for (const label of requiredStudentLifeLabels) {
    assert.ok(
      studentLifeSource.includes(label),
      `Expected school Student Life page section/label: ${label}`
    );
  }

  const requiredNewsLabels = [
    'School News &amp; Upcoming Events',
    'All Updates',
    'Academic Updates',
    'Sports News',
    'Upcoming Events',
    'Announcements',
    'FEATURED NEWS',
    'Read Full Story',
    'Latest News &amp; Announcements',
    'Upcoming Events Calendar',
    'Add to Calendar',
    'Stay Updated with',
    'Subscribe Now',
  ];

  for (const label of requiredNewsLabels) {
    assert.ok(
      newsSource.includes(label),
      `Expected school News & Events page section/label: ${label}`
    );
  }

  const requiredContactLabels = [
    'Get in Touch with Us',
    'Contact Information',
    'Our Campus Address',
    'Phone Numbers',
    'Email Addresses',
    'School Working Hours',
    'Specific Office Contacts',
    'Admissions Office',
    'Principal&apos;s Office',
    'Accounts &amp; Bursary',
    'Send Us an Inquiry',
    'Inquiry Type',
    'Submit Message',
    'Find Our Campus on the Map',
    'Have Quick Questions?',
    'Visit FAQ Page',
    'Download School Prospectus',
  ];

  for (const label of requiredContactLabels) {
    assert.ok(
      contactSource.includes(label),
      `Expected school Contact Us page section/label: ${label}`
    );
  }

  for (const fileText of [
    chromeSource,
    homepageSource,
    aboutSource,
    academicsSource,
    admissionsSource,
    studentLifeSource,
    newsSource,
    contactSource,
  ]) {
    assert.ok(
      fileText.includes('xl:px-16 2xl:px-20'),
      'Expected full-width responsive padding matching main landing page'
    );
    assert.ok(
      fileText.includes('max-h-[90dvh]'),
      'Expected modals to stay bounded within mobile and tablet viewport heights'
    );
  }

  assert.ok(
    chromeSource.includes('max-h-[calc(100dvh-72px)] overflow-y-auto') &&
      chromeSource.includes('min-h-[44px]'),
    'Expected scrollable mobile navigation drawer with accessible >=44px touch targets'
  );
  assert.ok(
    homepageSource.includes('onTouchStart') &&
      homepageSource.includes('lg:grid-cols-4 divide-x-0 lg:divide-x'),
    'Expected touch-swipe hero carousel and clean 2x2 mobile quick-action borders'
  );
  assert.ok(
    admissionsSource.includes('sm:grid-cols-2 xl:grid-cols-3') &&
      admissionsSource.includes('text-base sm:text-sm'),
    'Expected non-cramped tablet tuition grid and iOS zoom-safe form inputs'
  );
  assert.ok(
    studentLifeSource.includes('grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4'),
    'Expected non-cramped tablet inter-house grid across breakpoints'
  );
  assert.ok(
    newsSource.includes('grid-cols-1 md:grid-cols-2 xl:grid-cols-3') &&
      newsSource.includes('text-base sm:text-sm') &&
      newsSource.includes('overflow-x-auto pb-1 lg:pb-0 lg:flex-wrap'),
    'Expected responsive News & Events filter strip, non-cramped cards, and zoom-safe inputs'
  );
  assert.ok(
    contactSource.includes('grid-cols-1 sm:grid-cols-2') &&
      contactSource.includes('text-base sm:text-sm') &&
      contactSource.includes('submitSchoolInquiry'),
    'Expected responsive Contact Us grid, zoom-safe inputs, and inquiry submission wiring'
  );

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

  const studentLifePageSource = fs.readFileSync(
    STUDENT_LIFE_PAGE_PATH,
    'utf8'
  );
  assert.ok(
    studentLifePageSource.includes('SchoolStudentLifePage'),
    'Tenant student-life page should render SchoolStudentLifePage for individual schools'
  );
  assert.ok(
    studentLifePageSource.includes('getPublicSchoolCalendarHighlights'),
    'Tenant student-life page should load public published calendar highlights safely'
  );

  const newsPageSource = fs.readFileSync(NEWS_PAGE_PATH, 'utf8');
  assert.ok(
    newsPageSource.includes('SchoolNewsPage'),
    'Tenant news page should render SchoolNewsPage for individual schools'
  );
  assert.ok(
    newsPageSource.includes('getPublicSchoolCalendarHighlights'),
    'Tenant news page should load public published calendar highlights safely'
  );

  const contactPageSource = fs.readFileSync(CONTACT_PAGE_PATH, 'utf8');
  assert.ok(
    contactPageSource.includes('SchoolContactPage'),
    'Tenant contact page should render SchoolContactPage for individual schools'
  );
  assert.ok(
    contactPageSource.includes('getPublicSchoolCalendarHighlights'),
    'Tenant contact page should load public published calendar highlights safely'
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
