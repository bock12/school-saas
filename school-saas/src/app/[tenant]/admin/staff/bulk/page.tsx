'use client';

import Papa from 'papaparse';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Upload, Download, QrCode, AlertTriangle, FileSpreadsheet,
  CheckCircle2, Loader2, Printer, CreditCard, RefreshCw, ExternalLink
} from 'lucide-react';
import { HCMHeader } from '../_components/hcm-header';
import {
  getStaffDirectoryWorkspace,
  bulkImportStaff,
  type StaffDirectoryEntry,
} from '@/lib/actions/staff-hcm';
import {
  bulkIssueStaffIdCardsAction,
  getStaffIdCardConfigAction,
  getStaffIdCardSummariesAction,
} from '@/lib/actions/staff-id-card';
import {
  buildDefaultStaffIdCardConfig,
  type StaffIdCardConfig,
  type StaffIdCardSchoolInfo,
  type StaffIdCardSummary,
} from '@/lib/types/staff-id-card';
import { downloadBulkStaffCr80Pdf } from '@/components/shared/staff-id-card/staff-cr80-export';
import {
  StaffIdCardModal,
  staffEntryToIdCardData,
} from '../_components/staff-id-card-modal';

export default function StaffBulkOperationsPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedOperation, setSelectedOperation] = useState<'import' | 'ids'>('import');
  const [staff, setStaff] = useState<StaffDirectoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [summaries, setSummaries] = useState<Record<string, StaffIdCardSummary>>({});
  const [school, setSchool] = useState<StaffIdCardSchoolInfo>({
    name: tenant.replace(/-/g, ' ').toUpperCase(),
    slug: tenant,
  });
  const [config, setConfig] = useState<StaffIdCardConfig>(() => buildDefaultStaffIdCardConfig());
  const [issuingAll, setIssuingAll] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [previewEntry, setPreviewEntry] = useState<StaffDirectoryEntry | null>(null);

  const loadRoster = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    const [res, cfgRes, sumRes] = await Promise.all([
      getStaffDirectoryWorkspace(tenant),
      getStaffIdCardConfigAction(tenant),
      getStaffIdCardSummariesAction(tenant),
    ]);
    if (res.success) setStaff(res.data.staff);
    if (cfgRes.success && cfgRes.config) setConfig(cfgRes.config);
    if (cfgRes.success && cfgRes.school) setSchool(cfgRes.school);
    if (sumRes.success) setSummaries(sumRes.summaries);
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadRoster();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadRoster]);

  const handleDownloadTemplate = () => {
    const csv = [
      'full_name,email,phone,position,department,category',
      'Jane Smith,jane.smith@school.edu,+1 555-0100,Mathematics Teacher,Mathematics,teaching',
      'Samuel Boateng,s.boateng@school.edu,+1 555-0101,Accountant,Finance,support',
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `staff-import-template.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setErrorMsg(null);
    setImportStatus(null);

    try {
      const text = await file.text();
      const parsed = Papa.parse<Record<string, string>>(text, {
        header: true,
        skipEmptyLines: true,
        transformHeader: (h) => h.trim().toLowerCase(),
      });

      if (parsed.errors.length > 0 && parsed.data.length === 0) {
        setErrorMsg(`CSV parse error: ${parsed.errors[0].message}`);
        setImporting(false);
        return;
      }

      const fields = (parsed.meta.fields ?? []).map((f) => f.trim().toLowerCase());
      if (!fields.includes('full_name')) {
        setErrorMsg('CSV must contain a "full_name" column.');
        setImporting(false);
        return;
      }

      const rows = parsed.data.map((record) => {
        const catRaw = (record.category ?? 'teaching').trim().toLowerCase();
        return {
          fullName: (record.full_name ?? '').trim(),
          email: record.email?.trim() || undefined,
          phone: record.phone?.trim() || undefined,
          position: record.position?.trim() || undefined,
          department: record.department?.trim() || undefined,
          category: catRaw === 'support' ? ('support' as const) : ('teaching' as const),
        };
      });

      if (rows.length === 0) {
        setErrorMsg('CSV must include a header row and at least one staff row.');
        setImporting(false);
        return;
      }

      const res = await bulkImportStaff(tenant, rows);
      if (!res.success) {
        setErrorMsg(res.error || 'Import failed.');
      } else {
        setImportStatus(`Imported ${res.imported} employee records (${res.skipped} skipped as duplicates/blank).`);
        await loadRoster();
      }
    } catch {
      setErrorMsg('Unable to parse CSV file.');
    }

    setImporting(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <HCMHeader
        title="Bulk Operations Center"
        subtitle="Batch import employee rosters via CSV or print formatted staff ID cards from the live roster."
        badge={`${staff.length} Staff Eligible`}
      />

      <div className="flex items-center gap-1 bg-[hsl(var(--bg-secondary))] p-1 rounded-2xl border border-[hsl(var(--border))] w-fit print:hidden">
        {[
          { id: 'import' as const, label: 'Import Staff CSV', icon: FileSpreadsheet },
          { id: 'ids' as const, label: 'Bulk ID Cards Generator', icon: QrCode },
        ].map((op) => (
          <button
            key={op.id}
            type="button"
            onClick={() => setSelectedOperation(op.id)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              selectedOperation === op.id
                ? 'bg-[hsl(var(--accent))] text-white shadow-md shadow-[hsl(var(--accent)/0.25)]'
                : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]'
            }`}
          >
            <op.icon className="w-4 h-4" />
            <span>{op.label}</span>
          </button>
        ))}
      </div>

      {importStatus && (
        <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{importStatus}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          {selectedOperation === 'import' && (
            <div className="glass-card p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] space-y-5 shadow-sm">
              <div>
                <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">Import Staff CSV Spreadsheet</h3>
                <p className="text-xs text-[hsl(var(--text-secondary))] mt-1">
                  Upload a CSV file containing staff records to validate columns and insert employee entries.
                </p>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="hidden"
              />

              <div className="border-2 border-dashed border-[hsl(var(--border))] hover:border-[hsl(var(--accent))] p-8 sm:p-12 rounded-2xl text-center space-y-3 transition-colors bg-[hsl(var(--bg-tertiary)/0.4)]">
                <div className="w-12 h-12 rounded-2xl bg-[hsl(var(--accent)/0.1)] text-[hsl(var(--accent))] flex items-center justify-center mx-auto">
                  {importing ? <Loader2 className="w-6 h-6 animate-spin" /> : <Upload className="w-6 h-6" />}
                </div>
                <div>
                  <p className="text-sm font-bold text-[hsl(var(--text-primary))]">Select your CSV roster file</p>
                  <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">Supports UTF-8 .csv files up to 500 rows per batch</p>
                </div>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2 bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl text-xs font-bold text-[hsl(var(--text-primary))] transition-colors shadow-sm cursor-pointer"
                >
                  {importing ? 'Importing...' : 'Browse CSV File'}
                </button>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))]">
                <div>
                  <p className="text-xs font-bold text-[hsl(var(--text-primary))]">Download Standard Roster Template</p>
                  <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
                    Required column headers: full_name, email, phone, position, department, category.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Template
                </button>
              </div>
            </div>
          )}

          {selectedOperation === 'ids' && (
            <div className="glass-card p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] space-y-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">CR80 Bulk Staff ID Cards Generator</h3>
                  <p className="text-xs text-[hsl(var(--text-secondary))] mt-1">
                    Issue official serialized badges and download a print-ready A4 CR80 cut-sheet PDF for all {staff.length} staff members.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 print:hidden">
                  <button
                    type="button"
                    disabled={loading || issuingAll || staff.length === 0}
                    onClick={async () => {
                      setIssuingAll(true);
                      setErrorMsg(null);
                      setImportStatus(null);
                      const res = await bulkIssueStaffIdCardsAction(tenant, {
                        staff: staff.map((s) => ({ id: s.id, source: s.source, employeeId: s.employeeId })),
                        orientation: config.activeOrientation,
                      });
                      if (res.success) {
                        setSummaries((prev) => ({ ...prev, ...res.cards }));
                        setImportStatus(`Issued ${res.issuedCount} staff ID badge(s) (${res.skippedCount} already active / skipped).`);
                      } else {
                        setErrorMsg(res.error || 'Bulk issuance failed.');
                      }
                      setIssuingAll(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold shadow-sm cursor-pointer"
                  >
                    {issuingAll ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                    <span>Issue All Serials</span>
                  </button>
                  <button
                    type="button"
                    disabled={loading || exportingPdf || staff.length === 0}
                    onClick={async () => {
                      setExportingPdf(true);
                      setErrorMsg(null);
                      try {
                        await downloadBulkStaffCr80Pdf({
                          staffList: staff.map((s) => staffEntryToIdCardData(s, summaries[s.id])),
                          school,
                          config,
                          orientation: config.activeOrientation,
                        });
                        setImportStatus(`Downloaded A4 CR80 print sheet for ${staff.length} staff member(s).`);
                      } catch (err) {
                        setErrorMsg(err instanceof Error ? err.message : 'PDF export failed.');
                      }
                      setExportingPdf(false);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 disabled:opacity-50 text-white text-xs font-bold shadow-md cursor-pointer"
                  >
                    {exportingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
                    <span>Export A4 PDF ({staff.length})</span>
                  </button>
                  <Link
                    href={`/${tenant}/admin/staff/id-cards`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] text-xs font-bold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Full ID Hub
                  </Link>
                </div>
              </div>

              {loading ? (
                <div className="py-10 flex justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-[hsl(var(--accent))]" />
                </div>
              ) : staff.length === 0 ? (
                <p className="text-xs text-[hsl(var(--text-tertiary))] py-8 text-center">No staff records available for ID card printing.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {staff.slice(0, 24).map((s) => {
                    const sum = summaries[s.id];
                    return (
                      <div key={s.id} className="p-4 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.5)] flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-[hsl(var(--accent)/0.15)] text-[hsl(var(--accent))] flex items-center justify-center font-black text-xs shrink-0">
                            {s.avatarInitials}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[hsl(var(--text-primary))] truncate">{s.name}</p>
                            <p className="text-[11px] text-[hsl(var(--text-secondary))] truncate">{s.position} • {s.department}</p>
                            <p className="text-[10px] font-mono text-[hsl(var(--accent))]">
                              {sum ? `${sum.cardSerial} (${sum.effectiveStatus})` : s.employeeId}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPreviewEntry(s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[hsl(var(--accent)/0.12)] hover:bg-[hsl(var(--accent))] text-[hsl(var(--accent))] hover:text-white text-[11px] font-bold shrink-0 cursor-pointer"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          Card
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 space-y-4 print:hidden">
          <div className="glass-card p-5 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] space-y-3.5 shadow-sm">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[hsl(var(--text-secondary))] pb-2 border-b border-[hsl(var(--border))]">
              Bulk Safety &amp; Compliance
            </h3>
            <div className="space-y-3 text-xs text-[hsl(var(--text-secondary))]">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-[hsl(var(--text-primary))]">Role Mapping Safeguard</p>
                  <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5 leading-snug">
                    Newly imported employees do not receive portal login credentials until role assignment is provisioned.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5 pt-2 border-t border-[hsl(var(--border))]">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-[hsl(var(--text-primary))]">Unique ID Enforcement</p>
                  <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5 leading-snug">
                    Duplicate email addresses in the same school are skipped automatically before database insertion.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <StaffIdCardModal
        isOpen={Boolean(previewEntry)}
        onClose={() => setPreviewEntry(null)}
        tenantSlug={tenant}
        staff={previewEntry ? staffEntryToIdCardData(previewEntry, summaries[previewEntry.id]) : null}
        initialSchool={school}
        initialConfig={config}
        onIssuedOrUpdated={(staffId, summary) => {
          setSummaries((prev) => {
            const next = { ...prev };
            if (summary) next[staffId] = summary;
            else delete next[staffId];
            return next;
          });
        }}
      />
    </div>
  );
}
