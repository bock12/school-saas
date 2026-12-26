import type { PublicTenant } from '@/lib/public-tenant';

export type WebsiteCmsSectionKey =
  | 'general'
  | 'home'
  | 'about'
  | 'academics'
  | 'admissions'
  | 'studentLife'
  | 'news'
  | 'contact'
  | 'media'
  | 'navigation'
  | 'seo'
  | 'pages';

export type WebsiteCmsTab =
  | 'overview'
  | 'pages'
  | 'home'
  | 'about'
  | 'academics'
  | 'admissions'
  | 'student-life'
  | 'news'
  | 'news-manager'
  | 'contact'
  | 'media'
  | 'inquiries'
  | 'admissions-portal'
  | 'navigation'
  | 'seo'
  | 'settings';

export interface SchoolCmsHeroSlide {
  id: string;
  image: string;
  headlineLine1: string;
  headlineAccentStart: string;
  headlineGold: string;
  subtitle: string;
}

export interface SchoolCmsDiscoverCard {
  key: 'academics' | 'student_life' | 'campus';
  label: string;
  image: string;
  headline: string;
  summary: string;
  highlights: string[];
  ctaLabel: string;
}

export interface SchoolCmsTestimonial {
  id: string;
  quote: string;
  author: string;
}

export interface SchoolCmsLeadershipMember {
  id: string;
  name: string;
  role: string;
  initials: string;
  photo: string;
  department: string;
  bio: string;
  priorities: string[];
}

export interface SchoolCmsPathway {
  key: 'junior' | 'science' | 'arts';
  tabLabel: string;
  stageLabel: string;
  title: string;
  summary: string;
  image: string;
  imageAlt: string;
  focusAreas: string[];
  assessment: string;
  coreSubjects: string[];
}

export interface SchoolCmsAdmissionStep {
  id: string;
  stepNumber: string;
  title: string;
  description: string;
  buttonLabel: string;
}

export interface SchoolCmsEntryRequirement {
  id: string;
  title: string;
  ageRange: string;
  requiredDocuments: string;
  assessment: string;
}

export interface SchoolCmsImportantDate {
  id: string;
  date: string;
  label: string;
}

export interface SchoolCmsTuitionCard {
  id: string;
  title: string;
  description: string;
}

export interface SchoolCmsStatItem {
  id: string;
  value: string;
  label: string;
}

export interface SchoolCmsSportProgram {
  id: string;
  title: string;
  image: string;
  summary: string;
  schedule: string;
  venue: string;
}

export interface SchoolCmsClubItem {
  id: string;
  title: string;
  summary: string;
  meetingTime: string;
  advisor: string;
  icon: 'mic' | 'camera' | 'flask' | 'palette' | 'music' | 'service';
}

export interface SchoolCmsHouseItem {
  id: string;
  name: string;
  motto: string;
  color: string;
}

export type SchoolCmsNewsFilterGroup =
  | 'School News'
  | 'Academic Updates'
  | 'Sports News'
  | 'Upcoming Events'
  | 'Announcements';

export interface SchoolCmsNewsArticle {
  id: string;
  dateLabel: string;
  badge: string;
  filterGroup: SchoolCmsNewsFilterGroup;
  title: string;
  excerpt: string;
  fullText: string[];
  author: string;
  sectionLabel: string;
  location: string;
  image: string;
  isFeatured: boolean;
  isPublished: boolean;
  status?: 'published' | 'scheduled' | 'draft';
  scheduledFor?: string;
  views?: number;
}

export interface SchoolCmsOfficeContact {
  id: string;
  name: string;
  phone: string;
  email: string;
}

export interface SchoolCmsMapLandmark {
  id: string;
  name: string;
  detail: string;
  lat?: number | null;
  lng?: number | null;
  xPercent?: number;
  yPercent?: number;
}

export interface SchoolCmsFaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface SchoolCmsMediaItem {
  id: string;
  title: string;
  url: string;
  category: 'hero' | 'campus' | 'academics' | 'sports' | 'leadership' | 'events';
  altText: string;
  isBuiltIn?: boolean;
  folder?: string;
  mediaType?: 'image' | 'document' | 'video';
  dimensions?: string;
  fileSizeLabel?: string;
  uploadedBy?: string;
  uploadedAt?: string;
  usedOn?: string[];
}

export interface SchoolSiteGeneralConfig {
  tagline: string;
  phone: string;
  altPhone: string;
  email: string;
  address: string;
  workingHours: string;
  workingHoursNote: string;
  ctaLabel: string;
  footerDescription: string;
  facebookUrl: string;
  youtubeUrl: string;
  linkedinUrl: string;
  whatsappUrl: string;
  announcementBanner: string;
  announcementEnabled: boolean;
}

export interface SchoolHomeCmsConfig {
  heroSlides: SchoolCmsHeroSlide[];
  principalHeading: string;
  principalName: string;
  principalRole: string;
  principalPhoto: string;
  principalExcerpt: string;
  discoverTitle: string;
  discoverCards: SchoolCmsDiscoverCard[];
  admissionsBannerTitle: string;
  admissionsBannerSubtitle: string;
  admissionsBannerCta: string;
  admissionsBannerImage: string;
  testimonials: SchoolCmsTestimonial[];
  coreValuesHeading: string;
  coreValuesText: string;
}

export interface SchoolAboutCmsConfig {
  heroKicker: string;
  heroTitle: string;
  heroSubtitle: string;
  heroImage: string;
  principalHeading: string;
  principalName: string;
  principalRole: string;
  principalPhoto: string;
  principalParagraphs: string[];
  missionTitle: string;
  missionText: string;
  visionTitle: string;
  visionText: string;
  valuesTitle: string;
  valuesText: string;
  historyHeading: string;
  historyParagraphs: string[];
  historyImage: string;
  leadership: SchoolCmsLeadershipMember[];
  ctaTitle: string;
  ctaSubtitle: string;
}

export interface SchoolAcademicsCmsConfig {
  heroKicker: string;
  heroTitle: string;
  heroSubtitle: string;
  heroImage: string;
  pathways: SchoolCmsPathway[];
  supportHeading: string;
  supportSubtitle: string;
  supportItems: Array<{ id: string; title: string; description: string }>;
}

export interface SchoolAdmissionsCmsConfig {
  heroKicker: string;
  heroTitleLine1: string;
  heroTitleLine2: string;
  heroSubtitle: string;
  heroImage: string;
  steps: SchoolCmsAdmissionStep[];
  requirements: SchoolCmsEntryRequirement[];
  importantDatesHeading: string;
  importantDates: SchoolCmsImportantDate[];
  tuitionCards: SchoolCmsTuitionCard[];
}

export interface SchoolStudentLifeCmsConfig {
  heroKicker: string;
  heroTitle: string;
  heroSubtitle: string;
  heroImage: string;
  experienceHeading: string;
  experienceText: string;
  stats: SchoolCmsStatItem[];
  sports: SchoolCmsSportProgram[];
  clubs: SchoolCmsClubItem[];
  houses: SchoolCmsHouseItem[];
  councilTitle: string;
  councilDescription: string;
  councilImage: string;
  ctaTitle: string;
  ctaSubtitle: string;
}

export interface SchoolNewsCmsConfig {
  heroKicker: string;
  heroTitle: string;
  heroSubtitle: string;
  heroImage: string;
  newsletterHeading: string;
  newsletterSubtitle: string;
  articles: SchoolCmsNewsArticle[];
}

export interface SchoolContactCmsConfig {
  heroKicker: string;
  heroTitle: string;
  heroSubtitle: string;
  heroImage: string;
  mapLat?: number | null;
  mapLng?: number | null;
  mapZoom?: number;
  mapAddressLabel?: string;
  mapPlaceId?: string;
  directionsText?: string;
  officeContacts: SchoolCmsOfficeContact[];
  landmarks: SchoolCmsMapLandmark[];
  faqTitle: string;
  faqSubtitle: string;
  faqs: SchoolCmsFaqItem[];
}

export type SchoolCmsMenuLocation = 'header' | 'footer' | 'utility' | 'mobile';

export interface SchoolCmsMenuItem {
  id: string;
  label: string;
  type: 'page' | 'custom' | 'category' | 'portal';
  href: string;
  openInNewTab?: boolean;
  isButton?: boolean;
  children?: SchoolCmsMenuItem[];
}

export interface SchoolCmsMenu {
  id: string;
  name: string;
  location: SchoolCmsMenuLocation;
  autoAddPages: boolean;
  items: SchoolCmsMenuItem[];
}

export interface SchoolSiteNavigationConfig {
  menus: SchoolCmsMenu[];
}

export interface SchoolCmsPageSeo {
  slug: string;
  label: string;
  metaTitle: string;
  metaDescription: string;
  focusKeywords: string;
  noIndex?: boolean;
  ogImage?: string;
}

export interface SchoolCmsRedirect {
  id: string;
  fromPath: string;
  toPath: string;
  type: '301' | '302';
}

export interface SchoolSiteSeoConfig {
  pages: SchoolCmsPageSeo[];
  redirects: SchoolCmsRedirect[];
  lastAuditAt?: string;
}

export interface SchoolCmsPageRecord {
  id: string;
  title: string;
  slug: string;
  status: 'published' | 'draft' | 'archived';
  author: string;
  lastModified: string;
  editorTab?: WebsiteCmsTab;
  isPrimary?: boolean;
  summary?: string;
}

export interface SchoolCmsActivityEntry {
  id: string;
  actor: string;
  action: string;
  timestamp: string;
}

export interface SchoolSitePagesConfig {
  items: SchoolCmsPageRecord[];
  activityLog: SchoolCmsActivityEntry[];
}

export interface SchoolWebsiteConfig {
  general: SchoolSiteGeneralConfig;
  home: SchoolHomeCmsConfig;
  about: SchoolAboutCmsConfig;
  academics: SchoolAcademicsCmsConfig;
  admissions: SchoolAdmissionsCmsConfig;
  studentLife: SchoolStudentLifeCmsConfig;
  news: SchoolNewsCmsConfig;
  contact: SchoolContactCmsConfig;
  media: SchoolCmsMediaItem[];
  navigation: SchoolSiteNavigationConfig;
  seo: SchoolSiteSeoConfig;
  pages: SchoolSitePagesConfig;
  isPublished: boolean;
  updatedAt?: string;
}

export interface SchoolInquiryRecord {
  id: string;
  sender_name: string;
  sender_email: string;
  sender_phone: string | null;
  topic: string;
  message: string;
  reference_code: string;
  status: 'new' | 'in_review' | 'resolved';
  created_at: string;
}

export interface SchoolApplicantSummary {
  id: string;
  first_name: string;
  last_name: string;
  target_grade: string;
  parent_name: string;
  parent_relation: string;
  parent_email: string;
  parent_phone: string;
  city: string;
  stage: string;
  docs_verified: boolean;
  assessment_score: number | null;
  interview_score: number | null;
  created_at: string;
}

export interface SchoolCalendarEventSummary {
  id: string;
  title: string;
  category: string;
  start_date: string;
  end_date: string;
  location: string | null;
  is_published: boolean;
}

export const BUILT_IN_SCHOOL_MEDIA: SchoolCmsMediaItem[] = [
  {
    id: 'builtin-hero-students',
    title: 'hero-students.jpg',
    url: '/school-site/hero-students.jpg',
    category: 'hero',
    altText: 'Students in uniform walking across campus grounds',
    isBuiltIn: true,
    folder: 'Campus',
    mediaType: 'image',
    dimensions: '1920 x 1080',
    fileSizeLabel: '1.4 MB',
    uploadedBy: 'Admin Team',
    uploadedAt: 'Dec 15, 2026',
    usedOn: ['Home Page', 'Student Life'],
  },
  {
    id: 'builtin-campus-grounds',
    title: 'campus-grounds.jpg',
    url: '/school-site/campus-grounds.jpg',
    category: 'campus',
    altText: 'Landscaped school campus courtyard and academic blocks',
    isBuiltIn: true,
    folder: 'Campus',
    mediaType: 'image',
    dimensions: '1920 x 1080',
    fileSizeLabel: '1.6 MB',
    uploadedBy: 'Admin Team',
    uploadedAt: 'Dec 12, 2026',
    usedOn: ['Home Page', 'About Us', 'Contact Us'],
  },
  {
    id: 'builtin-principal',
    title: 'principal.jpg',
    url: '/school-site/principal.jpg',
    category: 'leadership',
    altText: 'Portrait of the school principal',
    isBuiltIn: true,
    folder: 'Leadership',
    mediaType: 'image',
    dimensions: '800 x 800',
    fileSizeLabel: '320 KB',
    uploadedBy: 'Admin Team',
    uploadedAt: 'Dec 10, 2026',
    usedOn: ['Home Page', 'About Us'],
  },
  {
    id: 'builtin-admissions-banner',
    title: 'admissions-banner.jpg',
    url: '/school-site/admissions-banner.jpg',
    category: 'hero',
    altText: 'Students smiling together outside classroom block',
    isBuiltIn: true,
    folder: 'Campus',
    mediaType: 'image',
    dimensions: '1600 x 900',
    fileSizeLabel: '980 KB',
    uploadedBy: 'Admissions Office',
    uploadedAt: 'Dec 08, 2026',
    usedOn: ['Home Page', 'Admissions'],
  },
  {
    id: 'builtin-debate',
    title: 'debate-assembly.jpg',
    url: '/school-site/debate-assembly.jpg',
    category: 'events',
    altText: 'Student speaking during school assembly debate',
    isBuiltIn: true,
    folder: 'Events',
    mediaType: 'image',
    dimensions: '1600 x 1066',
    fileSizeLabel: '1.1 MB',
    uploadedBy: 'Press & Media',
    uploadedAt: 'Dec 05, 2026',
    usedOn: ['Academics', 'News & Events'],
  },
  {
    id: 'builtin-football',
    title: 'football.jpg',
    url: '/school-site/football.jpg',
    category: 'sports',
    altText: 'School football team competing on the main pitch',
    isBuiltIn: true,
    folder: 'Sports',
    mediaType: 'image',
    dimensions: '1600 x 1066',
    fileSizeLabel: '980 KB',
    uploadedBy: 'Athletics Office',
    uploadedAt: 'Dec 03, 2026',
    usedOn: ['Home Page', 'Student Life', 'News & Events'],
  },
  {
    id: 'builtin-classroom',
    title: 'classroom.jpg',
    url: '/hero/classroom.jpg',
    category: 'academics',
    altText: 'Students focused on studies inside a classroom',
    isBuiltIn: true,
    folder: 'Academics',
    mediaType: 'image',
    dimensions: '1200 x 800',
    fileSizeLabel: '640 KB',
    uploadedBy: 'Admin Team',
    uploadedAt: 'Nov 28, 2026',
    usedOn: ['Home Page', 'Academics'],
  },
  {
    id: 'builtin-science',
    title: 'science.jpg',
    url: '/hero/science.jpg',
    category: 'academics',
    altText: 'Students conducting experiments in a science lab',
    isBuiltIn: true,
    folder: 'Academics',
    mediaType: 'image',
    dimensions: '1200 x 800',
    fileSizeLabel: '720 KB',
    uploadedBy: 'Science Dept',
    uploadedAt: 'Nov 25, 2026',
    usedOn: ['Home Page', 'Academics'],
  },
  {
    id: 'builtin-campus',
    title: 'campus.jpg',
    url: '/hero/campus.jpg',
    category: 'campus',
    altText: 'Wide view of the school campus assembly area',
    isBuiltIn: true,
    folder: 'Campus',
    mediaType: 'image',
    dimensions: '1600 x 1066',
    fileSizeLabel: '1.3 MB',
    uploadedBy: 'Admin Team',
    uploadedAt: 'Nov 20, 2026',
    usedOn: ['About Us', 'News & Events'],
  },
];

export function isSafeCmsImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeCmsLinkUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:' ||
      parsed.protocol === 'tel:'
    );
  } catch {
    return false;
  }
}

export function safeCmsImageUrl(url: string | null | undefined, fallback: string): string {
  return isSafeCmsImageUrl(url) ? url!.trim() : fallback;
}

function getShortName(name: string): string {
  const cleaned = name
    .replace(/\b(High School|Secondary School|International School|Academy|College|School)\b/gi, '')
    .trim();
  if (cleaned.length >= 3) return cleaned;
  return name.split(' ')[0] || name;
}

export function getDefaultSchoolWebsiteConfig(
  tenant: Pick<
    PublicTenant,
    'name' | 'slug' | 'city' | 'country' | 'address' | 'contact_email' | 'contact_phone'
  >
): SchoolWebsiteConfig {
  const schoolName = tenant.name || 'Greenwood High School';
  const shortName = getShortName(schoolName);
  const location =
    [tenant.city, tenant.country].filter(Boolean).join(', ') || 'Freetown, Sierra Leone';
  const phone = tenant.contact_phone || '+232 76 123 456';
  const email = tenant.contact_email || `info@${tenant.slug.toLowerCase()}.sl`;
  const domain = email.includes('@') ? email.split('@')[1] : `${tenant.slug.toLowerCase()}.sl`;
  const address =
    [tenant.address, tenant.city, tenant.country].filter(Boolean).join(', ') ||
    `12 Education Drive, ${location}`;

  return {
    isPublished: true,
    general: {
      tagline: 'Educating Today. Empowering Tomorrow.',
      phone,
      altPhone: '+232 33 456 789',
      email,
      address,
      workingHours: 'Monday - Friday: 8:00 AM - 4:00 PM',
      workingHoursNote: 'Closed on weekends and public holidays',
      ctaLabel: 'Apply Now',
      footerDescription: `${schoolName} — ${location}`,
      facebookUrl: '',
      youtubeUrl: '',
      linkedinUrl: '',
      whatsappUrl: '',
      announcementBanner: '',
      announcementEnabled: false,
    },
    home: {
      heroSlides: [
        {
          id: 'slide-1',
          image: '/school-site/hero-students.jpg',
          headlineLine1: 'Inspiring Excellence.',
          headlineAccentStart: 'Building ',
          headlineGold: 'Tomorrow.',
          subtitle:
            'Nurturing curious minds, building strong character and preparing for lifelong success.',
        },
        {
          id: 'slide-2',
          image: '/hero/classroom.jpg',
          headlineLine1: 'Academic Rigor.',
          headlineAccentStart: 'Guided by ',
          headlineGold: 'Purpose.',
          subtitle:
            'Modern classrooms, dedicated educators, and pathways tailored for every student to flourish.',
        },
        {
          id: 'slide-3',
          image: '/hero/science.jpg',
          headlineLine1: 'Character & Leadership',
          headlineAccentStart: 'for a Brighter ',
          headlineGold: 'Future.',
          subtitle:
            'Hands-on STEM discovery, sports, debate, and service shaping tomorrow’s civic and global leaders.',
        },
      ],
      principalHeading: `Welcome to ${shortName}`,
      principalName: 'Dr. Samuel K. Davies',
      principalRole: 'Principal',
      principalPhoto: '/school-site/principal.jpg',
      principalExcerpt: `At ${schoolName}, we are committed to providing quality education in a safe, supportive and nurturing environment. Our goal is to develop confident, disciplined and well-rounded individuals who will contribute positively to our community and the nation.`,
      discoverTitle: 'Discover Our School',
      discoverCards: [
        {
          key: 'academics',
          label: 'Academics',
          image: '/hero/classroom.jpg',
          headline: `Academic Excellence at ${shortName}`,
          summary:
            'Our balanced curriculum blends foundational literacy and numeracy with sciences, humanities, computing, and WASSCE/BECE readiness.',
          highlights: [
            'Junior & Senior Secondary subject streams taught by specialist faculty',
            'Modern science laboratories, library study halls, and ICT classrooms',
            'Continuous formative assessments and individual mentorship',
          ],
          ctaLabel: 'Apply for Admission',
        },
        {
          key: 'student_life',
          label: 'Student Life',
          image: '/school-site/football.jpg',
          headline: 'Clubs, Athletics & Character Formation',
          summary:
            'Learning extends beyond classroom desks into competitive sports, debate societies, choir, scouting, and student leadership.',
          highlights: [
            'Inter-house & regional football, athletics, and track championships',
            'Debate, literary, STEM robotics, and community service societies',
            'Safe pastoral care nurturing teamwork, resilience, and respect',
          ],
          ctaLabel: 'View School Events',
        },
        {
          key: 'campus',
          label: 'Our Campus',
          image: '/school-site/campus-grounds.jpg',
          headline: `Welcome to ${shortName} Campus`,
          summary: `Set on peaceful landscaped grounds in ${location}, our campus is designed for focused study, recreation, and safe community gathering.`,
          highlights: [
            'Bright airy classroom blocks, assembly hall, and shaded courtyards',
            'Dedicated football pitch, multi-purpose courts, and study gardens',
            '24/7 campus security, infirmary access, and clean water facilities',
          ],
          ctaLabel: 'Schedule a Visit',
        },
      ],
      admissionsBannerTitle: 'Admissions 2027',
      admissionsBannerSubtitle: 'Join our growing family of learners and achievers.',
      admissionsBannerCta: 'Apply Now',
      admissionsBannerImage: '/school-site/admissions-banner.jpg',
      testimonials: [
        {
          id: 't-1',
          quote: `${schoolName} has given my child the best education, excellent teachers and a supportive environment.`,
          author: 'Mr. Ibrahim Kamara, Parent',
        },
        {
          id: 't-2',
          quote:
            'The discipline, academic standards, and personal attention from faculty prepared our daughter with confidence for university.',
          author: 'Mrs. Aminata Sesay, PTA Representative',
        },
        {
          id: 't-3',
          quote:
            'From debate competitions to science laboratories, every student is encouraged to discover and refine their unique gifts.',
          author: 'Dr. Joseph Bangura, Alumni Association',
        },
      ],
      coreValuesHeading: 'Our Core Values',
      coreValuesText: 'Excellence · Integrity · Discipline · Service',
    },
    about: {
      heroKicker: 'About Us',
      heroTitle: 'Our History, Mission & Values',
      heroSubtitle: `Inspiring excellence, nurturing character, and educating leaders in ${tenant.city || location} since 1994.`,
      heroImage: '/school-site/campus-grounds.jpg',
      principalHeading: 'Welcome from the Principal',
      principalName: 'Dr. Samuel K. Davies',
      principalRole: 'Principal',
      principalPhoto: '/school-site/principal.jpg',
      principalParagraphs: [
        `Welcome to ${schoolName}. Since our founding, we have committed ourselves to fostering academic excellence, moral integrity, and social responsibility. Our students are empowered to explore their potential, embrace diverse perspectives, and become global leaders who remain deeply rooted in our community.`,
        `I invite you to discover what makes ${shortName} a remarkable place to learn, grow, and achieve.`,
      ],
      missionTitle: 'Our Mission',
      missionText:
        'To provide a rigorous, holistic education that nurtures intellectual curiosity, critical thinking, and character in a safe and supportive learning environment.',
      visionTitle: 'Our Vision',
      visionText: `To be a premier institution of learning in ${tenant.country || location}, recognized for academic excellence, moral leadership, and community impact.`,
      valuesTitle: 'Our Core Values',
      valuesText:
        'Excellence, Integrity, Discipline, Service. Empowering every learner to contribute meaningfully to society.',
      historyHeading: 'Our History & Heritage',
      historyParagraphs: [
        `Founded in ${location}, ${schoolName} began with a dedicated team of educators committed to rigorous secondary education grounded in values and community service.`,
        'Over three decades, our campus has grown into a leading institution equipped with modern science laboratories, ICT facilities, an expansive library, and championship sports grounds.',
      ],
      historyImage: '/hero/campus.jpg',
      leadership: [
        {
          id: 'samuel-davies',
          name: 'Dr. Samuel K. Davies',
          role: 'Principal',
          initials: 'SD',
          photo: '/school-site/principal.jpg',
          department: 'Office of the Principal',
          bio: `Dr. Samuel K. Davies leads ${schoolName} with over two decades of secondary education leadership, curriculum innovation, and student mentorship.`,
          priorities: [
            'Academic standards and WASSCE/BECE readiness',
            'Faculty professional development and pastoral care',
            'Parent-school partnership and community governance',
          ],
        },
        {
          id: 'aminata-sesay',
          name: 'Mrs. Aminata Sesay',
          role: 'Vice Principal, Academics',
          initials: 'AS',
          photo: '',
          department: 'Curriculum & Academic Affairs',
          bio: 'Mrs. Aminata Sesay oversees instructional quality, departmental timetables, academic assessment moderation, and scholar enrichment programs.',
          priorities: [
            'Science, Mathematics, and Humanities department coordination',
            'Term examination integrity and progress tracking',
            'Debate, STEM, and academic honors programs',
          ],
        },
        {
          id: 'michael-koroma',
          name: 'Mr. Michael Koroma',
          role: 'Director of Administration',
          initials: 'MK',
          photo: '',
          department: 'Operations, Finance & Campus',
          bio: 'Mr. Michael Koroma directs campus operations, facilities stewardship, admissions records, and safe campus infrastructure.',
          priorities: [
            'Campus safety, classrooms, and laboratory maintenance',
            'Admissions enrollment operations and family onboarding',
            'Digital school systems and transparent administration',
          ],
        },
        {
          id: 'fatmata-bangura',
          name: 'Mrs. Fatmata Bangura',
          role: 'Dean of Students',
          initials: 'FB',
          photo: '',
          department: 'Student Welfare & Co-Curricular Life',
          bio: 'Mrs. Fatmata Bangura guides student conduct, house leadership, guidance counseling, athletics, and co-curricular societies.',
          priorities: [
            'Student counseling, mentoring, and character formation',
            'Inter-house sports, prefect leadership, and clubs',
            'Family liaison on attendance and wellbeing',
          ],
        },
      ],
      ctaTitle: 'Join Our Community',
      ctaSubtitle: `Discover how ${schoolName} can help shape your child’s future.`,
    },
    academics: {
      heroKicker: 'Academics',
      heroTitle: 'Curriculum, Departments & Academic Excellence',
      heroSubtitle:
        'A rigorous, balanced secondary education preparing scholars for BECE, WASSCE, university, and lifelong leadership.',
      heroImage: '/hero/classroom.jpg',
      pathways: [
        {
          key: 'junior',
          tabLabel: 'Junior Secondary',
          stageLabel: 'JSS 1 – JSS 3',
          title: 'Foundations for Inquiry & BECE Readiness',
          summary:
            'A broad core curriculum building literacy, numeracy, scientific thinking, civic awareness, and digital fluency.',
          image: '/hero/classroom.jpg',
          imageAlt: 'Junior secondary classroom learning',
          focusAreas: [
            'Structured reading, writing, and oral communication across subjects',
            'Foundational Mathematics, Integrated Science, and ICT skills',
            'Guided study habits and continuous assessment checkpoints',
          ],
          assessment: 'Continuous class assessments, term exams, and BECE preparation.',
          coreSubjects: ['English Language', 'Mathematics', 'Integrated Science', 'Social Studies', 'ICT'],
        },
        {
          key: 'science',
          tabLabel: 'Senior Sciences',
          stageLabel: 'SSS 1 – SSS 3',
          title: 'Laboratory Precision & Quantitative Mastery',
          summary:
            'Focused preparation for medicine, engineering, computing, agriculture, and pure science pathways.',
          image: '/hero/science.jpg',
          imageAlt: 'Senior science students in laboratory',
          focusAreas: [
            'Weekly practical experiments in Physics, Chemistry, and Biology labs',
            'Further Mathematics problem-solving and olympiad coaching',
            'Guided research projects and STEM exhibition presentations',
          ],
          assessment: 'Practical lab evaluations, term mocks, and WASSCE readiness.',
          coreSubjects: ['Physics', 'Chemistry', 'Biology', 'Mathematics', 'English Language'],
        },
        {
          key: 'arts',
          tabLabel: 'Arts & Commercial',
          stageLabel: 'SSS 1 – SSS 3',
          title: 'Critical Thinking, Leadership & Enterprise',
          summary:
            'Analytical writing, governance, economics, and financial literacy for law, business, media, and public service.',
          image: '/school-site/debate-assembly.jpg',
          imageAlt: 'Students presenting in assembly debate',
          focusAreas: [
            'Debate, literature seminars, and structured essay argumentation',
            'Economics, financial accounting, and commercial law fundamentals',
            'Civic leadership, history research, and community outreach',
          ],
          assessment: 'Seminar presentations, essay portfolios, mocks, and WASSCE preparation.',
          coreSubjects: ['Literature', 'Government', 'Economics', 'Accounting', 'English Language'],
        },
      ],
      supportHeading: 'How We Support Every Learner',
      supportSubtitle: 'Academic rigor paired with structured guidance and family partnership.',
      supportItems: [
        {
          id: 'sup-1',
          title: 'Dedicated Form Advisors',
          description: 'Every class stream has an assigned advisor monitoring progress, attendance, and wellbeing.',
        },
        {
          id: 'sup-2',
          title: 'Remedial & Extension Clinics',
          description: 'Targeted afternoon sessions strengthen fundamentals while challenging top scholars.',
        },
        {
          id: 'sup-3',
          title: 'Parent Progress Briefings',
          description: 'Transparent term reports, parent-teacher conferences, and live portal visibility.',
        },
      ],
    },
    admissions: {
      heroKicker: 'Admissions',
      heroTitleLine1: 'Admissions 2027',
      heroTitleLine2: 'Now Open',
      heroSubtitle:
        'Join a vibrant learning community dedicated to academic excellence and character.',
      heroImage: '/school-site/admissions-banner.jpg',
      steps: [
        {
          id: 'step-1',
          stepNumber: '01',
          title: '1. Inquiry & Campus Tour',
          description:
            'Schedule a visit, meet our admissions team, and explore our campus and learning facilities.',
          buttonLabel: 'Book a Tour',
        },
        {
          id: 'step-2',
          stepNumber: '02',
          title: '2. Application Form',
          description:
            'Complete the online application form and submit required documents, transcripts, and passport photos.',
          buttonLabel: 'Apply Online',
        },
        {
          id: 'step-3',
          stepNumber: '03',
          title: '3. Entrance Assessment',
          description:
            'Registered applicants take entrance exams in English, Mathematics, and General Science.',
          buttonLabel: 'Exam Details',
        },
        {
          id: 'step-4',
          stepNumber: '04',
          title: '4. Interview & Enrollment',
          description:
            'Successful candidates and parents attend an interview, followed by an official offer and enrollment.',
          buttonLabel: 'View Requirements',
        },
      ],
      requirements: [
        {
          id: 'req-jss',
          title: 'Junior Secondary School (JSS 1 - JSS 3)',
          ageRange: '10 - 13 years old',
          requiredDocuments:
            'NPSE Result Slip / Primary 6 Report, Birth Certificate, 2 Passport Photos, Recommendation Letter from previous school',
          assessment: 'Entrance examinations in English & Mathematics',
        },
        {
          id: 'req-sss',
          title: 'Senior Secondary School (SSS 1 - SSS 3)',
          ageRange: '14 - 17 years old',
          requiredDocuments:
            'BECE Result Slip, JSS 3 Report Cards, Birth Certificate, 2 Passport Photos, School Leaving Certificate',
          assessment: 'Entrance examinations in core subjects based on selected stream (Science, Arts, or Commercial).',
        },
      ],
      importantDatesHeading: 'Important Dates & Deadlines 2027',
      importantDates: [
        { id: 'd-1', date: 'January 15, 2027', label: 'Application Window Opens (Online & On-Campus)' },
        { id: 'd-2', date: 'April 30, 2027', label: 'First Round Application Deadline' },
        { id: 'd-3', date: 'May 15, 2027', label: 'Round 1 Entrance Examinations & Assessments' },
        { id: 'd-4', date: 'June 10, 2027', label: 'Admission Offers Issued (Round 1)' },
        { id: 'd-5', date: 'July 31, 2027', label: 'Final Application Deadline & Second Assessment' },
        { id: 'd-6', date: 'September 2027', label: 'Orientation & Academic Term Commences' },
      ],
      tuitionCards: [
        {
          id: 'tuit-1',
          title: 'Transparent Tuition Fees',
          description:
            'Competitive termly tuition including instruction, laboratory fees, and sports access. Flexible payment plans available.',
        },
        {
          id: 'tuit-2',
          title: 'Merit Scholarships',
          description:
            'Awarded annually to top-performing students in entrance assessments and outstanding athletic or cultural achievers.',
        },
        {
          id: 'tuit-3',
          title: 'Financial Assistance',
          description:
            'Need-based financial aid programs supporting families from diverse backgrounds. Inquire with our bursary office.',
        },
      ],
    },
    studentLife: {
      heroKicker: 'Student Life',
      heroTitle: 'Life Beyond the Classroom',
      heroSubtitle:
        'Discover a vibrant campus community filled with opportunities to explore talents, build friendships, and lead with purpose.',
      heroImage: '/school-site/football.jpg',
      experienceHeading: `The ${shortName} Student Experience`,
      experienceText: `Nurturing the Whole Person — At ${schoolName}, learning goes far beyond textbooks. Our vibrant student life fosters creativity, leadership, physical fitness, and service through diverse clubs, competitive sports, and rich extracurricular opportunities.`,
      stats: [
        { id: 'st-1', value: '25+', label: 'Student Clubs' },
        { id: 'st-2', value: '12', label: 'Competitive Sports' },
        { id: 'st-3', value: '4', label: 'House System Competition' },
      ],
      sports: [
        {
          id: 'sp-1',
          title: 'Football & Athletics',
          image: '/school-site/football.jpg',
          summary: 'Boys and girls football teams, inter-school tournaments, and track events.',
          schedule: 'Tue & Thu · 15:00 – 17:00',
          venue: 'Main Sports Pitch',
        },
        {
          id: 'sp-2',
          title: 'Basketball',
          image: '/school-site/campus-grounds.jpg',
          summary: 'Competitive teams, regular practice, and regional inter-school basketball leagues.',
          schedule: 'Mon & Wed · 15:00 – 16:45',
          venue: 'Outdoor Basketball Court',
        },
        {
          id: 'sp-3',
          title: 'Athletics & Track',
          image: '/school-site/hero-students.jpg',
          summary: 'Annual Inter-House Sports Day, sprint, relay, long jump, and field events.',
          schedule: 'Fri · 14:30 – 16:30',
          venue: 'School Track Field',
        },
        {
          id: 'sp-4',
          title: 'Indoor & Court Sports',
          image: '/hero/campus.jpg',
          summary: 'Volleyball, table tennis, and chess clubs developing strategic thinking and agility.',
          schedule: 'Wed & Fri · 14:30 – 16:00',
          venue: 'Assembly Hall Annex',
        },
      ],
      clubs: [
        {
          id: 'cl-1',
          title: 'Debate & Public Speaking Society',
          summary: 'Represent the school in regional debate championships and develop persuasive rhetoric.',
          meetingTime: 'Wednesdays · 14:30',
          advisor: 'English Department',
          icon: 'mic',
        },
        {
          id: 'cl-2',
          title: 'Press & Media Club',
          summary: 'Student journalism, school newsletter production, photography, and storytelling.',
          meetingTime: 'Fridays · 14:30',
          advisor: 'Communications Office',
          icon: 'camera',
        },
        {
          id: 'cl-3',
          title: 'Science & Robotics Club',
          summary: 'Hands-on STEM projects, programming, annual science fair, and innovation challenges.',
          meetingTime: 'Wednesdays · 14:45',
          advisor: 'Science Department',
          icon: 'flask',
        },
        {
          id: 'cl-4',
          title: 'Art & Cultural Troupe',
          summary: 'Traditional dance, drumming, visual arts, theatrical plays, and cultural celebrations.',
          meetingTime: 'Fridays · 14:30',
          advisor: 'Creative Arts Faculty',
          icon: 'palette',
        },
        {
          id: 'cl-5',
          title: 'Choir & Music Band',
          summary: 'Choral singing, instruments, school assembly performances, and annual concerts.',
          meetingTime: 'Tuesdays · 15:00',
          advisor: 'Music Director',
          icon: 'music',
        },
        {
          id: 'cl-6',
          title: 'Red Cross & Community Service',
          summary: 'First aid training, community outreach programs, environmental care, and civic service.',
          meetingTime: 'Fridays · 14:30',
          advisor: 'Student Welfare Office',
          icon: 'service',
        },
      ],
      houses: [
        { id: 'h-1', name: 'Kono House', motto: 'Courage & Determination', color: '#dc2626' },
        { id: 'h-2', name: 'Bonthe House', motto: 'Wisdom & Integrity', color: '#2563eb' },
        { id: 'h-3', name: 'Gola House', motto: 'Growth & Resilience', color: '#16a34a' },
        { id: 'h-4', name: 'Loko House', motto: 'Excellence & Honor', color: '#ca8a04' },
      ],
      councilTitle: 'Student Council & Leadership Council',
      councilDescription:
        'Empowering student voices through elected prefects, house captains, and student representatives. Opportunities include leadership workshops, community assemblies, and peer mentoring.',
      councilImage: '/school-site/debate-assembly.jpg',
      ctaTitle: `Experience ${shortName} Firsthand`,
      ctaSubtitle: 'Schedule a campus visit or speak with our student affairs team.',
    },
    news: {
      heroKicker: 'News & Events',
      heroTitle: 'School News & Upcoming Events',
      heroSubtitle:
        'Stay informed with the latest updates, stories, accomplishments, and upcoming events from across our school community.',
      heroImage: '/school-site/debate-assembly.jpg',
      newsletterHeading: `Stay Updated with ${shortName}`,
      newsletterSubtitle:
        'Subscribe to our monthly newsletter to receive school updates, student achievements, and event invitations directly to your inbox.',
      articles: [
        {
          id: 'speech-prize-day-2026',
          dateLabel: 'Dec 18, 2026',
          badge: 'FEATURED NEWS',
          filterGroup: 'School News',
          title: `${schoolName} Celebrates Annual Speech & Prize Giving Day 2026`,
          excerpt:
            'Students, faculty, and distinguished guests gathered for our flagship annual event celebrating academic excellence, moral leadership, and community contributions.',
          fullText: [
            `Students, parents, faculty, and alumni filled the main grounds of ${schoolName} for the Annual Speech & Prize Giving Day.`,
            'Award recipients were honored across academic merit, leadership, sports, and community service categories.',
          ],
          author: 'Administration',
          sectionLabel: 'School Events',
          location: 'Main Assembly Grounds',
          image: '/hero/campus.jpg',
          isFeatured: true,
          isPublished: true,
        },
        {
          id: 'inter-house-debate-2026',
          dateLabel: 'Dec 10, 2026',
          badge: 'ACADEMICS',
          filterGroup: 'Academic Updates',
          title: 'Inter-House Debate Competition: Kono House Clinches First Place',
          excerpt:
            'Our senior debaters showcased exceptional rhetoric and critical reasoning on topical issues facing West African development.',
          fullText: [
            'All four school houses fielded strong teams in the annual Inter-House Debate Competition held in the assembly hall.',
            'Judges commended the depth of research, poise, and respectful rebuttal demonstrated by every speaker.',
          ],
          author: 'English Department',
          sectionLabel: 'Academic Updates',
          location: 'School Assembly Hall',
          image: '/school-site/debate-assembly.jpg',
          isFeatured: false,
          isPublished: true,
        },
        {
          id: 'football-triumph-2026',
          dateLabel: 'Dec 05, 2026',
          badge: 'SPORTS',
          filterGroup: 'Sports News',
          title: `${shortName} Football Team Triumphs in Inter-School Tournament`,
          excerpt:
            'A hard-fought 2-1 victory secures the regional championship trophy for our senior boys football team.',
          fullText: [
            'Displaying resilience and disciplined teamwork throughout the knockout stage, our senior squad captured the regional title on home turf.',
          ],
          author: 'Athletics Office',
          sectionLabel: 'Sports News',
          location: 'Main Sports Pitch',
          image: '/school-site/football.jpg',
          isFeatured: false,
          isPublished: true,
        },
      ],
    },
    contact: {
      heroKicker: 'Contact Us',
      heroTitle: 'Get in Touch with Us',
      heroSubtitle:
        'We welcome your inquiries, visits, and feedback. Our administrative team is here to assist you.',
      heroImage: '/school-site/campus-grounds.jpg',
      mapLat: null,
      mapLng: null,
      mapZoom: 15,
      mapAddressLabel: schoolName,
      mapPlaceId: '',
      directionsText: `Visitor parking and main reception security are located inside the Main Gate at ${address}.`,
      officeContacts: [
        {
          id: 'off-admissions',
          name: 'Admissions Office',
          phone: `${phone} (Ext. 101)`,
          email: `admissions@${domain}`,
        },
        {
          id: 'off-principal',
          name: "Principal's Office",
          phone: phone,
          email: `principal@${domain}`,
        },
        {
          id: 'off-bursary',
          name: 'Accounts & Bursary',
          phone: phone,
          email: `bursar@${domain}`,
        },
      ],
      landmarks: [
        {
          id: 'main-gate',
          name: schoolName,
          detail: address,
          lat: null,
          lng: null,
        },
        {
          id: 'admin-block',
          name: 'Main Administrative Office',
          detail: 'Admissions, Bursary & Principal Office',
          lat: null,
          lng: null,
        },
        {
          id: 'sports-ground',
          name: 'Main Sports Pitch',
          detail: 'Football & Athletics Ground',
          lat: null,
          lng: null,
        },
      ],
      faqTitle: 'Have Quick Questions?',
      faqSubtitle:
        'Check our Admissions Guide or FAQ for immediate answers to common questions.',
      faqs: [
        {
          id: 'faq-1',
          question: 'When do admissions open for the upcoming academic year?',
          answer:
            'Applications open in January each year with Round 1 assessments held in May and orientation beginning in September.',
        },
        {
          id: 'faq-2',
          question: 'Can families schedule a campus tour before applying?',
          answer:
            'Yes. Campus tours run Monday through Friday between 9:00 AM and 3:00 PM by booking through our Admissions Office or inquiry form.',
        },
        {
          id: 'faq-3',
          question: 'Are scholarships or flexible payment plans available?',
          answer:
            'Merit scholarships and need-based assistance are available. Contact our Bursary office for termly payment plan details.',
        },
      ],
    },
    media: BUILT_IN_SCHOOL_MEDIA,
    navigation: {
      menus: [
        {
          id: 'main-nav',
          name: 'Main Navigation (Primary Header)',
          location: 'header',
          autoAddPages: false,
          items: [
            { id: 'nav-home', label: 'Home', type: 'page', href: '/', children: [] },
            {
              id: 'nav-about',
              label: 'About Us',
              type: 'page',
              href: '/about',
              children: [
                { id: 'nav-about-welcome', label: "Principal's Welcome", type: 'page', href: '/about#principal' },
                { id: 'nav-about-mission', label: 'History & Values', type: 'page', href: '/about#mission-vision' },
                { id: 'nav-about-lead', label: 'Leadership & Faculty', type: 'page', href: '/about#leadership' },
              ],
            },
            {
              id: 'nav-academics',
              label: 'Academics',
              type: 'page',
              href: '/academics',
              children: [
                { id: 'nav-acad-jss', label: 'Junior Secondary (JSS)', type: 'page', href: '/academics#junior' },
                { id: 'nav-acad-sss', label: 'Senior Secondary (SSS)', type: 'page', href: '/academics#science' },
                { id: 'nav-acad-depts', label: 'Departments', type: 'page', href: '/academics#departments' },
              ],
            },
            {
              id: 'nav-admissions',
              label: 'Admissions',
              type: 'page',
              href: '/admissions',
              children: [
                { id: 'nav-adm-overview', label: 'Admissions 2027 Overview', type: 'page', href: '/admissions' },
                { id: 'nav-adm-fees', label: 'Fees & Scholarships', type: 'page', href: '/admissions#tuition' },
                { id: 'nav-adm-apply', label: 'Apply Online', type: 'page', href: '/apply' },
                { id: 'nav-adm-status', label: 'Application Status', type: 'page', href: '/apply/status' },
              ],
            },
            {
              id: 'nav-student-life',
              label: 'Student Life',
              type: 'page',
              href: '/student-life',
              children: [
                { id: 'nav-sl-sports', label: 'Sports & Athletics', type: 'page', href: '/student-life#sports' },
                { id: 'nav-sl-clubs', label: 'Clubs & Societies', type: 'page', href: '/student-life#clubs' },
                { id: 'nav-sl-houses', label: 'House System', type: 'page', href: '/student-life#houses' },
              ],
            },
            { id: 'nav-news', label: 'News & Events', type: 'page', href: '/news', children: [] },
            { id: 'nav-contact', label: 'Contact', type: 'page', href: '/contact', children: [] },
            { id: 'nav-cta', label: 'Apply Now', type: 'page', href: '/apply', isButton: true, children: [] },
          ],
        },
        {
          id: 'footer-nav',
          name: 'Footer Quick Links',
          location: 'footer',
          autoAddPages: false,
          items: [
            { id: 'ft-about', label: 'About Us', type: 'page', href: '/about' },
            { id: 'ft-news', label: 'News & Events', type: 'page', href: '/news' },
            { id: 'ft-academics', label: 'Academics', type: 'page', href: '/academics' },
            { id: 'ft-contact', label: 'Contact', type: 'page', href: '/contact' },
            { id: 'ft-admissions', label: 'Admissions', type: 'page', href: '/admissions' },
            { id: 'ft-parent', label: 'Parent Portal', type: 'portal', href: '/login?portal=parent' },
          ],
        },
        {
          id: 'utility-nav',
          name: 'Utility Top Bar',
          location: 'utility',
          autoAddPages: false,
          items: [
            { id: 'ut-parent', label: 'Parent Portal', type: 'portal', href: '/login?portal=parent' },
            { id: 'ut-student', label: 'Student Portal', type: 'portal', href: '/login?portal=student' },
            { id: 'ut-staff', label: 'Staff Login', type: 'portal', href: '/login?portal=staff' },
          ],
        },
        {
          id: 'mobile-nav',
          name: 'Mobile Drawer',
          location: 'mobile',
          autoAddPages: false,
          items: [
            { id: 'mb-home', label: 'Home', type: 'page', href: '/' },
            { id: 'mb-about', label: 'About Us', type: 'page', href: '/about' },
            { id: 'mb-academics', label: 'Academics', type: 'page', href: '/academics' },
            { id: 'mb-admissions', label: 'Admissions', type: 'page', href: '/admissions' },
            { id: 'mb-student-life', label: 'Student Life', type: 'page', href: '/student-life' },
            { id: 'mb-news', label: 'News & Events', type: 'page', href: '/news' },
            { id: 'mb-contact', label: 'Contact the School', type: 'page', href: '/contact' },
          ],
        },
      ],
    },
    seo: {
      pages: [
        {
          slug: '/',
          label: 'Home Page',
          metaTitle: `${schoolName} | ${location}`,
          metaDescription: `Discover ${schoolName} in ${location} — nurturing curious minds, strong character, and academic excellence across Junior and Senior Secondary programs.`,
          focusKeywords: `${shortName.toLowerCase()}, secondary school ${tenant.city || 'freetown'}, admissions`,
        },
        {
          slug: '/admissions',
          label: 'Admissions 2027',
          metaTitle: `Admissions 2027 | ${schoolName}, ${location}`,
          metaDescription: `Apply to ${schoolName}, ${location} for the 2027 academic year. Learn about entry requirements, admissions process, entrance exams, and fees.`,
          focusKeywords: `admissions 2027, ${shortName.toLowerCase()}, secondary school`,
        },
        {
          slug: '/academics',
          label: 'Academics',
          metaTitle: `Academics & Curriculum | ${schoolName}`,
          metaDescription: `Explore Junior Secondary (JSS) and Senior Secondary (SSS) science, arts, and commercial pathways at ${schoolName}.`,
          focusKeywords: 'curriculum, BECE, WASSCE, science laboratories, academics',
        },
        {
          slug: '/about',
          label: 'About Us',
          metaTitle: `About ${schoolName} | History, Mission & Leadership`,
          metaDescription: `Learn about the history, mission, core values, and leadership team guiding ${schoolName} in ${location}.`,
          focusKeywords: `about ${shortName.toLowerCase()}, principal, leadership, values`,
        },
        {
          slug: '/student-life',
          label: 'Student Life',
          metaTitle: `Student Life, Sports & Clubs | ${schoolName}`,
          metaDescription: `Explore athletics, debate societies, science clubs, performing arts, and our four-house competition system at ${schoolName}.`,
          focusKeywords: 'student life, sports, clubs, debate, house system',
        },
        {
          slug: '/news',
          label: 'News & Events',
          metaTitle: `News & Upcoming Events | ${schoolName}`,
          metaDescription: `Stay updated with school news, academic highlights, sports achievements, and upcoming calendar events at ${schoolName}.`,
          focusKeywords: 'school news, events calendar, announcements',
        },
        {
          slug: '/contact',
          label: 'Contact Us',
          metaTitle: `Contact ${schoolName} | ${location}`,
          metaDescription: `Reach ${schoolName} admissions, principal's office, or bursary. View campus hours, phone numbers, email contacts, and campus map.`,
          focusKeywords: `contact ${shortName.toLowerCase()}, campus tour, phone, email`,
        },
      ],
      redirects: [],
      lastAuditAt: undefined,
    },
    pages: {
      items: [
        {
          id: 'page-home',
          title: 'Home Page',
          slug: '/',
          status: 'published',
          author: 'Administration',
          lastModified: 'Default',
          editorTab: 'home',
          isPrimary: true,
        },
        {
          id: 'page-about',
          title: 'About Us',
          slug: '/about',
          status: 'published',
          author: 'Administration',
          lastModified: 'Default',
          editorTab: 'about',
          isPrimary: true,
        },
        {
          id: 'page-academics',
          title: 'Academics',
          slug: '/academics',
          status: 'published',
          author: 'Vice Principal',
          lastModified: 'Default',
          editorTab: 'academics',
          isPrimary: true,
        },
        {
          id: 'page-admissions',
          title: 'Admissions 2027',
          slug: '/admissions',
          status: 'published',
          author: 'Admissions Office',
          lastModified: 'Default',
          editorTab: 'admissions',
          isPrimary: true,
        },
        {
          id: 'page-student-life',
          title: 'Student Life',
          slug: '/student-life',
          status: 'published',
          author: 'Administration',
          lastModified: 'Default',
          editorTab: 'student-life',
          isPrimary: true,
        },
        {
          id: 'page-news',
          title: 'News & Events',
          slug: '/news',
          status: 'published',
          author: 'Press & Media',
          lastModified: 'Default',
          editorTab: 'news',
          isPrimary: true,
        },
        {
          id: 'page-contact',
          title: 'Contact Us',
          slug: '/contact',
          status: 'published',
          author: 'Administration',
          lastModified: 'Default',
          editorTab: 'contact',
          isPrimary: true,
        },
      ],
      activityLog: [],
    },
  };
}

export function mergeSchoolWebsiteConfig(
  defaults: SchoolWebsiteConfig,
  raw: Partial<SchoolWebsiteConfig> | null | undefined
): SchoolWebsiteConfig {
  if (!raw || typeof raw !== 'object') return defaults;
  return {
    isPublished: typeof raw.isPublished === 'boolean' ? raw.isPublished : defaults.isPublished,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : defaults.updatedAt,
    general: { ...defaults.general, ...(raw.general ?? {}) },
    home: {
      ...defaults.home,
      ...(raw.home ?? {}),
      heroSlides:
        Array.isArray(raw.home?.heroSlides) && raw.home.heroSlides.length > 0
          ? raw.home.heroSlides
          : defaults.home.heroSlides,
      discoverCards:
        Array.isArray(raw.home?.discoverCards) && raw.home.discoverCards.length > 0
          ? raw.home.discoverCards
          : defaults.home.discoverCards,
      testimonials:
        Array.isArray(raw.home?.testimonials) && raw.home.testimonials.length > 0
          ? raw.home.testimonials
          : defaults.home.testimonials,
    },
    about: {
      ...defaults.about,
      ...(raw.about ?? {}),
      principalParagraphs:
        Array.isArray(raw.about?.principalParagraphs) && raw.about.principalParagraphs.length > 0
          ? raw.about.principalParagraphs
          : defaults.about.principalParagraphs,
      historyParagraphs:
        Array.isArray(raw.about?.historyParagraphs) && raw.about.historyParagraphs.length > 0
          ? raw.about.historyParagraphs
          : defaults.about.historyParagraphs,
      leadership:
        Array.isArray(raw.about?.leadership) && raw.about.leadership.length > 0
          ? raw.about.leadership
          : defaults.about.leadership,
    },
    academics: {
      ...defaults.academics,
      ...(raw.academics ?? {}),
      pathways:
        Array.isArray(raw.academics?.pathways) && raw.academics.pathways.length > 0
          ? raw.academics.pathways
          : defaults.academics.pathways,
      supportItems:
        Array.isArray(raw.academics?.supportItems) && raw.academics.supportItems.length > 0
          ? raw.academics.supportItems
          : defaults.academics.supportItems,
    },
    admissions: {
      ...defaults.admissions,
      ...(raw.admissions ?? {}),
      steps:
        Array.isArray(raw.admissions?.steps) && raw.admissions.steps.length > 0
          ? raw.admissions.steps
          : defaults.admissions.steps,
      requirements:
        Array.isArray(raw.admissions?.requirements) && raw.admissions.requirements.length > 0
          ? raw.admissions.requirements
          : defaults.admissions.requirements,
      importantDates:
        Array.isArray(raw.admissions?.importantDates) && raw.admissions.importantDates.length > 0
          ? raw.admissions.importantDates
          : defaults.admissions.importantDates,
      tuitionCards:
        Array.isArray(raw.admissions?.tuitionCards) && raw.admissions.tuitionCards.length > 0
          ? raw.admissions.tuitionCards
          : defaults.admissions.tuitionCards,
    },
    studentLife: {
      ...defaults.studentLife,
      ...(raw.studentLife ?? {}),
      stats:
        Array.isArray(raw.studentLife?.stats) && raw.studentLife.stats.length > 0
          ? raw.studentLife.stats
          : defaults.studentLife.stats,
      sports:
        Array.isArray(raw.studentLife?.sports) && raw.studentLife.sports.length > 0
          ? raw.studentLife.sports
          : defaults.studentLife.sports,
      clubs:
        Array.isArray(raw.studentLife?.clubs) && raw.studentLife.clubs.length > 0
          ? raw.studentLife.clubs
          : defaults.studentLife.clubs,
      houses:
        Array.isArray(raw.studentLife?.houses) && raw.studentLife.houses.length > 0
          ? raw.studentLife.houses
          : defaults.studentLife.houses,
    },
    news: {
      ...defaults.news,
      ...(raw.news ?? {}),
      articles: Array.isArray(raw.news?.articles)
        ? raw.news.articles
        : defaults.news.articles,
    },
    contact: {
      ...defaults.contact,
      ...(raw.contact ?? {}),
      officeContacts:
        Array.isArray(raw.contact?.officeContacts) && raw.contact.officeContacts.length > 0
          ? raw.contact.officeContacts
          : defaults.contact.officeContacts,
      landmarks:
        Array.isArray(raw.contact?.landmarks) && raw.contact.landmarks.length > 0
          ? raw.contact.landmarks
          : defaults.contact.landmarks,
      faqs:
        Array.isArray(raw.contact?.faqs) && raw.contact.faqs.length > 0
          ? raw.contact.faqs
          : defaults.contact.faqs,
    },
    media:
      Array.isArray(raw.media) && raw.media.length > 0
        ? raw.media
        : defaults.media,
    navigation: {
      menus:
        Array.isArray(raw.navigation?.menus) && raw.navigation.menus.length > 0
          ? raw.navigation.menus
          : defaults.navigation.menus,
    },
    seo: {
      pages:
        Array.isArray(raw.seo?.pages) && raw.seo.pages.length > 0
          ? defaults.seo.pages.map((def) => {
              const found = raw.seo?.pages?.find((p) => p.slug === def.slug);
              return found ? { ...def, ...found } : def;
            })
          : defaults.seo.pages,
      redirects: Array.isArray(raw.seo?.redirects)
        ? raw.seo.redirects
        : defaults.seo.redirects,
      lastAuditAt:
        typeof raw.seo?.lastAuditAt === 'string'
          ? raw.seo.lastAuditAt
          : defaults.seo.lastAuditAt,
    },
    pages: {
      items:
        Array.isArray(raw.pages?.items) && raw.pages.items.length > 0
          ? raw.pages.items
          : defaults.pages.items,
      activityLog: Array.isArray(raw.pages?.activityLog)
        ? raw.pages.activityLog
        : defaults.pages.activityLog,
    },
  };
}
