'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams } from 'next/navigation';
import {
  Upload,
  Download,
  QrCode,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  Printer,
  RefreshCw,
} from 'lucide-react';
import {
  bulkImportParents,
  bulkLinkParentsByIdentifiers,
  getGatePassRoster,
  type BulkParentImportRow,
  type ParentGatePassRecord,
} from '@/lib/actions/parents';

function parseCsvLines(raw: string): string[][] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) =>
      line
        .split(',')
        .map((cell) => cell.trim().replace(/^"(.*)"$/, '$1')),
    );
}

function downloadCsvFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function BulkOperationsPage() {
  const params = useParams();
  const tenant = String(params.tenant || '');

  const [selectedOperation, setSelectedOperation] = useState<'import' | 'link' | 'ids'>('import');

  // Import Parents CSV state
  const importFileRef = useRef<HTMLInputElement>(null);
  const [importCsvText, setImportCsvText] = useState(
    'first_name,last_name,phone,email,occupation,address\n',
  );
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{
    inserted: number;
    skipped: number;
    errors: string[];
  } | null>(null);

  // Bulk Link CSV state
  const linkFileRef = useRef<HTMLInputElement>(null);
  const [linkCsvText, setLinkCsvText] = useState(
    'parent_phone_or_email,student_admission_number,relationship\n',
  );
  const [linking, setLinking] = useState(false);
  const [linkResult, setLinkResult] = useState<{
    linked: number;
    skipped: number;
    errors: string[];
  } | null>(null);

  // Gate pass roster state
  const [gatePasses, setGatePasses] = useState<ParentGatePassRecord[]>([]);
  const [schoolName, setSchoolName] = useState('School');
  const [loadingPasses, setLoadingPasses] = useState(false);
  const [passSearch, setPassSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadGatePasses = useCallback(async () => {
    if (!tenant) return;
    setLoadingPasses(true);
    setError(null);
    const res = await getGatePassRoster(tenant);
    if (!res.success) {
      setError(res.error || 'Failed to load gate pass roster.');
    } else {
      setGatePasses(res.data);
      setSchoolName(res.schoolName || 'School');
    }
    setLoadingPasses(false);
  }, [tenant]);

  useEffect(() => {
    if (selectedOperation !== 'ids') return;
    const timer = setTimeout(() => {
      void loadGatePasses();
    }, 0);
    return () => clearTimeout(timer);
  }, [selectedOperation, loadGatePasses]);

  const handleCsvFileRead = async (
    file: File | undefined,
    setter: (val: string) => void,
  ) => {
    if (!file) return;
    const text = await file.text();
    setter(text);
  };

  const handleRunImport = async () => {
    setError(null);
    setImportResult(null);
    const grid = parseCsvLines(importCsvText);
    if (grid.length === 0) {
      setError('Paste or upload at least one parent row before importing.');
      return;
    }

    const firstLower = grid[0].map((c) => c.toLowerCase());
    const hasHeader =
      firstLower.includes('first_name') ||
      firstLower.includes('firstname') ||
      firstLower.includes('phone');
    const dataRows = hasHeader ? grid.slice(1) : grid;

    const payload: BulkParentImportRow[] = dataRows.map((cols) => ({
      firstName: cols[0] || '',
      lastName: cols[1] || '',
      phone: cols[2] || '',
      email: cols[3] || undefined,
      occupation: cols[4] || undefined,
      address: cols[5] || undefined,
    }));

    if (payload.length === 0) {
      setError('No data rows detected beneath header.');
      return;
    }

    setImporting(true);
    const res = await bulkImportParents(tenant, payload);
    setImporting(false);
    setImportResult({
      inserted: res.insertedCount,
      skipped: res.skippedCount,
      errors: res.errors,
    });
  };

  const handleRunBulkLink = async () => {
    setError(null);
    setLinkResult(null);
    const grid = parseCsvLines(linkCsvText);
    if (grid.length === 0) {
      setError('Paste or upload at least one linking row before processing.');
      return;
    }

    const firstLower = grid[0].map((c) => c.toLowerCase());
    const hasHeader =
      firstLower[0]?.includes('parent') || firstLower[1]?.includes('student') || firstLower[1]?.includes('admission');
    const dataRows = hasHeader ? grid.slice(1) : grid;

    const payload = dataRows.map((cols) => ({
      parentPhoneOrEmail: cols[0] || '',
      studentAdmissionNo: cols[1] || '',
      relationship: cols[2] || 'Guardian',
    }));

    if (payload.length === 0) {
      setError('No linking rows detected beneath header.');
      return;
    }

    setLinking(true);
    const res = await bulkLinkParentsByIdentifiers(tenant, payload);
    setLinking(false);
    setLinkResult({
      linked: res.linkedCount,
      skipped: res.skippedCount,
      errors: res.errors,
    });
  };

  const filteredPasses = gatePasses.filter((gp) => {
    const q = passSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      gp.parentName.toLowerCase().includes(q) ||
      gp.passCode.toLowerCase().includes(q) ||
      gp.phone.toLowerCase().includes(q) ||
      gp.childrenNames.some((c) => c.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <div className="print:hidden">
        <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">Bulk Operations Center</h1>
        <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
          Import parent CSV rosters, bulk-link parents to student admission numbers, or print verified gate pickup passes.
        </p>
      </div>

      <div className="glass-card p-1 flex flex-wrap gap-1 w-fit print:hidden">
        {(
          [
            { id: 'import', label: 'Import Parents CSV' },
            { id: 'link', label: 'Link Parents to Students' },
            { id: 'ids', label: 'Printable Gate Passes' },
          ] as const
        ).map((op) => (
          <button
            key={op.id}
            onClick={() => {
              setSelectedOperation(op.id);
              setError(null);
            }}
            className={`px-4 py-2 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all ${
              selectedOperation === op.id
                ? 'bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.2)]'
                : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
            }`}
          >
            {op.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs font-semibold flex items-center gap-2 print:hidden">
          <ShieldAlert className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {selectedOperation === 'import' && (
            <div className="glass-card p-5 space-y-4 border border-[hsl(var(--border))]">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-[hsl(var(--border))]">
                <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                  Import Parents CSV
                </h3>
                <button
                  onClick={() =>
                    downloadCsvFile(
                      'parents_import_template.csv',
                      'first_name,last_name,phone,email,occupation,address\nGrace,Okafor,+2348035550199,grace.okafor@example.com,Accountant,14 Independence Way\n',
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
                >
                  <Download className="w-3.5 h-3.5" /> Download CSV Template
                </button>
              </div>

              <p className="text-xs text-[hsl(var(--text-secondary))]">
                Upload a CSV file or paste comma-separated rows matching{' '}
                <code className="font-mono text-[hsl(var(--text-primary))]">
                  first_name, last_name, phone, email, occupation, address
                </code>
                .
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={importFileRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => void handleCsvFileRead(e.target.files?.[0], setImportCsvText)}
                />
                <button
                  type="button"
                  onClick={() => importFileRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-lg text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--border)/0.4)]"
                >
                  <Upload className="w-3.5 h-3.5" /> Choose CSV File
                </button>
                <span className="text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
                  {Math.max(0, parseCsvLines(importCsvText).length - 1)} row(s) below header
                </span>
              </div>

              <textarea
                rows={7}
                value={importCsvText}
                onChange={(e) => setImportCsvText(e.target.value)}
                className="w-full p-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] font-mono text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              />

              <button
                type="button"
                disabled={importing}
                onClick={() => void handleRunImport()}
                className="w-full py-2.5 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-95 transition-opacity disabled:opacity-50"
              >
                {importing ? 'Importing Parent Records...' : 'Import Parent Records'}
              </button>

              {importResult && (
                <div className="p-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.5)] space-y-2 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-emerald-500">
                    <CheckCircle2 className="w-4 h-4" />
                    <span className="tabular-nums">
                      Inserted {importResult.inserted} parent(s), skipped {importResult.skipped}.
                    </span>
                  </div>
                  {importResult.errors.length > 0 && (
                    <ul className="space-y-1 text-rose-500 max-h-36 overflow-y-auto pt-1">
                      {importResult.errors.map((err, i) => (
                        <li key={i}>• {err}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {selectedOperation === 'link' && (
            <div className="glass-card p-5 space-y-4 border border-[hsl(var(--border))]">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-[hsl(var(--border))]">
                <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                  Bulk Link Relationships
                </h3>
                <button
                  onClick={() =>
                    downloadCsvFile(
                      'parent_student_link_template.csv',
                      'parent_phone_or_email,student_admission_number,relationship\n+2348035550199,ADM-2026-001,Mother\n',
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
                >
                  <Download className="w-3.5 h-3.5" /> Download Link Template
                </button>
              </div>

              <p className="text-xs text-[hsl(var(--text-secondary))]">
                Match existing parents by phone or email to active students by admission number:{' '}
                <code className="font-mono text-[hsl(var(--text-primary))]">
                  parent_phone_or_email, student_admission_number, relationship
                </code>
                .
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={linkFileRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => void handleCsvFileRead(e.target.files?.[0], setLinkCsvText)}
                />
                <button
                  type="button"
                  onClick={() => linkFileRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-lg text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--border)/0.4)]"
                >
                  <Upload className="w-3.5 h-3.5" /> Choose Mapping CSV
                </button>
                <span className="text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
                  {Math.max(0, parseCsvLines(linkCsvText).length - 1)} mapping row(s)
                </span>
              </div>

              <textarea
                rows={7}
                value={linkCsvText}
                onChange={(e) => setLinkCsvText(e.target.value)}
                className="w-full p-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] font-mono text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              />

              <button
                type="button"
                disabled={linking}
                onClick={() => void handleRunBulkLink()}
                className="w-full py-2.5 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-95 transition-opacity disabled:opacity-50"
              >
                {linking ? 'Linking Parent-Student Records...' : 'Link Parent-Student Relationships'}
              </button>

              {linkResult && (
                <div className="p-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.5)] space-y-2 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-emerald-500">
                    <CheckCircle2 className="w-4 h-4" />
                    <span className="tabular-nums">
                      Linked {linkResult.linked} relationship(s), skipped {linkResult.skipped}.
                    </span>
                  </div>
                  {linkResult.errors.length > 0 && (
                    <ul className="space-y-1 text-rose-500 max-h-36 overflow-y-auto pt-1">
                      {linkResult.errors.map((err, i) => (
                        <li key={i}>• {err}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {selectedOperation === 'ids' && (
            <div className="glass-card p-5 space-y-4 border border-[hsl(var(--border))]">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-[hsl(var(--border))] print:hidden">
                <div>
                  <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                    Printable Parent Pickup Gate Passes
                  </h3>
                  <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
                    Active parents linked to {schoolName} with verified pickup codes.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void loadGatePasses()}
                    disabled={loadingPasses}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingPasses ? 'animate-spin' : ''}`} />
                    Reload
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    disabled={filteredPasses.length === 0}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print Gate Passes ({filteredPasses.length})
                  </button>
                </div>
              </div>

              <input
                type="text"
                value={passSearch}
                onChange={(e) => setPassSearch(e.target.value)}
                placeholder="Filter passes by parent name, code, phone, or student..."
                className="w-full h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))] print:hidden"
              />

              {loadingPasses ? (
                <p className="text-xs text-[hsl(var(--text-tertiary))] py-8 text-center">
                  Loading verified gate pass roster...
                </p>
              ) : filteredPasses.length === 0 ? (
                <p className="text-xs text-[hsl(var(--text-tertiary))] py-8 text-center">
                  No active parent contacts available for gate pass generation.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {filteredPasses.map((gp) => (
                    <div
                      key={gp.parentId}
                      className="p-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] space-y-2 break-inside-avoid"
                    >
                      <div className="flex items-start justify-between gap-2 border-b border-[hsl(var(--border)/0.6)] pb-2">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                            {schoolName} · Authorized Pickup Pass
                          </p>
                          <p className="text-sm font-bold text-[hsl(var(--text-primary))] mt-0.5">
                            {gp.parentName}
                          </p>
                        </div>
                        <QrCode className="w-6 h-6 text-[hsl(var(--accent))] flex-shrink-0" />
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-bold text-[hsl(var(--accent))]">{gp.passCode}</span>
                        <span className="tabular-nums text-[hsl(var(--text-secondary))]">{gp.phone || '—'}</span>
                      </div>
                      <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                        Authorized Wards:{' '}
                        <span className="text-[hsl(var(--text-primary))] font-medium">
                          {gp.childrenNames.length > 0 ? gp.childrenNames.join(', ') : 'No active ward linked'}
                        </span>
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="glass-card p-5 space-y-4 h-fit text-xs text-[hsl(var(--text-secondary))] border border-[hsl(var(--border))] print:hidden">
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
            Validation Rules
          </h3>
          <div className="space-y-3">
            <div className="flex gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0" />
              <div>
                <p className="font-semibold text-[hsl(var(--text-primary))]">Duplicate Protection</p>
                <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
                  Bulk parent imports automatically skip rows whose phone number or email already exists for this school.
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 flex-shrink-0" />
              <div>
                <p className="font-semibold text-[hsl(var(--text-primary))]">Exact Admission Matching</p>
                <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
                  Relationship linking matches student admission numbers case-insensitively inside your school tenant only.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
