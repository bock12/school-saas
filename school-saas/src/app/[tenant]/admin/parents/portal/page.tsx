'use client';

import { useState, useEffect, useCallback, Suspense } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  CalendarCheck,
  Clock,
  Menu,
  AlertTriangle,
  CheckCircle2,
  Settings,
  BarChart3,
  Calendar,
  MessageSquare,
  UserCheck,
  Award,
  Send,
  Heart,
  DollarSign,
  UsersRound,
  Scale,
  Lock,
  Printer,
  ShieldAlert,
  RefreshCw,
} from 'lucide-react';
import { useTheme, type ThemePreference } from '@/components/theme-provider';
import { getPortalConductRecords, type PortalConductStudentView } from '@/lib/actions/discipline';
import { PortalAcademicCalendar } from '@/components/academics/PortalAcademicCalendar';
import {
  getParentPortalWorkspace,
  updateParentContactPreferences,
  submitParentRecordUpdateRequest,
  type ParentPortalWorkspaceData,
  type ParentPortalRole,
} from '@/lib/actions/parents';
import { formatCurrency } from '@/lib/utils';

type ParentTab =
  | 'dashboard'
  | 'academics'
  | 'attendance'
  | 'timetable'
  | 'calendar'
  | 'fees'
  | 'communication'
  | 'conduct'
  | 'health'
  | 'settings';

const VALID_TABS: ParentTab[] = [
  'dashboard',
  'academics',
  'attendance',
  'timetable',
  'calendar',
  'fees',
  'communication',
  'conduct',
  'health',
  'settings',
];

function ParentPortalWorkspaceInner() {
  const params = useParams();
  const searchParams = useSearchParams();
  const tenant = String(params.tenant || '');
  const { preference: themePreference, setTheme } = useTheme();
  const requestedTab = searchParams?.get('tab') as ParentTab | null;

  const [workspace, setWorkspace] = useState<ParentPortalWorkspaceData | null>(null);
  const [selectedHouseholdId, setSelectedHouseholdId] = useState<string>('');
  const [selectedChildId, setSelectedChildId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<ParentTab>('dashboard');
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [liveConductChildren, setLiveConductChildren] = useState<PortalConductStudentView[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  // Admin-only role preview override (real parents always use server-derived portalRole)
  const [previewRole, setPreviewRole] = useState<ParentPortalRole>('parent_guardian');

  // Settings preference form state
  const [prefPhone, setPrefPhone] = useState('');
  const [prefEmail, setPrefEmail] = useState('');
  const [prefAddress, setPrefAddress] = useState('');

  // Record update request state
  const [reqField, setReqField] = useState('');
  const [reqValue, setReqValue] = useState('');

  const loadWorkspace = useCallback(
    async (previewId?: string) => {
      if (!tenant) return;
      setLoading(true);
      setError(null);
      const [portalRes, conductRes] = await Promise.all([
        getParentPortalWorkspace(tenant, previewId || undefined),
        getPortalConductRecords(tenant, 'parent').catch(() => ({
          success: false,
          data: [] as PortalConductStudentView[],
        })),
      ]);

      if (!portalRes.success) {
        setError(portalRes.error || 'Failed to load Parent Portal.');
        setWorkspace(null);
      } else {
        setWorkspace(portalRes.data);
        const firstChildId = portalRes.data.children[0]?.id || '';
        setSelectedChildId((prev) =>
          portalRes.data.children.some((c) => c.id === prev) ? prev : firstChildId,
        );
        if (portalRes.data.parentRecord) {
          setSelectedHouseholdId(portalRes.data.parentRecord.id);
          setPrefPhone(portalRes.data.parentRecord.phone);
          setPrefEmail(portalRes.data.parentRecord.email);
          setPrefAddress(portalRes.data.parentRecord.address);
        }
      }

      if (conductRes.success && conductRes.data.length > 0) {
        setLiveConductChildren(conductRes.data);
      } else {
        setLiveConductChildren([]);
      }
      setLoading(false);
    },
    [tenant],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadWorkspace();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadWorkspace]);

  useEffect(() => {
    if (requestedTab && VALID_TABS.includes(requestedTab)) {
      const timer = setTimeout(() => {
        setActiveTab(requestedTab);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [requestedTab]);

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspace?.parentRecord) return;
    setSaving(true);
    setError(null);
    setSavedMessage(null);
    const res = await updateParentContactPreferences(tenant, {
      parentId: workspace.parentRecord.id,
      phone: prefPhone,
      email: prefEmail,
      address: prefAddress,
    });
    setSaving(false);
    if (!res.success) {
      setError(res.error || 'Failed to update contact preferences.');
      return;
    }
    setSavedMessage('Contact details updated and synced.');
    await loadWorkspace(selectedHouseholdId || undefined);
  };

  const handleSubmitUpdateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChild) return;
    setSaving(true);
    setError(null);
    setSavedMessage(null);
    const res = await submitParentRecordUpdateRequest(tenant, {
      studentId: activeChild.id,
      field: reqField,
      proposedValue: reqValue,
    });
    setSaving(false);
    if (!res.success) {
      setError(res.error || 'Failed to lodge record update request.');
      return;
    }
    setReqField('');
    setReqValue('');
    setSavedMessage('Record modification request submitted to the school registrar for review.');
    await loadWorkspace(selectedHouseholdId || undefined);
  };

  const siblings = workspace?.children || [];
  const activeChild = siblings.find((s) => s.id === selectedChildId) || siblings[0] || null;
  const isAdminPreview = workspace?.viewerRole === 'admin_preview';
  const parentRole: ParentPortalRole = isAdminPreview
    ? previewRole
    : activeChild?.portalRole || workspace?.parentRecord?.portalRole || 'parent_guardian';

  const isTabLocked = (tabId: ParentTab): boolean => {
    if (parentRole === 'parent_guardian') return false;
    if (parentRole === 'sponsor') return !['dashboard', 'fees', 'settings'].includes(tabId);
    if (parentRole === 'emergency_contact') {
      return !['dashboard', 'communication', 'health', 'settings'].includes(tabId);
    }
    if (parentRole === 'authorized_guardian') return ['fees', 'health'].includes(tabId);
    return false;
  };

  const tabItems = [
    { id: 'dashboard', label: 'Overview', icon: BarChart3 },
    { id: 'academics', label: 'Grades & Reports', icon: Award },
    { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
    { id: 'timetable', label: 'Timetable', icon: Clock },
    { id: 'calendar', label: 'Events Calendar', icon: Calendar },
    { id: 'fees', label: 'Fees & Invoices', icon: DollarSign },
    { id: 'communication', label: 'Teachers Contact', icon: MessageSquare },
    { id: 'conduct', label: 'Behavior Records', icon: Scale },
    { id: 'health', label: 'Health Center', icon: Heart },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const activeConductChild = activeChild
    ? liveConductChildren.find((c) => c.student_id === activeChild.id) || null
    : null;

  return (
    <div className="space-y-8 max-w-[1600px] animate-fade-in px-4 sm:px-6">
      {/* Header & Sibling Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[hsl(var(--border))]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[hsl(var(--text-primary))] flex items-center gap-3">
            <UsersRound className="w-7 h-7 text-[hsl(var(--accent))]" />
            Parent Portal Workspace
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            {workspace?.parentRecord
              ? `Signed in household: ${workspace.parentRecord.fullName} (${workspace.viewerRole === 'admin_preview' ? 'Admin Preview' : 'Verified Guardian'})`
              : 'Access grades, attendance, invoices, health alerts, and direct teacher communication.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {workspace?.viewerRole === 'admin_preview' &&
            workspace.availableHouseholds.length > 0 && (
              <select
                aria-label="Preview Household"
                value={selectedHouseholdId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedHouseholdId(id);
                  void loadWorkspace(id);
                }}
                className="h-10 px-3 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))]"
              >
                {workspace.availableHouseholds.map((h) => (
                  <option key={h.id} value={h.id}>
                    Preview: {h.fullName} ({h.childCount} child{h.childCount === 1 ? '' : 'ren'})
                  </option>
                ))}
              </select>
            )}

          {siblings.map((sib) => (
            <button
              key={sib.id}
              onClick={() => setSelectedChildId(sib.id)}
              className={`p-3 rounded-xl border text-left transition-all flex items-center gap-3 ${
                activeChild?.id === sib.id
                  ? 'bg-[hsl(var(--accent)/0.12)] border-[hsl(var(--accent))] text-[hsl(var(--text-primary))]'
                  : 'bg-[hsl(var(--bg-secondary))] border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
              }`}
            >
              <div className="w-8 h-8 rounded-full bg-[hsl(var(--accent)/0.2)] flex items-center justify-center font-bold text-xs text-[hsl(var(--accent))]">
                {sib.name.split(' ')[0]?.[0] || 'S'}
              </div>
              <div>
                <p className="font-bold text-xs">{sib.name}</p>
                <p className="text-[10px] text-[hsl(var(--text-tertiary))] mt-0.5">{sib.stream}</p>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Permission Matrix: interactive preview for admins only, read-only badge for parents */}
      <div className="p-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.4)]">
        <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3">
          <div>
            <p className="text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider">
              Relationship Permission Scope
            </p>
            <p className="text-[11px] text-[hsl(var(--text-secondary))] mt-0.5">
              {isAdminPreview
                ? 'Admin preview: inspect access tiers assigned to guardians, sponsors, and emergency contacts.'
                : `Assigned access tier for ${activeChild?.name || 'this household'} based on your verified school relationship.`}
            </p>
          </div>
          {isAdminPreview ? (
            <div className="flex flex-wrap gap-2">
              {[
                { key: 'parent_guardian' as const, label: 'Parent / Guardian' },
                { key: 'sponsor' as const, label: 'Financial Sponsor' },
                { key: 'emergency_contact' as const, label: 'Emergency Contact' },
                { key: 'authorized_guardian' as const, label: 'Authorized Guardian' },
              ].map((role) => (
                <button
                  key={role.key}
                  onClick={() => {
                    setPreviewRole(role.key);
                    setActiveTab('dashboard');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                    previewRole === role.key
                      ? 'bg-[hsl(var(--accent)/0.12)] border-[hsl(var(--accent))] text-[hsl(var(--accent))]'
                      : 'bg-[hsl(var(--bg-secondary))] border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
                  }`}
                >
                  {role.label}
                </button>
              ))}
            </div>
          ) : (
            <span className="px-3 py-1.5 rounded-lg text-xs font-semibold border bg-[hsl(var(--accent)/0.1)] border-[hsl(var(--accent)/0.3)] text-[hsl(var(--accent))] capitalize whitespace-nowrap">
              {parentRole.replace(/_/g, ' ')}
            </span>
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-500 text-xs font-semibold flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {savedMessage && (
        <div className="p-4 rounded-xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-500 text-xs font-semibold flex items-center gap-2 animate-fade-in">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{savedMessage}</span>
        </div>
      )}

      {loading ? (
        <div className="glass-card p-12 text-center text-sm text-[hsl(var(--text-tertiary))] flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin" />
          Loading Parent Portal data...
        </div>
      ) : !activeChild ? (
        <div className="glass-card p-10 text-center space-y-3 border border-[hsl(var(--border))] rounded-2xl">
          <UsersRound className="w-10 h-10 text-[hsl(var(--text-tertiary))] mx-auto" />
          <h2 className="text-base font-bold text-[hsl(var(--text-primary))]">
            No Linked Student Household Found
          </h2>
          <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto leading-relaxed">
            This portal displays live academic, billing, attendance, and health records once a guardian profile is linked to at least one active student.
          </p>
          {workspace?.viewerRole === 'admin_preview' && (
            <Link
              href={`/${tenant}/admin/parents/relationships`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90"
            >
              Link a Student &amp; Parent Record
            </Link>
          )}
        </div>
      ) : (
        <>
          {/* Desktop Horizontal Tabs */}
          <div className="hidden md:flex flex-wrap gap-2 pb-2 border-b border-[hsl(var(--border))] overflow-x-auto whitespace-nowrap scrollbar-none">
            {tabItems.map((item) => {
              const locked = isTabLocked(item.id as ParentTab);
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id as ParentTab);
                    setShowMoreMenu(false);
                  }}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                    activeTab === item.id
                      ? 'bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white shadow-sm'
                      : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]'
                  }`}
                >
                  <item.icon className="w-3.5 h-3.5" />
                  {item.label}
                  {locked && <Lock className="w-3 h-3 text-rose-400" />}
                </button>
              );
            })}
          </div>

          {/* Mobile Sticky Bottom Navigation */}
          <div className="fixed bottom-0 left-0 right-0 z-50 bg-[hsl(var(--bg-secondary))] border-t border-[hsl(var(--border))] flex items-center justify-around py-2 px-4 shadow-2xl md:hidden">
            {tabItems.slice(0, 4).map((item) => {
              const locked = isTabLocked(item.id as ParentTab);
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id as ParentTab);
                    setShowMoreMenu(false);
                  }}
                  className={`flex flex-col items-center gap-1 py-1 px-3 text-center transition-all ${
                    activeTab === item.id && !showMoreMenu
                      ? 'text-[hsl(var(--accent))] font-bold'
                      : 'text-[hsl(var(--text-tertiary))]'
                  }`}
                >
                  <div className="relative">
                    <item.icon className="w-5 h-5" />
                    {locked && <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-rose-500" />}
                  </div>
                  <span className="text-[9px] font-medium tracking-tight">{item.label.split(' ')[0]}</span>
                </button>
              );
            })}
            <button
              onClick={() => setShowMoreMenu((prev) => !prev)}
              className={`flex flex-col items-center gap-1 py-1 px-3 text-center transition-all ${
                showMoreMenu ? 'text-[hsl(var(--accent))] font-bold' : 'text-[hsl(var(--text-tertiary))]'
              }`}
            >
              <Menu className="w-5 h-5" />
              <span className="text-[9px] font-medium tracking-tight">More</span>
            </button>
          </div>

          {showMoreMenu && (
            <>
              <div
                className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm md:hidden"
                onClick={() => setShowMoreMenu(false)}
              />
              <div className="fixed bottom-14 left-0 right-0 z-50 bg-[hsl(var(--bg-secondary))] border-t border-[hsl(var(--border))] rounded-t-2xl p-4 max-h-[70vh] overflow-y-auto md:hidden">
                <div className="flex justify-between items-center pb-3 border-b border-[hsl(var(--border))] mb-3">
                  <span className="text-xs font-extrabold uppercase text-[hsl(var(--text-tertiary))]">
                    Parent Sections
                  </span>
                  <button
                    onClick={() => setShowMoreMenu(false)}
                    className="text-[11px] font-bold text-[hsl(var(--text-tertiary))]"
                  >
                    Close
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {tabItems.slice(4).map((item) => {
                    const locked = isTabLocked(item.id as ParentTab);
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          setActiveTab(item.id as ParentTab);
                          setShowMoreMenu(false);
                        }}
                        className={`flex items-center gap-2.5 p-3 rounded-xl text-left transition-all ${
                          activeTab === item.id
                            ? 'bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))] font-bold'
                            : 'text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
                        }`}
                      >
                        <item.icon className="w-4 h-4 text-[hsl(var(--accent))]" />
                        <span className="text-xs font-semibold flex items-center gap-1">
                          {item.label}
                          {locked && <Lock className="w-3 h-3 text-rose-400" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* Content */}
          <div className="pb-24 md:pb-0">
            {activeTab !== 'dashboard' && isTabLocked(activeTab) ? (
              <div className="glass-card p-8 border border-rose-500/20 bg-rose-500/5 rounded-2xl text-center space-y-4 max-w-md mx-auto animate-fade-in">
                <Lock className="w-12 h-12 text-rose-400 mx-auto" />
                <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">
                  Record Scope Restricted
                </h3>
                <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
                  The selected role ({parentRole.replace('_', ' ')}) does not have access to this section. Contact the school registrar to adjust permissions.
                </p>
              </div>
            ) : (
              <>
                {activeTab === 'dashboard' && (
                  <div className="space-y-6 animate-fade-in">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      {parentRole === 'sponsor' ? (
                        <div className="glass-card p-4 border border-rose-500/15 bg-rose-500/5 rounded-xl flex items-center justify-center text-center">
                          <p className="text-[11px] text-rose-500 font-semibold flex items-center gap-1">
                            <Lock className="w-3.5 h-3.5" /> Attendance Restricted
                          </p>
                        </div>
                      ) : (
                        <div className="glass-card p-4 border border-[hsl(var(--border))] rounded-xl">
                          <span className="text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase block mb-1">
                            Attendance Rate
                          </span>
                          <p className="text-xl font-extrabold text-[hsl(var(--text-primary))] tabular-nums">
                            {activeChild.attendancePercent}
                          </p>
                        </div>
                      )}

                      {parentRole === 'emergency_contact' ? (
                        <div className="glass-card p-4 border border-rose-500/15 bg-rose-500/5 rounded-xl flex items-center justify-center text-center">
                          <p className="text-[11px] text-rose-500 font-semibold flex items-center gap-1">
                            <Lock className="w-3.5 h-3.5" /> Finance Restricted
                          </p>
                        </div>
                      ) : (
                        <div className="glass-card p-4 border border-[hsl(var(--border))] rounded-xl">
                          <span className="text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase block mb-1">
                            Fee Standing
                          </span>
                          <p
                            className={`text-xl font-extrabold tabular-nums ${
                              activeChild.outstandingBalance > 0
                                ? 'text-amber-500'
                                : 'text-emerald-500'
                            }`}
                          >
                            {activeChild.outstandingBalance > 0
                              ? formatCurrency(activeChild.outstandingBalance)
                              : 'Cleared'}
                          </p>
                          <p className="text-[10px] text-[hsl(var(--text-tertiary))] mt-0.5">
                            {activeChild.feeStatus}
                          </p>
                        </div>
                      )}

                      {['sponsor', 'emergency_contact'].includes(parentRole) ? (
                        <div className="glass-card p-4 border border-rose-500/15 bg-rose-500/5 rounded-xl flex items-center justify-center text-center">
                          <p className="text-[11px] text-rose-500 font-semibold flex items-center gap-1">
                            <Lock className="w-3.5 h-3.5" /> Grades Restricted
                          </p>
                        </div>
                      ) : (
                        <div className="glass-card p-4 border border-[hsl(var(--border))] rounded-xl">
                          <span className="text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase block mb-1">
                            Grade Average
                          </span>
                          <p className="text-xl font-extrabold text-[hsl(var(--text-primary))] tabular-nums">
                            {activeChild.gpa}
                          </p>
                        </div>
                      )}

                      <div className="glass-card p-4 border border-[hsl(var(--border))] rounded-xl">
                        <span className="text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase block mb-1">
                          House Allocation
                        </span>
                        <p className="text-xl font-extrabold text-[hsl(var(--text-primary))]">
                          {activeChild.house}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                      <div className="lg:col-span-2 space-y-6">
                        <div className="glass-card p-5 border border-[hsl(var(--border))] space-y-4 rounded-xl">
                          <p className="font-bold text-[hsl(var(--text-primary))] flex items-center gap-1.5">
                            <UserCheck className="w-4 h-4 text-[hsl(var(--accent))]" /> Student Summary
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                            <div>
                              <p className="text-[10px] text-[hsl(var(--text-tertiary))] uppercase font-bold">
                                Class Stream
                              </p>
                              <p className="font-semibold text-[hsl(var(--text-primary))] mt-0.5">
                                {activeChild.stream}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] text-[hsl(var(--text-tertiary))] uppercase font-bold">
                                Homeroom Teacher
                              </p>
                              <p className="font-semibold text-[hsl(var(--text-primary))] mt-0.5">
                                {activeChild.homeroomTeacher}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] text-[hsl(var(--text-tertiary))] uppercase font-bold">
                                Admission Number
                              </p>
                              <p className="font-semibold font-mono text-[hsl(var(--text-primary))] mt-0.5">
                                {activeChild.admissionNo}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] text-[hsl(var(--text-tertiary))] uppercase font-bold">
                                Linked Relationship
                              </p>
                              <p className="font-semibold text-[hsl(var(--text-primary))] mt-0.5">
                                {activeChild.relationship}
                              </p>
                            </div>
                          </div>
                        </div>

                        {!['sponsor', 'emergency_contact'].includes(parentRole) && (
                          <div className="glass-card p-5 border border-[hsl(var(--border))] space-y-4 rounded-xl">
                            <p className="font-bold text-[hsl(var(--text-primary))] flex items-center gap-1.5">
                              <Award className="w-4 h-4 text-[hsl(var(--accent))]" /> Recent Recorded Grades
                            </p>
                            {activeChild.recentGrades.length === 0 ? (
                              <p className="text-xs text-[hsl(var(--text-tertiary))]">
                                No published subject scores recorded yet for this student.
                              </p>
                            ) : (
                              <div className="space-y-2.5">
                                {activeChild.recentGrades.map((grade, index) => (
                                  <div
                                    key={index}
                                    className="flex justify-between items-center p-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.4)]"
                                  >
                                    <p className="font-semibold text-xs text-[hsl(var(--text-primary))]">
                                      {grade.subject}
                                    </p>
                                    <div className="text-right tabular-nums">
                                      <p className="text-xs font-bold text-[hsl(var(--accent))]">
                                        Grade {grade.grade}
                                      </p>
                                      <p className="text-[10px] text-[hsl(var(--text-tertiary))] font-mono">
                                        {grade.score}%
                                      </p>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="space-y-6">
                        {!['sponsor', 'authorized_guardian'].includes(parentRole) && (
                          <div className="glass-card p-5 border border-rose-500/20 bg-rose-500/5 space-y-2 rounded-xl">
                            <p className="font-bold text-rose-500 flex items-center gap-1.5 text-sm">
                              <Heart className="w-4 h-4" /> Clinic &amp; Medical Profile
                            </p>
                            <p className="text-xs text-[hsl(var(--text-primary))] leading-relaxed font-medium">
                              {activeChild.clinicAlerts}
                            </p>
                          </div>
                        )}

                        <div className="glass-card p-5 border border-[hsl(var(--border))] space-y-3 rounded-xl">
                          <p className="font-bold text-sm text-[hsl(var(--text-primary))] flex items-center gap-1.5">
                            <MessageSquare className="w-4 h-4 text-[hsl(var(--accent))]" /> Recent Notices
                          </p>
                          {workspace?.announcements.length ? (
                            <div className="space-y-2.5">
                              {workspace.announcements.slice(0, 3).map((ann) => (
                                <div
                                  key={ann.id}
                                  className="p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary)/0.4)] border border-[hsl(var(--border)/0.6)]"
                                >
                                  <p className="text-xs font-semibold text-[hsl(var(--text-primary))]">
                                    {ann.title}
                                  </p>
                                  <p className="text-[11px] text-[hsl(var(--text-secondary))] line-clamp-2 mt-0.5">
                                    {ann.body}
                                  </p>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs text-[hsl(var(--text-tertiary))]">
                              No recent parent announcements published.
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'academics' && (
                  <div className="glass-card p-6 border border-[hsl(var(--border))] space-y-6 rounded-2xl animate-fade-in text-xs">
                    <div className="flex flex-wrap justify-between items-center gap-3 border-b border-[hsl(var(--border))] pb-4">
                      <div>
                        <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">
                          Academic Gradebook Transcript
                        </h3>
                        <p className="text-xs text-[hsl(var(--text-tertiary))]">
                          Recorded assessment scores for {activeChild.name}.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-lg hover:bg-[hsl(var(--border)/0.4)] font-bold"
                      >
                        <Printer className="w-3.5 h-3.5" /> Print Academic Summary
                      </button>
                    </div>

                    {activeChild.recentGrades.length === 0 ? (
                      <p className="text-xs text-[hsl(var(--text-tertiary))] py-6 text-center">
                        No academic grade entries available yet for {activeChild.name}.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {activeChild.recentGrades.map((g, idx) => (
                          <div
                            key={idx}
                            className="p-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] flex justify-between items-center"
                          >
                            <div>
                              <p className="font-bold text-[hsl(var(--text-primary))]">{g.subject}</p>
                              <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
                                Class: {activeChild.stream}
                              </p>
                            </div>
                            <div className="text-right font-mono tabular-nums">
                              <p className="text-sm font-bold text-[hsl(var(--accent))]">
                                Grade {g.grade}
                              </p>
                              <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                                Score: {g.score}%
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'attendance' && (
                  <div className="glass-card p-6 border border-[hsl(var(--border))] space-y-6 rounded-2xl animate-fade-in text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[hsl(var(--border))] pb-4">
                      <div>
                        <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">
                          Attendance Summary &amp; Daily Roll Call
                        </h3>
                        <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
                          {activeChild.name} ({activeChild.stream})
                        </p>
                      </div>
                      <span className="px-3 py-1.5 rounded-lg font-bold border bg-[hsl(var(--accent)/0.1)] text-[hsl(var(--accent))] border-[hsl(var(--accent)/0.25)] tabular-nums">
                        {activeChild.attendancePercent}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="p-3.5 rounded-xl border border-emerald-500/20 bg-emerald-500/5">
                        <p className="text-[10px] font-bold uppercase text-emerald-500">Present</p>
                        <p className="text-lg font-extrabold text-[hsl(var(--text-primary))] tabular-nums mt-0.5">
                          {activeChild.attendanceBreakdown.present}
                        </p>
                      </div>
                      <div className="p-3.5 rounded-xl border border-rose-500/20 bg-rose-500/5">
                        <p className="text-[10px] font-bold uppercase text-rose-500">Absent</p>
                        <p className="text-lg font-extrabold text-[hsl(var(--text-primary))] tabular-nums mt-0.5">
                          {activeChild.attendanceBreakdown.absent}
                        </p>
                      </div>
                      <div className="p-3.5 rounded-xl border border-amber-500/20 bg-amber-500/5">
                        <p className="text-[10px] font-bold uppercase text-amber-500">Late</p>
                        <p className="text-lg font-extrabold text-[hsl(var(--text-primary))] tabular-nums mt-0.5">
                          {activeChild.attendanceBreakdown.late}
                        </p>
                      </div>
                      <div className="p-3.5 rounded-xl border border-blue-500/20 bg-blue-500/5">
                        <p className="text-[10px] font-bold uppercase text-blue-500">Excused</p>
                        <p className="text-lg font-extrabold text-[hsl(var(--text-primary))] tabular-nums mt-0.5">
                          {activeChild.attendanceBreakdown.excused}
                        </p>
                      </div>
                    </div>

                    {activeChild.attendanceLogs.length === 0 ? (
                      <p className="text-xs text-[hsl(var(--text-tertiary))] py-6 text-center">
                        No daily roll-call entries recorded yet for {activeChild.name}.
                      </p>
                    ) : (
                      <div className="overflow-x-auto border border-[hsl(var(--border))] rounded-xl">
                        <table className="w-full">
                          <thead>
                            <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.4)]">
                              <th className="text-left px-4 py-2.5 text-[10px] font-bold uppercase text-[hsl(var(--text-tertiary))]">
                                Date
                              </th>
                              <th className="text-left px-4 py-2.5 text-[10px] font-bold uppercase text-[hsl(var(--text-tertiary))]">
                                Status
                              </th>
                              <th className="text-left px-4 py-2.5 text-[10px] font-bold uppercase text-[hsl(var(--text-tertiary))]">
                                Remarks
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[hsl(var(--border)/0.5)]">
                            {activeChild.attendanceLogs.map((log) => (
                              <tr key={log.id}>
                                <td className="px-4 py-2.5 font-mono tabular-nums text-[hsl(var(--text-primary))]">
                                  {log.date}
                                </td>
                                <td className="px-4 py-2.5">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold capitalize border ${
                                      log.status === 'present'
                                        ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                                        : log.status === 'absent'
                                          ? 'bg-rose-500/10 text-rose-500 border-rose-500/20'
                                          : log.status === 'late'
                                            ? 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                                            : 'bg-blue-500/10 text-blue-500 border-blue-500/20'
                                    }`}
                                  >
                                    {log.status}
                                  </span>
                                </td>
                                <td className="px-4 py-2.5 text-[hsl(var(--text-secondary))]">
                                  {log.remarks || '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'timetable' && (
                  <div className="glass-card p-6 border border-[hsl(var(--border))] space-y-6 rounded-2xl animate-fade-in text-xs">
                    <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">
                      Today&apos;s Class Timetable ({activeChild.stream})
                    </h3>
                    {activeChild.todayClasses.length === 0 ? (
                      <p className="text-xs text-[hsl(var(--text-tertiary))] py-6 text-center">
                        No published lesson slots scheduled for today.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {activeChild.todayClasses.map((cl, idx) => (
                          <div
                            key={idx}
                            className="p-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] flex justify-between items-center"
                          >
                            <div>
                              <p className="font-bold text-[hsl(var(--text-primary))]">{cl.subject}</p>
                              <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
                                {cl.teacher} &bull; {cl.room}
                              </p>
                            </div>
                            <p className="text-xs font-mono text-[hsl(var(--text-secondary))] tabular-nums">
                              {cl.time}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'calendar' && (
                  <PortalAcademicCalendar
                    tenantSlug={tenant}
                    portalType="parent"
                    title="School Events & Term Calendar"
                    subtitle="Published term resumption dates, PTA consultations, holidays, examination schedules, and sports events."
                  />
                )}

                {activeTab === 'fees' && (
                  <div className="glass-card p-6 border border-[hsl(var(--border))] space-y-6 rounded-2xl animate-fade-in text-xs">
                    <div className="border-b border-[hsl(var(--border))] pb-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                      <div>
                        <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">
                          Fee Invoices &amp; Payment Receipts
                        </h3>
                        <p className="text-xs text-[hsl(var(--text-tertiary))] mt-1">
                          Current fee statements and recorded payments for {activeChild.name}.
                        </p>
                      </div>
                      <span
                        className={`px-3 py-1.5 rounded-lg font-bold border tabular-nums ${
                          activeChild.outstandingBalance > 0
                            ? 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                            : 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                        }`}
                      >
                        {activeChild.outstandingBalance > 0
                          ? `Outstanding: ${formatCurrency(activeChild.outstandingBalance)}`
                          : 'Balance Cleared'}
                      </span>
                    </div>

                    {activeChild.invoices.length === 0 ? (
                      <p className="text-xs text-[hsl(var(--text-tertiary))] py-6 text-center">
                        No fee invoices issued for {activeChild.name} yet.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {activeChild.invoices.map((inv) => (
                          <div
                            key={inv.id}
                            className="p-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] flex justify-between items-center gap-4"
                          >
                            <div>
                              <p className="font-bold text-[hsl(var(--text-primary))]">
                                Invoice {inv.invoiceNumber}
                              </p>
                              <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5 tabular-nums">
                                Paid {formatCurrency(inv.paidAmount)} of {formatCurrency(inv.totalAmount)}
                              </p>
                            </div>
                            <div className="text-right tabular-nums">
                              <p className="font-bold text-[hsl(var(--text-primary))]">
                                Due: {formatCurrency(Math.max(0, inv.totalAmount - inv.paidAmount))}
                              </p>
                              <p className="text-[11px] capitalize font-semibold text-amber-500 mt-0.5">
                                {inv.status}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="pt-4 border-t border-[hsl(var(--border))] space-y-3">
                      <h4 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                        Payment Transaction Receipts
                      </h4>
                      {activeChild.payments.length === 0 ? (
                        <p className="text-xs text-[hsl(var(--text-tertiary))] py-4 text-center">
                          No completed fee payments recorded yet.
                        </p>
                      ) : (
                        <div className="divide-y divide-[hsl(var(--border)/0.6)] border border-[hsl(var(--border))] rounded-xl overflow-hidden">
                          {activeChild.payments.map((pay) => (
                            <div
                              key={pay.id}
                              className="p-3.5 bg-[hsl(var(--bg-secondary))] flex items-center justify-between gap-4"
                            >
                              <div>
                                <p className="font-semibold text-[hsl(var(--text-primary))]">
                                  Invoice {pay.invoiceNumber}
                                  {pay.reference ? ` · Ref ${pay.reference}` : ''}
                                </p>
                                <p className="text-[11px] text-[hsl(var(--text-tertiary))] capitalize mt-0.5">
                                  {new Date(pay.paidAt).toLocaleDateString()} · {pay.method}
                                </p>
                              </div>
                              <span className="font-bold text-emerald-500 tabular-nums">
                                {formatCurrency(pay.amount)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {activeTab === 'communication' && (
                  <div className="glass-card p-6 border border-[hsl(var(--border))] space-y-6 rounded-2xl animate-fade-in text-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[hsl(var(--border))] pb-4">
                      <div>
                        <h3 className="text-base font-extrabold text-[hsl(var(--text-primary))] flex items-center gap-2">
                          <MessageSquare className="w-5 h-5 text-violet-400" />
                          Parent-Teacher Messaging &amp; Contact Desk
                        </h3>
                        <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
                          Connect with {activeChild.name}&apos;s homeroom teacher and school administration.
                        </p>
                      </div>
                      <Link
                        href={`/${tenant}/parent/messages`}
                        className="flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs transition-colors w-fit"
                      >
                        <MessageSquare className="w-4 h-4" /> Open Chat Hub
                      </Link>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] space-y-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-full bg-violet-600/20 text-violet-400 font-bold flex items-center justify-center">
                            {activeChild.homeroomTeacher.charAt(0)}
                          </div>
                          <div>
                            <p className="font-bold text-sm text-[hsl(var(--text-primary))]">
                              {activeChild.homeroomTeacher}
                            </p>
                            <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                              Homeroom Teacher &bull; {activeChild.className}
                            </p>
                          </div>
                        </div>
                        <Link
                          href={`/${tenant}/parent/messages`}
                          className="w-full py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] hover:bg-violet-600/15 text-[hsl(var(--text-primary))] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors border border-[hsl(var(--border))]"
                        >
                          <Send className="w-3.5 h-3.5" /> Message Homeroom Teacher
                        </Link>
                      </div>

                      <div className="p-4 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] space-y-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-full bg-blue-600/20 text-blue-400 font-bold flex items-center justify-center">
                            A
                          </div>
                          <div>
                            <p className="font-bold text-sm text-[hsl(var(--text-primary))]">
                              School Administration Desk
                            </p>
                            <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                              Fee Billing, Registry &amp; Support
                            </p>
                          </div>
                        </div>
                        <Link
                          href={`/${tenant}/parent/messages`}
                          className="w-full py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] hover:bg-blue-600/15 text-[hsl(var(--text-primary))] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors border border-[hsl(var(--border))]"
                        >
                          <Send className="w-3.5 h-3.5" /> Contact Administration
                        </Link>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-[hsl(var(--border))] space-y-3">
                      <h4 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                        School Notices &amp; Direct Announcements
                      </h4>
                      {workspace?.announcements.length ? (
                        <div className="space-y-2.5">
                          {workspace.announcements.map((ann) => (
                            <div
                              key={ann.id}
                              className="p-3.5 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] space-y-1"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="font-bold text-[hsl(var(--text-primary))]">{ann.title}</p>
                                <span className="text-[11px] text-[hsl(var(--text-tertiary))] tabular-nums">
                                  {new Date(ann.sentAt).toLocaleDateString()}
                                </span>
                              </div>
                              <p className="text-[hsl(var(--text-secondary))] leading-relaxed">{ann.body}</p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-[hsl(var(--text-tertiary))] py-4 text-center">
                          No announcements published to your household yet.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {activeTab === 'conduct' && (
                  <div className="glass-card p-6 border border-[hsl(var(--border))] space-y-6 rounded-2xl animate-fade-in text-xs">
                    <div>
                      <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">
                        Conduct &amp; Discipline Logs
                      </h3>
                      <p className="text-xs text-[hsl(var(--text-tertiary))]">
                        Published commendations, behavioral advisories, and merit balances.
                      </p>
                    </div>

                    {activeConductChild ? (
                      <div className="space-y-3 p-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[hsl(var(--border))]">
                          <div>
                            <h4 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                              {activeConductChild.student_name}
                            </h4>
                            <span className="text-[11px] text-[hsl(var(--text-tertiary))]">
                              Standing: <strong>{activeConductChild.standing.tier}</strong>
                            </span>
                          </div>
                          <div className="flex items-center gap-3 font-mono tabular-nums font-bold">
                            <span className="text-emerald-500">
                              +{activeConductChild.standing.meritPoints} Merits
                            </span>
                            <span className="text-rose-500">
                              -{activeConductChild.standing.demeritPoints} Demerits
                            </span>
                          </div>
                        </div>

                        {activeConductChild.records.length === 0 ? (
                          <p className="text-xs text-[hsl(var(--text-tertiary))] py-3 text-center">
                            No published conduct advisories logged for this student.
                          </p>
                        ) : (
                          <div className="space-y-2.5">
                            {activeConductChild.records.map((rec) => (
                              <div
                                key={rec.id}
                                className="p-3.5 rounded-xl border border-[hsl(var(--border)/0.8)] bg-[hsl(var(--bg-tertiary)/0.35)] space-y-1"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-bold text-[hsl(var(--text-primary))]">
                                    {rec.case_number} · {rec.title}
                                  </span>
                                  <span className="font-mono tabular-nums text-[11px] text-[hsl(var(--text-tertiary))]">
                                    {rec.incident_date}
                                  </span>
                                </div>
                                <p className="text-[hsl(var(--text-secondary))]">{rec.description}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-[hsl(var(--text-tertiary))] py-6 text-center">
                        No released behavior notices logged for {activeChild.name}.
                      </p>
                    )}
                  </div>
                )}

                {activeTab === 'health' && (
                  <div className="glass-card p-6 border border-[hsl(var(--border))] space-y-4 rounded-2xl animate-fade-in text-xs">
                    <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">
                      School Clinic Warnings &amp; Allergies
                    </h3>
                    <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/5 text-rose-500 font-semibold">
                      {activeChild.clinicAlerts}
                    </div>
                  </div>
                )}

                {activeTab === 'settings' && (
                  <div className="space-y-6 animate-fade-in text-xs">
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                      <div className="lg:col-span-2 space-y-6">
                        <form
                          onSubmit={handleSavePreferences}
                          className="glass-card p-5 border border-[hsl(var(--border))] space-y-4 rounded-xl"
                        >
                          <p className="font-bold text-[hsl(var(--text-primary))] flex items-center gap-1.5">
                            <UserCheck className="w-4 h-4 text-[hsl(var(--accent))]" /> Parent Contact Preferences
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <label className="block text-[10px] text-[hsl(var(--text-tertiary))] uppercase font-bold mb-1">
                                Guardian Name
                              </label>
                              <input
                                type="text"
                                disabled
                                value={workspace?.parentRecord?.fullName || ''}
                                className="w-full bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] rounded-xl p-2.5 text-[hsl(var(--text-secondary))]"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-[hsl(var(--text-tertiary))] uppercase font-bold mb-1">
                                Mobile Number *
                              </label>
                              <input
                                type="text"
                                required
                                value={prefPhone}
                                onChange={(e) => setPrefPhone(e.target.value)}
                                className="w-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl p-2.5 font-mono text-[hsl(var(--text-primary))]"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-[hsl(var(--text-tertiary))] uppercase font-bold mb-1">
                                Email Address
                              </label>
                              <input
                                type="email"
                                value={prefEmail}
                                onChange={(e) => setPrefEmail(e.target.value)}
                                className="w-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl p-2.5 font-mono text-[hsl(var(--text-primary))]"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor="parent-theme-select"
                                className="block text-[10px] text-[hsl(var(--text-tertiary))] uppercase font-bold mb-1"
                              >
                                System Color Theme
                              </label>
                              <select
                                id="parent-theme-select"
                                value={themePreference}
                                onChange={(e) => setTheme(e.target.value as ThemePreference)}
                                className="w-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl p-2.5 text-[hsl(var(--text-primary))]"
                              >
                                <option value="dark">Dark Mode</option>
                                <option value="light">Light Mode</option>
                                <option value="system">System Default</option>
                              </select>
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-[10px] text-[hsl(var(--text-tertiary))] uppercase font-bold mb-1">
                                Home Address
                              </label>
                              <input
                                type="text"
                                value={prefAddress}
                                onChange={(e) => setPrefAddress(e.target.value)}
                                className="w-full bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl p-2.5 text-[hsl(var(--text-primary))]"
                              />
                            </div>
                          </div>
                          <div className="flex justify-end">
                            <button
                              type="submit"
                              disabled={saving}
                              className="px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white font-bold hover:opacity-90 disabled:opacity-50"
                            >
                              {saving ? 'Saving...' : 'Save Contact Details'}
                            </button>
                          </div>
                        </form>

                        <form
                          onSubmit={handleSubmitUpdateRequest}
                          className="glass-card p-5 border border-[hsl(var(--border))] space-y-4 rounded-xl bg-[hsl(var(--bg-tertiary)/0.2)]"
                        >
                          <div>
                            <p className="font-bold text-[hsl(var(--text-primary))]">
                              Lodge Child Record Update Request
                            </p>
                            <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
                              Submit an official modification request to the school registrar for {activeChild.name}.
                            </p>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <select
                              required
                              value={reqField}
                              onChange={(e) => setReqField(e.target.value)}
                              className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-lg p-2 text-[hsl(var(--text-primary))]"
                            >
                              <option value="">Select Child Field...</option>
                              <option value="Child Legal Name Correction">
                                Child Legal Name Correction
                              </option>
                              <option value="Home Address Update">Home Address Update</option>
                              <option value="Emergency Guardian Change">Emergency Guardian Change</option>
                              <option value="Medical Alerts Update">Medical Alerts Update</option>
                            </select>
                            <input
                              type="text"
                              required
                              value={reqValue}
                              onChange={(e) => setReqValue(e.target.value)}
                              placeholder="Proposed value..."
                              className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-lg p-2 text-[hsl(var(--text-primary))]"
                            />
                            <button
                              type="submit"
                              disabled={saving}
                              className="px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white font-bold hover:opacity-90 disabled:opacity-50"
                            >
                              Submit Request
                            </button>
                          </div>
                        </form>

                        <div className="glass-card p-5 border border-[hsl(var(--border))] space-y-3 rounded-xl">
                          <p className="font-bold text-[hsl(var(--text-primary))]">
                            Submitted Record Update Requests
                          </p>
                          {!workspace?.updateRequests.length ? (
                            <p className="text-[11px] text-[hsl(var(--text-tertiary))] py-2">
                              No record modification requests submitted yet.
                            </p>
                          ) : (
                            <div className="divide-y divide-[hsl(var(--border)/0.6)]">
                              {workspace.updateRequests.map((req) => (
                                <div key={req.id} className="py-2.5 flex flex-wrap items-start justify-between gap-2">
                                  <div className="space-y-0.5">
                                    <p className="font-semibold text-[hsl(var(--text-primary))]">
                                      {req.studentName} · {req.field}
                                    </p>
                                    <p className="text-[11px] text-[hsl(var(--text-secondary))]">
                                      Proposed: {req.proposedValue}
                                    </p>
                                    {req.notes && (
                                      <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                                        Registrar note: {req.notes}
                                      </p>
                                    )}
                                    <p className="text-[10px] text-[hsl(var(--text-tertiary))] tabular-nums">
                                      Submitted {new Date(req.createdAt).toLocaleDateString()}
                                    </p>
                                  </div>
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-semibold capitalize border ${
                                      req.status === 'approved'
                                        ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                                        : req.status === 'rejected'
                                          ? 'bg-rose-500/10 text-rose-500 border-rose-500/20'
                                          : 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                                    }`}
                                  >
                                    {req.status}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="space-y-4">
                        <div className="glass-card p-5 border border-rose-500/20 bg-rose-500/5 space-y-4 rounded-xl">
                          <div className="border-b border-rose-500/20 pb-3">
                            <p className="font-bold text-rose-500 flex items-center gap-1.5">
                              <AlertTriangle className="w-4 h-4" /> Protected Child Records
                            </p>
                            <p className="text-[10px] text-[hsl(var(--text-tertiary))] mt-1">
                              Official registry details can only be amended after registrar verification.
                            </p>
                          </div>
                          <div className="space-y-3 text-[11px]">
                            <div className="p-3 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] space-y-1">
                              <p className="font-bold text-[hsl(var(--text-tertiary))] uppercase text-[9px]">
                                Official Registry
                              </p>
                              <p className="text-[hsl(var(--text-primary))] font-semibold">
                                Admission: {activeChild.admissionNo}
                              </p>
                              <p className="text-[hsl(var(--text-secondary))]">
                                Name: {activeChild.name}
                              </p>
                              <p className="text-[hsl(var(--text-secondary))]">DOB: {activeChild.dob}</p>
                            </div>
                            <div className="p-3 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] space-y-1">
                              <p className="font-bold text-[hsl(var(--text-tertiary))] uppercase text-[9px]">
                                Placement
                              </p>
                              <p className="text-[hsl(var(--text-primary))] font-semibold">
                                {activeChild.stream}
                              </p>
                              <p className="text-[hsl(var(--text-secondary))]">
                                House: {activeChild.house}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default function ParentPortalDashboard() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-[hsl(var(--text-tertiary))]">
          Loading Parent Portal...
        </div>
      }
    >
      <ParentPortalWorkspaceInner />
    </Suspense>
  );
}
