'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Papa from 'papaparse';
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  Home,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  allocateSingleStudent,
  bulkAllocateStudents,
  commitAutoAllocationPlan,
  deleteHostelRoom,
  deleteSchoolHouse,
  getAllocationWorkspace,
  removeStudentAllocation,
  upsertHostelRoom,
  upsertSchoolHouse,
  type AllocationWorkspaceData,
} from '@/lib/actions/allocations';
import {
  csvEscapeCell,
  normalizeStudentGender,
  planAutoAllocations,
  validateSingleAllocationConstraints,
  type AutoAllocationPlanResult,
} from '@/lib/allocations/engine';

const ALLOCATION_MODES = [
  { id: 'single', shortLabel: 'Single', fullLabel: 'Single Allocation' },
  { id: 'bulk', shortLabel: 'Bulk CSV', fullLabel: 'Bulk CSV Upload' },
  { id: 'auto', shortLabel: 'Auto', fullLabel: 'Smart Auto-Allocator' },
  { id: 'roster', shortLabel: 'Roster', fullLabel: 'Allocated Roster' },
] as const;

type AllocationMode = (typeof ALLOCATION_MODES)[number]['id'];

interface ParsedCsvRow {
  rowIndex: number;
  admissionNumber: string;
  studentName: string;
  className: string;
  sectionName: string;
  houseName: string;
  hostelBlock: string;
  hostelRoom: string;
  studentId: string | null;
  sectionId: string | null;
  houseId: string | null;
  hostelRoomId: string | null;
  status: 'valid' | 'warning' | 'error';
  message: string;
}

const INPUT_CLS =
  'w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors';
const LABEL_CLS = 'block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5';

export default function ClassAllocationPage() {
  const params = useParams<{ tenant: string }>();
  const tenantSlug = params?.tenant ?? '';

  const [workspace, setWorkspace] = useState<AllocationWorkspaceData | null>(null);
  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [allocationMode, setAllocationMode] = useState<AllocationMode>('single');

  // Single Allocation state
  const [studentFilterScope, setStudentFilterScope] = useState<'unallocated' | 'all'>('unallocated');
  const [singleStudentSearch, setSingleStudentSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [selectedStreamId, setSelectedStreamId] = useState('');
  const [selectedHouseId, setSelectedHouseId] = useState('');
  const [selectedHostelRoomId, setSelectedHostelRoomId] = useState('');
  const [bedLabel, setBedLabel] = useState('');
  const [allocationNotes, setAllocationNotes] = useState('');
  const [capacityOverride, setCapacityOverride] = useState(false);

  // Bulk CSV state
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const [csvFileName, setCsvFileName] = useState<string | null>(null);
  const [parsedCsvRows, setParsedCsvRows] = useState<ParsedCsvRow[]>([]);
  const [bulkCapacityOverride, setBulkCapacityOverride] = useState(false);

  // Auto-Allocator state
  const [autoTargetClassId, setAutoTargetClassId] = useState('');
  const [autoCandidateScope, setAutoCandidateScope] = useState<'unallocated' | 'class_rebalance'>('unallocated');
  const [autoSelectedSectionIds, setAutoSelectedSectionIds] = useState<string[]>([]);
  const [autoBalanceGender, setAutoBalanceGender] = useState(true);
  const [autoRespectCapacity, setAutoRespectCapacity] = useState(true);
  const [autoAlignSiblings, setAutoAlignSiblings] = useState(true);
  const [autoAssignHouses, setAutoAssignHouses] = useState(true);
  const [autoPlan, setAutoPlan] = useState<AutoAllocationPlanResult | null>(null);

  // Roster & Right Panel filter state
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterClassFilter, setRosterClassFilter] = useState('');
  const [limitsClassFilter, setLimitsClassFilter] = useState('');
  const [confirmUnassignStudent, setConfirmUnassignStudent] = useState<{
    studentId: string;
    fullName: string;
  } | null>(null);

  // Houses & Hostels management modal
  const [showResourcesModal, setShowResourcesModal] = useState(false);
  const [resourceTab, setResourceTab] = useState<'houses' | 'hostels'>('houses');
  const [newHouseName, setNewHouseName] = useState('');
  const [newHouseColor, setNewHouseColor] = useState('#6366f1');
  const [newHouseMotto, setNewHouseMotto] = useState('');
  const [newHouseCapacity, setNewHouseCapacity] = useState('');
  const [newRoomBlock, setNewRoomBlock] = useState('');
  const [newRoomNumber, setNewRoomNumber] = useState('');
  const [newRoomGender, setNewRoomGender] = useState<'mixed' | 'male' | 'female'>('mixed');
  const [newRoomCapacity, setNewRoomCapacity] = useState('4');

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const loadData = useCallback(
    async (yearId?: string) => {
      if (!tenantSlug) return;
      setLoading(true);
      setLoadError(null);
      const res = await getAllocationWorkspace(tenantSlug, yearId);
      if (!res.success) {
        setLoadError(res.error || 'Failed to load allocation workspace.');
      } else {
        setWorkspace(res.data);
        setSelectedYearId(res.data.selectedAcademicYearId);
        if (!autoTargetClassId && res.data.classes.length > 0) {
          const firstClassId = res.data.classes[0].id;
          setAutoTargetClassId(firstClassId);
          setAutoSelectedSectionIds(
            res.data.sections.filter((s) => s.class_id === firstClassId).map((s) => s.id),
          );
        }
      }
      setLoading(false);
    },
    [tenantSlug, autoTargetClassId],
  );

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => { active = false; };
  }, [loadData]);

  // Derived student lookup
  const selectedStudent = useMemo(
    () => workspace?.students.find((s) => s.studentId === selectedStudentId) ?? null,
    [workspace, selectedStudentId],
  );

  // Pre-fill existing values when picking a student
  const handleSelectStudent = (studentId: string) => {
    setSelectedStudentId(studentId);
    setCapacityOverride(false);
    const st = workspace?.students.find((s) => s.studentId === studentId);
    if (st) {
      setSelectedSectionId(st.sectionId || '');
      setSelectedStreamId(st.streamId || '');
      setSelectedHouseId(st.houseId || '');
      setSelectedHostelRoomId(st.hostelRoomId || '');
      setBedLabel(st.bedLabel || '');
    } else {
      setSelectedSectionId('');
      setSelectedStreamId('');
      setSelectedHouseId('');
      setSelectedHostelRoomId('');
      setBedLabel('');
    }
  };

  const singleSection = useMemo(
    () => workspace?.sections.find((s) => s.id === selectedSectionId) ?? null,
    [workspace, selectedSectionId],
  );
  const singleHostelRoom = useMemo(
    () => workspace?.hostelRooms.find((r) => r.id === selectedHostelRoomId) ?? null,
    [workspace, selectedHostelRoomId],
  );

  const singleConstraintCheck = useMemo(() => {
    if (!singleSection) return null;
    return validateSingleAllocationConstraints({
      sectionCapacity: singleSection.capacity,
      sectionCurrentCount: singleSection.current_count,
      studentAlreadyInTargetSection: selectedStudent?.sectionId === singleSection.id,
      capacityOverride,
      hostelRoomCapacity: singleHostelRoom?.capacity ?? null,
      hostelRoomCurrentCount: singleHostelRoom?.current_count ?? null,
      studentAlreadyInTargetHostel: selectedStudent?.hostelRoomId === singleHostelRoom?.id,
      hostelGenderPolicy: singleHostelRoom?.gender_policy ?? null,
      studentGender: selectedStudent?.gender ?? null,
    });
  }, [singleSection, singleHostelRoom, selectedStudent, capacityOverride]);

  const singleSelectableStudents = useMemo(() => {
    if (!workspace) return [];
    const q = singleStudentSearch.trim().toLowerCase();
    return workspace.students.filter((st) => {
      if (studentFilterScope === 'unallocated' && st.sectionId) return false;
      if (!q) return true;
      return (
        st.fullName.toLowerCase().includes(q) ||
        (st.admissionNumber ?? '').toLowerCase().includes(q) ||
        (st.className ?? '').toLowerCase().includes(q)
      );
    });
  }, [workspace, studentFilterScope, singleStudentSearch]);

  const summaryStats = useMemo(() => {
    const students = workspace?.students ?? [];
    const sections = workspace?.sections ?? [];
    const allocated = students.filter((s) => Boolean(s.sectionId)).length;
    const unallocated = students.length - allocated;
    const totalCapacity = sections.reduce((sum, s) => sum + s.capacity, 0);
    return {
      totalStudents: students.length,
      allocated,
      unallocated,
      totalCapacity,
    };
  }, [workspace]);

  const handleSingleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentId || !selectedSectionId || !selectedYearId) {
      showToast('error', 'Select a student, target class section, and academic year.');
      return;
    }
    setSubmitting(true);
    const res = await allocateSingleStudent(tenantSlug, {
      studentId: selectedStudentId,
      academicYearId: selectedYearId,
      sectionId: selectedSectionId,
      streamId: selectedStreamId || null,
      houseId: selectedHouseId || null,
      hostelRoomId: selectedHostelRoomId || null,
      bedLabel: bedLabel || null,
      notes: allocationNotes || null,
      capacityOverride,
    });
    setSubmitting(false);
    if (!res.success) {
      showToast('error', res.error || 'Allocation failed.');
      return;
    }
    showToast('success', `Resources allocated for ${selectedStudent?.fullName || 'student'}.`);
    setAllocationNotes('');
    setCapacityOverride(false);
    await loadData(selectedYearId);
  };

  // CSV Template Download
  const handleDownloadCsvTemplate = () => {
    if (!workspace) return;
    const targetStudents = workspace.students.filter((s) => !s.sectionId);
    const seedList = targetStudents.length > 0 ? targetStudents : workspace.students.slice(0, 25);
    const defaultSec = workspace.sections[0];
    const headers = [
      'admission_number',
      'student_name',
      'class_name',
      'section_name',
      'house_name',
      'hostel_block',
      'hostel_room',
    ];
    const lines = [headers.join(',')];
    for (const st of seedList) {
      const hr = workspace.hostelRooms.find((r) => r.id === st.hostelRoomId);
      lines.push(
        [
          csvEscapeCell(st.admissionNumber || st.studentId),
          csvEscapeCell(st.fullName),
          csvEscapeCell(st.className || defaultSec?.class_name || ''),
          csvEscapeCell(st.sectionName || defaultSec?.name || ''),
          csvEscapeCell(st.houseName || ''),
          csvEscapeCell(hr?.block_name || ''),
          csvEscapeCell(hr?.room_number || ''),
        ].join(','),
      );
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `class-allocation-template-${tenantSlug || 'school'}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('success', 'CSV allocation template downloaded.');
  };

  const handleCsvFile = (file: File) => {
    if (!workspace) return;
    setCsvFileName(file.name);
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const studentByCode = new Map<string, (typeof workspace.students)[number]>();
        const studentByName = new Map<string, (typeof workspace.students)[number]>();
        for (const s of workspace.students) {
          if (s.admissionNumber) studentByCode.set(s.admissionNumber.trim().toLowerCase(), s);
          studentByCode.set(s.studentId.toLowerCase(), s);
          studentByName.set(s.fullName.trim().toLowerCase(), s);
        }

        const sectionLookup = new Map<string, (typeof workspace.sections)[number]>();
        for (const sec of workspace.sections) {
          sectionLookup.set(`${sec.class_name.trim().toLowerCase()}::${sec.name.trim().toLowerCase()}`, sec);
        }

        const houseLookup = new Map<string, (typeof workspace.houses)[number]>();
        for (const h of workspace.houses) {
          houseLookup.set(h.name.trim().toLowerCase(), h);
        }

        const hostelLookup = new Map<string, (typeof workspace.hostelRooms)[number]>();
        for (const hr of workspace.hostelRooms) {
          hostelLookup.set(`${hr.block_name.trim().toLowerCase()}::${hr.room_number.trim().toLowerCase()}`, hr);
        }

        const projectedSectionCounts = new Map<string, number>();
        for (const sec of workspace.sections) {
          projectedSectionCounts.set(sec.id, sec.current_count);
        }

        const rows: ParsedCsvRow[] = results.data.map((raw, idx) => {
          const admissionNumber = (raw.admission_number || raw.student_id || '').trim();
          const studentName = (raw.student_name || raw.name || '').trim();
          const className = (raw.class_name || raw.class || '').trim();
          const sectionName = (raw.section_name || raw.section || '').trim();
          const houseName = (raw.house_name || raw.house || '').trim();
          const hostelBlock = (raw.hostel_block || '').trim();
          const hostelRoom = (raw.hostel_room || '').trim();

          const matchedStudent =
            (admissionNumber ? studentByCode.get(admissionNumber.toLowerCase()) : undefined) ??
            (studentName ? studentByName.get(studentName.toLowerCase()) : undefined) ??
            null;
          const matchedSection =
            sectionLookup.get(`${className.toLowerCase()}::${sectionName.toLowerCase()}`) ?? null;
          const matchedHouse = houseName ? houseLookup.get(houseName.toLowerCase()) ?? null : null;
          const matchedHostel =
            hostelBlock && hostelRoom
              ? hostelLookup.get(`${hostelBlock.toLowerCase()}::${hostelRoom.toLowerCase()}`) ?? null
              : null;

          let status: ParsedCsvRow['status'] = 'valid';
          const issues: string[] = [];
          if (!matchedStudent) {
            status = 'error';
            issues.push('Student not found');
          }
          if (!matchedSection) {
            status = 'error';
            issues.push(`Section "${className} ${sectionName}" not found`);
          }
          if (houseName && !matchedHouse) {
            status = 'error';
            issues.push(`House "${houseName}" not found`);
          }
          if ((hostelBlock || hostelRoom) && !matchedHostel) {
            status = 'error';
            issues.push(`Hostel "${hostelBlock} ${hostelRoom}" not found`);
          }

          if (status !== 'error' && matchedStudent && matchedSection) {
            const cur = projectedSectionCounts.get(matchedSection.id) ?? 0;
            if (matchedStudent.sectionId !== matchedSection.id) {
              if (cur >= matchedSection.capacity) {
                status = 'warning';
                issues.push(`Over capacity (${cur}/${matchedSection.capacity})`);
              }
              projectedSectionCounts.set(matchedSection.id, cur + 1);
            }
          }

          return {
            rowIndex: idx + 1,
            admissionNumber: admissionNumber || matchedStudent?.admissionNumber || '',
            studentName: matchedStudent?.fullName || studentName || 'Unknown',
            className,
            sectionName,
            houseName,
            hostelBlock,
            hostelRoom,
            studentId: matchedStudent?.studentId ?? null,
            sectionId: matchedSection?.id ?? null,
            houseId: matchedHouse?.id ?? null,
            hostelRoomId: matchedHostel?.id ?? null,
            status,
            message: issues.length > 0 ? issues.join('; ') : 'Ready',
          };
        });

        setParsedCsvRows(rows);
        if (rows.length === 0) {
          showToast('error', 'The uploaded CSV file contains no data rows.');
        }
      },
      error: (err) => {
        showToast('error', `Failed to parse CSV: ${err.message}`);
      },
    });
  };

  const handleBulkCommit = async () => {
    if (!selectedYearId) return;
    const validRows = parsedCsvRows.filter(
      (r) => r.studentId && r.sectionId && (r.status === 'valid' || (bulkCapacityOverride && r.status === 'warning')),
    );
    if (validRows.length === 0) {
      showToast('error', 'No valid rows ready to commit.');
      return;
    }
    setSubmitting(true);
    const res = await bulkAllocateStudents(tenantSlug, {
      academicYearId: selectedYearId,
      capacityOverride: bulkCapacityOverride,
      rows: validRows.map((r) => ({
        studentId: r.studentId!,
        sectionId: r.sectionId!,
        houseId: r.houseId,
        hostelRoomId: r.hostelRoomId,
      })),
    });
    setSubmitting(false);
    if (!res.success) {
      showToast('error', res.error || 'Bulk allocation failed.');
      return;
    }
    showToast(
      'success',
      `Applied ${res.appliedCount} allocation${res.appliedCount === 1 ? '' : 's'}${res.skippedCount > 0 ? ` (${res.skippedCount} skipped)` : ''}.`,
    );
    setParsedCsvRows([]);
    setCsvFileName(null);
    await loadData(selectedYearId);
  };

  // Auto-allocator target sections for chosen class
  const autoClassSections = useMemo(
    () => (workspace?.sections ?? []).filter((s) => s.class_id === autoTargetClassId),
    [workspace, autoTargetClassId],
  );

  const handleAutoClassChange = (classId: string) => {
    setAutoTargetClassId(classId);
    setAutoPlan(null);
    setAutoSelectedSectionIds(
      (workspace?.sections ?? []).filter((s) => s.class_id === classId).map((s) => s.id),
    );
  };

  const handlePreviewAutoPlan = () => {
    if (!workspace) return;
    const targetSections = workspace.sections
      .filter((s) => autoSelectedSectionIds.includes(s.id))
      .map((s) => ({
        id: s.id,
        classId: s.class_id,
        className: s.class_name,
        sectionName: s.name,
        capacity: s.capacity,
        currentCount: autoCandidateScope === 'class_rebalance' ? 0 : s.current_count,
        maleCount: autoCandidateScope === 'class_rebalance' ? 0 : s.male_count,
        femaleCount: autoCandidateScope === 'class_rebalance' ? 0 : s.female_count,
        otherCount: autoCandidateScope === 'class_rebalance' ? 0 : s.other_count,
      }));

    const candidatePool = workspace.students.filter((st) => {
      if (autoCandidateScope === 'unallocated') return !st.sectionId;
      return st.classId === autoTargetClassId;
    });

    if (candidatePool.length === 0) {
      showToast(
        'error',
        autoCandidateScope === 'unallocated'
          ? 'No unallocated active students available.'
          : 'No students enrolled in the selected class to rebalance.',
      );
      return;
    }

    const existingSiblingHouseMap: Record<string, string> = {};
    for (const st of workspace.students) {
      if (st.siblingKey && st.houseId) {
        existingSiblingHouseMap[st.siblingKey] = st.houseId;
      }
    }

    const plan = planAutoAllocations(
      candidatePool.map((st) => ({
        studentId: st.studentId,
        fullName: st.fullName,
        admissionNumber: st.admissionNumber,
        gender: st.gender,
        currentSectionId: st.sectionId,
        currentHouseId: st.houseId,
        siblingKey: st.siblingKey,
      })),
      targetSections,
      workspace.houses.filter((h) => h.is_active).map((h) => ({
        id: h.id,
        name: h.name,
        capacity: h.capacity,
        currentCount: h.current_count,
      })),
      {
        balanceGender: autoBalanceGender,
        respectCapacity: autoRespectCapacity,
        alignSiblingHouses: autoAlignSiblings,
        assignHouses: autoAssignHouses,
      },
      existingSiblingHouseMap,
    );
    setAutoPlan(plan);
  };

  const handleCommitAutoPlan = async () => {
    if (!autoPlan || autoPlan.assignments.length === 0 || !selectedYearId) return;
    setSubmitting(true);
    const res = await commitAutoAllocationPlan(tenantSlug, {
      academicYearId: selectedYearId,
      respectCapacity: autoRespectCapacity,
      assignments: autoPlan.assignments,
    });
    setSubmitting(false);
    if (!res.success) {
      showToast('error', res.error || 'Failed to apply auto-allocation plan.');
      return;
    }
    showToast('success', `Allocated ${res.appliedCount} student${res.appliedCount === 1 ? '' : 's'} cleanly.`);
    setAutoPlan(null);
    await loadData(selectedYearId);
  };

  const handleUnassignConfirm = async () => {
    if (!confirmUnassignStudent || !selectedYearId) return;
    setSubmitting(true);
    const res = await removeStudentAllocation(tenantSlug, {
      studentId: confirmUnassignStudent.studentId,
      academicYearId: selectedYearId,
    });
    setSubmitting(false);
    setConfirmUnassignStudent(null);
    if (!res.success) {
      showToast('error', res.error || 'Failed to remove allocation.');
      return;
    }
    showToast('success', `Unassigned ${confirmUnassignStudent.fullName}.`);
    await loadData(selectedYearId);
  };

  const handleExportRosterCsv = () => {
    const rows = rosterRows;
    const header = ['Admission No.', 'Student Name', 'Gender', 'Class', 'Section', 'House', 'Hostel Room'];
    const lines = [header.join(',')];
    for (const r of rows) {
      lines.push(
        [
          csvEscapeCell(r.admissionNumber || ''),
          csvEscapeCell(r.fullName),
          csvEscapeCell(normalizeStudentGender(r.gender)),
          csvEscapeCell(r.className || 'Unassigned'),
          csvEscapeCell(r.sectionName || ''),
          csvEscapeCell(r.houseName || ''),
          csvEscapeCell(r.hostelLabel || ''),
        ].join(','),
      );
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `class-allocation-roster-${tenantSlug || 'school'}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleAddHouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHouseName.trim()) return;
    setSubmitting(true);
    const res = await upsertSchoolHouse(tenantSlug, {
      name: newHouseName.trim(),
      color: newHouseColor,
      motto: newHouseMotto.trim() || null,
      capacity: newHouseCapacity ? Number(newHouseCapacity) : null,
    });
    setSubmitting(false);
    if (!res.success) {
      showToast('error', res.error || 'Failed to add house.');
      return;
    }
    setNewHouseName('');
    setNewHouseMotto('');
    setNewHouseCapacity('');
    showToast('success', 'House saved.');
    await loadData(selectedYearId);
  };

  const handleAddHostelRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoomBlock.trim() || !newRoomNumber.trim()) return;
    setSubmitting(true);
    const res = await upsertHostelRoom(tenantSlug, {
      blockName: newRoomBlock.trim(),
      roomNumber: newRoomNumber.trim(),
      genderPolicy: newRoomGender,
      capacity: Number(newRoomCapacity) || 4,
    });
    setSubmitting(false);
    if (!res.success) {
      showToast('error', res.error || 'Failed to add hostel room.');
      return;
    }
    setNewRoomBlock('');
    setNewRoomNumber('');
    showToast('success', 'Hostel room saved.');
    await loadData(selectedYearId);
  };

  const rosterSearchLower = rosterSearch.trim().toLowerCase();
  const rosterRows = (workspace?.students ?? []).filter((s) => {
    if (rosterClassFilter === '__unassigned__' && s.sectionId) return false;
    if (rosterClassFilter && rosterClassFilter !== '__unassigned__' && s.classId !== rosterClassFilter) {
      return false;
    }
    if (!rosterSearchLower) return true;
    return (
      s.fullName.toLowerCase().includes(rosterSearchLower) ||
      (s.admissionNumber ?? '').toLowerCase().includes(rosterSearchLower) ||
      (s.className ?? '').toLowerCase().includes(rosterSearchLower) ||
      (s.houseName ?? '').toLowerCase().includes(rosterSearchLower)
    );
  });

  const workspaceSections = workspace?.sections;
  const visibleSections = useMemo(() => {
    const all = workspaceSections ?? [];
    if (!limitsClassFilter) return all;
    return all.filter((s) => s.class_id === limitsClassFilter);
  }, [workspaceSections, limitsClassFilter]);

  const canManage = workspace?.permissions.canManage ?? false;

  return (
    <div className="space-y-4 sm:space-y-6 max-w-[1600px] animate-fade-in">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))]">
            Class &amp; Resource Allocation
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Assign students to class sections, curriculum streams, houses, and hostel rooms with live capacity tracking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {workspace && workspace.academicYears.length > 0 && (
            <select
              aria-label="Academic year"
              value={selectedYearId}
              onChange={(e) => {
                setSelectedYearId(e.target.value);
                setAutoPlan(null);
                loadData(e.target.value);
              }}
              className="h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))]"
            >
              {workspace.academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                  {y.is_current ? ' (Current)' : ''}
                </option>
              ))}
            </select>
          )}

          {canManage && (
            <button
              type="button"
              onClick={() => setShowResourcesModal(true)}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--border))] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Home className="w-3.5 h-3.5" /> Houses &amp; Hostels
            </button>
          )}

          <button
            type="button"
            onClick={() => loadData(selectedYearId)}
            disabled={loading}
            className="min-h-[40px] px-3 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {workspace?.migrationNotice && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{workspace.migrationNotice}</span>
        </div>
      )}

      {loadError && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Summary metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="glass-card p-3.5 sm:p-4">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Active Students</p>
          <p className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] tabular-nums mt-0.5">
            {summaryStats.totalStudents}
          </p>
        </div>
        <div className="glass-card p-3.5 sm:p-4">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Allocated</p>
          <p className="text-xl sm:text-2xl font-bold text-emerald-400 tabular-nums mt-0.5">
            {summaryStats.allocated}
          </p>
        </div>
        <div className="glass-card p-3.5 sm:p-4">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Unallocated</p>
          <p className="text-xl sm:text-2xl font-bold text-amber-400 tabular-nums mt-0.5">
            {summaryStats.unallocated}
          </p>
        </div>
        <div className="glass-card p-3.5 sm:p-4">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Total Section Seats</p>
          <p className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] tabular-nums mt-0.5">
            {summaryStats.totalCapacity}
          </p>
        </div>
      </div>

      {/* Mode tabs */}
      <div
        role="tablist"
        aria-label="Allocation mode"
        className="glass-card p-1 grid grid-cols-2 sm:inline-flex sm:w-fit gap-1 w-full"
      >
        {ALLOCATION_MODES.map((mode) => {
          const isActive = allocationMode === mode.id;
          return (
            <button
              key={mode.id}
              role="tab"
              type="button"
              aria-selected={isActive}
              onClick={() => setAllocationMode(mode.id)}
              className={`min-h-[40px] sm:min-h-[38px] px-3 sm:px-4 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap flex items-center justify-center shrink-0 ${
                isActive
                  ? 'bg-[hsl(var(--accent)/0.14)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.2)]'
                  : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] border border-transparent'
              }`}
            >
              <span className="sm:hidden">{mode.shortLabel}</span>
              <span className="hidden sm:inline">{mode.fullLabel}</span>
            </button>
          );
        })}
      </div>

      {loading && !workspace ? (
        <div className="glass-card p-10 flex items-center justify-center gap-3 text-sm text-[hsl(var(--text-secondary))]">
          <Loader2 className="w-5 h-5 animate-spin text-[hsl(var(--accent))]" />
          Loading class sections, students, and resources...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
          {/* Primary Workspace Column */}
          <div className="lg:col-span-2 space-y-4 sm:space-y-6 min-w-0">
            {allocationMode === 'single' && (
              <form onSubmit={handleSingleSubmit} className="glass-card p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-[hsl(var(--border))]">
                  <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                    Single Student Allocation &amp; Reassignment
                  </h2>
                  <div className="flex items-center gap-1 bg-[hsl(var(--bg-tertiary))] p-1 rounded-lg border border-[hsl(var(--border))] w-fit">
                    {(['unallocated', 'all'] as const).map((sc) => (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => setStudentFilterScope(sc)}
                        className={`px-2.5 py-1 rounded text-xs font-semibold whitespace-nowrap ${
                          studentFilterScope === sc
                            ? 'bg-[hsl(var(--bg-primary))] text-[hsl(var(--text-primary))]'
                            : 'text-[hsl(var(--text-tertiary))]'
                        }`}
                      >
                        {sc === 'unallocated' ? 'Unallocated' : 'All Active'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quick student filter */}
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[hsl(var(--text-tertiary))]" />
                  <input
                    type="search"
                    value={singleStudentSearch}
                    onChange={(e) => setSingleStudentSearch(e.target.value)}
                    placeholder="Filter student list by name, admission number, or class..."
                    className="w-full h-10 pl-9 pr-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                  <div className="min-w-0">
                    <label htmlFor="alloc-student" className={LABEL_CLS}>
                      Select Student *
                    </label>
                    <select
                      id="alloc-student"
                      value={selectedStudentId}
                      onChange={(e) => handleSelectStudent(e.target.value)}
                      className={INPUT_CLS}
                    >
                      <option value="">
                        {singleSelectableStudents.length === 0
                          ? 'No matching students'
                          : `Select student (${singleSelectableStudents.length})...`}
                      </option>
                      {singleSelectableStudents.map((st) => (
                        <option key={st.studentId} value={st.studentId}>
                          {st.fullName}
                          {st.admissionNumber ? ` (${st.admissionNumber})` : ''}
                          {st.sectionName ? ` · ${st.className} ${st.sectionName}` : ' · Unassigned'}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="min-w-0">
                    <label htmlFor="alloc-class" className={LABEL_CLS}>
                      Target Class &amp; Section *
                    </label>
                    <select
                      id="alloc-class"
                      value={selectedSectionId}
                      onChange={(e) => setSelectedSectionId(e.target.value)}
                      className={INPUT_CLS}
                    >
                      <option value="">Select class section...</option>
                      {(workspace?.sections ?? []).map((sec) => {
                        const isFull = sec.current_count >= sec.capacity;
                        return (
                          <option key={sec.id} value={sec.id}>
                            {sec.class_name} — {sec.name} ({sec.current_count}/{sec.capacity}
                            {isFull ? ' FULL' : ''})
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {(workspace?.streams.length ?? 0) > 0 && (
                    <div className="min-w-0">
                      <label htmlFor="alloc-stream" className={LABEL_CLS}>
                        Curriculum Stream (optional)
                      </label>
                      <select
                        id="alloc-stream"
                        value={selectedStreamId}
                        onChange={(e) => setSelectedStreamId(e.target.value)}
                        className={INPUT_CLS}
                      >
                        <option value="">No stream assigned</option>
                        {workspace!.streams.map((strm) => (
                          <option key={strm.id} value={strm.id}>
                            {strm.name}
                            {strm.code ? ` (${strm.code})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="min-w-0">
                    <label htmlFor="alloc-house" className={LABEL_CLS}>
                      House Assignment (optional)
                    </label>
                    <select
                      id="alloc-house"
                      value={selectedHouseId}
                      onChange={(e) => setSelectedHouseId(e.target.value)}
                      className={INPUT_CLS}
                    >
                      <option value="">No house assigned</option>
                      {(workspace?.houses ?? [])
                        .filter((h) => h.is_active)
                        .map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name} ({h.current_count}
                            {h.capacity ? `/${h.capacity}` : ''})
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="min-w-0">
                    <label htmlFor="alloc-hostel" className={LABEL_CLS}>
                      Hostel Room Assignment (optional)
                    </label>
                    <select
                      id="alloc-hostel"
                      value={selectedHostelRoomId}
                      onChange={(e) => setSelectedHostelRoomId(e.target.value)}
                      className={INPUT_CLS}
                    >
                      <option value="">Day student / No hostel room</option>
                      {(workspace?.hostelRooms ?? [])
                        .filter((r) => r.is_active)
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.block_name} — Room {r.room_number} ({r.current_count}/{r.capacity} · {r.gender_policy})
                          </option>
                        ))}
                    </select>
                  </div>

                  {selectedHostelRoomId && (
                    <div className="min-w-0">
                      <label htmlFor="alloc-bed" className={LABEL_CLS}>
                        Bed / Locker Label (optional)
                      </label>
                      <input
                        id="alloc-bed"
                        type="text"
                        value={bedLabel}
                        onChange={(e) => setBedLabel(e.target.value)}
                        placeholder="e.g. Bunk B2"
                        className={INPUT_CLS}
                      />
                    </div>
                  )}

                  <div className="sm:col-span-2 min-w-0">
                    <label htmlFor="alloc-notes" className={LABEL_CLS}>
                      Allocation Notes (optional)
                    </label>
                    <input
                      id="alloc-notes"
                      type="text"
                      value={allocationNotes}
                      onChange={(e) => setAllocationNotes(e.target.value)}
                      placeholder="Optional note recorded in audit log..."
                      className={INPUT_CLS}
                    />
                  </div>
                </div>

                {/* Live Capacity & Gender Policy Feedback */}
                {singleConstraintCheck &&
                  (singleConstraintCheck.warnings.length > 0 || singleConstraintCheck.error) && (
                    <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs space-y-2">
                      <p className="flex items-center gap-1.5 font-semibold text-amber-300">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        Allocation Capacity / Policy Check
                      </p>
                      {singleConstraintCheck.warnings.map((w, i) => (
                        <p key={i} className="text-[hsl(var(--text-secondary))]">
                          {w}
                        </p>
                      ))}
                      {singleConstraintCheck.error && !singleConstraintCheck.requiresCapacityOverride && (
                        <p className="text-rose-400 font-medium">{singleConstraintCheck.error}</p>
                      )}
                      {singleConstraintCheck.requiresCapacityOverride && (
                        <label className="flex items-center gap-2.5 min-h-[36px] cursor-pointer font-semibold text-amber-200 pt-1">
                          <input
                            type="checkbox"
                            checked={capacityOverride}
                            onChange={(e) => setCapacityOverride(e.target.checked)}
                            className="w-4 h-4 shrink-0 accent-[hsl(var(--accent))]"
                          />
                          <span>Force override capacity lock</span>
                        </label>
                      )}
                    </div>
                  )}

                <button
                  type="submit"
                  disabled={
                    !canManage ||
                    submitting ||
                    !selectedStudentId ||
                    !selectedSectionId ||
                    Boolean(singleConstraintCheck && !singleConstraintCheck.ok)
                  }
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-[hsl(var(--accent))] text-white text-sm font-semibold hover:opacity-95 disabled:opacity-50 transition-opacity inline-flex items-center justify-center gap-2"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  {selectedStudent?.sectionId ? 'Update Student Allocation' : 'Allocate Resources'}
                </button>
              </form>
            )}

            {allocationMode === 'bulk' && (
              <div className="glass-card p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-[hsl(var(--border))]">
                  <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                    Bulk CSV Class Allocation
                  </h2>
                  <button
                    type="button"
                    onClick={handleDownloadCsvTemplate}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--border))] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" /> Download CSV Template
                  </button>
                </div>

                <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
                  Download the template pre-populated with unallocated students, enter valid{' '}
                  <span className="font-mono">class_name</span> and{' '}
                  <span className="font-mono">section_name</span> values (plus optional house/hostel columns), and upload to preview before committing.
                </p>

                <input
                  ref={csvInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleCsvFile(file);
                    e.target.value = '';
                  }}
                />

                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const file = e.dataTransfer.files?.[0];
                    if (file) handleCsvFile(file);
                  }}
                  className="border border-dashed border-[hsl(var(--border))] p-6 rounded-xl text-center space-y-3 bg-[hsl(var(--bg-tertiary)/0.25)]"
                >
                  <Upload className="w-8 h-8 text-[hsl(var(--text-tertiary))] mx-auto" />
                  <p className="text-xs text-[hsl(var(--text-secondary))] font-medium">
                    {csvFileName
                      ? `Loaded: ${csvFileName} (${parsedCsvRows.length} rows)`
                      : 'Drag & drop allocation CSV file here'}
                  </p>
                  <button
                    type="button"
                    onClick={() => csvInputRef.current?.click()}
                    className="min-h-[40px] px-4 py-2 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-lg text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--border))] transition-colors"
                  >
                    Choose CSV File
                  </button>
                </div>

                {parsedCsvRows.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs text-[hsl(var(--text-secondary))] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={bulkCapacityOverride}
                          onChange={(e) => setBulkCapacityOverride(e.target.checked)}
                          className="w-4 h-4 accent-[hsl(var(--accent))]"
                        />
                        <span>Allow rows exceeding section capacity</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setParsedCsvRows([]);
                          setCsvFileName(null);
                        }}
                        className="text-xs text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
                      >
                        Clear Preview
                      </button>
                    </div>

                    <div className="overflow-x-auto border border-[hsl(var(--border))] rounded-xl max-h-80">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.6)]">
                            <th className="text-left px-3 py-2">#</th>
                            <th className="text-left px-3 py-2">Student</th>
                            <th className="text-left px-3 py-2">Target Section</th>
                            <th className="text-left px-3 py-2">House / Hostel</th>
                            <th className="text-left px-3 py-2">Validation</th>
                          </tr>
                        </thead>
                        <tbody>
                          {parsedCsvRows.map((row) => (
                            <tr
                              key={row.rowIndex}
                              className="border-b border-[hsl(var(--border)/0.4)]"
                            >
                              <td className="px-3 py-2 tabular-nums text-[hsl(var(--text-tertiary))]">
                                {row.rowIndex}
                              </td>
                              <td className="px-3 py-2">
                                <p className="font-semibold text-[hsl(var(--text-primary))]">
                                  {row.studentName}
                                </p>
                                <p className="font-mono text-[hsl(var(--text-tertiary))]">
                                  {row.admissionNumber || '—'}
                                </p>
                              </td>
                              <td className="px-3 py-2">
                                {row.className} {row.sectionName}
                              </td>
                              <td className="px-3 py-2 text-[hsl(var(--text-secondary))]">
                                {[row.houseName, row.hostelBlock && row.hostelRoom ? `${row.hostelBlock} ${row.hostelRoom}` : '']
                                  .filter(Boolean)
                                  .join(' · ') || '—'}
                              </td>
                              <td className="px-3 py-2">
                                <span
                                  className={`font-semibold ${
                                    row.status === 'valid'
                                      ? 'text-emerald-400'
                                      : row.status === 'warning'
                                      ? 'text-amber-400'
                                      : 'text-rose-400'
                                  }`}
                                >
                                  {row.message}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <button
                      type="button"
                      disabled={!canManage || submitting}
                      onClick={handleBulkCommit}
                      className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-[hsl(var(--accent))] text-white text-sm font-semibold hover:opacity-95 disabled:opacity-50"
                    >
                      {submitting ? 'Committing Allocations...' : 'Commit Valid Allocations'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {allocationMode === 'auto' && (
              <div className="glass-card p-4 sm:p-5 space-y-4">
                <h2 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
                  Smart Auto-Allocation Engine
                </h2>
                <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
                  Preview and commit balanced classroom and house assignments across sections before writing to student enrollments.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="auto-class" className={LABEL_CLS}>
                      Target Class *
                    </label>
                    <select
                      id="auto-class"
                      value={autoTargetClassId}
                      onChange={(e) => handleAutoClassChange(e.target.value)}
                      className={INPUT_CLS}
                    >
                      {(workspace?.classes ?? []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="auto-scope" className={LABEL_CLS}>
                      Candidate Scope
                    </label>
                    <select
                      id="auto-scope"
                      value={autoCandidateScope}
                      onChange={(e) => {
                        setAutoCandidateScope(e.target.value as 'unallocated' | 'class_rebalance');
                        setAutoPlan(null);
                      }}
                      className={INPUT_CLS}
                    >
                      <option value="unallocated">
                        Unallocated active students ({summaryStats.unallocated})
                      </option>
                      <option value="class_rebalance">
                        Rebalance students already in this class
                      </option>
                    </select>
                  </div>
                </div>

                {/* Eligible sections */}
                <div className="space-y-1.5">
                  <span className={LABEL_CLS}>Target Sections</span>
                  {autoClassSections.length === 0 ? (
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">
                      No sections configured for this class yet.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {autoClassSections.map((sec) => {
                        const checked = autoSelectedSectionIds.includes(sec.id);
                        return (
                          <label
                            key={sec.id}
                            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.6)] text-xs cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                setAutoPlan(null);
                                setAutoSelectedSectionIds((prev) =>
                                  e.target.checked
                                    ? [...prev, sec.id]
                                    : prev.filter((id) => id !== sec.id),
                                );
                              }}
                              className="w-4 h-4 accent-[hsl(var(--accent))]"
                            />
                            <span className="font-semibold text-[hsl(var(--text-primary))]">
                              Section {sec.name}
                            </span>
                            <span className="tabular-nums text-[hsl(var(--text-tertiary))]">
                              ({sec.current_count}/{sec.capacity})
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[hsl(var(--text-secondary))]">
                  <label className="flex items-center gap-2.5 min-h-[42px] p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border)/0.6)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoBalanceGender}
                      onChange={(e) => {
                        setAutoBalanceGender(e.target.checked);
                        setAutoPlan(null);
                      }}
                      className="w-4 h-4 shrink-0 accent-[hsl(var(--accent))]"
                    />
                    <span>Balance male/female ratios across sections</span>
                  </label>
                  <label className="flex items-center gap-2.5 min-h-[42px] p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border)/0.6)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoRespectCapacity}
                      onChange={(e) => {
                        setAutoRespectCapacity(e.target.checked);
                        setAutoPlan(null);
                      }}
                      className="w-4 h-4 shrink-0 accent-[hsl(var(--accent))]"
                    />
                    <span>Enforce strict section capacity limits</span>
                  </label>
                  <label className="flex items-center gap-2.5 min-h-[42px] p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border)/0.6)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoAlignSiblings}
                      onChange={(e) => {
                        setAutoAlignSiblings(e.target.checked);
                        setAutoPlan(null);
                      }}
                      className="w-4 h-4 shrink-0 accent-[hsl(var(--accent))]"
                    />
                    <span>Keep sibling house alignment locks</span>
                  </label>
                  <label className="flex items-center gap-2.5 min-h-[42px] p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border)/0.6)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoAssignHouses}
                      onChange={(e) => {
                        setAutoAssignHouses(e.target.checked);
                        setAutoPlan(null);
                      }}
                      className="w-4 h-4 shrink-0 accent-[hsl(var(--accent))]"
                    />
                    <span>Distribute unassigned students to houses</span>
                  </label>
                </div>

                <button
                  type="button"
                  disabled={autoSelectedSectionIds.length === 0}
                  onClick={handlePreviewAutoPlan}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-lg border border-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))] text-sm font-semibold hover:bg-[hsl(var(--accent)/0.2)] disabled:opacity-50 inline-flex items-center justify-center gap-2"
                >
                  <Sparkles className="w-4 h-4" /> Preview Allocation Plan
                </button>

                {autoPlan && (
                  <div className="space-y-3 pt-2 border-t border-[hsl(var(--border))]">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[hsl(var(--text-primary))] tabular-nums">
                        Proposed assignments: {autoPlan.assignments.length}
                      </span>
                      {autoPlan.unassignedDueToCapacity.length > 0 && (
                        <span className="text-amber-400 font-semibold tabular-nums">
                          Held due to full capacity: {autoPlan.unassignedDueToCapacity.length}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {autoPlan.projectedSections.map((ps) => (
                        <div
                          key={ps.sectionId}
                          className="p-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.4)] text-xs"
                        >
                          <p className="font-semibold text-[hsl(var(--text-primary))] truncate">
                            {ps.label}
                          </p>
                          <p className="tabular-nums text-[hsl(var(--text-secondary))] mt-0.5">
                            {ps.beforeCount} → {ps.afterCount}/{ps.capacity} · {ps.maleAfter} M / {ps.femaleAfter} F
                          </p>
                        </div>
                      ))}
                    </div>

                    {autoPlan.assignments.length > 0 && (
                      <div className="overflow-x-auto border border-[hsl(var(--border))] rounded-xl max-h-64">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.6)]">
                              <th className="text-left px-3 py-2">Student</th>
                              <th className="text-left px-3 py-2">Gender</th>
                              <th className="text-left px-3 py-2">Assigned Section</th>
                              <th className="text-left px-3 py-2">House</th>
                            </tr>
                          </thead>
                          <tbody>
                            {autoPlan.assignments.map((a) => (
                              <tr key={a.studentId} className="border-b border-[hsl(var(--border)/0.4)]">
                                <td className="px-3 py-2 font-medium text-[hsl(var(--text-primary))]">
                                  {a.fullName}
                                </td>
                                <td className="px-3 py-2 text-[hsl(var(--text-secondary))]">{a.gender}</td>
                                <td className="px-3 py-2 font-semibold text-emerald-400">
                                  {a.targetSectionLabel}
                                </td>
                                <td className="px-3 py-2 text-[hsl(var(--text-secondary))]">
                                  {a.targetHouseName || '—'}
                                  {a.siblingAligned ? ' (Sibling lock)' : ''}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={!canManage || submitting || autoPlan.assignments.length === 0}
                      onClick={handleCommitAutoPlan}
                      className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-[hsl(var(--accent))] text-white text-sm font-semibold hover:opacity-95 disabled:opacity-50"
                    >
                      {submitting ? 'Applying Plan...' : `Commit ${autoPlan.assignments.length} Allocations`}
                    </button>
                  </div>
                )}
              </div>
            )}

            {allocationMode === 'roster' && (
              <div className="glass-card overflow-hidden">
                <div className="px-4 sm:px-5 py-3.5 border-b border-[hsl(var(--border))] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-[hsl(var(--accent))]" />
                    <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                      Student Allocation Roster ({rosterRows.length})
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Filter roster by class"
                      value={rosterClassFilter}
                      onChange={(e) => setRosterClassFilter(e.target.value)}
                      className="h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))]"
                    >
                      <option value="">All Students</option>
                      <option value="__unassigned__">Unallocated Only</option>
                      {(workspace?.classes ?? []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="search"
                      value={rosterSearch}
                      onChange={(e) => setRosterSearch(e.target.value)}
                      placeholder="Search roster..."
                      className="h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))]"
                    />
                    <button
                      type="button"
                      onClick={handleExportRosterCsv}
                      className="h-9 px-3 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" /> Export CSV
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[hsl(var(--border))] text-[hsl(var(--text-tertiary))]">
                        <th className="text-left px-4 py-3">Student</th>
                        <th className="text-left px-4 py-3">Class &amp; Section</th>
                        <th className="text-left px-4 py-3">House</th>
                        <th className="text-left px-4 py-3">Hostel</th>
                        <th className="text-right px-4 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rosterRows.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-10 text-center text-[hsl(var(--text-tertiary))]">
                            No students match the selected filter.
                          </td>
                        </tr>
                      ) : (
                        rosterRows.map((row) => (
                          <tr
                            key={row.studentId}
                            className="border-b border-[hsl(var(--border)/0.45)] table-row-hover"
                          >
                            <td className="px-4 py-3">
                              <p className="font-semibold text-[hsl(var(--text-primary))]">{row.fullName}</p>
                              <p className="font-mono text-[hsl(var(--text-tertiary))] tabular-nums">
                                {row.admissionNumber || 'No ID'} · {normalizeStudentGender(row.gender)}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              {row.sectionId ? (
                                <span className="font-semibold text-emerald-400">
                                  {row.className} — {row.sectionName}
                                </span>
                              ) : (
                                <span className="text-amber-400 font-medium">Unallocated</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-[hsl(var(--text-secondary))]">
                              {row.houseName || '—'}
                            </td>
                            <td className="px-4 py-3 text-[hsl(var(--text-secondary))]">
                              {row.hostelLabel ? `${row.hostelLabel}${row.bedLabel ? ` (${row.bedLabel})` : ''}` : '—'}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAllocationMode('single');
                                    setStudentFilterScope('all');
                                    handleSelectStudent(row.studentId);
                                  }}
                                  className="px-2.5 py-1.5 rounded-md border border-[hsl(var(--border))] text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] font-semibold"
                                >
                                  {row.sectionId ? 'Reassign' : 'Assign'}
                                </button>
                                {canManage && (row.sectionId || row.houseId || row.hostelRoomId) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmUnassignStudent({
                                        studentId: row.studentId,
                                        fullName: row.fullName,
                                      })
                                    }
                                    className="px-2.5 py-1.5 rounded-md border border-rose-500/30 text-rose-400 hover:bg-rose-500/10 font-semibold"
                                  >
                                    Clear
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Right Panel: Live Section Load Limits & Resource Occupancy */}
          <div className="space-y-4 min-w-0">
            <div className="glass-card p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[hsl(var(--border))]">
                <h2 className="text-base font-semibold text-[hsl(var(--text-primary))] flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[hsl(var(--accent))]" />
                  Section Load Limits
                </h2>
                <select
                  aria-label="Filter section limits by class"
                  value={limitsClassFilter}
                  onChange={(e) => setLimitsClassFilter(e.target.value)}
                  className="h-8 px-2 rounded-md bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))]"
                >
                  <option value="">All Classes</option>
                  {(workspace?.classes ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {visibleSections.length === 0 ? (
                <p className="text-xs text-[hsl(var(--text-tertiary))] py-4 text-center">
                  No class sections configured yet. Create classes and sections under Academics → Classes.
                </p>
              ) : (
                <div className="space-y-3.5 max-h-[420px] overflow-y-auto pr-1">
                  {visibleSections.map((sec) => {
                    const isFull = sec.current_count >= sec.capacity;
                    const pct = sec.capacity > 0 ? Math.min(100, Math.round((sec.current_count / sec.capacity) * 100)) : 0;
                    return (
                      <div key={sec.id} className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2 text-xs font-semibold">
                          <span className="text-[hsl(var(--text-primary))] truncate">
                            {sec.class_name} — {sec.name}
                          </span>
                          <span
                            className={`tabular-nums shrink-0 ${
                              isFull ? 'text-rose-400' : 'text-emerald-400'
                            }`}
                          >
                            {sec.current_count}/{sec.capacity}
                          </span>
                        </div>
                        <div
                          role="progressbar"
                          aria-valuenow={sec.current_count}
                          aria-valuemin={0}
                          aria-valuemax={sec.capacity}
                          className="h-2 rounded-full bg-[hsl(var(--bg-tertiary))] overflow-hidden"
                        >
                          <div
                            className={`h-full rounded-full transition-all ${
                              isFull ? 'bg-rose-500' : 'bg-emerald-500'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2 text-xs text-[hsl(var(--text-tertiary))]">
                          <span className="tabular-nums">
                            Balance: {sec.male_count} M / {sec.female_count} F
                            {sec.other_count > 0 ? ` / ${sec.other_count} O` : ''}
                          </span>
                          {isFull && (
                            <span className="font-semibold text-rose-400 flex items-center gap-1 whitespace-nowrap shrink-0">
                              <AlertTriangle className="w-3.5 h-3.5" /> FULL
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Houses & Hostel Summary */}
            <div className="glass-card p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-[hsl(var(--border))]">
                <h2 className="text-sm font-semibold text-[hsl(var(--text-primary))] flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-[hsl(var(--accent))]" />
                  Houses &amp; Hostels
                </h2>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => setShowResourcesModal(true)}
                    className="text-xs font-semibold text-[hsl(var(--accent))] hover:underline"
                  >
                    Manage
                  </button>
                )}
              </div>

              <div className="space-y-2 text-xs">
                <p className="text-[hsl(var(--text-tertiary))] font-medium">
                  Houses ({workspace?.houses.length ?? 0})
                </p>
                {(workspace?.houses ?? []).length === 0 ? (
                  <p className="text-[hsl(var(--text-tertiary))]">No houses configured yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {workspace!.houses.map((h) => (
                      <div key={h.id} className="flex items-center justify-between">
                        <span className="text-[hsl(var(--text-primary))] font-medium">{h.name}</span>
                        <span className="tabular-nums text-[hsl(var(--text-secondary))]">
                          {h.current_count}
                          {h.capacity ? `/${h.capacity}` : ' assigned'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <p className="text-[hsl(var(--text-tertiary))] font-medium pt-2">
                  Hostel Rooms ({workspace?.hostelRooms.length ?? 0})
                </p>
                {(workspace?.hostelRooms ?? []).length === 0 ? (
                  <p className="text-[hsl(var(--text-tertiary))]">No hostel rooms configured yet.</p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {workspace!.hostelRooms.map((r) => (
                      <div key={r.id} className="flex items-center justify-between">
                        <span className="text-[hsl(var(--text-primary))] truncate">
                          {r.block_name} · Rm {r.room_number}
                        </span>
                        <span className="tabular-nums text-[hsl(var(--text-secondary))] shrink-0">
                          {r.current_count}/{r.capacity} ({r.gender_policy})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Unassign Confirmation Modal */}
      {confirmUnassignStudent && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmUnassignStudent(null);
          }}
        >
          <div className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl max-w-md w-full p-5 space-y-4">
            <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
              Clear Student Allocation
            </h3>
            <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
              Remove current section, house, and hostel assignments for{' '}
              <strong className="text-[hsl(var(--text-primary))]">{confirmUnassignStudent.fullName}</strong>{' '}
              in this academic year? Academic records and grades will remain untouched.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmUnassignStudent(null)}
                className="min-h-[38px] px-4 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleUnassignConfirm}
                className="min-h-[38px] px-4 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-500 disabled:opacity-50"
              >
                {submitting ? 'Clearing...' : 'Confirm Clear'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Houses & Hostels Management Modal */}
      {showResourcesModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="manage-resources-title"
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowResourcesModal(false);
          }}
        >
          <div className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[hsl(var(--border))] flex items-center justify-between">
              <h2 id="manage-resources-title" className="text-base font-semibold text-[hsl(var(--text-primary))]">
                Configure Houses &amp; Hostel Rooms
              </h2>
              <button
                type="button"
                onClick={() => setShowResourcesModal(false)}
                aria-label="Close modal"
                className="p-2 rounded-lg text-[hsl(var(--text-tertiary))] hover:bg-[hsl(var(--bg-tertiary))]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 pt-3 flex gap-2 border-b border-[hsl(var(--border))]">
              {(['houses', 'hostels'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setResourceTab(t)}
                  className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
                    resourceTab === t
                      ? 'border-[hsl(var(--accent))] text-[hsl(var(--accent))]'
                      : 'border-transparent text-[hsl(var(--text-tertiary))]'
                  }`}
                >
                  {t === 'houses' ? 'School Houses' : 'Hostel Rooms'}
                </button>
              ))}
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {resourceTab === 'houses' ? (
                <>
                  <form onSubmit={handleAddHouse} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={LABEL_CLS}>House Name *</label>
                      <input
                        type="text"
                        required
                        value={newHouseName}
                        onChange={(e) => setNewHouseName(e.target.value)}
                        placeholder="e.g. Blue House"
                        className={INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Capacity (optional)</label>
                      <input
                        type="number"
                        min={1}
                        value={newHouseCapacity}
                        onChange={(e) => setNewHouseCapacity(e.target.value)}
                        placeholder="Unlimited"
                        className={INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Motto (optional)</label>
                      <input
                        type="text"
                        value={newHouseMotto}
                        onChange={(e) => setNewHouseMotto(e.target.value)}
                        placeholder="e.g. Integrity & Grit"
                        className={INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Accent Color</label>
                      <input
                        type="color"
                        value={newHouseColor}
                        onChange={(e) => setNewHouseColor(e.target.value)}
                        className="w-full h-10 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] p-1"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="sm:col-span-2 min-h-[40px] rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add House
                    </button>
                  </form>

                  <div className="divide-y divide-[hsl(var(--border)/0.6)] border border-[hsl(var(--border))] rounded-xl">
                    {(workspace?.houses ?? []).length === 0 ? (
                      <p className="p-4 text-xs text-[hsl(var(--text-tertiary))] text-center">
                        No houses added yet.
                      </p>
                    ) : (
                      workspace!.houses.map((h) => (
                        <div key={h.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                          <div>
                            <p className="font-semibold text-[hsl(var(--text-primary))]">{h.name}</p>
                            <p className="text-[hsl(var(--text-tertiary))]">
                              {h.current_count}
                              {h.capacity ? `/${h.capacity}` : ''} students
                              {h.motto ? ` · ${h.motto}` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              const r = await deleteSchoolHouse(tenantSlug, h.id);
                              if (!r.success) showToast('error', r.error || 'Failed to delete house.');
                              else await loadData(selectedYearId);
                            }}
                            aria-label={`Delete ${h.name}`}
                            className="p-1.5 rounded hover:bg-rose-500/10 text-rose-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </>
              ) : (
                <>
                  <form onSubmit={handleAddHostelRoom} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={LABEL_CLS}>Block / Hall Name *</label>
                      <input
                        type="text"
                        required
                        value={newRoomBlock}
                        onChange={(e) => setNewRoomBlock(e.target.value)}
                        placeholder="e.g. Mandela Hall"
                        className={INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Room Number *</label>
                      <input
                        type="text"
                        required
                        value={newRoomNumber}
                        onChange={(e) => setNewRoomNumber(e.target.value)}
                        placeholder="e.g. 102"
                        className={INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Gender Policy</label>
                      <select
                        value={newRoomGender}
                        onChange={(e) => setNewRoomGender(e.target.value as 'mixed' | 'male' | 'female')}
                        className={INPUT_CLS}
                      >
                        <option value="mixed">Mixed</option>
                        <option value="male">Boys / Male</option>
                        <option value="female">Girls / Female</option>
                      </select>
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Bed Capacity *</label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={newRoomCapacity}
                        onChange={(e) => setNewRoomCapacity(e.target.value)}
                        className={INPUT_CLS}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="sm:col-span-2 min-h-[40px] rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Hostel Room
                    </button>
                  </form>

                  <div className="divide-y divide-[hsl(var(--border)/0.6)] border border-[hsl(var(--border))] rounded-xl max-h-60 overflow-y-auto">
                    {(workspace?.hostelRooms ?? []).length === 0 ? (
                      <p className="p-4 text-xs text-[hsl(var(--text-tertiary))] text-center">
                        No hostel rooms added yet.
                      </p>
                    ) : (
                      workspace!.hostelRooms.map((r) => (
                        <div key={r.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                          <div>
                            <p className="font-semibold text-[hsl(var(--text-primary))]">
                              {r.block_name} — Room {r.room_number}
                            </p>
                            <p className="text-[hsl(var(--text-tertiary))] tabular-nums">
                              {r.current_count}/{r.capacity} beds · Policy: {r.gender_policy}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await deleteHostelRoom(tenantSlug, r.id);
                              if (!res.success) showToast('error', res.error || 'Failed to delete room.');
                              else await loadData(selectedYearId);
                            }}
                            aria-label={`Delete ${r.block_name} Room ${r.room_number}`}
                            className="p-1.5 rounded hover:bg-rose-500/10 text-rose-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:bottom-5 z-[70] sm:max-w-sm px-4 py-3 rounded-xl border shadow-xl text-xs font-medium flex items-center gap-3 ${
            toast.type === 'success'
              ? 'bg-[hsl(var(--bg-secondary))] border-emerald-500/40 text-emerald-400'
              : 'bg-[hsl(var(--bg-secondary))] border-rose-500/40 text-rose-400'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span className="flex-1 text-[hsl(var(--text-primary))]">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
