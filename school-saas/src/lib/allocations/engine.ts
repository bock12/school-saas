/**
 * Pure Class & Resource Allocation + Student Transfer Validation Engine
 */

export type NormalizedGender = 'Male' | 'Female' | 'Other';
export type ClearanceState = 'pending' | 'cleared' | 'hold' | 'waived';
export type TransferDirection = 'incoming' | 'outgoing';
export type TransferStatus = 'verification' | 'approved' | 'completed' | 'cancelled';

export interface AllocationSectionInput {
  id: string;
  classId: string;
  className: string;
  sectionName: string;
  capacity: number;
  currentCount: number;
  maleCount: number;
  femaleCount: number;
  otherCount: number;
}

export interface AllocationHouseInput {
  id: string;
  name: string;
  capacity: number | null;
  currentCount: number;
}

export interface AllocationCandidateInput {
  studentId: string;
  fullName: string;
  admissionNumber: string | null;
  gender: string | null;
  currentSectionId: string | null;
  currentHouseId: string | null;
  siblingKey: string | null;
}

export interface AutoAllocationOptions {
  balanceGender: boolean;
  respectCapacity: boolean;
  alignSiblingHouses: boolean;
  assignHouses: boolean;
}

export interface AutoAllocationAssignment {
  studentId: string;
  fullName: string;
  admissionNumber: string | null;
  gender: NormalizedGender;
  targetSectionId: string;
  targetSectionLabel: string;
  targetHouseId: string | null;
  targetHouseName: string | null;
  siblingAligned: boolean;
}

export interface AutoAllocationPlanResult {
  assignments: AutoAllocationAssignment[];
  unassignedDueToCapacity: Array<{
    studentId: string;
    fullName: string;
    reason: string;
  }>;
  projectedSections: Array<{
    sectionId: string;
    label: string;
    beforeCount: number;
    afterCount: number;
    capacity: number;
    maleAfter: number;
    femaleAfter: number;
  }>;
}

export function normalizeStudentGender(gender: string | null | undefined): NormalizedGender {
  const g = typeof gender === 'string' ? gender.trim().toLowerCase() : '';
  if (g === 'male' || g === 'm') return 'Male';
  if (g === 'female' || g === 'f') return 'Female';
  return 'Other';
}

export function buildSiblingKey(
  guardianPhone: string | null | undefined,
  guardianEmail: string | null | undefined,
): string | null {
  const email = typeof guardianEmail === 'string' ? guardianEmail.trim().toLowerCase() : '';
  if (email && email.includes('@')) return `email:${email}`;
  const digits = typeof guardianPhone === 'string' ? guardianPhone.replace(/\D+/g, '') : '';
  if (digits.length >= 7) return `phone:${digits.slice(-9)}`;
  return null;
}

export function validateSingleAllocationConstraints(input: {
  sectionCapacity: number;
  sectionCurrentCount: number;
  studentAlreadyInTargetSection: boolean;
  capacityOverride: boolean;
  hostelRoomCapacity?: number | null;
  hostelRoomCurrentCount?: number | null;
  studentAlreadyInTargetHostel?: boolean;
  hostelGenderPolicy?: 'mixed' | 'male' | 'female' | null;
  studentGender?: string | null;
}): {
  ok: boolean;
  requiresCapacityOverride: boolean;
  warnings: string[];
  error?: string;
} {
  const warnings: string[] = [];
  let requiresCapacityOverride = false;

  if (!input.studentAlreadyInTargetSection && input.sectionCurrentCount >= input.sectionCapacity) {
    requiresCapacityOverride = true;
    warnings.push(
      `Target section is at capacity (${input.sectionCurrentCount}/${input.sectionCapacity}).`,
    );
    if (!input.capacityOverride) {
      return {
        ok: false,
        requiresCapacityOverride: true,
        warnings,
        error: `Target section is full (${input.sectionCurrentCount}/${input.sectionCapacity}). Enable capacity override to proceed.`,
      };
    }
  }

  if (
    input.hostelRoomCapacity != null &&
    input.hostelRoomCurrentCount != null &&
    !input.studentAlreadyInTargetHostel &&
    input.hostelRoomCurrentCount >= input.hostelRoomCapacity
  ) {
    requiresCapacityOverride = true;
    warnings.push(
      `Target hostel room is full (${input.hostelRoomCurrentCount}/${input.hostelRoomCapacity}).`,
    );
    if (!input.capacityOverride) {
      return {
        ok: false,
        requiresCapacityOverride: true,
        warnings,
        error: `Target hostel room is full (${input.hostelRoomCurrentCount}/${input.hostelRoomCapacity}). Enable capacity override to proceed.`,
      };
    }
  }

  const normalizedGender = normalizeStudentGender(input.studentGender);
  if (
    input.hostelGenderPolicy &&
    input.hostelGenderPolicy !== 'mixed' &&
    normalizedGender !== 'Other'
  ) {
    const expected = input.hostelGenderPolicy === 'male' ? 'Male' : 'Female';
    if (normalizedGender !== expected) {
      return {
        ok: false,
        requiresCapacityOverride,
        warnings,
        error: `Student gender (${normalizedGender}) conflicts with hostel room policy (${input.hostelGenderPolicy}).`,
      };
    }
  }

  return { ok: true, requiresCapacityOverride, warnings };
}

export function planAutoAllocations(
  candidates: AllocationCandidateInput[],
  sections: AllocationSectionInput[],
  houses: AllocationHouseInput[],
  options: AutoAllocationOptions,
  existingSiblingHouseMap: Record<string, string> = {},
): AutoAllocationPlanResult {
  const mutableSections = sections.map((sec) => ({
    ...sec,
    beforeCount: sec.currentCount,
    afterCount: sec.currentCount,
    maleAfter: sec.maleCount,
    femaleAfter: sec.femaleCount,
    otherAfter: sec.otherCount,
  }));

  const mutableHouses = houses.map((h) => ({ ...h }));
  const siblingHouseCache = { ...existingSiblingHouseMap };

  const assignments: AutoAllocationAssignment[] = [];
  const unassignedDueToCapacity: Array<{
    studentId: string;
    fullName: string;
    reason: string;
  }> = [];

  if (mutableSections.length === 0) {
    return {
      assignments: [],
      unassignedDueToCapacity: candidates.map((c) => ({
        studentId: c.studentId,
        fullName: c.fullName,
        reason: 'No target sections selected.',
      })),
      projectedSections: [],
    };
  }

  // Sort deterministically: sibling clusters first so families are placed together, then solo students by name
  const ordered = [...candidates].sort((a, b) => {
    const ka = a.siblingKey || '';
    const kb = b.siblingKey || '';
    if (Boolean(ka) !== Boolean(kb)) return ka ? -1 : 1;
    if (ka !== kb) return ka.localeCompare(kb);
    return a.fullName.localeCompare(b.fullName);
  });

  for (const candidate of ordered) {
    const gender = normalizeStudentGender(candidate.gender);

    const eligible = options.respectCapacity
      ? mutableSections.filter((s) => s.afterCount < s.capacity)
      : mutableSections;

    if (eligible.length === 0) {
      unassignedDueToCapacity.push({
        studentId: candidate.studentId,
        fullName: candidate.fullName,
        reason: 'All selected sections have reached capacity.',
      });
      continue;
    }

    // Pick section
    const ranked = [...eligible].sort((a, b) => {
      if (options.balanceGender && gender !== 'Other') {
        const aGenderCount = gender === 'Male' ? a.maleAfter : a.femaleAfter;
        const bGenderCount = gender === 'Male' ? b.maleAfter : b.femaleAfter;
        if (aGenderCount !== bGenderCount) return aGenderCount - bGenderCount;
      }
      const aRatio = a.capacity > 0 ? a.afterCount / a.capacity : a.afterCount;
      const bRatio = b.capacity > 0 ? b.afterCount / b.capacity : b.afterCount;
      if (aRatio !== bRatio) return aRatio - bRatio;
      if (a.afterCount !== b.afterCount) return a.afterCount - b.afterCount;
      return a.sectionName.localeCompare(b.sectionName);
    });

    const chosenSection = ranked[0];
    chosenSection.afterCount += 1;
    if (gender === 'Male') chosenSection.maleAfter += 1;
    else if (gender === 'Female') chosenSection.femaleAfter += 1;
    else chosenSection.otherAfter += 1;

    // Pick house (sibling lock or balanced fill)
    let chosenHouseId: string | null = candidate.currentHouseId;
    let chosenHouseName: string | null =
      mutableHouses.find((h) => h.id === candidate.currentHouseId)?.name ?? null;
    let siblingAligned = false;

    const siblingKey = candidate.siblingKey;
    if (options.alignSiblingHouses && siblingKey && siblingHouseCache[siblingKey]) {
      const targetSiblingHouseId = siblingHouseCache[siblingKey];
      const siblingHouse = mutableHouses.find(
        (h) => h.id === targetSiblingHouseId,
      );
      if (siblingHouse) {
        if (chosenHouseId !== siblingHouse.id) {
          if (chosenHouseId) {
            const oldHouse = mutableHouses.find((h) => h.id === chosenHouseId);
            if (oldHouse && oldHouse.currentCount > 0) oldHouse.currentCount -= 1;
          }
          siblingHouse.currentCount += 1;
        }
        chosenHouseId = siblingHouse.id;
        chosenHouseName = siblingHouse.name;
        siblingAligned = true;
      }
    } else if (options.assignHouses && !chosenHouseId && mutableHouses.length > 0) {
      const availableHouses = mutableHouses.filter(
        (h) => h.capacity === null || h.currentCount < h.capacity,
      );
      const poolHouses = availableHouses.length > 0 ? availableHouses : mutableHouses;
      const sortedHouses = [...poolHouses].sort((a, b) => {
        if (a.currentCount !== b.currentCount) return a.currentCount - b.currentCount;
        return a.name.localeCompare(b.name);
      });
      const pickedHouse = sortedHouses[0];
      pickedHouse.currentCount += 1;
      chosenHouseId = pickedHouse.id;
      chosenHouseName = pickedHouse.name;
    }

    if (options.alignSiblingHouses && candidate.siblingKey && chosenHouseId) {
      siblingHouseCache[candidate.siblingKey] = chosenHouseId;
    }

    assignments.push({
      studentId: candidate.studentId,
      fullName: candidate.fullName,
      admissionNumber: candidate.admissionNumber,
      gender,
      targetSectionId: chosenSection.id,
      targetSectionLabel: `${chosenSection.className} — ${chosenSection.sectionName}`,
      targetHouseId: chosenHouseId,
      targetHouseName: chosenHouseName,
      siblingAligned,
    });
  }

  return {
    assignments,
    unassignedDueToCapacity,
    projectedSections: mutableSections.map((s) => ({
      sectionId: s.id,
      label: `${s.className} — ${s.sectionName}`,
      beforeCount: s.beforeCount,
      afterCount: s.afterCount,
      capacity: s.capacity,
      maleAfter: s.maleAfter,
      femaleAfter: s.femaleAfter,
    })),
  };
}

export function validateTransferCompletion(input: {
  direction: TransferDirection;
  nextStatus: TransferStatus;
  clearanceFees: ClearanceState;
  clearanceLibrary: ClearanceState;
  clearanceDocuments: ClearanceState;
  previousRecordsVerified: boolean;
}): { ok: boolean; error?: string } {
  if (input.nextStatus !== 'completed') {
    return { ok: true };
  }

  if (input.direction === 'outgoing') {
    const unresolved: string[] = [];
    if (input.clearanceFees !== 'cleared' && input.clearanceFees !== 'waived') {
      unresolved.push('Fees');
    }
    if (input.clearanceLibrary !== 'cleared' && input.clearanceLibrary !== 'waived') {
      unresolved.push('Library');
    }
    if (input.clearanceDocuments !== 'cleared' && input.clearanceDocuments !== 'waived') {
      unresolved.push('Documents');
    }
    if (unresolved.length > 0) {
      return {
        ok: false,
        error: `Outgoing transfer cannot be marked Completed until ${unresolved.join(', ')} clearance is Cleared or Waived.`,
      };
    }
  } else {
    if (!input.previousRecordsVerified) {
      return {
        ok: false,
        error: 'Incoming transfer cannot be marked Completed until previous school records are verified.',
      };
    }
  }

  return { ok: true };
}

export function csvEscapeCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmed = str.trimStart();
  const safe = /^[=+\-@\t\r]/.test(trimmed) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
