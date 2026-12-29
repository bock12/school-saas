import type {
  IdCardIncidentRecord,
  StudentIdCardConfig,
  StudentIdCardSummary,
} from '@/lib/types/student-id-card';

export type StudentPortalTab =
  | 'dashboard'
  | 'courses'
  | 'timetable'
  | 'assignments'
  | 'grades'
  | 'attendance'
  | 'library'
  | 'fees'
  | 'messages'
  | 'profile';

export interface StudentIdentity {
  studentId: string;
  profileId: string;
  fullName: string;
  firstName: string;
  admissionNumber: string;
  email: string;
  phone: string;
  gender: string;
  dateOfBirth: string;
  ageLabel: string;
  nationality: string;
  address: string;
  bloodGroup: string;
  primaryLanguage: string;
  religion: string;
  avatarUrl: string | null;
  className: string;
  sectionName: string;
  streamName: string;
  houseName: string;
  houseColor: 'red' | 'blue' | 'green' | 'gold';
  housePoints: number;
  houseRank: string;
  admissionDate: string;
  currentTerm: string;
  academicYear: string;
  weekLabel: string;
  termEndsDate: string;
  academicGoal: string;
  nextExamLabel: string;
  statusLabel: string;
  qrToken: string;
  lastLoginLabel: string;
}

export interface StudentGuardianContact {
  id: string;
  name: string;
  badge: string;
  relationship: string;
  occupation: string;
  phone: string;
  email: string;
  address: string;
  tone: 'navy' | 'gold' | 'slate';
}

export interface StudentMedicalProfile {
  bloodGroup: string;
  genotype: string;
  allergies: string[];
  medications: string[];
  conditions: string[];
  emergencyDoctor: string;
  emergencyHospital: string;
  medicalNotes: string;
}

export interface StudentSchoolInfo {
  tenantId: string;
  slug: string;
  name: string;
  location: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor?: string | null;
  principalName: string;
  bursarEmail: string;
  bursarPhone: string;
  bursarHours: string;
  bursarLocation: string;
  currencyCode: string;
}

export interface StudentCourseItem {
  id: string;
  subjectName: string;
  courseCode: string;
  category: string;
  accentColor: 'blue' | 'indigo' | 'purple' | 'emerald' | 'amber' | 'teal';
  room: string;
  teacherName: string;
  teacherInitials: string;
  teacherOfficeHours: string;
  progressPct: number;
  attendedPeriods: number;
  totalPeriods: number;
  assignmentsCount: number;
  gradeLetter: string;
  gradePct: number;
  secondaryLinkLabel: string;
  syllabusUnits: Array<{ title: string; status: 'completed' | 'in_progress' | 'upcoming'; weeks: string }>;
  description: string;
}

export interface StudentLearningResource {
  id: string;
  title: string;
  subject: string;
  fileType: 'pdf' | 'video' | 'doc';
  uploadedBy: string;
  uploadedDate: string;
  fileSize: string;
  url: string | null;
}

export interface StudentTimetableSlot {
  id: string;
  day: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday';
  periodLabel: string;
  timeRange: string;
  subject: string;
  teacher: string;
  room: string;
  badge?: string;
  tone: 'blue' | 'indigo' | 'cyan' | 'amber' | 'emerald' | 'purple' | 'rose' | 'teal';
  status?: 'Completed' | 'Ongoing' | 'Next' | 'Scheduled';
  slotKey?: string;
}

export interface StudentTimetablePeriodRow {
  key: string;
  label: string;
  time: string;
  isBreak?: boolean;
}

export interface StudentTimetableMeta {
  timetableName: string;
  status: string;
  isSynced: boolean;
  lastSyncedLabel?: string;
}

export interface StudentAssignmentItem {
  id: string;
  subject: string;
  subjectTone: 'purple' | 'amber' | 'blue' | 'cyan' | 'indigo' | 'emerald';
  title: string;
  description: string;
  type: 'Lab Report' | 'Essay' | 'Problem Set' | 'Test' | 'Assignment' | 'Homework';
  dueDate: string;
  dueRaw: string;
  status: 'Due Tomorrow' | 'Pending' | 'Draft Saved' | 'Submitted' | 'Graded';
  scoreLabel?: string;
  teacherName: string;
  teacherFeedback?: string;
  submissionText?: string;
  attachmentName?: string;
  submittedAtLabel?: string;
  scorePct?: number;
  resourceUrl?: string;
  sourceKind?: 'exam_component' | 'lms_resource' | 'exam_session' | 'fallback';
}

export interface StudentAssignmentsMeta {
  isSynced: boolean;
  sourceLabel: string;
  examsSynced: boolean;
  examSessionLabel?: string;
}

export interface StudentExamScheduleItem {
  id: string;
  title: string;
  subject: string;
  dateLabel: string;
  timeRange: string;
  venue: string;
  seatLabel: string;
  invigilatorName?: string;
  status?: string;
  sessionName?: string;
  className?: string;
}

export interface StudentGradeItem {
  id: string;
  subject: string;
  shortCode: string;
  teacher: string;
  caScore: number;
  caMax: number;
  examScore: number;
  examMax: number;
  totalPct: number;
  classAvgPct: number;
  gradeLetter: string;
  remarks: string;
  termLabel: string;
  sessionName?: string;
  status?: string;
}

export interface StudentGradesMeta {
  isSynced: boolean;
  sourceLabel: string;
  gradingSchemeName?: string;
  availableTerms: string[];
  standingLabel: string;
  caMaxLabel: number;
  examMaxLabel: number;
}

export interface StudentTermReportSummary {
  term: string;
  gpa: string;
  averagePct: string;
  rank: string;
  status: string;
}

export interface StudentAttendanceDay {
  date: string;
  dayNum: number;
  weekday: string;
  status: 'present' | 'excused' | 'late' | 'absent' | 'weekend' | 'future';
  checkInTime: string;
  subjectOrNotes: string;
  recordedBy: string;
}

export interface StudentSubjectAttendance {
  subject: string;
  pct: number;
  attended: number;
  total: number;
}

export interface StudentLeaveRequest {
  id: string;
  title: string;
  dateRange: string;
  daysLabel: string;
  reason: string;
  status: 'Approved' | 'Pending' | 'Declined';
}

export interface StudentAttendanceMeta {
  isSynced: boolean;
  sourceLabel: string;
  availableMonths: string[];
  unexcusedAbsences: number;
  hasRealLeaveRequests: boolean;
}

export interface StudentLibraryBook {
  id: string;
  title: string;
  author: string;
  category: string;
  formatLabel: string;
  shelfOrType: string;
  availability: 'Available' | 'Borrowed' | 'E-Book PDF' | 'Reserved';
  dueDate?: string;
  coverPalette: 'navy' | 'teal' | 'emerald' | 'crimson' | 'amber' | 'slate';
  description: string;
  isbn: string;
}

export interface StudentBorrowedBook {
  id: string;
  title: string;
  dueDate: string;
  status: 'Active' | 'Due Soon' | 'Overdue';
  coverPalette: 'navy' | 'crimson' | 'teal';
}

export interface StudentFeeLineItem {
  id: string;
  name: string;
  category: string;
  amount: number;
  paid: number;
  status: 'Paid' | 'Pending' | 'Partial' | 'Applied';
  isCredit?: boolean;
}

export interface StudentPaymentReceipt {
  id: string;
  receiptNo: string;
  dateLabel: string;
  installmentLabel: string;
  amount: number;
  method: string;
  status: 'Cleared' | 'Processing';
}

export interface StudentAnnouncementItem {
  id: string;
  title: string;
  category: 'Urgent' | 'Academics' | 'Events' | 'Sports' | 'General';
  typeTag: string;
  author: string;
  dateLabel: string;
  summary: string;
  fullBody: string;
  attachmentName?: string;
  attachmentSize?: string;
  isPinned: boolean;
  acknowledged: boolean;
}

export interface StudentChatMessage {
  id: string;
  senderId?: string;
  senderName: string;
  isMe: boolean;
  text: string;
  time: string;
  createdAt?: string;
  dateLabel?: string;
  isRead: boolean;
  isEdited?: boolean;
  isDeleted?: boolean;
  replyTo?: { id?: string; senderName: string; content: string };
  reactions?: Record<string, string[]>;
  attachment?: {
    name: string;
    size: string;
    fileType: 'pdf' | 'doc' | 'image' | 'audio' | 'file';
    url?: string;
  };
  audioDuration?: string;
  audioUrl?: string;
}

export interface StudentChatContact {
  profileId: string;
  fullName: string;
  role: string;
  subtitle: string;
  initials: string;
  online: boolean;
}

export interface StudentChatThread {
  id: string;
  name: string;
  subtitle: string;
  kind: 'teacher' | 'group' | 'classmate';
  online: boolean;
  statusText: string;
  unreadCount: number;
  lastPreview: string;
  lastTime: string;
  initials: string;
  isPinned?: boolean;
  isMuted?: boolean;
  isSynced?: boolean;
  otherProfileId?: string;
  messages: StudentChatMessage[];
}

export interface StudentCalendarAlert {
  id: string;
  monthShort: string;
  dayNum: string;
  title: string;
  meta: string;
}

export interface StudentNotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
  targetTab: StudentPortalTab;
}

export interface StudentPortalBundle {
  isPreviewMode: boolean;
  school: StudentSchoolInfo;
  student: StudentIdentity;
  guardians: StudentGuardianContact[];
  medical: StudentMedicalProfile;
  kpis: {
    gpa: string;
    classRank: string;
    attendanceRatePct: number;
    daysPresent: number;
    totalSchoolDays: number;
    excusedAbsences: number;
    lateArrivals: number;
    pendingAssignments: number;
    submittedAssignments: number;
    upcomingExams: number;
    avgAssignmentScore: string;
    enrolledCourses: number;
    overallSyllabusPct: number;
    instructorsCount: number;
    creditsEarnedLabel: string;
    overallAveragePct: string;
    overallGradeLetter: string;
    borrowedBooksCount: number;
    booksDueThisWeek: number;
    ebooksReadCount: number;
    libraryFinesAmount: number;
    totalTermFees: number;
    amountPaid: number;
    outstandingBalance: number;
    scholarshipAmount: number;
  };
  courses: StudentCourseItem[];
  resources: StudentLearningResource[];
  timetable: StudentTimetableSlot[];
  timetablePeriods?: StudentTimetablePeriodRow[];
  timetableMeta?: StudentTimetableMeta;
  assignments: StudentAssignmentItem[];
  assignmentsMeta?: StudentAssignmentsMeta;
  examSchedule: StudentExamScheduleItem[];
  grades: StudentGradeItem[];
  gradesMeta?: StudentGradesMeta;
  termHistory: StudentTermReportSummary[];
  teacherRemark: { text: string; author: string };
  principalRemark: { text: string; author: string };
  attendanceDays: StudentAttendanceDay[];
  attendanceHistory?: StudentAttendanceDay[];
  attendanceMeta?: StudentAttendanceMeta;
  subjectAttendance: StudentSubjectAttendance[];
  leaveRequests: StudentLeaveRequest[];
  libraryBooks: StudentLibraryBook[];
  borrowedBooks: StudentBorrowedBook[];
  feeItems: StudentFeeLineItem[];
  paymentReceipts: StudentPaymentReceipt[];
  announcements: StudentAnnouncementItem[];
  chatThreads: StudentChatThread[];
  chatContacts?: StudentChatContact[];
  upcomingEvents: StudentCalendarAlert[];
  notifications: StudentNotificationItem[];
  idCardConfig?: StudentIdCardConfig;
  idCardSummary?: StudentIdCardSummary | null;
  openIdCardIncident?: IdCardIncidentRecord | null;
}
