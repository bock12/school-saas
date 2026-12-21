'use server';

import { evaluateAuthorization } from '@/lib/auth/authorization-engine';
import {
  authorizeServerAction,
  requireServerActionAuthorization,
} from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  canTransitionVisitStatus,
  isSevereAllergy,
  isValidBloodGroup,
  isValidBloodPressure,
  isValidPulseBpm,
  isValidRespiratoryRate,
  isValidSpo2,
  isValidTemperatureC,
  isValidWeightKg,
  normalizeBloodGroup,
  parseConditionsList,
  sanitizeSafeHttpUrl,
  type HealthAllergyCategory,
  type HealthAllergySeverity,
  type HealthImmunizationStatus,
  type HealthMedicationRoute,
  type HealthNotificationChannel,
  type HealthTriageLevel,
  type HealthVisitStatus,
} from '@/lib/health/validation';
import { revalidatePath } from 'next/cache';
import crypto from 'node:crypto';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const VALID_ALLERGY_CATEGORIES = new Set<HealthAllergyCategory>([
  'food',
  'medication',
  'environmental',
  'insect',
  'other',
]);
const VALID_ALLERGY_SEVERITIES = new Set<HealthAllergySeverity>([
  'mild',
  'moderate',
  'severe',
  'anaphylactic',
]);
const VALID_VISIT_STATUSES = new Set<HealthVisitStatus>([
  'observation',
  'treated',
  'sent_home',
  'referred',
  'closed',
]);
const VALID_TRIAGE_LEVELS = new Set<HealthTriageLevel>([
  'routine',
  'urgent',
  'emergency',
]);
const VALID_MED_ROUTES = new Set<HealthMedicationRoute>([
  'oral',
  'inhaled',
  'injection',
  'topical',
  'eye_ear_drop',
  'other',
]);
const VALID_IMMUNIZATION_STATUSES = new Set<HealthImmunizationStatus>([
  'completed',
  'due',
  'overdue',
  'exempt',
  'declined',
]);
const VALID_NOTIFICATION_CHANNELS = new Set<HealthNotificationChannel>([
  'phone',
  'sms',
  'email',
  'in_person',
]);

// ─────────────────────────────────────────────────────────────
// PUBLIC TYPES
// ─────────────────────────────────────────────────────────────

export interface HealthStudentOption {
  id: string;
  full_name: string;
  admission_number: string | null;
  blood_group: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  guardian_relationship: string | null;
  has_profile: boolean;
}

export interface StudentHealthProfileRecord {
  id: string;
  tenant_id: string;
  student_id: string;
  student_name: string;
  admission_number: string | null;
  blood_group: string | null;
  genotype: string | null;
  chronic_conditions: string[];
  allergies_summary: string | null;
  dietary_restrictions: string | null;
  activity_restrictions: string | null;
  emergency_action_plan: string | null;
  physician_name: string | null;
  physician_phone: string | null;
  insurance_provider: string | null;
  insurance_policy_number: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  emergency_contact_relationship: string | null;
  emergency_consent_given: boolean;
  emergency_consent_date: string | null;
  has_medical_alert: boolean;
  medical_alert_summary: string | null;
  clinical_notes: string | null;
  active_allergy_count: number;
  severe_allergy_count: number;
  last_visit_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudentAllergyRecord {
  id: string;
  tenant_id: string;
  student_id: string;
  student_name?: string;
  allergen: string;
  category: HealthAllergyCategory;
  severity: HealthAllergySeverity;
  reaction: string | null;
  treatment_protocol: string | null;
  is_active: boolean;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClinicVisitRecord {
  id: string;
  tenant_id: string;
  student_id: string;
  student_name: string;
  admission_number: string | null;
  visit_number: string;
  visit_at: string;
  triage_level: HealthTriageLevel;
  chief_complaint: string;
  symptoms: string | null;
  temperature_c: number | null;
  pulse_bpm: number | null;
  blood_pressure: string | null;
  respiratory_rate: number | null;
  spo2_percent: number | null;
  weight_kg: number | null;
  assessment: string | null;
  treatment_given: string | null;
  disposition: HealthVisitStatus;
  parent_notified: boolean;
  parent_notified_at: string | null;
  parent_notified_channel: HealthNotificationChannel | null;
  referral_facility: string | null;
  referral_notes: string | null;
  follow_up_date: string | null;
  discharged_at: string | null;
  attending_staff_id: string | null;
  attending_staff_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudentMedicationRecord {
  id: string;
  tenant_id: string;
  student_id: string;
  student_name: string;
  admission_number: string | null;
  medication_name: string;
  dosage: string;
  route: HealthMedicationRoute;
  frequency: string | null;
  schedule_notes: string | null;
  prescriber_name: string | null;
  storage_location: string | null;
  expires_on: string | null;
  quantity_on_hand: number | null;
  guardian_authorized: boolean;
  guardian_authorized_at: string | null;
  is_prn: boolean;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface MedicationAdminLogRecord {
  id: string;
  tenant_id: string;
  medication_id: string;
  medication_name?: string;
  student_id: string;
  student_name?: string;
  visit_id: string | null;
  dose_given: string;
  administered_at: string;
  administered_by: string | null;
  administered_by_name: string | null;
  witness_name: string | null;
  outcome_notes: string | null;
  created_at: string;
}

export interface StudentImmunizationRecord {
  id: string;
  tenant_id: string;
  student_id: string;
  student_name: string;
  admission_number: string | null;
  vaccine_name: string;
  dose_label: string | null;
  administered_on: string | null;
  next_due_on: string | null;
  lot_number: string | null;
  provider_name: string | null;
  status: HealthImmunizationStatus;
  certificate_url: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface HealthPermissionsSummary {
  canManageRecords: boolean;
  canManageVisits: boolean;
  canManageMedications: boolean;
}

export interface HealthOverviewData {
  students: HealthStudentOption[];
  profiles: StudentHealthProfileRecord[];
  allergies: StudentAllergyRecord[];
  visits: ClinicVisitRecord[];
  medications: StudentMedicationRecord[];
  administrationLogs: MedicationAdminLogRecord[];
  immunizations: StudentImmunizationRecord[];
  studentsWithoutProfileCount: number;
  permissions: HealthPermissionsSummary;
}

function generateVisitNumber(visitAt?: string): string {
  const parsed = visitAt ? new Date(visitAt) : new Date();
  const year = Number.isNaN(parsed.getTime()) ? new Date().getFullYear() : parsed.getFullYear();
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `CLN-${year}-${suffix}`;
}

function revalidateHealthPaths(tenantSlug: string): void {
  revalidatePath(`/${tenantSlug}/admin/health`);
  revalidatePath(`/${tenantSlug}/admin/students/medical`);
}

function parseOptionalNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : Number.NaN;
}

// ─────────────────────────────────────────────────────────────
// 1. OVERVIEW
// ─────────────────────────────────────────────────────────────

export async function getHealthOverview(
  tenantSlug: string,
): Promise<{ success: boolean; data?: HealthOverviewData; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'health.records.view',
    requestedTenantSlug: tenantSlug,
  });
  if (!authorization.ok) {
    return { success: false, error: authorization.error };
  }
  const tenantId = authorization.target.tenantId;
  if (!tenantId) return { success: false, error: 'Tenant not found.' };

  const permissions: HealthPermissionsSummary = {
    canManageRecords: evaluateAuthorization(
      authorization.authContext,
      'health.records.manage',
      authorization.target,
    ).allowed,
    canManageVisits: evaluateAuthorization(
      authorization.authContext,
      'health.visits.manage',
      authorization.target,
    ).allowed,
    canManageMedications: evaluateAuthorization(
      authorization.authContext,
      'health.medications.manage',
      authorization.target,
    ).allowed,
  };

  try {
    const pool = getPgPool();
    if (pool) {
      const [
        studentsRes,
        profilesRes,
        allergiesRes,
        visitsRes,
        medsRes,
        logsRes,
        immRes,
      ] = await Promise.all([
        pool.query(
          `SELECT id,
                  TRIM(CONCAT(first_name, ' ', last_name)) AS full_name,
                  admission_number,
                  blood_group,
                  guardian_name,
                  guardian_phone,
                  guardian_relationship
             FROM public.students
            WHERE tenant_id = $1
            ORDER BY is_active DESC, last_name ASC, first_name ASC`,
          [tenantId],
        ),
        pool.query(
          `SELECT hp.*,
                  TRIM(CONCAT(s.first_name, ' ', s.last_name)) AS student_name,
                  s.admission_number,
                  COALESCE(
                    (SELECT COUNT(*) FROM public.student_allergies a
                      WHERE a.tenant_id = hp.tenant_id AND a.student_id = hp.student_id AND a.is_active = true),
                    0
                  )::int AS active_allergy_count,
                  COALESCE(
                    (SELECT COUNT(*) FROM public.student_allergies a
                      WHERE a.tenant_id = hp.tenant_id AND a.student_id = hp.student_id
                        AND a.is_active = true AND a.severity IN ('severe', 'anaphylactic')),
                    0
                  )::int AS severe_allergy_count,
                  (SELECT MAX(v.visit_at) FROM public.clinic_visits v
                    WHERE v.tenant_id = hp.tenant_id AND v.student_id = hp.student_id) AS last_visit_at
             FROM public.student_health_profiles hp
             JOIN public.students s ON s.id = hp.student_id AND s.tenant_id = hp.tenant_id
            WHERE hp.tenant_id = $1
            ORDER BY hp.has_medical_alert DESC, student_name ASC`,
          [tenantId],
        ),
        pool.query(
          `SELECT a.*,
                  TRIM(CONCAT(s.first_name, ' ', s.last_name)) AS student_name
             FROM public.student_allergies a
             JOIN public.students s ON s.id = a.student_id AND s.tenant_id = a.tenant_id
            WHERE a.tenant_id = $1
            ORDER BY a.is_active DESC, a.severity DESC, a.allergen ASC`,
          [tenantId],
        ),
        pool.query(
          `SELECT v.*,
                  TRIM(CONCAT(s.first_name, ' ', s.last_name)) AS student_name,
                  s.admission_number
             FROM public.clinic_visits v
             JOIN public.students s ON s.id = v.student_id AND s.tenant_id = v.tenant_id
            WHERE v.tenant_id = $1
            ORDER BY v.visit_at DESC
            LIMIT 250`,
          [tenantId],
        ),
        pool.query(
          `SELECT m.*,
                  TRIM(CONCAT(s.first_name, ' ', s.last_name)) AS student_name,
                  s.admission_number
             FROM public.student_medications m
             JOIN public.students s ON s.id = m.student_id AND s.tenant_id = m.tenant_id
            WHERE m.tenant_id = $1
            ORDER BY m.is_active DESC, m.expires_on ASC NULLS LAST, m.medication_name ASC`,
          [tenantId],
        ),
        pool.query(
          `SELECT l.*,
                  m.medication_name,
                  TRIM(CONCAT(s.first_name, ' ', s.last_name)) AS student_name
             FROM public.medication_administration_logs l
             JOIN public.student_medications m ON m.id = l.medication_id AND m.tenant_id = l.tenant_id
             JOIN public.students s ON s.id = l.student_id AND s.tenant_id = l.tenant_id
            WHERE l.tenant_id = $1
            ORDER BY l.administered_at DESC
            LIMIT 200`,
          [tenantId],
        ),
        pool.query(
          `SELECT i.*,
                  TRIM(CONCAT(s.first_name, ' ', s.last_name)) AS student_name,
                  s.admission_number
             FROM public.student_immunizations i
             JOIN public.students s ON s.id = i.student_id AND s.tenant_id = i.tenant_id
            WHERE i.tenant_id = $1
            ORDER BY i.next_due_on ASC NULLS LAST, i.vaccine_name ASC`,
          [tenantId],
        ),
      ]);

      const profileStudentIds = new Set(profilesRes.rows.map((r) => String(r.student_id)));
      const students: HealthStudentOption[] = studentsRes.rows.map((r) => ({
        id: String(r.id),
        full_name: String(r.full_name || 'Student'),
        admission_number: r.admission_number ?? null,
        blood_group: r.blood_group ?? null,
        guardian_name: r.guardian_name ?? null,
        guardian_phone: r.guardian_phone ?? null,
        guardian_relationship: r.guardian_relationship ?? null,
        has_profile: profileStudentIds.has(String(r.id)),
      }));

      return {
        success: true,
        data: {
          students,
          profiles: profilesRes.rows.map((r) => ({
            ...r,
            chronic_conditions: Array.isArray(r.chronic_conditions) ? r.chronic_conditions : [],
            active_allergy_count: Number(r.active_allergy_count || 0),
            severe_allergy_count: Number(r.severe_allergy_count || 0),
          })),
          allergies: allergiesRes.rows,
          visits: visitsRes.rows.map((r) => ({
            ...r,
            temperature_c: r.temperature_c !== null ? Number(r.temperature_c) : null,
            pulse_bpm: r.pulse_bpm !== null ? Number(r.pulse_bpm) : null,
            respiratory_rate: r.respiratory_rate !== null ? Number(r.respiratory_rate) : null,
            spo2_percent: r.spo2_percent !== null ? Number(r.spo2_percent) : null,
            weight_kg: r.weight_kg !== null ? Number(r.weight_kg) : null,
          })),
          medications: medsRes.rows.map((r) => ({
            ...r,
            quantity_on_hand: r.quantity_on_hand !== null ? Number(r.quantity_on_hand) : null,
          })),
          administrationLogs: logsRes.rows,
          immunizations: immRes.rows,
          studentsWithoutProfileCount: students.filter((s) => !s.has_profile).length,
          permissions,
        },
      };
    }

    const admin = createAdminClient();
    const [stuQ, profQ, algQ, visQ, medQ, logQ, immQ] = await Promise.all([
      admin
        .from('students')
        .select('id, first_name, last_name, admission_number, blood_group, guardian_name, guardian_phone, guardian_relationship')
        .eq('tenant_id', tenantId)
        .order('last_name', { ascending: true }),
      admin.from('student_health_profiles').select('*').eq('tenant_id', tenantId),
      admin.from('student_allergies').select('*').eq('tenant_id', tenantId),
      admin.from('clinic_visits').select('*').eq('tenant_id', tenantId).order('visit_at', { ascending: false }).limit(250),
      admin.from('student_medications').select('*').eq('tenant_id', tenantId).order('medication_name', { ascending: true }),
      admin.from('medication_administration_logs').select('*').eq('tenant_id', tenantId).order('administered_at', { ascending: false }).limit(200),
      admin.from('student_immunizations').select('*').eq('tenant_id', tenantId).order('vaccine_name', { ascending: true }),
    ]);

    if (stuQ.error) throw stuQ.error;
    if (profQ.error) throw profQ.error;
    if (algQ.error) throw algQ.error;
    if (visQ.error) throw visQ.error;
    if (medQ.error) throw medQ.error;
    if (logQ.error) throw logQ.error;
    if (immQ.error) throw immQ.error;

    const studentMap = new Map<string, { full_name: string; admission_number: string | null }>();
    const profileStudentIds = new Set((profQ.data || []).map((r: { student_id: string }) => r.student_id));
    const students: HealthStudentOption[] = (stuQ.data || []).map(
      (s: {
        id: string;
        first_name: string;
        last_name: string;
        admission_number: string | null;
        blood_group: string | null;
        guardian_name: string | null;
        guardian_phone: string | null;
        guardian_relationship: string | null;
      }) => {
        const fullName = `${s.first_name} ${s.last_name}`.trim();
        studentMap.set(s.id, { full_name: fullName, admission_number: s.admission_number ?? null });
        return {
          id: s.id,
          full_name: fullName,
          admission_number: s.admission_number ?? null,
          blood_group: s.blood_group ?? null,
          guardian_name: s.guardian_name ?? null,
          guardian_phone: s.guardian_phone ?? null,
          guardian_relationship: s.guardian_relationship ?? null,
          has_profile: profileStudentIds.has(s.id),
        };
      },
    );

    const allergies = ((algQ.data || []) as StudentAllergyRecord[]).map((a) => ({
      ...a,
      student_name: studentMap.get(a.student_id)?.full_name ?? 'Student',
    }));

    const activeCount = new Map<string, number>();
    const severeCount = new Map<string, number>();
    for (const a of allergies) {
      if (!a.is_active) continue;
      activeCount.set(a.student_id, (activeCount.get(a.student_id) ?? 0) + 1);
      if (isSevereAllergy(a.severity)) {
        severeCount.set(a.student_id, (severeCount.get(a.student_id) ?? 0) + 1);
      }
    }

    const lastVisitMap = new Map<string, string>();
    const visits = ((visQ.data || []) as ClinicVisitRecord[]).map((v) => {
      const stu = studentMap.get(v.student_id);
      if (!lastVisitMap.has(v.student_id)) lastVisitMap.set(v.student_id, v.visit_at);
      return {
        ...v,
        student_name: stu?.full_name ?? 'Student',
        admission_number: stu?.admission_number ?? null,
        temperature_c: v.temperature_c !== null ? Number(v.temperature_c) : null,
        pulse_bpm: v.pulse_bpm !== null ? Number(v.pulse_bpm) : null,
        respiratory_rate: v.respiratory_rate !== null ? Number(v.respiratory_rate) : null,
        spo2_percent: v.spo2_percent !== null ? Number(v.spo2_percent) : null,
        weight_kg: v.weight_kg !== null ? Number(v.weight_kg) : null,
      };
    });

    const medications = ((medQ.data || []) as StudentMedicationRecord[]).map((m) => {
      const stu = studentMap.get(m.student_id);
      return {
        ...m,
        student_name: stu?.full_name ?? 'Student',
        admission_number: stu?.admission_number ?? null,
        quantity_on_hand: m.quantity_on_hand !== null ? Number(m.quantity_on_hand) : null,
      };
    });
    const medMap = new Map(medications.map((m) => [m.id, m]));

    const administrationLogs = ((logQ.data || []) as MedicationAdminLogRecord[]).map((l) => ({
      ...l,
      medication_name: medMap.get(l.medication_id)?.medication_name ?? 'Medication',
      student_name: studentMap.get(l.student_id)?.full_name ?? 'Student',
    }));

    const immunizations = ((immQ.data || []) as StudentImmunizationRecord[]).map((i) => {
      const stu = studentMap.get(i.student_id);
      return {
        ...i,
        student_name: stu?.full_name ?? 'Student',
        admission_number: stu?.admission_number ?? null,
      };
    });

    const profiles = ((profQ.data || []) as StudentHealthProfileRecord[]).map((p) => {
      const stu = studentMap.get(p.student_id);
      return {
        ...p,
        student_name: stu?.full_name ?? 'Student',
        admission_number: stu?.admission_number ?? null,
        chronic_conditions: Array.isArray(p.chronic_conditions) ? p.chronic_conditions : [],
        active_allergy_count: activeCount.get(p.student_id) ?? 0,
        severe_allergy_count: severeCount.get(p.student_id) ?? 0,
        last_visit_at: lastVisitMap.get(p.student_id) ?? null,
      };
    });

    return {
      success: true,
      data: {
        students,
        profiles,
        allergies,
        visits,
        medications,
        administrationLogs,
        immunizations,
        studentsWithoutProfileCount: students.filter((s) => !s.has_profile).length,
        permissions,
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load health overview.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 2. HEALTH PROFILES (UPSERT)
// ─────────────────────────────────────────────────────────────

export interface HealthProfileInput {
  student_id: string;
  blood_group?: string | null;
  genotype?: string | null;
  chronic_conditions?: string[] | string | null;
  allergies_summary?: string | null;
  dietary_restrictions?: string | null;
  activity_restrictions?: string | null;
  emergency_action_plan?: string | null;
  physician_name?: string | null;
  physician_phone?: string | null;
  insurance_provider?: string | null;
  insurance_policy_number?: string | null;
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
  emergency_contact_relationship?: string | null;
  emergency_consent_given?: boolean;
  emergency_consent_date?: string | null;
  has_medical_alert?: boolean;
  medical_alert_summary?: string | null;
  clinical_notes?: string | null;
}

export async function upsertStudentHealthProfile(
  tenantSlug: string,
  payload: HealthProfileInput,
): Promise<{ success: boolean; error?: string }> {
  if (!UUID_PATTERN.test(payload.student_id)) {
    return { success: false, error: 'Invalid student identifier.' };
  }
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'health.records.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'student', id: payload.student_id },
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;
    if (!tenantId) return { success: false, error: 'Tenant not found.' };

    if (!isValidBloodGroup(payload.blood_group)) {
      return { success: false, error: 'Blood group must be one of A+, A-, B+, B-, AB+, AB-, O+, O-.' };
    }
    const bloodGroup = normalizeBloodGroup(payload.blood_group);
    const conditions = parseConditionsList(payload.chronic_conditions);
    const hasAlert = Boolean(payload.has_medical_alert);

    const pool = getPgPool();
    if (pool) {
      await pool.query(
        `INSERT INTO public.student_health_profiles (
           tenant_id, student_id, blood_group, genotype, chronic_conditions,
           allergies_summary, dietary_restrictions, activity_restrictions,
           emergency_action_plan, physician_name, physician_phone,
           insurance_provider, insurance_policy_number,
           emergency_contact_name, emergency_contact_phone, emergency_contact_relationship,
           emergency_consent_given, emergency_consent_date,
           has_medical_alert, medical_alert_summary, clinical_notes,
           created_by, updated_by
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$22
         )
         ON CONFLICT (tenant_id, student_id) DO UPDATE SET
           blood_group = EXCLUDED.blood_group,
           genotype = EXCLUDED.genotype,
           chronic_conditions = EXCLUDED.chronic_conditions,
           allergies_summary = EXCLUDED.allergies_summary,
           dietary_restrictions = EXCLUDED.dietary_restrictions,
           activity_restrictions = EXCLUDED.activity_restrictions,
           emergency_action_plan = EXCLUDED.emergency_action_plan,
           physician_name = EXCLUDED.physician_name,
           physician_phone = EXCLUDED.physician_phone,
           insurance_provider = EXCLUDED.insurance_provider,
           insurance_policy_number = EXCLUDED.insurance_policy_number,
           emergency_contact_name = EXCLUDED.emergency_contact_name,
           emergency_contact_phone = EXCLUDED.emergency_contact_phone,
           emergency_contact_relationship = EXCLUDED.emergency_contact_relationship,
           emergency_consent_given = EXCLUDED.emergency_consent_given,
           emergency_consent_date = EXCLUDED.emergency_consent_date,
           has_medical_alert = EXCLUDED.has_medical_alert,
           medical_alert_summary = EXCLUDED.medical_alert_summary,
           clinical_notes = EXCLUDED.clinical_notes,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()`,
        [
          tenantId,
          payload.student_id,
          bloodGroup,
          payload.genotype?.trim().toUpperCase() || null,
          conditions,
          payload.allergies_summary?.trim() || null,
          payload.dietary_restrictions?.trim() || null,
          payload.activity_restrictions?.trim() || null,
          payload.emergency_action_plan?.trim() || null,
          payload.physician_name?.trim() || null,
          payload.physician_phone?.trim() || null,
          payload.insurance_provider?.trim() || null,
          payload.insurance_policy_number?.trim() || null,
          payload.emergency_contact_name?.trim() || null,
          payload.emergency_contact_phone?.trim() || null,
          payload.emergency_contact_relationship?.trim() || null,
          Boolean(payload.emergency_consent_given),
          payload.emergency_consent_date || null,
          hasAlert,
          payload.medical_alert_summary?.trim() || null,
          payload.clinical_notes?.trim() || null,
          actorId,
        ],
      );
      revalidateHealthPaths(tenantSlug);
      return { success: true };
    }

    const { error } = await createAdminClient()
      .from('student_health_profiles')
      .upsert(
        {
          tenant_id: tenantId,
          student_id: payload.student_id,
          blood_group: bloodGroup,
          genotype: payload.genotype?.trim().toUpperCase() || null,
          chronic_conditions: conditions,
          allergies_summary: payload.allergies_summary?.trim() || null,
          dietary_restrictions: payload.dietary_restrictions?.trim() || null,
          activity_restrictions: payload.activity_restrictions?.trim() || null,
          emergency_action_plan: payload.emergency_action_plan?.trim() || null,
          physician_name: payload.physician_name?.trim() || null,
          physician_phone: payload.physician_phone?.trim() || null,
          insurance_provider: payload.insurance_provider?.trim() || null,
          insurance_policy_number: payload.insurance_policy_number?.trim() || null,
          emergency_contact_name: payload.emergency_contact_name?.trim() || null,
          emergency_contact_phone: payload.emergency_contact_phone?.trim() || null,
          emergency_contact_relationship: payload.emergency_contact_relationship?.trim() || null,
          emergency_consent_given: Boolean(payload.emergency_consent_given),
          emergency_consent_date: payload.emergency_consent_date || null,
          has_medical_alert: hasAlert,
          medical_alert_summary: payload.medical_alert_summary?.trim() || null,
          clinical_notes: payload.clinical_notes?.trim() || null,
          created_by: actorId,
          updated_by: actorId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'tenant_id,student_id' },
      );
    if (error) throw error;
    revalidateHealthPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save student health profile.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 3. ALLERGIES
// ─────────────────────────────────────────────────────────────

export async function createStudentAllergy(
  tenantSlug: string,
  payload: {
    student_id: string;
    allergen: string;
    category: HealthAllergyCategory;
    severity: HealthAllergySeverity;
    reaction?: string | null;
    treatment_protocol?: string | null;
  },
): Promise<{ success: boolean; error?: string }> {
  if (!UUID_PATTERN.test(payload.student_id)) {
    return { success: false, error: 'Invalid student identifier.' };
  }
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'health.records.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'student', id: payload.student_id },
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;
    if (!tenantId) return { success: false, error: 'Tenant not found.' };

    const allergen = payload.allergen?.trim();
    if (!allergen) return { success: false, error: 'Allergen name is required.' };
    if (!VALID_ALLERGY_CATEGORIES.has(payload.category)) {
      return { success: false, error: 'Invalid allergy category.' };
    }
    if (!VALID_ALLERGY_SEVERITIES.has(payload.severity)) {
      return { success: false, error: 'Invalid allergy severity.' };
    }

    const pool = getPgPool();
    if (pool) {
      await pool.query(
        `INSERT INTO public.student_allergies (
           tenant_id, student_id, allergen, category, severity,
           reaction, treatment_protocol, is_active, verified_by, verified_at, created_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8,NOW(),$8)`,
        [
          tenantId,
          payload.student_id,
          allergen,
          payload.category,
          payload.severity,
          payload.reaction?.trim() || null,
          payload.treatment_protocol?.trim() || null,
          actorId,
        ],
      );
      if (isSevereAllergy(payload.severity)) {
        await pool.query(
          `INSERT INTO public.student_health_profiles (
             tenant_id, student_id, has_medical_alert, medical_alert_summary, created_by, updated_by
           ) VALUES ($1,$2,true,$3,$4,$4)
           ON CONFLICT (tenant_id, student_id) DO UPDATE SET
             has_medical_alert = true,
             medical_alert_summary = COALESCE(public.student_health_profiles.medical_alert_summary, EXCLUDED.medical_alert_summary),
             updated_by = EXCLUDED.updated_by,
             updated_at = NOW()`,
          [tenantId, payload.student_id, `Severe allergy: ${allergen}`, actorId],
        );
      }
      revalidateHealthPaths(tenantSlug);
      return { success: true };
    }

    const admin = createAdminClient();
    const { error } = await admin.from('student_allergies').insert({
      tenant_id: tenantId,
      student_id: payload.student_id,
      allergen,
      category: payload.category,
      severity: payload.severity,
      reaction: payload.reaction?.trim() || null,
      treatment_protocol: payload.treatment_protocol?.trim() || null,
      is_active: true,
      verified_by: actorId,
      verified_at: new Date().toISOString(),
      created_by: actorId,
    });
    if (error) throw error;

    if (isSevereAllergy(payload.severity)) {
      const { data: existingProfile } = await admin
        .from('student_health_profiles')
        .select('id, medical_alert_summary')
        .eq('tenant_id', tenantId)
        .eq('student_id', payload.student_id)
        .maybeSingle();

      if (existingProfile) {
        await admin
          .from('student_health_profiles')
          .update({
            has_medical_alert: true,
            medical_alert_summary: existingProfile.medical_alert_summary || `Severe allergy: ${allergen}`,
            updated_by: actorId,
            updated_at: new Date().toISOString(),
          })
          .eq('tenant_id', tenantId)
          .eq('id', existingProfile.id);
      } else {
        await admin.from('student_health_profiles').insert({
          tenant_id: tenantId,
          student_id: payload.student_id,
          has_medical_alert: true,
          medical_alert_summary: `Severe allergy: ${allergen}`,
          created_by: actorId,
          updated_by: actorId,
        });
      }
    }

    revalidateHealthPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to record allergy.',
    };
  }
}

export async function toggleStudentAllergyActive(
  tenantSlug: string,
  allergyId: string,
  isActive: boolean,
): Promise<{ success: boolean; error?: string }> {
  if (!UUID_PATTERN.test(allergyId)) {
    return { success: false, error: 'Invalid allergy identifier.' };
  }
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'health.records.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'student_allergy', id: allergyId },
    });
    const tenantId = authorization.target.tenantId;
    if (!tenantId) return { success: false, error: 'Tenant not found.' };

    const pool = getPgPool();
    if (pool) {
      await pool.query(
        `UPDATE public.student_allergies SET is_active = $3, updated_at = NOW()
          WHERE tenant_id = $1 AND id = $2`,
        [tenantId, allergyId, Boolean(isActive)],
      );
      revalidateHealthPaths(tenantSlug);
      return { success: true };
    }

    const { error } = await createAdminClient()
      .from('student_allergies')
      .update({ is_active: Boolean(isActive), updated_at: new Date().toISOString() })
      .eq('tenant_id', tenantId)
      .eq('id', allergyId);
    if (error) throw error;
    revalidateHealthPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update allergy status.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 4. CLINIC VISITS
// ─────────────────────────────────────────────────────────────

export async function createClinicVisit(
  tenantSlug: string,
  payload: {
    student_id: string;
    visit_at?: string;
    triage_level: HealthTriageLevel;
    chief_complaint: string;
    symptoms?: string | null;
    temperature_c?: number | string | null;
    pulse_bpm?: number | string | null;
    blood_pressure?: string | null;
    respiratory_rate?: number | string | null;
    spo2_percent?: number | string | null;
    weight_kg?: number | string | null;
    assessment?: string | null;
    treatment_given?: string | null;
    disposition: HealthVisitStatus;
    parent_notified?: boolean;
    parent_notified_channel?: HealthNotificationChannel | null;
    referral_facility?: string | null;
    referral_notes?: string | null;
    follow_up_date?: string | null;
    attending_staff_name?: string | null;
  },
): Promise<{ success: boolean; visitNumber?: string; error?: string }> {
  if (!UUID_PATTERN.test(payload.student_id)) {
    return { success: false, error: 'Invalid student identifier.' };
  }
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'health.visits.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'student', id: payload.student_id },
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;
    if (!tenantId) return { success: false, error: 'Tenant not found.' };

    const complaint = payload.chief_complaint?.trim();
    if (!complaint) return { success: false, error: 'Chief complaint is required.' };
    if (!VALID_TRIAGE_LEVELS.has(payload.triage_level)) {
      return { success: false, error: 'Invalid triage level.' };
    }
    if (!VALID_VISIT_STATUSES.has(payload.disposition)) {
      return { success: false, error: 'Invalid visit disposition.' };
    }

    const tempC = parseOptionalNumber(payload.temperature_c);
    const pulse = parseOptionalNumber(payload.pulse_bpm);
    const resp = parseOptionalNumber(payload.respiratory_rate);
    const spo2 = parseOptionalNumber(payload.spo2_percent);
    const weight = parseOptionalNumber(payload.weight_kg);

    if (!isValidTemperatureC(tempC)) {
      return { success: false, error: 'Temperature must be between 30.0°C and 45.0°C.' };
    }
    if (!isValidPulseBpm(pulse)) {
      return { success: false, error: 'Pulse must be a whole number between 20 and 250 bpm.' };
    }
    if (!isValidRespiratoryRate(resp)) {
      return { success: false, error: 'Respiratory rate must be a whole number between 5 and 80.' };
    }
    if (!isValidSpo2(spo2)) {
      return { success: false, error: 'SpO2 must be a whole number between 50% and 100%.' };
    }
    if (!isValidWeightKg(weight)) {
      return { success: false, error: 'Weight must be between 0 and 300 kg.' };
    }
    if (!isValidBloodPressure(payload.blood_pressure)) {
      return { success: false, error: 'Blood pressure must follow format like 120/80.' };
    }

    const channel =
      payload.parent_notified && payload.parent_notified_channel && VALID_NOTIFICATION_CHANNELS.has(payload.parent_notified_channel)
        ? payload.parent_notified_channel
        : null;
    const visitAt =
      payload.visit_at && !Number.isNaN(new Date(payload.visit_at).getTime())
        ? new Date(payload.visit_at).toISOString()
        : new Date().toISOString();
    const visitNumber = generateVisitNumber(visitAt);
    const dischargedAt =
      payload.disposition === 'sent_home' || payload.disposition === 'referred' || payload.disposition === 'closed'
        ? new Date().toISOString()
        : null;
    const notifiedAt = payload.parent_notified ? new Date().toISOString() : null;

    const pool = getPgPool();
    if (pool) {
      await pool.query(
        `INSERT INTO public.clinic_visits (
           tenant_id, student_id, visit_number, visit_at, triage_level,
           chief_complaint, symptoms, temperature_c, pulse_bpm, blood_pressure,
           respiratory_rate, spo2_percent, weight_kg, assessment, treatment_given,
           disposition, parent_notified, parent_notified_at, parent_notified_channel,
           referral_facility, referral_notes, follow_up_date, discharged_at,
           attending_staff_id, attending_staff_name, created_by
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$24
         )`,
        [
          tenantId,
          payload.student_id,
          visitNumber,
          visitAt,
          payload.triage_level,
          complaint,
          payload.symptoms?.trim() || null,
          tempC,
          pulse,
          payload.blood_pressure?.trim() || null,
          resp,
          spo2,
          weight,
          payload.assessment?.trim() || null,
          payload.treatment_given?.trim() || null,
          payload.disposition,
          Boolean(payload.parent_notified),
          notifiedAt,
          channel,
          payload.referral_facility?.trim() || null,
          payload.referral_notes?.trim() || null,
          payload.follow_up_date || null,
          dischargedAt,
          actorId,
          payload.attending_staff_name?.trim() || null,
        ],
      );
      revalidateHealthPaths(tenantSlug);
      return { success: true, visitNumber };
    }

    const { error } = await createAdminClient().from('clinic_visits').insert({
      tenant_id: tenantId,
      student_id: payload.student_id,
      visit_number: visitNumber,
      visit_at: visitAt,
      triage_level: payload.triage_level,
      chief_complaint: complaint,
      symptoms: payload.symptoms?.trim() || null,
      temperature_c: tempC,
      pulse_bpm: pulse,
      blood_pressure: payload.blood_pressure?.trim() || null,
      respiratory_rate: resp,
      spo2_percent: spo2,
      weight_kg: weight,
      assessment: payload.assessment?.trim() || null,
      treatment_given: payload.treatment_given?.trim() || null,
      disposition: payload.disposition,
      parent_notified: Boolean(payload.parent_notified),
      parent_notified_at: notifiedAt,
      parent_notified_channel: channel,
      referral_facility: payload.referral_facility?.trim() || null,
      referral_notes: payload.referral_notes?.trim() || null,
      follow_up_date: payload.follow_up_date || null,
      discharged_at: dischargedAt,
      attending_staff_id: actorId,
      attending_staff_name: payload.attending_staff_name?.trim() || null,
      created_by: actorId,
    });
    if (error) throw error;
    revalidateHealthPaths(tenantSlug);
    return { success: true, visitNumber };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to record clinic visit.',
    };
  }
}

export async function updateClinicVisitStatus(
  tenantSlug: string,
  visitId: string,
  payload: {
    disposition: HealthVisitStatus;
    treatment_given?: string | null;
    parent_notified?: boolean;
    parent_notified_channel?: HealthNotificationChannel | null;
    referral_facility?: string | null;
    referral_notes?: string | null;
  },
): Promise<{ success: boolean; error?: string }> {
  if (!UUID_PATTERN.test(visitId)) {
    return { success: false, error: 'Invalid visit identifier.' };
  }
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'health.visits.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'clinic_visit', id: visitId },
    });
    const tenantId = authorization.target.tenantId;
    if (!tenantId) return { success: false, error: 'Tenant not found.' };

    if (!VALID_VISIT_STATUSES.has(payload.disposition)) {
      return { success: false, error: 'Invalid visit disposition.' };
    }
    const channel =
      payload.parent_notified_channel && VALID_NOTIFICATION_CHANNELS.has(payload.parent_notified_channel)
        ? payload.parent_notified_channel
        : null;
    const isDischarging =
      payload.disposition === 'sent_home' ||
      payload.disposition === 'referred' ||
      payload.disposition === 'closed';

    const pool = getPgPool();
    if (pool) {
      const curRes = await pool.query(
        `SELECT disposition FROM public.clinic_visits WHERE tenant_id = $1 AND id = $2 LIMIT 1`,
        [tenantId, visitId],
      );
      if (curRes.rows.length === 0) return { success: false, error: 'Clinic visit not found.' };
      const current = curRes.rows[0].disposition as HealthVisitStatus;
      if (!canTransitionVisitStatus(current, payload.disposition)) {
        return {
          success: false,
          error: `Cannot move clinic visit from "${current}" to "${payload.disposition}".`,
        };
      }

      await pool.query(
        `UPDATE public.clinic_visits
            SET disposition = $3,
                treatment_given = COALESCE($4, treatment_given),
                parent_notified = CASE WHEN $5 IS TRUE THEN true ELSE parent_notified END,
                parent_notified_at = CASE WHEN $5 IS TRUE THEN COALESCE(parent_notified_at, NOW()) ELSE parent_notified_at END,
                parent_notified_channel = COALESCE($6, parent_notified_channel),
                referral_facility = COALESCE($7, referral_facility),
                referral_notes = COALESCE($8, referral_notes),
                discharged_at = CASE WHEN $9 THEN COALESCE(discharged_at, NOW()) ELSE discharged_at END,
                updated_at = NOW()
          WHERE tenant_id = $1 AND id = $2`,
        [
          tenantId,
          visitId,
          payload.disposition,
          payload.treatment_given !== undefined ? payload.treatment_given?.trim() || null : null,
          Boolean(payload.parent_notified),
          channel,
          payload.referral_facility !== undefined ? payload.referral_facility?.trim() || null : null,
          payload.referral_notes !== undefined ? payload.referral_notes?.trim() || null : null,
          isDischarging,
        ],
      );
      revalidateHealthPaths(tenantSlug);
      return { success: true };
    }

    const admin = createAdminClient();
    const { data: current, error: curErr } = await admin
      .from('clinic_visits')
      .select('disposition, parent_notified_at, discharged_at')
      .eq('tenant_id', tenantId)
      .eq('id', visitId)
      .single();
    if (curErr || !current) return { success: false, error: 'Clinic visit not found.' };
    if (!canTransitionVisitStatus(current.disposition as HealthVisitStatus, payload.disposition)) {
      return {
        success: false,
        error: `Cannot move clinic visit from "${current.disposition}" to "${payload.disposition}".`,
      };
    }

    const patch: Record<string, unknown> = {
      disposition: payload.disposition,
      updated_at: new Date().toISOString(),
    };
    if (payload.treatment_given !== undefined) patch.treatment_given = payload.treatment_given?.trim() || null;
    if (payload.parent_notified) {
      patch.parent_notified = true;
      patch.parent_notified_at = current.parent_notified_at || new Date().toISOString();
    }
    if (channel) patch.parent_notified_channel = channel;
    if (payload.referral_facility !== undefined) patch.referral_facility = payload.referral_facility?.trim() || null;
    if (payload.referral_notes !== undefined) patch.referral_notes = payload.referral_notes?.trim() || null;
    if (isDischarging && !current.discharged_at) patch.discharged_at = new Date().toISOString();

    const { error } = await admin
      .from('clinic_visits')
      .update(patch)
      .eq('tenant_id', tenantId)
      .eq('id', visitId);
    if (error) throw error;
    revalidateHealthPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update clinic visit.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 5. MEDICATIONS & IMMUTABLE ADMINISTRATION LOG
// ─────────────────────────────────────────────────────────────

export async function createStudentMedication(
  tenantSlug: string,
  payload: {
    student_id: string;
    medication_name: string;
    dosage: string;
    route: HealthMedicationRoute;
    frequency?: string | null;
    schedule_notes?: string | null;
    prescriber_name?: string | null;
    storage_location?: string | null;
    expires_on?: string | null;
    quantity_on_hand?: number | string | null;
    guardian_authorized?: boolean;
    guardian_authorized_at?: string | null;
    is_prn?: boolean;
    notes?: string | null;
  },
): Promise<{ success: boolean; error?: string }> {
  if (!UUID_PATTERN.test(payload.student_id)) {
    return { success: false, error: 'Invalid student identifier.' };
  }
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'health.medications.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'student', id: payload.student_id },
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;
    if (!tenantId) return { success: false, error: 'Tenant not found.' };

    const medName = payload.medication_name?.trim();
    const dosage = payload.dosage?.trim();
    if (!medName) return { success: false, error: 'Medication name is required.' };
    if (!dosage) return { success: false, error: 'Dosage is required.' };
    if (!VALID_MED_ROUTES.has(payload.route)) {
      return { success: false, error: 'Invalid medication route.' };
    }
    const qty = parseOptionalNumber(payload.quantity_on_hand);
    if (qty !== null && (!Number.isFinite(qty) || qty < 0)) {
      return { success: false, error: 'Quantity on hand must be zero or greater.' };
    }

    const pool = getPgPool();
    if (pool) {
      await pool.query(
        `INSERT INTO public.student_medications (
           tenant_id, student_id, medication_name, dosage, route, frequency,
           schedule_notes, prescriber_name, storage_location, expires_on,
           quantity_on_hand, guardian_authorized, guardian_authorized_at,
           is_prn, is_active, notes, created_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,true,$15,$16)`,
        [
          tenantId,
          payload.student_id,
          medName,
          dosage,
          payload.route,
          payload.frequency?.trim() || null,
          payload.schedule_notes?.trim() || null,
          payload.prescriber_name?.trim() || null,
          payload.storage_location?.trim() || null,
          payload.expires_on || null,
          qty,
          Boolean(payload.guardian_authorized),
          payload.guardian_authorized_at || null,
          Boolean(payload.is_prn),
          payload.notes?.trim() || null,
          actorId,
        ],
      );
      revalidateHealthPaths(tenantSlug);
      return { success: true };
    }

    const { error } = await createAdminClient().from('student_medications').insert({
      tenant_id: tenantId,
      student_id: payload.student_id,
      medication_name: medName,
      dosage,
      route: payload.route,
      frequency: payload.frequency?.trim() || null,
      schedule_notes: payload.schedule_notes?.trim() || null,
      prescriber_name: payload.prescriber_name?.trim() || null,
      storage_location: payload.storage_location?.trim() || null,
      expires_on: payload.expires_on || null,
      quantity_on_hand: qty,
      guardian_authorized: Boolean(payload.guardian_authorized),
      guardian_authorized_at: payload.guardian_authorized_at || null,
      is_prn: Boolean(payload.is_prn),
      is_active: true,
      notes: payload.notes?.trim() || null,
      created_by: actorId,
    });
    if (error) throw error;
    revalidateHealthPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save medication.',
    };
  }
}

export async function toggleStudentMedicationActive(
  tenantSlug: string,
  medicationId: string,
  isActive: boolean,
): Promise<{ success: boolean; error?: string }> {
  if (!UUID_PATTERN.test(medicationId)) {
    return { success: false, error: 'Invalid medication identifier.' };
  }
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'health.medications.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'student_medication', id: medicationId },
    });
    const tenantId = authorization.target.tenantId;
    if (!tenantId) return { success: false, error: 'Tenant not found.' };

    const pool = getPgPool();
    if (pool) {
      await pool.query(
        `UPDATE public.student_medications SET is_active = $3, updated_at = NOW()
          WHERE tenant_id = $1 AND id = $2`,
        [tenantId, medicationId, Boolean(isActive)],
      );
      revalidateHealthPaths(tenantSlug);
      return { success: true };
    }

    const { error } = await createAdminClient()
      .from('student_medications')
      .update({ is_active: Boolean(isActive), updated_at: new Date().toISOString() })
      .eq('tenant_id', tenantId)
      .eq('id', medicationId);
    if (error) throw error;
    revalidateHealthPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update medication.',
    };
  }
}

export async function logMedicationAdministration(
  tenantSlug: string,
  payload: {
    medication_id: string;
    dose_given: string;
    administered_at?: string;
    administered_by_name?: string | null;
    witness_name?: string | null;
    outcome_notes?: string | null;
    units_consumed?: number | string | null;
  },
): Promise<{ success: boolean; error?: string }> {
  if (!UUID_PATTERN.test(payload.medication_id)) {
    return { success: false, error: 'Invalid medication identifier.' };
  }
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'health.medications.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'student_medication', id: payload.medication_id },
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;
    if (!tenantId) return { success: false, error: 'Tenant not found.' };

    const dose = payload.dose_given?.trim();
    if (!dose) return { success: false, error: 'Dose given is required.' };
    const unitsConsumed = parseOptionalNumber(payload.units_consumed);
    if (unitsConsumed !== null && (!Number.isFinite(unitsConsumed) || unitsConsumed < 0)) {
      return { success: false, error: 'Units consumed must be zero or greater.' };
    }
    const administeredAt =
      payload.administered_at && !Number.isNaN(new Date(payload.administered_at).getTime())
        ? new Date(payload.administered_at).toISOString()
        : new Date().toISOString();

    const pool = getPgPool();
    if (pool) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const medRes = await client.query(
          `SELECT id, student_id, is_active, quantity_on_hand
             FROM public.student_medications
            WHERE tenant_id = $1 AND id = $2
            FOR UPDATE`,
          [tenantId, payload.medication_id],
        );
        if (medRes.rows.length === 0) {
          await client.query('ROLLBACK');
          return { success: false, error: 'Medication not found.' };
        }
        const med = medRes.rows[0];
        if (!med.is_active) {
          await client.query('ROLLBACK');
          return { success: false, error: 'Cannot administer an inactive medication.' };
        }

        await client.query(
          `INSERT INTO public.medication_administration_logs (
             tenant_id, medication_id, student_id, dose_given, administered_at,
             administered_by, administered_by_name, witness_name, outcome_notes
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [
            tenantId,
            med.id,
            med.student_id,
            dose,
            administeredAt,
            actorId,
            payload.administered_by_name?.trim() || null,
            payload.witness_name?.trim() || null,
            payload.outcome_notes?.trim() || null,
          ],
        );

        if (unitsConsumed && unitsConsumed > 0 && med.quantity_on_hand !== null) {
          await client.query(
            `UPDATE public.student_medications
                SET quantity_on_hand = GREATEST(0, quantity_on_hand - $3),
                    updated_at = NOW()
              WHERE tenant_id = $1 AND id = $2`,
            [tenantId, med.id, unitsConsumed],
          );
        }

        await client.query('COMMIT');
        revalidateHealthPaths(tenantSlug);
        return { success: true };
      } catch (txErr) {
        await client.query('ROLLBACK');
        throw txErr;
      } finally {
        client.release();
      }
    }

    const admin = createAdminClient();
    const { data: med, error: medErr } = await admin
      .from('student_medications')
      .select('id, student_id, is_active, quantity_on_hand')
      .eq('tenant_id', tenantId)
      .eq('id', payload.medication_id)
      .single();
    if (medErr || !med) return { success: false, error: 'Medication not found.' };
    if (!med.is_active) return { success: false, error: 'Cannot administer an inactive medication.' };

    const { error } = await admin.from('medication_administration_logs').insert({
      tenant_id: tenantId,
      medication_id: med.id,
      student_id: med.student_id,
      dose_given: dose,
      administered_at: administeredAt,
      administered_by: actorId,
      administered_by_name: payload.administered_by_name?.trim() || null,
      witness_name: payload.witness_name?.trim() || null,
      outcome_notes: payload.outcome_notes?.trim() || null,
    });
    if (error) throw error;

    if (unitsConsumed && unitsConsumed > 0 && med.quantity_on_hand !== null) {
      const nextQty = Math.max(0, Number(med.quantity_on_hand) - unitsConsumed);
      await admin
        .from('student_medications')
        .update({ quantity_on_hand: nextQty, updated_at: new Date().toISOString() })
        .eq('tenant_id', tenantId)
        .eq('id', med.id);
    }

    revalidateHealthPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to log medication dose.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 6. IMMUNIZATIONS
// ─────────────────────────────────────────────────────────────

export async function createStudentImmunization(
  tenantSlug: string,
  payload: {
    student_id: string;
    vaccine_name: string;
    dose_label?: string | null;
    administered_on?: string | null;
    next_due_on?: string | null;
    lot_number?: string | null;
    provider_name?: string | null;
    status: HealthImmunizationStatus;
    certificate_url?: string | null;
    notes?: string | null;
  },
): Promise<{ success: boolean; error?: string }> {
  if (!UUID_PATTERN.test(payload.student_id)) {
    return { success: false, error: 'Invalid student identifier.' };
  }
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'health.records.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'student', id: payload.student_id },
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;
    if (!tenantId) return { success: false, error: 'Tenant not found.' };

    const vaccine = payload.vaccine_name?.trim();
    if (!vaccine) return { success: false, error: 'Vaccine name is required.' };
    if (!VALID_IMMUNIZATION_STATUSES.has(payload.status)) {
      return { success: false, error: 'Invalid immunization status.' };
    }
    const safeUrl = payload.certificate_url?.trim()
      ? sanitizeSafeHttpUrl(payload.certificate_url)
      : null;
    if (payload.certificate_url?.trim() && !safeUrl) {
      return { success: false, error: 'Certificate URL must start with http:// or https://.' };
    }

    const pool = getPgPool();
    if (pool) {
      await pool.query(
        `INSERT INTO public.student_immunizations (
           tenant_id, student_id, vaccine_name, dose_label, administered_on,
           next_due_on, lot_number, provider_name, status, certificate_url, notes, recorded_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          tenantId,
          payload.student_id,
          vaccine,
          payload.dose_label?.trim() || null,
          payload.administered_on || null,
          payload.next_due_on || null,
          payload.lot_number?.trim() || null,
          payload.provider_name?.trim() || null,
          payload.status,
          safeUrl,
          payload.notes?.trim() || null,
          actorId,
        ],
      );
      revalidateHealthPaths(tenantSlug);
      return { success: true };
    }

    const { error } = await createAdminClient().from('student_immunizations').insert({
      tenant_id: tenantId,
      student_id: payload.student_id,
      vaccine_name: vaccine,
      dose_label: payload.dose_label?.trim() || null,
      administered_on: payload.administered_on || null,
      next_due_on: payload.next_due_on || null,
      lot_number: payload.lot_number?.trim() || null,
      provider_name: payload.provider_name?.trim() || null,
      status: payload.status,
      certificate_url: safeUrl,
      notes: payload.notes?.trim() || null,
      recorded_by: actorId,
    });
    if (error) throw error;
    revalidateHealthPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to record immunization.',
    };
  }
}

export async function updateStudentImmunizationStatus(
  tenantSlug: string,
  immunizationId: string,
  status: HealthImmunizationStatus,
  administeredOn?: string | null,
): Promise<{ success: boolean; error?: string }> {
  if (!UUID_PATTERN.test(immunizationId)) {
    return { success: false, error: 'Invalid immunization identifier.' };
  }
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'health.records.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'student_immunization', id: immunizationId },
    });
    const tenantId = authorization.target.tenantId;
    if (!tenantId) return { success: false, error: 'Tenant not found.' };
    if (!VALID_IMMUNIZATION_STATUSES.has(status)) {
      return { success: false, error: 'Invalid immunization status.' };
    }

    const dateVal = administeredOn || (status === 'completed' ? new Date().toISOString().slice(0, 10) : null);

    const pool = getPgPool();
    if (pool) {
      await pool.query(
        `UPDATE public.student_immunizations
            SET status = $3,
                administered_on = COALESCE($4, administered_on),
                updated_at = NOW()
          WHERE tenant_id = $1 AND id = $2`,
        [tenantId, immunizationId, status, dateVal],
      );
      revalidateHealthPaths(tenantSlug);
      return { success: true };
    }

    const patch: Record<string, unknown> = {
      status,
      updated_at: new Date().toISOString(),
    };
    if (dateVal) patch.administered_on = dateVal;

    const { error } = await createAdminClient()
      .from('student_immunizations')
      .update(patch)
      .eq('tenant_id', tenantId)
      .eq('id', immunizationId);
    if (error) throw error;
    revalidateHealthPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update immunization.',
    };
  }
}
