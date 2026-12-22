import { NextRequest, NextResponse } from 'next/server';
import { authorizeApiRequest, apiError } from '@/lib/auth/api-guard';
import { getPgPool } from '@/lib/db/pg-fallback';
import {
  csvCell,
  mapComponentScoresToCass,
  round2,
  validateCassMapping,
  type CassComponentMappingInput,
  type CassTargetSlot,
} from '@/lib/academics/assessment-scoring';

function getWaecGrade(totalScore: number): { grade: string; points: number; remark: string } {
  if (totalScore >= 75) return { grade: 'A1', points: 4.0, remark: 'Excellent' };
  if (totalScore >= 70) return { grade: 'B2', points: 3.5, remark: 'Very Good' };
  if (totalScore >= 65) return { grade: 'B3', points: 3.0, remark: 'Good' };
  if (totalScore >= 60) return { grade: 'C4', points: 2.5, remark: 'Credit' };
  if (totalScore >= 55) return { grade: 'C5', points: 2.0, remark: 'Credit' };
  if (totalScore >= 50) return { grade: 'C6', points: 1.5, remark: 'Credit' };
  if (totalScore >= 45) return { grade: 'D7', points: 1.0, remark: 'Pass' };
  if (totalScore >= 40) return { grade: 'E8', points: 0.5, remark: 'Pass' };
  return { grade: 'F9', points: 0.0, remark: 'Fail' };
}

function isMissingSchemaError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  if (e.code === '42P01' || e.code === '42703') return true;
  const msg = String(e.message || '');
  return msg.includes('does not exist') && (msg.includes('relation') || msg.includes('column'));
}

interface RawComponentRow {
  exam_mark_id: string;
  component_code: string;
  component_label: string;
  category: string;
  is_exam: boolean;
  raw_score: number | null;
  max_score: number;
  weight: number;
  weighted_score: number | null;
  sort_order: number;
}

interface RuleCompDef {
  code: string;
  label: string;
  weight: number;
  is_exam: boolean;
  category?: string;
}

// GET: Export Continuous Assessment (CASS) candidate records using REAL exam_marks,
// exam_mark_components, and explicit validated cass_component_mappings (fail-closed).
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const requestedTenantSlug =
      searchParams.get('tenantSlug') || searchParams.get('tenant') || undefined;
    const schoolLevel = searchParams.get('schoolLevel') ?? 'SSS';
    const examType = searchParams.get('examType') ?? 'WASSCE';
    const format = searchParams.get('format'); // 'csv' | 'json'

    const auth = await authorizeApiRequest(req, {
      permission: 'exams.cass.export',
      scope: 'tenant',
      requestedTenantSlug,
    });

    if (!auth.ok) {
      return auth.response;
    }

    const adminClient = auth.adminClient();
    const tenantId = auth.tenantId!;

    const { data: tenantRecord } = await adminClient
      .from('tenants')
      .select('name')
      .eq('id', tenantId)
      .maybeSingle();
    const tenantName = tenantRecord?.name || 'SchoolSaaS Institution';

    const pool = getPgPool();
    let cassFormula = 'School-configured CA + Examination weighting (total 100%)';
    let caWeightLimit = 30;
    let examWeightLimit = 70;
    let academicYear = '';
    let defaultRuleId: string | null = null;
    const componentHeaders: Array<{ code: string; label: string; weight: number }> = [];
    const ruleComponentsMap = new Map<string, RuleCompDef[]>();
    const ruleMappingsMap = new Map<string, CassComponentMappingInput[]>();

    let markRows: Array<{
      id: string;
      student_id: string;
      student_name: string;
      admission_number: string | null;
      class_name: string;
      subject_name: string;
      assessment_rule_id: string | null;
      ca_score: number | null;
      exam_score: number | null;
      total_score: number | null;
      score_mode: 'legacy_aggregate' | 'components';
      components: RawComponentRow[];
    }> = [];

    if (pool) {
      // Load active default assessment rule for formula display & limits
      try {
        const ruleRes = await pool.query(
          `SELECT id, name, assignments_weight, project_weight, ca_weight, final_exam_weight
             FROM public.assessment_rules
            WHERE tenant_id = $1 AND is_active = true
            ORDER BY is_default DESC, updated_at DESC
            LIMIT 1`,
          [tenantId]
        );
        if (ruleRes.rows.length > 0) {
          const r = ruleRes.rows[0];
          defaultRuleId = String(r.id);
          const ruleCaTotal =
            Number(r.assignments_weight || 0) +
            Number(r.project_weight || 0) +
            Number(r.ca_weight || 0);
          const ruleExamTotal = Number(r.final_exam_weight || 0);
          caWeightLimit = ruleCaTotal > 0 ? ruleCaTotal : 30;
          examWeightLimit = ruleExamTotal > 0 ? ruleExamTotal : 70;

          try {
            const cRes = await pool.query(
              `SELECT code, label, category, weight, is_exam
                 FROM public.assessment_components
                WHERE tenant_id = $1 AND rule_id = $2
                ORDER BY sort_order ASC, code ASC`,
              [tenantId, r.id]
            );
            if (cRes.rows.length > 0) {
              cassFormula = cRes.rows
                .map((c) => `${c.label} (${Number(c.weight)}%)`)
                .join(' + ');
              const defs: RuleCompDef[] = [];
              for (const c of cRes.rows) {
                const code = String(c.code);
                const label = String(c.label);
                const weight = Number(c.weight);
                componentHeaders.push({ code, label, weight });
                defs.push({
                  code,
                  label,
                  weight,
                  is_exam: Boolean(c.is_exam),
                  category: String(c.category || ''),
                });
              }
              ruleComponentsMap.set(defaultRuleId, defs);
            } else {
              cassFormula = `${r.name}: ${caWeightLimit}% CA + ${examWeightLimit}% Exam`;
            }
          } catch (compErr) {
            if (!isMissingSchemaError(compErr)) throw compErr;
            cassFormula = `${r.name}: ${caWeightLimit}% CA + ${examWeightLimit}% Exam`;
          }
        }
      } catch (ruleErr) {
        if (!isMissingSchemaError(ruleErr)) throw ruleErr;
      }

      // Load current academic year name if present
      try {
        const yrRes = await pool.query(
          `SELECT name FROM public.academic_years WHERE tenant_id = $1 ORDER BY is_current DESC, start_date DESC LIMIT 1`,
          [tenantId]
        );
        if (yrRes.rows.length > 0) {
          academicYear = String(yrRes.rows[0].name || '');
        }
      } catch {
        // Leave empty if unavailable
      }

      // Query real exam_marks strictly scoped to tenant
      const marksRes = await pool.query(
        `SELECT * FROM public.exam_marks
          WHERE tenant_id = $1
          ORDER BY class_name ASC, student_name ASC, subject_name ASC`,
        [tenantId]
      );

      markRows = marksRes.rows.map((m) => ({
        id: m.id,
        student_id: String(m.student_id || ''),
        student_name: String(m.student_name || ''),
        admission_number: m.admission_number ? String(m.admission_number) : null,
        class_name: String(m.class_name || ''),
        subject_name: String(m.subject_name || ''),
        assessment_rule_id: m.assessment_rule_id ? String(m.assessment_rule_id) : null,
        ca_score: m.ca_score !== null && m.ca_score !== undefined ? Number(m.ca_score) : null,
        exam_score: m.exam_score !== null && m.exam_score !== undefined ? Number(m.exam_score) : null,
        total_score: m.total_score !== null && m.total_score !== undefined ? Number(m.total_score) : null,
        score_mode: m.score_mode === 'components' ? 'components' : 'legacy_aggregate',
        components: [],
      }));

      // Collect all referenced rule IDs for component defs & explicit CASS mappings
      const referencedRuleIds = Array.from(
        new Set(
          [
            ...(defaultRuleId ? [defaultRuleId] : []),
            ...markRows.map((m) => m.assessment_rule_id).filter((id): id is string => Boolean(id)),
          ]
        )
      );

      if (referencedRuleIds.length > 0) {
        try {
          const allCompRes = await pool.query(
            `SELECT rule_id, code, label, category, weight, is_exam
               FROM public.assessment_components
              WHERE tenant_id = $1 AND rule_id = ANY($2::uuid[])
              ORDER BY sort_order ASC, code ASC`,
            [tenantId, referencedRuleIds]
          );
          const grouped = new Map<string, RuleCompDef[]>();
          for (const c of allCompRes.rows) {
            const rid = String(c.rule_id);
            const list = grouped.get(rid) || [];
            list.push({
              code: String(c.code),
              label: String(c.label),
              weight: Number(c.weight),
              is_exam: Boolean(c.is_exam),
              category: String(c.category || ''),
            });
            grouped.set(rid, list);
          }
          for (const [rid, defs] of grouped.entries()) {
            ruleComponentsMap.set(rid, defs);
          }
        } catch (compErr) {
          if (!isMissingSchemaError(compErr)) throw compErr;
        }

        try {
          const mapRes = await pool.query(
            `SELECT rule_id, target_slot, source_component_codes, target_max_score
               FROM public.cass_component_mappings
              WHERE tenant_id = $1 AND rule_id = ANY($2::uuid[])`,
            [tenantId, referencedRuleIds]
          );
          for (const row of mapRes.rows) {
            const rid = String(row.rule_id);
            const list = ruleMappingsMap.get(rid) || [];
            list.push({
              target_slot: String(row.target_slot) as CassTargetSlot,
              source_component_codes: Array.isArray(row.source_component_codes)
                ? row.source_component_codes.map((v: unknown) => String(v))
                : [],
              target_max_score: Number(row.target_max_score) || 0,
            });
            ruleMappingsMap.set(rid, list);
          }
        } catch (mapErr) {
          // Gracefully degrade to unmapped if migration 066 hasn't been applied yet
          if (!isMissingSchemaError(mapErr)) throw mapErr;
        }
      }

      if (markRows.length > 0) {
        try {
          const markIds = markRows.map((m) => m.id);
          const compRes = await pool.query(
            `SELECT exam_mark_id, component_code, component_label, category,
                    is_exam, raw_score, max_score, weight, weighted_score, sort_order
               FROM public.exam_mark_components
              WHERE tenant_id = $1 AND exam_mark_id = ANY($2::uuid[])
              ORDER BY sort_order ASC, component_code ASC`,
            [tenantId, markIds]
          );
          const byMark = new Map<string, RawComponentRow[]>();
          const seenHeaderCodes = new Set(componentHeaders.map((h) => h.code));

          for (const c of compRes.rows) {
            const code = String(c.component_code);
            const row: RawComponentRow = {
              exam_mark_id: c.exam_mark_id,
              component_code: code,
              component_label: String(c.component_label),
              category: String(c.category),
              is_exam: Boolean(c.is_exam),
              raw_score: c.raw_score !== null && c.raw_score !== undefined ? Number(c.raw_score) : null,
              max_score: Number(c.max_score) || 0,
              weight: Number(c.weight) || 0,
              weighted_score:
                c.weighted_score !== null && c.weighted_score !== undefined
                  ? Number(c.weighted_score)
                  : null,
              sort_order: Number(c.sort_order) || 0,
            };
            const list = byMark.get(row.exam_mark_id) || [];
            list.push(row);
            byMark.set(row.exam_mark_id, list);

            if (!seenHeaderCodes.has(code)) {
              seenHeaderCodes.add(code);
              componentHeaders.push({
                code,
                label: row.component_label,
                weight: row.weight,
              });
            }
          }

          for (const m of markRows) {
            m.components = byMark.get(m.id) || [];
          }
        } catch (compErr) {
          if (!isMissingSchemaError(compErr)) throw compErr;
        }
      }
    } else {
      const { data: supaMarks, error } = await adminClient
        .from('exam_marks')
        .select('*')
        .eq('tenant_id', tenantId)
        .order('student_name', { ascending: true });
      if (error && !isMissingSchemaError(error)) throw error;
      markRows = (supaMarks || []).map((m: any) => ({
        id: m.id,
        student_id: String(m.student_id || ''),
        student_name: String(m.student_name || ''),
        admission_number: m.admission_number ? String(m.admission_number) : null,
        class_name: String(m.class_name || ''),
        subject_name: String(m.subject_name || ''),
        assessment_rule_id: m.assessment_rule_id ? String(m.assessment_rule_id) : null,
        ca_score: m.ca_score !== null && m.ca_score !== undefined ? Number(m.ca_score) : null,
        exam_score: m.exam_score !== null && m.exam_score !== undefined ? Number(m.exam_score) : null,
        total_score: m.total_score !== null && m.total_score !== undefined ? Number(m.total_score) : null,
        score_mode: 'legacy_aggregate',
        components: [],
      }));
    }

    // Validate each referenced rule's explicit CASS mapping once
    const ruleMappingValidation = new Map<
      string,
      ReturnType<typeof validateCassMapping>
    >();
    const getRuleValidation = (ruleId: string | null) => {
      if (!ruleId) {
        return {
          valid: false,
          status: 'unmapped' as const,
          errors: ['No assessment scheme is linked to this mark or set as school default.'],
        };
      }
      const cached = ruleMappingValidation.get(ruleId);
      if (cached) return cached;
      const ruleComps = ruleComponentsMap.get(ruleId) || [];
      const ruleMaps = ruleMappingsMap.get(ruleId) || [];
      const res = validateCassMapping(ruleComps, ruleMaps);
      ruleMappingValidation.set(ruleId, res);
      return res;
    };

    const rows = markRows.map((m) => {
      const hasRealComponents = m.score_mode === 'components' && m.components.length > 0;
      const compMap = new Map(m.components.map((c) => [c.component_code.toUpperCase(), c]));
      const componentValues: Record<string, number | null> = {};
      for (const h of componentHeaders) {
        const found = compMap.get(h.code.toUpperCase());
        componentValues[h.code] =
          hasRealComponents && found ? found.weighted_score : null;
      }

      const caTotal = round2(Number(m.ca_score ?? 0));
      const exam = round2(Number(m.exam_score ?? 0));
      const totalScore = round2(
        m.total_score !== null ? Number(m.total_score) : caTotal + exam
      );
      const gradeInfo = getWaecGrade(totalScore);

      // Fail-closed explicit CASS slot projection: never guess or invent CA1/CA2/CA3 values.
      let realCa1: number | null = null;
      let realCa2: number | null = null;
      let realCa3: number | null = null;
      let mappedExam: number | null = null;
      let mappingStatus: 'mapped' | 'unmapped' | 'invalid' | 'legacy_aggregate' = 'legacy_aggregate';
      let mappingErrors: string[] = [];

      if (hasRealComponents) {
        const effectiveRuleId = m.assessment_rule_id || defaultRuleId;
        const validation = getRuleValidation(effectiveRuleId);
        if (validation.valid && effectiveRuleId) {
          const ruleMaps = ruleMappingsMap.get(effectiveRuleId) || [];
          const projected = mapComponentScoresToCass(m.components, ruleMaps);
          realCa1 = projected.ca1;
          realCa2 = projected.ca2;
          realCa3 = projected.ca3;
          mappedExam = projected.exam;
          if (projected.complete) {
            mappingStatus = 'mapped';
          } else {
            mappingStatus = 'invalid';
            mappingErrors = [
              'One or more mapped component scores are missing for this student.',
            ];
          }
        } else {
          mappingStatus = validation.status;
          mappingErrors = validation.errors;
        }
      }

      return {
        indexNo: m.admission_number || m.student_id,
        name: m.student_name,
        gender: '',
        stream: `${m.class_name} • ${m.subject_name}`,
        subjectName: m.subject_name,
        className: m.class_name,
        ca1: realCa1,
        ca2: realCa2,
        ca3: realCa3,
        mappedExam,
        components: componentValues,
        caTotal,
        exam,
        totalScore,
        caWeightLimit,
        examWeightLimit,
        breakdownSource: hasRealComponents ? 'components' : 'legacy_aggregate',
        mappingStatus,
        mappingErrors,
        grade: gradeInfo.grade,
        points: gradeInfo.points,
        remark: gradeInfo.remark,
        isCompliant:
          caTotal <= caWeightLimit + 0.01 &&
          exam <= examWeightLimit + 0.01 &&
          totalScore <= 100.01,
      };
    });

    const unmappedCount = rows.filter((r) => r.mappingStatus === 'unmapped').length;
    const invalidMappingCount = rows.filter((r) => r.mappingStatus === 'invalid').length;

    if (format === 'csv') {
      const dynamicCols = componentHeaders.map((h) =>
        csvCell(`${h.code}_${h.weight}`)
      );
      const csvHeader =
        [
          'INDEX_NO',
          'CANDIDATE_NAME',
          'CLASS_SUBJECT',
          'BREAKDOWN_SOURCE',
          'MAPPING_STATUS',
          'CASS_CA1_10',
          'CASS_CA2_10',
          'CASS_CA3_10',
          'CASS_EXAM_70',
          ...dynamicCols,
          `CA_TOTAL_${caWeightLimit}`,
          `EXAM_${examWeightLimit}`,
          'FINAL_SCORE_100',
          'WAEC_GRADE',
          'GRADE_POINTS',
          'REMARK',
        ].join(',') + '\n';

      const csvBody = rows
        .map((r) => {
          const dynamicVals = componentHeaders.map((h) =>
            csvCell(r.components[h.code] ?? '')
          );
          return [
            csvCell(r.indexNo),
            csvCell(r.name),
            csvCell(r.stream),
            csvCell(r.breakdownSource),
            csvCell(r.mappingStatus),
            csvCell(r.ca1 ?? ''),
            csvCell(r.ca2 ?? ''),
            csvCell(r.ca3 ?? ''),
            csvCell(r.mappedExam ?? ''),
            ...dynamicVals,
            csvCell(r.caTotal),
            csvCell(r.exam),
            csvCell(r.totalScore),
            csvCell(r.grade),
            csvCell(r.points),
            csvCell(r.remark),
          ].join(',');
        })
        .join('\n');

      const safeExam = examType.replace(/[^A-Za-z0-9_-]/g, '');
      const safeLevel = schoolLevel.replace(/[^A-Za-z0-9_-]/g, '');
      const safeYear = (academicYear || 'export').replace(/[^A-Za-z0-9_-]/g, '_');

      return new NextResponse(csvHeader + csvBody, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="MBSSE_CASS_${safeExam}_${safeLevel}_${safeYear}.csv"`,
        },
      });
    }

    return NextResponse.json({
      success: true,
      data: {
        tenantName,
        schoolLevel,
        examType,
        academicYear: academicYear || 'Current',
        cassFormula,
        caWeightLimit,
        examWeightLimit,
        componentHeaders,
        candidateCount: rows.length,
        compliantCount: rows.filter((r) => r.isCompliant).length,
        legacyAggregateCount: rows.filter((r) => r.breakdownSource === 'legacy_aggregate').length,
        unmappedCount,
        invalidMappingCount,
        hasErrors: rows.some((r) => !r.isCompliant) || invalidMappingCount > 0,
        rows,
      },
    });
  } catch (err: any) {
    console.error('[CASS Export GET]', err);
    return apiError(err.message || 'Failed to generate CASS export', 'INTERNAL_ERROR', 500);
  }
}

// POST: Record CASS export batch for authorized tenant
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { tenantSlug, schoolLevel, academicYear, term, examType, candidateCount, exportFilename } =
      body;

    const auth = await authorizeApiRequest(req, {
      permission: 'exams.cass.export',
      scope: 'tenant',
      requestedTenantSlug: tenantSlug || undefined,
    });

    if (!auth.ok) {
      return auth.response;
    }

    const adminClient = auth.adminClient();
    const tenantId = auth.tenantId!;

    const parsedCount = Math.max(0, Math.floor(Number(candidateCount) || 0));

    // Force tenant_id to authorized tenant (client-supplied body tenant is ignored)
    const { data: batch, error } = await adminClient
      .from('sl_cass_export_batches')
      .insert({
        tenant_id: tenantId,
        school_level: schoolLevel ?? 'SSS',
        academic_year: academicYear ?? 'Current',
        term: term ?? 'Term 3',
        exam_type: examType ?? 'WASSCE',
        candidate_count: parsedCount,
        verified_count: parsedCount,
        export_filename: exportFilename ?? 'MBSSE_CASS_Export.csv',
      })
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ success: true, data: { batch } });
  } catch (err: any) {
    console.error('[CASS Export POST]', err);
    return apiError(err.message || 'Failed to record CASS batch', 'INTERNAL_ERROR', 500);
  }
}
