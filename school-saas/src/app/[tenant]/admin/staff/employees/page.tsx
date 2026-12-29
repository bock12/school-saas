'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Users, Search, Mail, Phone, ChevronRight, Building, Award,
  LayoutGrid, Table as TableIcon, GraduationCap, Shield, UserPlus,
  Download, X, Loader2, AlertCircle, CreditCard
} from 'lucide-react';
import { HCMHeader } from '../_components/hcm-header';
import {
  getStaffDirectoryWorkspace,
  createStaffMember,
  type StaffDirectoryEntry,
} from '@/lib/actions/staff-hcm';
import { OfficerSignatureCapture } from '@/components/shared/OfficerSignatureCapture';
import {
  inferOfficerSignatureRole,
  type OfficerSignatureRole,
  type SignatureCaptureMethod,
} from '@/lib/types/officer-signatures';
import {
  StaffIdCardModal,
  staffEntryToIdCardData,
} from '../_components/staff-id-card-modal';

export default function UnifiedStaffDirectoryPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [staff, setStaff] = useState<StaffDirectoryEntry[]>([]);
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'teaching' | 'support'>('all');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  // Add Employee Modal
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [category, setCategory] = useState<'teaching' | 'support'>('teaching');
  const [position, setPosition] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [qualification, setQualification] = useState('');
  const [sigRole, setSigRole] = useState<OfficerSignatureRole>('form_master');
  const [sigDataUrl, setSigDataUrl] = useState<string | null>(null);
  const [sigMethod, setSigMethod] = useState<SignatureCaptureMethod>('drawn');
  const [idCardEntry, setIdCardEntry] = useState<StaffDirectoryEntry | null>(null);

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await getStaffDirectoryWorkspace(tenant);
    if (!res.success) {
      setErrorMsg(res.error || 'Failed to load workforce directory.');
    } else {
      setStaff(res.data.staff);
      setDepartments(res.data.departments);
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const teachingCount = useMemo(() => staff.filter((s) => s.category === 'teaching').length, [staff]);
  const supportCount = useMemo(() => staff.filter((s) => s.category === 'support').length, [staff]);
  const activeCount = useMemo(() => staff.filter((s) => s.status === 'Active').length, [staff]);

  const deptNames = useMemo(
    () => Array.from(new Set(staff.map((s) => s.department))).sort(),
    [staff],
  );

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staff.filter((emp) => {
      const matchCategory = categoryFilter === 'all' || emp.category === categoryFilter;
      const matchDept = departmentFilter === 'All' || emp.department === departmentFilter;
      const matchStatus = statusFilter === 'All' || emp.status === statusFilter;
      const matchSearch =
        !q ||
        emp.name.toLowerCase().includes(q) ||
        emp.position.toLowerCase().includes(q) ||
        emp.department.toLowerCase().includes(q) ||
        emp.employeeId.toLowerCase().includes(q) ||
        emp.email.toLowerCase().includes(q);
      return matchCategory && matchDept && matchStatus && matchSearch;
    });
  }, [staff, categoryFilter, departmentFilter, statusFilter, search]);

  const handleExportCsv = () => {
    const headers = ['Employee ID', 'Name', 'Category', 'Position', 'Department', 'Email', 'Phone', 'Status'];
    const csvSafe = (val: unknown) => {
      const s = String(val ?? '');
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const lines = [
      headers.join(','),
      ...filteredStaff.map((s) =>
        [
          s.employeeId,
          s.name,
          s.category,
          s.position,
          s.department,
          s.email,
          s.phone,
          s.status,
        ]
          .map(csvSafe)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `staff-directory-${tenant}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    const res = await createStaffMember(tenant, {
      firstName,
      lastName,
      email,
      phone,
      employeeId,
      category,
      position,
      departmentId: departmentId || null,
      qualification,
      officialSignature: sigDataUrl
        ? {
            roleDesignation: sigRole,
            signatureDataUrl: sigDataUrl,
            captureMethod: sigMethod,
            customTitle: position.trim() || undefined,
          }
        : undefined,
    });
    if (!res.success) {
      setFormError(res.error || 'Could not create employee.');
      setSaving(false);
      return;
    }
    setIsAddOpen(false);
    setFirstName('');
    setLastName('');
    setEmail('');
    setPhone('');
    setEmployeeId('');
    setPosition('');
    setDepartmentId('');
    setQualification('');
    setSigDataUrl(null);
    setSaving(false);
    await loadData();
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-16">
      <HCMHeader
        title="Workforce & Staff Directory"
        subtitle="Comprehensive personnel directory with teaching allocations, support rosters, and 360° employee dossiers."
        badge={`${activeCount} Active Records`}
        actionButton={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredStaff.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-50 text-xs font-bold transition-colors shadow-sm cursor-pointer"
            >
              <Download className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              <span className="hidden sm:inline">Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setIsAddOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs font-bold shadow-md shadow-[hsl(var(--accent)/0.25)] transition-all shrink-0 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>Add Employee</span>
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

      {/* Segment Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl w-fit flex-wrap">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              categoryFilter === 'all'
                ? 'bg-[hsl(var(--accent))] text-white shadow-sm'
                : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>All Staff ({staff.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setCategoryFilter('teaching')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              categoryFilter === 'teaching'
                ? 'bg-[hsl(var(--accent))] text-white shadow-sm'
                : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Teaching Faculty ({teachingCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setCategoryFilter('support')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              categoryFilter === 'support'
                ? 'bg-[hsl(var(--accent))] text-white shadow-sm'
                : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Support Staff ({supportCount})</span>
          </button>
        </div>

        <div className="flex items-center gap-1 bg-[hsl(var(--bg-secondary))] p-1 rounded-xl border border-[hsl(var(--border))] self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
              viewMode === 'grid'
                ? 'bg-[hsl(var(--accent))] text-white'
                : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
            }`}
            title="Card Grid View"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
              viewMode === 'table'
                ? 'bg-[hsl(var(--accent))] text-white'
                : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
            }`}
            title="Dense Table View"
          >
            <TableIcon className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 shadow-sm">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            placeholder="Search by staff name, designation, department, employee ID, or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
          >
            <option value="All">All Departments</option>
            {deptNames.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="On Leave">On Leave</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="glass-card p-12 rounded-2xl border border-[hsl(var(--border))] flex flex-col items-center justify-center gap-3 text-[hsl(var(--text-tertiary))]">
          <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--accent))]" />
          <p className="text-xs font-semibold">Loading staff directory...</p>
        </div>
      ) : filteredStaff.length === 0 ? (
        <div className="glass-card p-12 rounded-2xl border border-[hsl(var(--border))] text-center space-y-2">
          <Users className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))] opacity-60" />
          <p className="text-sm font-bold text-[hsl(var(--text-primary))]">No staff members match your filters</p>
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Add an employee record or adjust your search filters.</p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
          {filteredStaff.map((emp) => (
            <div
              key={emp.id}
              className="glass-card p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] hover:border-[hsl(var(--accent)/0.5)] hover:-translate-y-1 transition-all duration-300 shadow-sm flex flex-col justify-between space-y-4 group"
            >
              <div className="space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-2xl bg-[hsl(var(--accent)/0.1)] border border-[hsl(var(--accent)/0.2)] flex items-center justify-center font-bold text-[hsl(var(--accent))] text-base shrink-0 group-hover:scale-105 transition-transform">
                      {emp.avatarInitials}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-bold text-[hsl(var(--text-primary))] truncate">{emp.name}</h3>
                        <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full border ${
                          emp.status === 'Active'
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                            : emp.status === 'On Leave'
                              ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                              : 'bg-slate-500/10 text-slate-400 border-slate-500/20'
                        }`}>
                          {emp.status}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-[hsl(var(--accent))] truncate mt-0.5">{emp.position}</p>
                    </div>
                  </div>

                  <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${
                    emp.category === 'teaching'
                      ? 'bg-purple-500/10 text-purple-400 border-purple-500/20'
                      : 'bg-teal-500/10 text-teal-400 border-teal-500/20'
                  }`}>
                    {emp.category === 'teaching' ? 'Teaching' : 'Support'}
                  </span>
                </div>

                <div className="space-y-1.5 text-xs text-[hsl(var(--text-tertiary))] pt-1">
                  <p className="flex items-center gap-1.5">
                    <Building className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                    <span>Dept: <strong className="text-[hsl(var(--text-secondary))]">{emp.department}</strong></span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] bg-[hsl(var(--bg-tertiary))] px-1.5 py-0.5 rounded border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))]">
                      {emp.employeeId}
                    </span>
                    <span>• {emp.employmentType}</span>
                  </p>
                </div>

                {emp.category === 'teaching' && (
                  <div className="p-2.5 rounded-xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] space-y-1.5 text-xs">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[hsl(var(--text-tertiary))]">Teaching Load</span>
                      <span className="font-bold text-[hsl(var(--accent))]">{emp.periodsPerWeek} Periods / wk</span>
                    </div>
                    {emp.subjects.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {emp.subjects.map((s) => (
                          <span key={s} className="text-[10px] px-2 py-0.5 rounded-md bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-secondary))] font-medium border border-[hsl(var(--border))]">
                            {s}
                          </span>
                        ))}
                      </div>
                    )}
                    {emp.license && (
                      <p className="text-[10px] text-emerald-400 font-semibold flex items-center gap-1 pt-0.5">
                        <Award className="w-3 h-3" /> {emp.license}
                      </p>
                    )}
                  </div>
                )}

                {emp.category === 'support' && (
                  <div className="p-2.5 rounded-xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] space-y-1 text-xs">
                    <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                      Shift: <strong className="text-[hsl(var(--text-secondary))]">{emp.shift || 'Standard'}</strong>
                    </p>
                    <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                      Location: <strong className="text-[hsl(var(--text-secondary))]">{emp.zone || 'Main Campus'}</strong>
                    </p>
                  </div>
                )}

                <div className="pt-2 border-t border-[hsl(var(--border))] flex items-center justify-between text-xs text-[hsl(var(--text-tertiary))]">
                  <span className="flex items-center gap-1 truncate max-w-[170px]" title={emp.email}>
                    <Mail className="w-3.5 h-3.5 text-[hsl(var(--accent))] shrink-0" />
                    <span className="truncate">{emp.email}</span>
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    <Phone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>{emp.phone}</span>
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIdCardEntry(emp)}
                  className="flex-1 py-2 rounded-xl bg-[hsl(var(--accent)/0.12)] hover:bg-[hsl(var(--accent))] text-[hsl(var(--accent))] hover:text-white border border-[hsl(var(--accent)/0.25)] text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>ID Card</span>
                </button>
                <Link
                  href={`/${tenant}/admin/staff/${emp.id}`}
                  className="flex-1 py-2 rounded-xl bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--accent))] hover:text-white border border-[hsl(var(--border))] hover:border-transparent text-xs font-bold text-[hsl(var(--text-primary))] transition-all flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <span>360° Profile</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="glass-card overflow-hidden rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.4)]">
                  {['Staff Member', 'Category', 'Role & Dept', 'Staff ID', 'Contact', 'Details', 'Status', 'Action'].map((h) => (
                    <th key={h} className="text-left text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3.5 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border))]">
                {filteredStaff.map((emp) => (
                  <tr key={emp.id} className="hover:bg-[hsl(var(--bg-tertiary)/0.4)] transition-colors">
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-xl bg-[hsl(var(--accent)/0.1)] border border-[hsl(var(--accent)/0.2)] flex items-center justify-center font-bold text-[hsl(var(--accent))] text-xs shrink-0">
                          {emp.avatarInitials}
                        </div>
                        <p className="font-bold text-sm text-[hsl(var(--text-primary))]">{emp.name}</p>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        emp.category === 'teaching'
                          ? 'bg-purple-500/10 text-purple-400 border-purple-500/20'
                          : 'bg-teal-500/10 text-teal-400 border-teal-500/20'
                      }`}>
                        {emp.category === 'teaching' ? 'Teaching' : 'Support'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <p className="font-semibold text-[hsl(var(--text-primary))]">{emp.position}</p>
                      <p className="text-[10px] text-[hsl(var(--text-tertiary))]">{emp.department}</p>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-[hsl(var(--accent))] font-bold whitespace-nowrap">
                      {emp.employeeId}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <p className="text-[hsl(var(--text-secondary))]">{emp.email}</p>
                      <p className="text-[10px] text-[hsl(var(--text-tertiary))]">{emp.phone}</p>
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      {emp.category === 'teaching' ? (
                        <div>
                          <p className="text-emerald-400 font-bold text-[10px]">{emp.license || 'Faculty'}</p>
                          <p className="text-[10px] text-[hsl(var(--text-tertiary))]">{emp.periodsPerWeek} Periods / wk</p>
                        </div>
                      ) : (
                        <div>
                          <p className="text-[hsl(var(--text-secondary))] font-medium text-[10px]">{emp.shift || 'Standard'}</p>
                          <p className="text-[10px] text-[hsl(var(--text-tertiary))]">{emp.zone || 'Main Campus'}</p>
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full border ${
                        emp.status === 'Active'
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                          : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                      }`}>
                        {emp.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setIdCardEntry(emp)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[hsl(var(--accent)/0.12)] hover:bg-[hsl(var(--accent))] text-[hsl(var(--accent))] hover:text-white text-xs font-bold transition-colors cursor-pointer"
                        >
                          <CreditCard className="w-3 h-3" /> ID Card
                        </button>
                        <Link
                          href={`/${tenant}/admin/staff/${emp.id}`}
                          className="text-xs font-bold text-[hsl(var(--accent))] hover:underline flex items-center gap-1"
                        >
                          360° Profile <ChevronRight className="w-3 h-3" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Employee Modal */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="glass-card w-full max-w-lg rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] shadow-2xl overflow-hidden my-8">
            <div className="flex items-center justify-between p-5 border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
              <div>
                <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">Add New Employee</h3>
                <p className="text-xs text-[hsl(var(--text-tertiary))]">Create a teaching or support staff record</p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateEmployee} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs font-semibold">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">First Name *</label>
                  <input
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Last Name *</label>
                  <input
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Category *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as 'teaching' | 'support')}
                    className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold"
                  >
                    <option value="teaching">Teaching Faculty</option>
                    <option value="support">Support / Admin Staff</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Position / Title *</label>
                  <input
                    required
                    placeholder="e.g. Principal, HOD Science, Form Master"
                    value={position}
                    onChange={(e) => {
                      const next = e.target.value;
                      setPosition(next);
                      const inferred = inferOfficerSignatureRole(next);
                      if (inferred) setSigRole(inferred);
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Department</label>
                  <select
                    value={departmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold"
                  >
                    <option value="">Unassigned</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Employee ID</label>
                  <input
                    placeholder="Auto-generated if empty"
                    value={employeeId}
                    onChange={(e) => setEmployeeId(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Phone</label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Qualification / License</label>
                <input
                  placeholder="e.g. MSc Mathematics, State Certified"
                  value={qualification}
                  onChange={(e) => setQualification(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                />
              </div>

              <OfficerSignatureCapture
                compact
                roleDesignation={sigRole}
                onRoleDesignationChange={(next) => setSigRole(next)}
                value={sigDataUrl}
                captureMethod={sigMethod}
                onChange={(url, m) => {
                  setSigDataUrl(url);
                  setSigMethod(m);
                }}
                requiredForRole={Boolean(inferOfficerSignatureRole(position))}
              />

              <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Create Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <StaffIdCardModal
        isOpen={Boolean(idCardEntry)}
        onClose={() => setIdCardEntry(null)}
        tenantSlug={tenant}
        staff={idCardEntry ? staffEntryToIdCardData(idCardEntry) : null}
      />
    </div>
  );
}
