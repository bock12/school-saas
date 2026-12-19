'use client';

import { useMemo, useState } from 'react';
import {
  TrendingUp,
  CheckCircle2,
  AlertTriangle,
  UserX,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Filter,
} from 'lucide-react';

type ThresholdMode = 'gpa' | 'percentage' | 'letter' | 'combined';
type LetterGrade = 'A' | 'B' | 'C' | 'D' | 'E';
type Outcome = 'promote' | 'repeat' | 'expel';
type ExpelTriggerMode = 'any' | 'multiple';
type ResultFilter = 'all' | Outcome;

const THRESHOLD_MODES: { id: ThresholdMode; label: string; shortLabel: string }[] = [
  { id: 'gpa', label: 'GPA (4.0)', shortLabel: 'GPA' },
  { id: 'percentage', label: 'Percentage (%)', shortLabel: 'Percent' },
  { id: 'letter', label: 'Letter Grade', shortLabel: 'Grade' },
  { id: 'combined', label: 'GPA + %', shortLabel: 'Combined' },
];

const LETTER_GRADES: { grade: LetterGrade; minPct: number; approxGpa: string; desc: string }[] = [
  { grade: 'A', minPct: 80, approxGpa: '3.5+', desc: '80% and above' },
  { grade: 'B', minPct: 70, approxGpa: '3.0+', desc: '70% and above' },
  { grade: 'C', minPct: 60, approxGpa: '2.5+', desc: '60% and above' },
  { grade: 'D', minPct: 50, approxGpa: '2.0+', desc: '50% and above' },
  { grade: 'E', minPct: 40, approxGpa: '1.5+', desc: '40% and above' },
];

const CORE_SUBJECTS = ['Mathematics', 'English', 'Science'] as const;
type CoreSubject = (typeof CORE_SUBJECTS)[number];

interface PromotionRunLog {
  id: string;
  year: string;
  source: string;
  target: string;
  total: number;
  approved: number;
  repeated: number;
  expelled: number;
}

interface CandidateStudent {
  id: string;
  studentCode: string;
  name: string;
  sourceClass: string;
  section: string;
  gpa: number;
  percentage: number;
  attendance: number;
  failedSubjects: number;
  failedCoreSubjects: CoreSubject[];
  consecutiveFailedTerms: number;
  feesCleared: boolean;
  hasActiveSuspension: boolean;
}

const INITIAL_PROMOTION_RUNS: PromotionRunLog[] = [
  { id: '1', year: '2025-2026', source: 'Grade 9', target: 'Grade 10', total: 145, approved: 136, repeated: 7, expelled: 2 },
  { id: '2', year: '2025-2026', source: 'Grade 10', target: 'Grade 11', total: 124, approved: 119, repeated: 4, expelled: 1 },
];

const SAMPLE_CANDIDATES: CandidateStudent[] = [
  {
    id: 'c1',
    studentCode: 'STU-2026-014',
    name: 'Amara Johnson',
    sourceClass: 'Grade 9',
    section: '9A',
    gpa: 3.6,
    percentage: 86,
    attendance: 96,
    failedSubjects: 0,
    failedCoreSubjects: [],
    consecutiveFailedTerms: 0,
    feesCleared: true,
    hasActiveSuspension: false,
  },
  {
    id: 'c2',
    studentCode: 'STU-2026-022',
    name: 'David Okafor',
    sourceClass: 'Grade 9',
    section: '9A',
    gpa: 2.7,
    percentage: 68,
    attendance: 89,
    failedSubjects: 1,
    failedCoreSubjects: [],
    consecutiveFailedTerms: 0,
    feesCleared: true,
    hasActiveSuspension: false,
  },
  {
    id: 'c3',
    studentCode: 'STU-2026-031',
    name: 'Fatima Sesay',
    sourceClass: 'Grade 9',
    section: '9B',
    gpa: 2.2,
    percentage: 56,
    attendance: 82,
    failedSubjects: 2,
    failedCoreSubjects: ['Mathematics'],
    consecutiveFailedTerms: 1,
    feesCleared: true,
    hasActiveSuspension: false,
  },
  {
    id: 'c4',
    studentCode: 'STU-2026-045',
    name: 'Michael Koroma',
    sourceClass: 'Grade 9',
    section: '9B',
    gpa: 1.5,
    percentage: 42,
    attendance: 76,
    failedSubjects: 3,
    failedCoreSubjects: ['English', 'Mathematics'],
    consecutiveFailedTerms: 1,
    feesCleared: false,
    hasActiveSuspension: false,
  },
  {
    id: 'c5',
    studentCode: 'STU-2026-058',
    name: 'Samuel Kamara',
    sourceClass: 'Grade 9',
    section: '9C',
    gpa: 0.8,
    percentage: 27,
    attendance: 51,
    failedSubjects: 5,
    failedCoreSubjects: ['Mathematics', 'English', 'Science'],
    consecutiveFailedTerms: 2,
    feesCleared: true,
    hasActiveSuspension: false,
  },
  {
    id: 'c6',
    studentCode: 'STU-2026-063',
    name: 'Grace Mensah',
    sourceClass: 'Grade 9',
    section: '9C',
    gpa: 1.0,
    percentage: 31,
    attendance: 64,
    failedSubjects: 4,
    failedCoreSubjects: ['Mathematics', 'Science'],
    consecutiveFailedTerms: 2,
    feesCleared: true,
    hasActiveSuspension: true,
  },
  {
    id: 'c7',
    studentCode: 'STU-2026-071',
    name: 'Ibrahim Conteh',
    sourceClass: 'Grade 10',
    section: '10A',
    gpa: 3.2,
    percentage: 77,
    attendance: 93,
    failedSubjects: 0,
    failedCoreSubjects: [],
    consecutiveFailedTerms: 0,
    feesCleared: true,
    hasActiveSuspension: false,
  },
  {
    id: 'c8',
    studentCode: 'STU-2026-084',
    name: 'Esther Bangura',
    sourceClass: 'Grade 10',
    section: '10B',
    gpa: 2.1,
    percentage: 53,
    attendance: 88,
    failedSubjects: 1,
    failedCoreSubjects: [],
    consecutiveFailedTerms: 0,
    feesCleared: false,
    hasActiveSuspension: false,
  },
  {
    id: 'c9',
    studentCode: 'STU-2026-092',
    name: 'Daniel Turay',
    sourceClass: 'Grade 10',
    section: '10B',
    gpa: 0.7,
    percentage: 24,
    attendance: 48,
    failedSubjects: 6,
    failedCoreSubjects: ['Mathematics', 'English', 'Science'],
    consecutiveFailedTerms: 3,
    feesCleared: false,
    hasActiveSuspension: false,
  },
  {
    id: 'c10',
    studentCode: 'STU-2026-105',
    name: 'Mariama Jalloh',
    sourceClass: 'Grade 11',
    section: '11A',
    gpa: 3.4,
    percentage: 81,
    attendance: 94,
    failedSubjects: 0,
    failedCoreSubjects: [],
    consecutiveFailedTerms: 0,
    feesCleared: true,
    hasActiveSuspension: false,
  },
  {
    id: 'c11',
    studentCode: 'STU-2026-118',
    name: 'Joseph Fofanah',
    sourceClass: 'Grade 11',
    section: '11B',
    gpa: 0.9,
    percentage: 29,
    attendance: 58,
    failedSubjects: 5,
    failedCoreSubjects: ['Mathematics', 'English'],
    consecutiveFailedTerms: 2,
    feesCleared: true,
    hasActiveSuspension: false,
  },
];

function getLetterGrade(pct: number): string {
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B';
  if (pct >= 60) return 'C';
  if (pct >= 50) return 'D';
  if (pct >= 40) return 'E';
  return 'F';
}

const OUTCOME_META: Record<
  Outcome,
  { label: string; className: string; icon: typeof CheckCircle2 }
> = {
  promote: {
    label: 'Promoted',
    className: 'bg-emerald-500/12 text-emerald-400 border border-emerald-500/20',
    icon: CheckCircle2,
  },
  repeat: {
    label: 'Repeat Year',
    className: 'bg-amber-500/12 text-amber-400 border border-amber-500/20',
    icon: RotateCcw,
  },
  expel: {
    label: 'Expulsion Flag',
    className: 'bg-rose-500/12 text-rose-400 border border-rose-500/20',
    icon: UserX,
  },
};

export default function PromotionsPage() {
  // Promotion eligibility rules
  const [thresholdMode, setThresholdMode] = useState<ThresholdMode>('gpa');
  const [minGPA, setMinGPA] = useState(2.0);
  const [minPercentage, setMinPercentage] = useState(50);
  const [minLetterGrade, setMinLetterGrade] = useState<LetterGrade>('D');
  const [minAttendance, setMinAttendance] = useState(85);
  const [maxFailedSubjects, setMaxFailedSubjects] = useState(2);
  const [requireCompulsoryPass, setRequireCompulsoryPass] = useState(true);
  const [compulsorySubjects, setCompulsorySubjects] = useState<CoreSubject[]>(['Mathematics', 'English']);
  const [feeClearanceRequired, setFeeClearanceRequired] = useState(true);
  const [excludeSuspended, setExcludeSuspended] = useState(true);
  const [autoArchiveHistory, setAutoArchiveHistory] = useState(true);

  // Expulsion / Academic Dismissal rules
  const [enableExpulsionRules, setEnableExpulsionRules] = useState(true);
  const [expelTriggerMode, setExpelTriggerMode] = useState<ExpelTriggerMode>('any');
  const [expelGPA, setExpelGPA] = useState(1.0);
  const [expelPercentage, setExpelPercentage] = useState(30);
  const [expelMaxFailedSubjects, setExpelMaxFailedSubjects] = useState(4);
  const [expelConsecutiveFailed, setExpelConsecutiveFailed] = useState(2);
  const [expelLowAttendanceEnabled, setExpelLowAttendanceEnabled] = useState(false);
  const [expelMinAttendance, setExpelMinAttendance] = useState(55);

  // Runner & preview state
  const [sourceClass, setSourceClass] = useState('Grade 9');
  const [targetClass, setTargetClass] = useState('Grade 10');
  const [showReviewPanel, setShowReviewPanel] = useState(true);
  const [resultFilter, setResultFilter] = useState<ResultFilter>('all');
  const [overrides, setOverrides] = useState<Record<string, Outcome>>({});
  const [promotionRuns, setPromotionRuns] = useState<PromotionRunLog[]>(INITIAL_PROMOTION_RUNS);
  const [notice, setNotice] = useState<string | null>(null);

  const toggleCoreSubject = (subject: CoreSubject) => {
    setCompulsorySubjects((prev) =>
      prev.includes(subject) ? prev.filter((s) => s !== subject) : [...prev, subject]
    );
  };

  const selectedLetterMinPct =
    LETTER_GRADES.find((l) => l.grade === minLetterGrade)?.minPct ?? 50;

  const evaluatedCandidates = useMemo(() => {
    const roster = SAMPLE_CANDIDATES.filter((c) => c.sourceClass === sourceClass);

    return roster.map((student) => {
      const expulsionReasons: string[] = [];
      const holdReasons: string[] = [];

      // 1. Evaluate poor-performance expulsion criteria
      if (enableExpulsionRules) {
        if ((thresholdMode === 'gpa' || thresholdMode === 'combined') && student.gpa < expelGPA) {
          expulsionReasons.push(`GPA ${student.gpa.toFixed(1)} below ${expelGPA.toFixed(1)} dismissal cutoff`);
        }
        if (
          (thresholdMode === 'percentage' || thresholdMode === 'letter' || thresholdMode === 'combined') &&
          student.percentage < expelPercentage
        ) {
          expulsionReasons.push(`Score ${student.percentage}% below ${expelPercentage}% dismissal cutoff`);
        }
        if (student.failedSubjects >= expelMaxFailedSubjects) {
          expulsionReasons.push(`${student.failedSubjects} failed subjects (limit ${expelMaxFailedSubjects})`);
        }
        if (student.consecutiveFailedTerms >= expelConsecutiveFailed) {
          expulsionReasons.push(
            `${student.consecutiveFailedTerms} consecutive failed terms (max ${expelConsecutiveFailed})`
          );
        }
        if (expelLowAttendanceEnabled && student.attendance < expelMinAttendance) {
          expulsionReasons.push(`Attendance ${student.attendance}% below ${expelMinAttendance}% cutoff`);
        }
      }

      const requiredExpelTriggers = expelTriggerMode === 'multiple' ? 2 : 1;
      const meetsExpulsion = enableExpulsionRules && expulsionReasons.length >= requiredExpelTriggers;

      // 2. Evaluate promotion eligibility rules
      if ((thresholdMode === 'gpa' || thresholdMode === 'combined') && student.gpa < minGPA) {
        holdReasons.push(`GPA ${student.gpa.toFixed(1)} < ${minGPA.toFixed(1)} required`);
      }
      if (thresholdMode === 'percentage' || thresholdMode === 'combined') {
        if (student.percentage < minPercentage) {
          holdReasons.push(`Score ${student.percentage}% < ${minPercentage}% required`);
        }
      }
      if (thresholdMode === 'letter' && student.percentage < selectedLetterMinPct) {
        holdReasons.push(
          `Grade ${getLetterGrade(student.percentage)} (${student.percentage}%) below ${minLetterGrade}`
        );
      }
      if (student.attendance < minAttendance) {
        holdReasons.push(`Attendance ${student.attendance}% < ${minAttendance}%`);
      }
      if (student.failedSubjects > maxFailedSubjects) {
        holdReasons.push(`${student.failedSubjects} failed subjects > ${maxFailedSubjects} allowed`);
      }
      if (requireCompulsoryPass && compulsorySubjects.length > 0) {
        const missedCore = student.failedCoreSubjects.filter((s) => compulsorySubjects.includes(s));
        if (missedCore.length > 0) {
          holdReasons.push(`Failed core: ${missedCore.join(', ')}`);
        }
      }
      if (feeClearanceRequired && !student.feesCleared) {
        holdReasons.push('Outstanding tuition balance');
      }
      if (excludeSuspended && student.hasActiveSuspension) {
        holdReasons.push('Active disciplinary suspension');
      }

      const computedOutcome: Outcome = meetsExpulsion
        ? 'expel'
        : holdReasons.length > 0
        ? 'repeat'
        : 'promote';

      const override = overrides[student.id];
      const effectiveOutcome: Outcome = override ?? computedOutcome;

      return {
        student,
        computedOutcome,
        effectiveOutcome,
        isOverridden: override !== undefined && override !== computedOutcome,
        expulsionReasons,
        holdReasons,
      };
    });
  }, [
    sourceClass,
    enableExpulsionRules,
    expelTriggerMode,
    thresholdMode,
    expelGPA,
    expelPercentage,
    expelMaxFailedSubjects,
    expelConsecutiveFailed,
    expelLowAttendanceEnabled,
    expelMinAttendance,
    minGPA,
    minPercentage,
    minLetterGrade,
    selectedLetterMinPct,
    minAttendance,
    maxFailedSubjects,
    requireCompulsoryPass,
    compulsorySubjects,
    feeClearanceRequired,
    excludeSuspended,
    overrides,
  ]);

  const counts = useMemo(() => {
    const promoted = evaluatedCandidates.filter((r) => r.effectiveOutcome === 'promote').length;
    const repeated = evaluatedCandidates.filter((r) => r.effectiveOutcome === 'repeat').length;
    const expelled = evaluatedCandidates.filter((r) => r.effectiveOutcome === 'expel').length;
    return { total: evaluatedCandidates.length, promoted, repeated, expelled };
  }, [evaluatedCandidates]);

  const filteredCandidates = useMemo(() => {
    if (resultFilter === 'all') return evaluatedCandidates;
    return evaluatedCandidates.filter((r) => r.effectiveOutcome === resultFilter);
  }, [evaluatedCandidates, resultFilter]);

  const handleSourceChange = (nextSource: string) => {
    setSourceClass(nextSource);
    setOverrides({});
    setNotice(null);
    if (nextSource === 'Grade 9') setTargetClass('Grade 10');
    else if (nextSource === 'Grade 10') setTargetClass('Grade 11');
    else if (nextSource === 'Grade 11') setTargetClass('Grade 12');
  };

  const handleFinalizeRun = () => {
    const newRun: PromotionRunLog = {
      id: `${Date.now()}`,
      year: '2026-2027',
      source: sourceClass,
      target: targetClass,
      total: counts.total,
      approved: counts.promoted,
      repeated: counts.repeated,
      expelled: counts.expelled,
    };
    setPromotionRuns((prev) => [newRun, ...prev]);
    setNotice(
      `Simulation logged for ${sourceClass} → ${targetClass}: ${counts.promoted} promoted, ${counts.repeated} repeating, ${counts.expelled} flagged for expulsion.`
    );
  };

  return (
    <div className="space-y-4 sm:space-y-6 max-w-[1600px] animate-fade-in">
      {/* Header */}
      <div className="min-w-0">
        <h1 className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))]">
          Class Promotion Engine
        </h1>
        <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
          Configure passing thresholds, academic dismissal rules, and review student promotion outcomes.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        {/* Left column: Rules + Expulsion Policy + Runner */}
        <div className="lg:col-span-2 space-y-4 sm:space-y-6 min-w-0">
          {/* Promotion Eligibility Rules */}
          <div className="glass-card p-4 sm:p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[hsl(var(--border))]">
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))] flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-[hsl(var(--accent))] shrink-0" />
                Promotion Eligibility Rules
              </h2>
              <span className="text-xs text-[hsl(var(--text-tertiary))] inline-flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5" /> Live rules
              </span>
            </div>

            {/* Passing Threshold Mode Switcher */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))]">
                Passing Mark Threshold Type
              </label>
              <div
                role="tablist"
                aria-label="Passing mark threshold type"
                className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]"
              >
                {THRESHOLD_MODES.map((mode) => {
                  const active = thresholdMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      role="tab"
                      type="button"
                      aria-selected={active}
                      onClick={() => setThresholdMode(mode.id)}
                      className={`min-h-[40px] sm:min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap flex items-center justify-center ${
                        active
                          ? 'bg-[hsl(var(--bg-primary))] text-[hsl(var(--text-primary))] shadow-sm border border-[hsl(var(--border))]'
                          : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))] border border-transparent'
                      }`}
                    >
                      <span className="sm:hidden">{mode.shortLabel}</span>
                      <span className="hidden sm:inline">{mode.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dynamic Threshold Controls */}
            <div className="space-y-4">
              {(thresholdMode === 'gpa' || thresholdMode === 'combined') && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                    <label htmlFor="min-gpa-range" className="text-[hsl(var(--text-secondary))]">
                      Minimum GPA Required
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={4}
                        step={0.1}
                        aria-label="Minimum GPA value"
                        value={minGPA}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (Number.isFinite(v)) setMinGPA(Math.min(4, Math.max(0, v)));
                        }}
                        className="w-16 h-8 px-2 rounded-md bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] text-right tabular-nums"
                      />
                      <span className="text-[hsl(var(--accent))] tabular-nums">/ 4.0</span>
                    </div>
                  </div>
                  <input
                    id="min-gpa-range"
                    type="range"
                    min="0.5"
                    max="4.0"
                    step="0.1"
                    value={minGPA}
                    onChange={(e) => setMinGPA(parseFloat(e.target.value))}
                    className="w-full h-1.5 bg-[hsl(var(--bg-tertiary))] rounded-lg appearance-none cursor-pointer accent-[hsl(var(--accent))]"
                  />
                </div>
              )}

              {(thresholdMode === 'percentage' || thresholdMode === 'combined') && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                    <label htmlFor="min-pct-range" className="text-[hsl(var(--text-secondary))]">
                      Minimum Overall Percentage Required
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        aria-label="Minimum percentage value"
                        value={minPercentage}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10);
                          if (Number.isFinite(v)) setMinPercentage(Math.min(100, Math.max(0, v)));
                        }}
                        className="w-16 h-8 px-2 rounded-md bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] text-right tabular-nums"
                      />
                      <span className="text-[hsl(var(--accent))]">%</span>
                    </div>
                  </div>
                  <input
                    id="min-pct-range"
                    type="range"
                    min="30"
                    max="95"
                    step="1"
                    value={minPercentage}
                    onChange={(e) => setMinPercentage(parseInt(e.target.value, 10))}
                    className="w-full h-1.5 bg-[hsl(var(--bg-tertiary))] rounded-lg appearance-none cursor-pointer accent-[hsl(var(--accent))]"
                  />
                </div>
              )}

              {thresholdMode === 'letter' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="min-letter-grade"
                      className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                    >
                      Minimum Passing Letter Grade
                    </label>
                    <select
                      id="min-letter-grade"
                      value={minLetterGrade}
                      onChange={(e) => setMinLetterGrade(e.target.value as LetterGrade)}
                      className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    >
                      {LETTER_GRADES.map((item) => (
                        <option key={item.grade} value={item.grade}>
                          Grade {item.grade} ({item.desc} · GPA {item.approxGpa})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="rounded-lg bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] p-3 flex flex-col justify-center">
                    <span className="text-xs text-[hsl(var(--text-tertiary))]">Equivalent Cutoff</span>
                    <span className="text-sm font-semibold text-[hsl(var(--text-primary))] tabular-nums mt-0.5">
                      ≥ {selectedLetterMinPct}% average (Grade {minLetterGrade})
                    </span>
                  </div>
                </div>
              )}

              {/* Attendance & Max Failed Subjects */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[hsl(var(--border)/0.7)]">
                <div className="space-y-2">
                  <div className="flex justify-between text-xs font-semibold">
                    <label htmlFor="min-attendance-range" className="text-[hsl(var(--text-secondary))]">
                      Minimum Attendance
                    </label>
                    <span className="text-[hsl(var(--accent))] tabular-nums">{minAttendance}%</span>
                  </div>
                  <input
                    id="min-attendance-range"
                    type="range"
                    min="50"
                    max="100"
                    step="5"
                    value={minAttendance}
                    onChange={(e) => setMinAttendance(parseInt(e.target.value, 10))}
                    className="w-full h-1.5 bg-[hsl(var(--bg-tertiary))] rounded-lg appearance-none cursor-pointer accent-[hsl(var(--accent))]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="max-failed-subjects"
                    className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                  >
                    Max Failed Subjects Allowed
                  </label>
                  <select
                    id="max-failed-subjects"
                    value={maxFailedSubjects}
                    onChange={(e) => setMaxFailedSubjects(parseInt(e.target.value, 10))}
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] tabular-nums focus:outline-none focus:border-[hsl(var(--accent))]"
                  >
                    <option value={0}>0 failed (pass all subjects)</option>
                    <option value={1}>Up to 1 failed subject</option>
                    <option value={2}>Up to 2 failed subjects</option>
                    <option value={3}>Up to 3 failed subjects</option>
                    <option value={4}>Up to 4 failed subjects</option>
                  </select>
                </div>
              </div>

              {/* Core / Compulsory subjects */}
              <div className="pt-3 border-t border-[hsl(var(--border)/0.7)] space-y-2.5">
                <label className="flex items-center gap-2.5 min-h-[36px] text-xs text-[hsl(var(--text-secondary))] cursor-pointer font-semibold">
                  <input
                    type="checkbox"
                    checked={requireCompulsoryPass}
                    onChange={(e) => setRequireCompulsoryPass(e.target.checked)}
                    className="w-4 h-4 shrink-0 accent-[hsl(var(--accent))]"
                  />
                  <span>Require passing grade in compulsory core subjects</span>
                </label>
                {requireCompulsoryPass && (
                  <div className="flex flex-wrap gap-2 pl-6">
                    {CORE_SUBJECTS.map((subj) => {
                      const active = compulsorySubjects.includes(subj);
                      return (
                        <button
                          key={subj}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleCoreSubject(subj)}
                          className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                            active
                              ? 'bg-[hsl(var(--accent)/0.14)] border-[hsl(var(--accent)/0.4)] text-[hsl(var(--accent))]'
                              : 'bg-[hsl(var(--bg-tertiary)/0.6)] border-[hsl(var(--border))] text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))]'
                          }`}
                        >
                          {subj}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Additional policy checkboxes */}
              <div className="pt-3 border-t border-[hsl(var(--border)/0.7)] space-y-2">
                <label className="flex items-center gap-2.5 min-h-[38px] text-xs text-[hsl(var(--text-secondary))] cursor-pointer font-semibold">
                  <input
                    type="checkbox"
                    checked={feeClearanceRequired}
                    onChange={(e) => setFeeClearanceRequired(e.target.checked)}
                    className="w-4 h-4 shrink-0 accent-[hsl(var(--accent))]"
                  />
                  <span>Force tuition outstanding balance check (Zero fees due rule)</span>
                </label>
                <label className="flex items-center gap-2.5 min-h-[38px] text-xs text-[hsl(var(--text-secondary))] cursor-pointer font-semibold">
                  <input
                    type="checkbox"
                    checked={excludeSuspended}
                    onChange={(e) => setExcludeSuspended(e.target.checked)}
                    className="w-4 h-4 shrink-0 accent-[hsl(var(--accent))]"
                  />
                  <span>Exclude students with active disciplinary suspensions</span>
                </label>
                <label className="flex items-center gap-2.5 min-h-[38px] text-xs text-[hsl(var(--text-secondary))] cursor-pointer font-semibold">
                  <input
                    type="checkbox"
                    checked={autoArchiveHistory}
                    onChange={(e) => setAutoArchiveHistory(e.target.checked)}
                    className="w-4 h-4 shrink-0 accent-[hsl(var(--accent))]"
                  />
                  <span>Automatically archive previous academic year enrollment histories</span>
                </label>
              </div>
            </div>
          </div>

          {/* Academic Dismissal / Expulsion Rules */}
          <div className="glass-card p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
              <div>
                <h2 className="text-base font-semibold text-[hsl(var(--text-primary))] flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0" />
                  Academic Dismissal &amp; Expulsion Rules
                </h2>
                <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
                  Flag students with severely low performance for review and potential expulsion.
                </p>
              </div>
              <label className="flex items-center gap-2 min-h-[38px] cursor-pointer text-xs font-semibold text-[hsl(var(--text-primary))] shrink-0">
                <input
                  type="checkbox"
                  checked={enableExpulsionRules}
                  onChange={(e) => setEnableExpulsionRules(e.target.checked)}
                  className="w-4 h-4 accent-rose-500"
                />
                <span>{enableExpulsionRules ? 'Enabled' : 'Disabled'}</span>
              </label>
            </div>

            {enableExpulsionRules ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                  {(thresholdMode === 'gpa' || thresholdMode === 'combined') && (
                    <div>
                      <label
                        htmlFor="expel-gpa"
                        className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                      >
                        Expulsion GPA Cutoff (below)
                      </label>
                      <input
                        id="expel-gpa"
                        type="number"
                        min={0}
                        max={3.5}
                        step={0.1}
                        value={expelGPA}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (Number.isFinite(v)) setExpelGPA(Math.min(3.5, Math.max(0, v)));
                        }}
                        className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] tabular-nums focus:outline-none focus:border-rose-500"
                      />
                    </div>
                  )}

                  {(thresholdMode === 'percentage' ||
                    thresholdMode === 'letter' ||
                    thresholdMode === 'combined') && (
                    <div>
                      <label
                        htmlFor="expel-pct"
                        className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                      >
                        Expulsion Percentage Cutoff (below %)
                      </label>
                      <input
                        id="expel-pct"
                        type="number"
                        min={0}
                        max={75}
                        step={1}
                        value={expelPercentage}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10);
                          if (Number.isFinite(v)) setExpelPercentage(Math.min(75, Math.max(0, v)));
                        }}
                        className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] tabular-nums focus:outline-none focus:border-rose-500"
                      />
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="expel-failed"
                      className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                    >
                      Failed Subjects Threshold (or more)
                    </label>
                    <select
                      id="expel-failed"
                      value={expelMaxFailedSubjects}
                      onChange={(e) => setExpelMaxFailedSubjects(parseInt(e.target.value, 10))}
                      className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] tabular-nums focus:outline-none focus:border-rose-500"
                    >
                      {[2, 3, 4, 5, 6].map((n) => (
                        <option key={n} value={n}>
                          {n}+ failed subjects
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="expel-consecutive"
                      className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                    >
                      Consecutive Failed Terms / Years
                    </label>
                    <select
                      id="expel-consecutive"
                      value={expelConsecutiveFailed}
                      onChange={(e) => setExpelConsecutiveFailed(parseInt(e.target.value, 10))}
                      className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] tabular-nums focus:outline-none focus:border-rose-500"
                    >
                      <option value={1}>1 failed term / year</option>
                      <option value={2}>2 consecutive failed terms</option>
                      <option value={3}>3 consecutive failed terms</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="expel-trigger-mode"
                      className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                    >
                      Flag Trigger Condition
                    </label>
                    <select
                      id="expel-trigger-mode"
                      value={expelTriggerMode}
                      onChange={(e) => setExpelTriggerMode(e.target.value as ExpelTriggerMode)}
                      className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-rose-500"
                    >
                      <option value="any">Flag if ANY dismissal rule is breached</option>
                      <option value="multiple">Flag if 2 or more rules are breached</option>
                    </select>
                  </div>
                </div>

                <div className="pt-2 border-t border-[hsl(var(--border)/0.7)] space-y-2.5">
                  <label className="flex items-center gap-2.5 min-h-[38px] text-xs font-semibold text-[hsl(var(--text-secondary))] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={expelLowAttendanceEnabled}
                      onChange={(e) => setExpelLowAttendanceEnabled(e.target.checked)}
                      className="w-4 h-4 shrink-0 accent-rose-500"
                    />
                    <span>Include critical low-attendance cutoff in dismissal review</span>
                  </label>
                  {expelLowAttendanceEnabled && (
                    <div className="pl-6 space-y-1.5 max-w-sm">
                      <div className="flex justify-between text-xs font-semibold">
                        <span className="text-[hsl(var(--text-secondary))]">Critical attendance below</span>
                        <span className="text-rose-400 tabular-nums">{expelMinAttendance}%</span>
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={80}
                        step={5}
                        value={expelMinAttendance}
                        onChange={(e) => setExpelMinAttendance(parseInt(e.target.value, 10))}
                        className="w-full h-1.5 bg-[hsl(var(--bg-tertiary))] rounded-lg appearance-none cursor-pointer accent-rose-500"
                      />
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-[hsl(var(--text-secondary))] flex items-start gap-2 leading-relaxed">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>
                    Students matching these thresholds are marked as <strong className="text-rose-400">Expulsion Flag</strong> for manual review. Administrators can override any student&apos;s decision before finalizing.
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[hsl(var(--text-tertiary))]">
                Turn on academic dismissal rules to identify students at risk of expulsion due to poor performance.
              </p>
            )}
          </div>

          {/* Quick promotion runner */}
          <div className="glass-card p-4 sm:p-5 space-y-4">
            <h2 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
              Trigger Bulk Class Promotion
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
              <div>
                <label
                  htmlFor="source-class"
                  className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                >
                  Source Class (Current Year)
                </label>
                <select
                  id="source-class"
                  value={sourceClass}
                  onChange={(e) => handleSourceChange(e.target.value)}
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                >
                  <option value="Grade 9">Grade 9 (All sections)</option>
                  <option value="Grade 10">Grade 10 (All sections)</option>
                  <option value="Grade 11">Grade 11 (All sections)</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="target-class"
                  className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                >
                  Target Class (Next Year)
                </label>
                <select
                  id="target-class"
                  value={targetClass}
                  onChange={(e) => setTargetClass(e.target.value)}
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                >
                  <option value="Grade 10">Grade 10</option>
                  <option value="Grade 11">Grade 11</option>
                  <option value="Grade 12">Grade 12</option>
                </select>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => setShowReviewPanel(true)}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-semibold hover:opacity-95 transition-opacity"
              >
                Review Eligible Candidates ({counts.total})
              </button>
              <button
                type="button"
                onClick={handleFinalizeRun}
                className="sm:w-auto min-h-[44px] px-4 py-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--border))] transition-colors whitespace-nowrap"
              >
                Log Promotion Run
              </button>
            </div>
            {notice && (
              <div
                role="status"
                className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-400 flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{notice}</span>
              </div>
            )}
          </div>
        </div>

        {/* Right column: Summary + Promotion log records */}
        <div className="space-y-4 sm:space-y-6 h-fit min-w-0">
          {/* Live Evaluation Summary */}
          <div className="glass-card p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[hsl(var(--border))]">
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                {sourceClass} Summary
              </h2>
              <span className="text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
                {counts.total} students
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 p-2.5">
                <p className="text-xs font-medium text-emerald-400">Promote</p>
                <p className="text-lg font-bold text-emerald-400 tabular-nums mt-0.5">{counts.promoted}</p>
              </div>
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 p-2.5">
                <p className="text-xs font-medium text-amber-400">Repeat</p>
                <p className="text-lg font-bold text-amber-400 tabular-nums mt-0.5">{counts.repeated}</p>
              </div>
              <div className="rounded-lg bg-rose-500/10 border border-rose-500/20 p-2.5">
                <p className="text-xs font-medium text-rose-400">Expel Flag</p>
                <p className="text-lg font-bold text-rose-400 tabular-nums mt-0.5">{counts.expelled}</p>
              </div>
            </div>
            {counts.expelled > 0 && (
              <button
                type="button"
                onClick={() => {
                  setShowReviewPanel(true);
                  setResultFilter('expel');
                }}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-400 hover:bg-rose-500 hover:text-white transition-colors text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <UserX className="w-4 h-4" />
                Review {counts.expelled} Expulsion {counts.expelled === 1 ? 'Flag' : 'Flags'}
              </button>
            )}
          </div>

          {/* Promotion log records */}
          <div className="glass-card p-4 sm:p-5 space-y-4">
            <h2 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
              Promotion Logs (YTD)
            </h2>
            <div className="space-y-3">
              {promotionRuns.map((run) => (
                <div
                  key={run.id}
                  className="p-3.5 rounded-xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                    <span className="text-[hsl(var(--text-primary))]">
                      {run.source} → {run.target}
                    </span>
                    <span className="text-[hsl(var(--text-tertiary))] tabular-nums">{run.year}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 text-center text-xs">
                    <div>
                      <span className="text-[hsl(var(--text-tertiary))] block">Total</span>
                      <p className="font-bold text-[hsl(var(--text-primary))] tabular-nums mt-0.5">
                        {run.total}
                      </p>
                    </div>
                    <div>
                      <span className="text-emerald-400 block font-medium">Promoted</span>
                      <p className="font-bold text-emerald-400 tabular-nums mt-0.5">
                        {run.approved}
                      </p>
                    </div>
                    <div>
                      <span className="text-amber-400 block font-medium">Repeat</span>
                      <p className="font-bold text-amber-400 tabular-nums mt-0.5">
                        {run.repeated}
                      </p>
                    </div>
                    <div>
                      <span className="text-rose-400 block font-medium">Expelled</span>
                      <p className="font-bold text-rose-400 tabular-nums mt-0.5">
                        {run.expelled}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Candidate Eligibility & Expulsion Review Panel */}
      {showReviewPanel && (
        <div className="glass-card overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-[hsl(var(--border))] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                Candidate Eligibility Preview — {sourceClass}
              </h2>
              <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
                Outcomes update live as you change promotion or expulsion rules above.
              </p>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 -mx-1 px-1">
              <Filter className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] shrink-0 mr-0.5" />
              {(
                [
                  { id: 'all', label: `All (${counts.total})` },
                  { id: 'promote', label: `Promoted (${counts.promoted})` },
                  { id: 'repeat', label: `Repeat (${counts.repeated})` },
                  { id: 'expel', label: `Expulsion (${counts.expelled})` },
                ] as const
              ).map((tab) => {
                const active = resultFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setResultFilter(tab.id)}
                    className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 tabular-nums transition-colors ${
                      active
                        ? 'bg-[hsl(var(--accent)/0.14)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.3)]'
                        : 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] border border-[hsl(var(--border))] hover:text-[hsl(var(--text-primary))]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mobile & Tablet Card Grid */}
          <div className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 p-3 sm:p-4">
            {filteredCandidates.length === 0 ? (
              <div className="col-span-full py-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
                No students match this outcome filter.
              </div>
            ) : (
              filteredCandidates.map(({ student, computedOutcome, effectiveOutcome, isOverridden, expulsionReasons, holdReasons }) => {
                const meta = OUTCOME_META[effectiveOutcome];
                const Icon = meta.icon;
                const reasons = computedOutcome === 'expel' ? expulsionReasons : holdReasons;
                return (
                  <div
                    key={student.id}
                    className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary)/0.5)] p-4 flex flex-col gap-3 min-w-0"
                  >
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">
                          {student.name}
                        </p>
                        <p className="text-xs text-[hsl(var(--text-tertiary))] font-mono tabular-nums">
                          {student.studentCode} · {student.section}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-md whitespace-nowrap shrink-0 ${meta.className}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {meta.label}
                        {isOverridden ? ' *' : ''}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-[hsl(var(--border)/0.6)] text-xs">
                      <div>
                        <p className="text-[hsl(var(--text-tertiary))]">GPA</p>
                        <p className="font-semibold text-[hsl(var(--text-primary))] tabular-nums">
                          {student.gpa.toFixed(1)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[hsl(var(--text-tertiary))]">Score</p>
                        <p className="font-semibold text-[hsl(var(--text-primary))] tabular-nums">
                          {student.percentage}% ({getLetterGrade(student.percentage)})
                        </p>
                      </div>
                      <div>
                        <p className="text-[hsl(var(--text-tertiary))]">Attend.</p>
                        <p className="font-semibold text-[hsl(var(--text-primary))] tabular-nums">
                          {student.attendance}%
                        </p>
                      </div>
                    </div>

                    <div className="text-xs space-y-1">
                      <p className="text-[hsl(var(--text-tertiary))] tabular-nums">
                        Failed: <strong className="text-[hsl(var(--text-secondary))]">{student.failedSubjects}</strong>
                        {' · '}
                        Consecutive failed: <strong className="text-[hsl(var(--text-secondary))]">{student.consecutiveFailedTerms}</strong>
                      </p>
                      {reasons.length > 0 && (
                        <p className="text-[hsl(var(--text-secondary))] leading-relaxed">
                          {reasons.slice(0, 2).join(' · ')}
                        </p>
                      )}
                    </div>

                    <div className="mt-auto pt-2.5 border-t border-[hsl(var(--border)/0.6)]">
                      <label className="sr-only" htmlFor={`override-mobile-${student.id}`}>
                        Override decision for {student.name}
                      </label>
                      <select
                        id={`override-mobile-${student.id}`}
                        value={overrides[student.id] ?? 'auto'}
                        onChange={(e) => {
                          const val = e.target.value;
                          setOverrides((prev) => {
                            const next = { ...prev };
                            if (val === 'auto') delete next[student.id];
                            else next[student.id] = val as Outcome;
                            return next;
                          });
                        }}
                        className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))]"
                      >
                        <option value="auto">Decision: Automatic ({OUTCOME_META[effectiveOutcome].label})</option>
                        <option value="promote">Manual: Promote</option>
                        <option value="repeat">Manual: Repeat Year</option>
                        <option value="expel">Manual: Flag for Expulsion</option>
                      </select>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-[hsl(var(--border))]">
                  {[
                    'Student',
                    'GPA / Score',
                    'Attendance',
                    'Failed',
                    'Reason / Notes',
                    'Outcome',
                    'Override',
                  ].map((h) => (
                    <th
                      key={h}
                      className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] px-5 py-3 whitespace-nowrap"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredCandidates.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-5 py-10 text-center text-sm text-[hsl(var(--text-tertiary))]"
                    >
                      No students match this outcome filter.
                    </td>
                  </tr>
                ) : (
                  filteredCandidates.map(({ student, computedOutcome, effectiveOutcome, isOverridden, expulsionReasons, holdReasons }) => {
                    const meta = OUTCOME_META[effectiveOutcome];
                    const Icon = meta.icon;
                    const notes =
                      computedOutcome === 'expel'
                        ? expulsionReasons
                        : holdReasons;
                    return (
                      <tr
                        key={student.id}
                        className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors"
                      >
                        <td className="px-5 py-3.5">
                          <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                            {student.name}
                          </p>
                          <p className="text-xs text-[hsl(var(--text-tertiary))] font-mono tabular-nums">
                            {student.studentCode} · {student.section}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-sm tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-[hsl(var(--text-primary))]">
                            {student.gpa.toFixed(1)}
                          </span>
                          <span className="text-xs text-[hsl(var(--text-tertiary))] ml-1.5">
                            ({student.percentage}% · {getLetterGrade(student.percentage)})
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))] tabular-nums whitespace-nowrap">
                          {student.attendance}%
                        </td>
                        <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] tabular-nums whitespace-nowrap">
                          {student.failedSubjects} subj. / {student.consecutiveFailedTerms} term(s)
                        </td>
                        <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] max-w-[280px]">
                          {notes.length > 0 ? notes.join(' · ') : 'Meets all promotion criteria'}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-md ${meta.className}`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            {meta.label}
                            {isOverridden ? ' (Override)' : ''}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <select
                            aria-label={`Override decision for ${student.name}`}
                            value={overrides[student.id] ?? 'auto'}
                            onChange={(e) => {
                              const val = e.target.value;
                              setOverrides((prev) => {
                                const next = { ...prev };
                                if (val === 'auto') delete next[student.id];
                                else next[student.id] = val as Outcome;
                                return next;
                              });
                            }}
                            className="h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))]"
                          >
                            <option value="auto">Auto</option>
                            <option value="promote">Promote</option>
                            <option value="repeat">Repeat</option>
                            <option value="expel">Expel Flag</option>
                          </select>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
