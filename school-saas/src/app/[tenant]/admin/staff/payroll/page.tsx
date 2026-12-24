'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams } from 'next/navigation';
import { DollarSign, Search, Download, X, Loader2, AlertCircle } from 'lucide-react';
import { HCMHeader } from '../_components/hcm-header';
import {
  getStaffPayrollWorkspace,
  upsertStaffPayrollProfile,
  type PayrollProfileRow,
} from '@/lib/actions/staff-hcm';

export default function PayrollIntegrationPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [rows, setRows] = useState<PayrollProfileRow[]>([]);
  const [staffOptions, setStaffOptions] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [scale, setScale] = useState('');
  const [payrollNo, setPayrollNo] = useState('');
  const [baseSalary, setBaseSalary] = useState('');
  const [bank, setBank] = useState('');

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await getStaffPayrollWorkspace(tenant);
    if (!res.success) {
      setErrorMsg(res.error || 'Failed to load payroll profiles.');
    } else {
      setRows(res.rows);
      setStaffOptions(res.staffOptions);
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.dept.toLowerCase().includes(q) ||
        p.payrollNo.toLowerCase().includes(q) ||
        p.scale.toLowerCase().includes(q),
    );
  }, [rows, search]);

  const configuredCount = useMemo(
    () => rows.filter((r) => r.scale !== 'Unassigned').length,
    [rows],
  );

  const handleExportCsv = () => {
    const headers = ['Staff Member', 'Employee ID', 'Department', 'Salary Scale', 'Payroll Number', 'Base Salary', 'Payment Destination', 'Status'];
    const csvSafe = (val: unknown) => {
      const s = String(val ?? '');
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const lines = [
      headers.join(','),
      ...filtered.map((r) =>
        [r.name, r.employeeId, r.dept, r.scale, r.payrollNo, r.baseSalary, r.bank, r.status]
          .map(csvSafe)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `staff-payroll-${tenant}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openModalForRow = (row?: PayrollProfileRow) => {
    const targetId = row?.staffId || staffOptions[0]?.id || '';
    setSelectedStaffId(targetId);
    setScale(row && row.scale !== 'Unassigned' ? row.scale : '');
    setPayrollNo(row?.payrollNo || '');
    setBaseSalary(row && row.baseSalary !== 'Not configured' ? row.baseSalary : '');
    setBank(row && row.bank !== 'Pending Setup' ? row.bank : '');
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await upsertStaffPayrollProfile(tenant, {
      staffId: selectedStaffId,
      scale,
      payrollNo,
      baseSalary,
      bank,
    });
    if (!res.success) {
      setErrorMsg(res.error || 'Failed to save salary scale.');
      setSaving(false);
      return;
    }
    setIsModalOpen(false);
    setSaving(false);
    await loadData();
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <HCMHeader
        title="Payroll & Compensation Profiles"
        subtitle="Manage employee compensation structures, salary grade assignments, and bank ledger records."
        badge={`${configuredCount} / ${rows.length} Configured`}
        actionButton={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-50 text-xs font-bold transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              <span>Export Payroll Sheet</span>
            </button>
            <button
              type="button"
              onClick={() => openModalForRow()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs font-bold shadow-md shadow-[hsl(var(--accent)/0.2)] transition-all cursor-pointer"
            >
              <DollarSign className="w-4 h-4" />
              <span>Configure Salary Scale</span>
            </button>
          </div>
        }
      />

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] shadow-sm">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            placeholder="Search payroll profiles by employee, payroll number, or department..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
          />
        </div>
      </div>

      {loading ? (
        <div className="glass-card p-12 rounded-2xl border border-[hsl(var(--border))] flex flex-col items-center justify-center gap-3 text-[hsl(var(--text-tertiary))]">
          <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--accent))]" />
          <p className="text-xs font-semibold">Loading payroll profiles...</p>
        </div>
      ) : (
        <div className="glass-card overflow-hidden rounded-2xl border border-[hsl(var(--border))] shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.4)]">
                  {['Staff Member', 'Department', 'Salary Scale', 'Payroll Number', 'Base Monthly', 'Payment Destination', 'Status', ''].map((h) => (
                    <th key={h} className="text-left text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3.5 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border))]">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-5 py-10 text-center text-xs text-[hsl(var(--text-tertiary))]">
                      No payroll records found.
                    </td>
                  </tr>
                ) : (
                  filtered.map((row) => (
                    <tr key={row.staffId} className="hover:bg-[hsl(var(--bg-tertiary)/0.4)] transition-colors">
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <p className="text-sm font-bold text-[hsl(var(--text-primary))]">{row.name}</p>
                        <p className="text-[10px] font-mono text-[hsl(var(--text-tertiary))]">{row.employeeId}</p>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] whitespace-nowrap">{row.dept}</td>
                      <td className="px-5 py-3.5 text-xs font-semibold text-[hsl(var(--text-primary))] whitespace-nowrap">{row.scale}</td>
                      <td className="px-5 py-3.5 text-xs font-mono text-[hsl(var(--accent))] whitespace-nowrap">{row.payrollNo}</td>
                      <td className="px-5 py-3.5 text-xs font-bold text-emerald-400 whitespace-nowrap">{row.baseSalary}</td>
                      <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] whitespace-nowrap">{row.bank}</td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">
                          {row.status}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openModalForRow(row)}
                          className="text-xs font-bold text-[hsl(var(--accent))] hover:underline cursor-pointer"
                        >
                          Edit Scale
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-card w-full max-w-md rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
              <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">Configure Compensation Profile</h3>
              <button type="button" onClick={() => setIsModalOpen(false)} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[hsl(var(--bg-tertiary))]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Employee *</label>
                <select required value={selectedStaffId} onChange={(e) => setSelectedStaffId(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold">
                  <option value="">Select staff...</option>
                  {staffOptions.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Salary Grade / Scale *</label>
                  <input required value={scale} onChange={(e) => setScale(e.target.value)} placeholder="e.g. Grade 12 Scale A" className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Payroll Number *</label>
                  <input required value={payrollNo} onChange={(e) => setPayrollNo(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-mono" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Base Monthly Salary *</label>
                  <input required value={baseSalary} onChange={(e) => setBaseSalary(e.target.value)} placeholder="e.g. $3,850" className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Bank / Destination</label>
                  <input value={bank} onChange={(e) => setBank(e.target.value)} placeholder="e.g. First Bank" className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold disabled:opacity-50">
                  {saving ? 'Saving...' : 'Save Compensation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
