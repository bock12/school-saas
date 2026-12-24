'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Phone,
  BookOpen,
  Users,
  User,
  DollarSign,
  FileText,
  MessageSquare,
  Pencil,
  Ban,
  UserCheck,
  Send,
  Trash2,
  Plus,
  X,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import {
  updateParentProfile,
  updateParentPortalAccess,
  sendDirectParentMessage,
  upsertStudentParentRelationship,
  deleteStudentParentRelationship,
  type Parent360Extras,
} from '@/lib/actions/parents';
import { deleteParent } from '../actions';
import { formatCurrency } from '@/lib/utils';

interface ParentProfileView {
  id: string;
  name: string;
  first_name: string;
  last_name: string;
  phone: string;
  email: string;
  occupation: string;
  address: string;
  is_active: boolean;
  portalStatus: string;
  prefContact: string;
  outstanding_balance: number;
}

interface LinkedChildView {
  linkId: string;
  id: string;
  name: string;
  grade: string;
  admissionNumber: string;
  stream: string;
  isPrimary: boolean;
  isEmergencyContact: boolean;
  status: string;
}

interface StudentOption {
  id: string;
  fullName: string;
  admissionNumber: string | null;
}

export function ParentDetailClient({
  tenant,
  parent,
  linkedChildren,
  extras,
  studentOptions,
}: {
  tenant: string;
  parent: ParentProfileView;
  linkedChildren: LinkedChildView[];
  extras: Parent360Extras;
  studentOptions: StudentOption[];
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState('overview');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );
  const [busyAction, setBusyAction] = useState(false);

  // Edit profile modal
  const [editOpen, setEditOpen] = useState(false);
  const [editFirst, setEditFirst] = useState(parent.first_name);
  const [editLast, setEditLast] = useState(parent.last_name);
  const [editPhone, setEditPhone] = useState(parent.phone);
  const [editEmail, setEditEmail] = useState(parent.email);
  const [editOccupation, setEditOccupation] = useState(parent.occupation);
  const [editAddress, setEditAddress] = useState(parent.address);

  // Send message modal
  const [msgOpen, setMsgOpen] = useState(false);
  const [msgTitle, setMsgTitle] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [msgChannel, setMsgChannel] = useState<'in_app' | 'email' | 'sms'>('in_app');
  const [msgPriority, setMsgPriority] = useState<'low' | 'normal' | 'high' | 'urgent'>('normal');

  // Link child modal
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkStudentId, setLinkStudentId] = useState(studentOptions[0]?.id || '');
  const [linkRelationship, setLinkRelationship] = useState('Guardian');
  const [linkPrimary, setLinkPrimary] = useState(true);
  const [linkEmergency, setLinkEmergency] = useState(true);

  // Delete modal
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [unlinkTarget, setUnlinkTarget] = useState<LinkedChildView | null>(null);

  const tabs = [
    { id: 'overview', label: 'Overview', icon: User },
    { id: 'personal', label: 'Account Info', icon: BookOpen },
    { id: 'contact', label: 'Contact Details', icon: Phone },
    { id: 'children', label: 'Linked Children', icon: Users },
    { id: 'communication', label: 'Communications', icon: MessageSquare },
    { id: 'finance', label: 'Finance & Tuition', icon: DollarSign },
    { id: 'documents', label: 'Documents', icon: FileText },
  ];

  const initials = parent.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() || '')
    .join('');

  const handleTogglePortal = async () => {
    setBusyAction(true);
    setFeedback(null);
    const mode = parent.is_active ? 'suspend' : 'approve';
    const res = await updateParentPortalAccess(tenant, parent.id, mode);
    setBusyAction(false);
    if (!res.success) {
      setFeedback({ type: 'error', message: res.error || 'Failed to update portal access.' });
      return;
    }
    setFeedback({
      type: 'success',
      message:
        mode === 'suspend'
          ? 'Portal access suspended.'
          : 'Portal access activated and matching user account linked where available.',
    });
    router.refresh();
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    setFeedback(null);
    const res = await updateParentProfile(tenant, {
      parentId: parent.id,
      firstName: editFirst,
      lastName: editLast,
      phone: editPhone,
      email: editEmail || null,
      occupation: editOccupation || null,
      address: editAddress || null,
    });
    setBusyAction(false);
    if (!res.success) {
      setFeedback({ type: 'error', message: res.error || 'Failed to update profile.' });
      return;
    }
    setEditOpen(false);
    setFeedback({ type: 'success', message: 'Parent profile updated.' });
    router.refresh();
  };

  const handleSendDirectMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    setFeedback(null);
    const res = await sendDirectParentMessage(tenant, {
      parentId: parent.id,
      title: msgTitle,
      body: msgBody,
      channel: msgChannel,
      priority: msgPriority,
    });
    setBusyAction(false);
    if (!res.success) {
      setFeedback({ type: 'error', message: res.error || 'Failed to send notice.' });
      return;
    }
    setMsgOpen(false);
    setMsgTitle('');
    setMsgBody('');
    setFeedback({ type: 'success', message: 'Direct notice sent and logged.' });
    router.refresh();
  };

  const handleLinkChild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkStudentId) return;
    setBusyAction(true);
    setFeedback(null);
    const res = await upsertStudentParentRelationship(tenant, {
      parentId: parent.id,
      studentId: linkStudentId,
      relationship: linkRelationship,
      isPrimary: linkPrimary,
      isEmergencyContact: linkEmergency,
    });
    setBusyAction(false);
    if (!res.success) {
      setFeedback({ type: 'error', message: res.error || 'Failed to link student.' });
      return;
    }
    setLinkOpen(false);
    setFeedback({ type: 'success', message: 'Student linked successfully.' });
    router.refresh();
  };

  const handleUnlinkChild = async () => {
    if (!unlinkTarget) return;
    setBusyAction(true);
    setFeedback(null);
    const res = await deleteStudentParentRelationship(tenant, unlinkTarget.linkId);
    setBusyAction(false);
    setUnlinkTarget(null);
    if (!res.success) {
      setFeedback({ type: 'error', message: res.error || 'Failed to unlink student.' });
      return;
    }
    setFeedback({ type: 'success', message: `Unlinked ${unlinkTarget.name}.` });
    router.refresh();
  };

  const handleDeleteParent = async () => {
    setBusyAction(true);
    setFeedback(null);
    const res = await deleteParent(tenant, parent.id);
    setBusyAction(false);
    setDeleteOpen(false);
    if (!res.success) {
      setFeedback({ type: 'error', message: res.error || 'Failed to delete parent record.' });
      return;
    }
    router.push(`/${tenant}/admin/parents/contacts`);
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={() => router.back()}
          className="inline-flex items-center gap-1.5 text-sm text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEditFirst(parent.first_name);
              setEditLast(parent.last_name);
              setEditPhone(parent.phone);
              setEditEmail(parent.email);
              setEditOccupation(parent.occupation);
              setEditAddress(parent.address);
              setEditOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
          >
            <Pencil className="w-3.5 h-3.5" /> Edit Profile
          </button>
          <button
            type="button"
            onClick={() => setMsgOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.25)] text-xs font-semibold hover:bg-[hsl(var(--accent))] hover:text-white transition-colors"
          >
            <Send className="w-3.5 h-3.5" /> Send Notice
          </button>
          <button
            type="button"
            disabled={busyAction}
            onClick={() => void handleTogglePortal()}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-50 ${
              parent.is_active
                ? 'border-amber-500/25 bg-amber-500/10 text-amber-500 hover:bg-amber-500 hover:text-white'
                : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500 hover:text-white'
            }`}
          >
            {parent.is_active ? (
              <>
                <Ban className="w-3.5 h-3.5" /> Suspend Portal
              </>
            ) : (
              <>
                <UserCheck className="w-3.5 h-3.5" /> Activate Portal
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setDeleteOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-500 text-xs font-semibold hover:bg-rose-500 hover:text-white transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border text-xs font-semibold ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-500'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-500'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Hero Header */}
      <div className="glass-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-indigo-500/20 to-purple-500/20 border border-[hsl(var(--border))] flex items-center justify-center text-indigo-400 text-2xl font-bold flex-shrink-0">
            {initials || 'P'}
          </div>
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">{parent.name}</h1>
              <span
                className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-md border ${
                  parent.portalStatus === 'Active'
                    ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                    : parent.portalStatus === 'Suspended'
                      ? 'bg-rose-500/10 text-rose-500 border-rose-500/20'
                      : 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                }`}
              >
                PORTAL: {parent.portalStatus.toUpperCase()}
              </span>
            </div>
            <p className="text-xs text-[hsl(var(--text-tertiary))] mt-1">
              Parent ID:{' '}
              <code className="font-mono text-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.1)] px-1.5 py-0.5 rounded">
                {parent.id.split('-')[0]}
              </code>
              <span className="mx-2">•</span> Occupation: {parent.occupation || '—'}
            </p>
            <p className="text-sm text-[hsl(var(--text-secondary))] mt-1 tabular-nums">
              Contact: {parent.phone || '—'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-6 border-t md:border-t-0 pt-4 md:pt-0 border-[hsl(var(--border))]">
          <div className="text-left md:text-right">
            <p className="text-xs text-[hsl(var(--text-tertiary))]">Outstanding Balance</p>
            <p className="text-lg font-bold text-amber-500 tabular-nums">
              {formatCurrency(parent.outstanding_balance)}
            </p>
          </div>
          <div className="text-left md:text-right">
            <p className="text-xs text-[hsl(var(--text-tertiary))]">Preferred Channel</p>
            <p className="text-lg font-bold text-[hsl(var(--accent))]">{parent.prefContact}</p>
          </div>
          <div className="text-left md:text-right">
            <p className="text-xs text-[hsl(var(--text-tertiary))]">Linked Children</p>
            <p className="text-sm font-bold text-[hsl(var(--text-primary))] tabular-nums">
              {linkedChildren.length} student{linkedChildren.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>
      </div>

      {/* Tabs navigation */}
      <div className="glass-card p-1 flex gap-1 overflow-x-auto whitespace-nowrap scrollbar-none">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold transition-all flex-shrink-0 ${
              activeTab === tab.id
                ? 'bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.2)]'
                : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
            }`}
          >
            <tab.icon className="w-3.5 h-3.5" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Contents */}
      <div className="space-y-6">
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-6 animate-fade-in">
              <div className="glass-card p-5 space-y-4">
                <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
                  Overview Details
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <span className="text-xs text-[hsl(var(--text-tertiary))]">Occupation / Profession</span>
                    <p className="text-sm font-semibold text-[hsl(var(--text-primary))] mt-0.5">
                      {parent.occupation || '—'}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-[hsl(var(--text-tertiary))]">Preferred Contact</span>
                    <p className="text-sm font-semibold text-[hsl(var(--text-primary))] mt-0.5">
                      {parent.prefContact}
                    </p>
                  </div>
                </div>
              </div>

              <div className="glass-card p-5">
                <div className="flex items-center justify-between pb-2 border-b border-[hsl(var(--border))] mb-4">
                  <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                    Linked Children
                  </h3>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setLinkOpen(true)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[hsl(var(--accent))] hover:underline"
                    >
                      <Plus className="w-3.5 h-3.5" /> Link Child
                    </button>
                    <Link
                      href={`/${tenant}/admin/parents/relationships`}
                      className="text-xs font-semibold text-[hsl(var(--text-secondary))] hover:underline"
                    >
                      Matrix
                    </Link>
                  </div>
                </div>
                {linkedChildren.length === 0 ? (
                  <p className="text-xs text-[hsl(var(--text-tertiary))] py-4">
                    No active students are linked to this guardian yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {linkedChildren.map((child) => (
                      <div
                        key={child.id}
                        className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[hsl(var(--bg-tertiary)/0.5)] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
                      >
                        <Link href={`/${tenant}/admin/students/${child.id}`} className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">
                            {child.name}
                          </p>
                          <p className="text-xs text-[hsl(var(--text-tertiary))]">
                            {child.grade} • {child.admissionNumber} • {child.stream}
                          </p>
                        </Link>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-500/10 text-blue-500 border border-blue-500/20">
                            {child.status}
                          </span>
                          <button
                            type="button"
                            onClick={() => setUnlinkTarget(child)}
                            aria-label={`Unlink ${child.name}`}
                            className="p-1 rounded text-[hsl(var(--text-tertiary))] hover:text-rose-500 hover:bg-rose-500/10"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Communications timeline */}
            <div className="glass-card p-5 space-y-4 animate-fade-in">
              <div className="flex items-center justify-between pb-2 border-b border-[hsl(var(--border))]">
                <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                  Recent Message Logs
                </h3>
                <Link
                  href={`/${tenant}/admin/parents/communication`}
                  className="text-xs font-semibold text-[hsl(var(--accent))] hover:underline"
                >
                  Open Desk
                </Link>
              </div>
              {extras.communications.length === 0 ? (
                <p className="text-xs text-[hsl(var(--text-tertiary))] py-4">
                  No parent broadcasts or direct notifications logged yet.
                </p>
              ) : (
                <div className="space-y-5 relative pl-4 border-l border-[hsl(var(--border))] ml-2 mt-4">
                  {extras.communications.slice(0, 6).map((ev) => (
                    <div key={ev.id} className="relative space-y-1">
                      <div className="absolute w-2 h-2 rounded-full bg-[hsl(var(--accent))] -left-[21px] top-1.5" />
                      <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                        {ev.subject}
                      </h4>
                      <span className="text-[10px] text-[hsl(var(--text-tertiary))] block tabular-nums">
                        {new Date(ev.date).toLocaleDateString()} • {ev.channel}
                      </span>
                      <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5 leading-relaxed line-clamp-2">
                        {ev.body}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'personal' && (
          <div className="glass-card p-5 max-w-4xl animate-fade-in space-y-6">
            <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
              Parent Record Details
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-[hsl(var(--text-tertiary))]">Full Legal Name</label>
                <p className="text-sm font-semibold text-[hsl(var(--text-primary))] mt-0.5">
                  {parent.name}
                </p>
              </div>
              <div>
                <label className="text-xs text-[hsl(var(--text-tertiary))]">Occupation</label>
                <p className="text-sm font-semibold text-[hsl(var(--text-primary))] mt-0.5">
                  {parent.occupation || '—'}
                </p>
              </div>
              <div>
                <label className="text-xs text-[hsl(var(--text-tertiary))]">Portal Access Status</label>
                <p className="text-sm font-semibold text-[hsl(var(--text-primary))] mt-0.5">
                  {parent.portalStatus}
                </p>
              </div>
              <div>
                <label className="text-xs text-[hsl(var(--text-tertiary))]">Record ID</label>
                <p className="text-sm font-mono text-[hsl(var(--text-primary))] mt-0.5">
                  {parent.id}
                </p>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'contact' && (
          <div className="glass-card p-5 max-w-4xl animate-fade-in space-y-6">
            <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
              Contact Details
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-[hsl(var(--text-tertiary))]">Mobile Number</label>
                <p className="text-sm font-semibold text-[hsl(var(--text-primary))] mt-0.5 tabular-nums">
                  {parent.phone || '—'}
                </p>
              </div>
              <div>
                <label className="text-xs text-[hsl(var(--text-tertiary))]">Primary Email</label>
                <p className="text-sm font-semibold text-[hsl(var(--text-primary))] mt-0.5">
                  {parent.email || '—'}
                </p>
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs text-[hsl(var(--text-tertiary))]">Home Address</label>
                <p className="text-sm font-semibold text-[hsl(var(--text-primary))] mt-0.5">
                  {parent.address || '—'}
                </p>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'children' && (
          <div className="glass-card p-5 animate-fade-in space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[hsl(var(--border))]">
              <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                Assigned Sibling Group
              </h3>
              <button
                type="button"
                onClick={() => setLinkOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90"
              >
                <Plus className="w-3.5 h-3.5" /> Link Child
              </button>
            </div>
            {linkedChildren.length === 0 ? (
              <p className="text-xs text-[hsl(var(--text-tertiary))] py-6 text-center">
                No students linked to this guardian account.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {linkedChildren.map((child) => (
                  <div
                    key={child.id}
                    className="p-4 rounded-xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] flex items-center justify-between gap-3"
                  >
                    <Link href={`/${tenant}/admin/students/${child.id}`} className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[hsl(var(--text-primary))] hover:text-[hsl(var(--accent))] truncate">
                        {child.name}
                      </p>
                      <p className="text-xs text-[hsl(var(--text-tertiary))]">
                        {child.grade} • {child.admissionNumber} • {child.stream}
                      </p>
                    </Link>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs text-emerald-500 font-semibold">{child.status}</span>
                      <button
                        type="button"
                        onClick={() => setUnlinkTarget(child)}
                        aria-label={`Unlink ${child.name}`}
                        className="p-1.5 rounded text-[hsl(var(--text-tertiary))] hover:text-rose-500 hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'communication' && (
          <div className="glass-card p-5 animate-fade-in space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[hsl(var(--border))]">
              <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                Communication Ledger Logs
              </h3>
              <button
                type="button"
                onClick={() => setMsgOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90"
              >
                <Send className="w-3.5 h-3.5" /> Send Direct Notice
              </button>
            </div>
            {extras.communications.length === 0 ? (
              <p className="text-xs text-[hsl(var(--text-tertiary))] py-6 text-center">
                No notifications or announcements sent to this parent yet.
              </p>
            ) : (
              <div className="divide-y divide-[hsl(var(--border)/0.5)]">
                {extras.communications.map((log) => (
                  <div key={log.id} className="py-3 flex items-start justify-between flex-wrap gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                        {log.subject}
                      </p>
                      <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">{log.body}</p>
                      <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-1 tabular-nums">
                        {new Date(log.date).toLocaleString()}
                      </p>
                    </div>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))]">
                      {log.channel}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'finance' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-fade-in">
            <div className="glass-card p-5 space-y-4 h-fit">
              <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
                Fee Statement Summary
              </h3>
              <div className="space-y-3 text-sm">
                <div>
                  <span className="text-xs text-[hsl(var(--text-tertiary))] block">
                    Consolidated Outstanding Balance
                  </span>
                  <span className="text-xl font-bold text-amber-500 tabular-nums">
                    {formatCurrency(extras.outstandingBalance)}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-[hsl(var(--text-tertiary))] block">Invoices On File</span>
                  <span className="text-sm font-semibold text-[hsl(var(--text-primary))] tabular-nums">
                    {extras.invoices.length} invoice(s)
                  </span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-2 space-y-6">
              <div className="glass-card p-5 space-y-4">
                <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
                  Student Fee Invoices
                </h3>
                {extras.invoices.length === 0 ? (
                  <p className="text-xs text-[hsl(var(--text-tertiary))] py-4">
                    No fee invoices recorded for linked children.
                  </p>
                ) : (
                  <div className="divide-y divide-[hsl(var(--border)/0.5)]">
                    {extras.invoices.map((inv) => (
                      <div key={inv.id} className="py-2.5 flex items-center justify-between gap-4">
                        <div>
                          <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                            {inv.studentName} · {inv.invoiceNumber}
                          </p>
                          <p className="text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
                            {inv.dueDate ? `Due ${inv.dueDate}` : 'No due date'} · Paid{' '}
                            {formatCurrency(inv.paidAmount)} of {formatCurrency(inv.totalAmount)}
                          </p>
                        </div>
                        <span className="text-xs font-semibold capitalize px-2 py-0.5 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]">
                          {inv.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="glass-card p-5 space-y-4">
                <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
                  Payment Transaction Ledger
                </h3>
                {extras.payments.length === 0 ? (
                  <p className="text-xs text-[hsl(var(--text-tertiary))] py-4">
                    No completed fee payments recorded yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[hsl(var(--border)/0.5)]">
                    {extras.payments.map((tx) => (
                      <div key={tx.id} className="flex items-center justify-between py-2.5">
                        <div>
                          <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                            {tx.description}
                          </p>
                          <p className="text-xs text-[hsl(var(--text-tertiary))] capitalize">
                            {new Date(tx.paidAt).toLocaleDateString()} • {tx.method}
                          </p>
                        </div>
                        <span className="text-sm font-bold text-emerald-500 tabular-nums">
                          {formatCurrency(tx.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'documents' && (
          <div className="glass-card p-5 animate-fade-in space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[hsl(var(--border))]">
              <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                Parent &amp; Consent Documents Archive
              </h3>
              <Link
                href={`/${tenant}/admin/parents/documents`}
                className="text-xs font-semibold text-[hsl(var(--accent))] hover:underline"
              >
                Open Document Vault
              </Link>
            </div>
            {extras.documents.length === 0 ? (
              <p className="text-xs text-[hsl(var(--text-tertiary))] py-6 text-center">
                No documents attached to this parent profile yet. Upload records in the Document Vault.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {extras.documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="p-4 rounded-xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">
                        {doc.title}
                      </p>
                      <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
                        {doc.category} • {new Date(doc.createdAt).toLocaleDateString()}
                        {doc.fileSizeBytes
                          ? ` • ${(doc.fileSizeBytes / 1024).toFixed(0)} KB`
                          : ''}
                      </p>
                    </div>
                    <Link
                      href={`/${tenant}/admin/parents/documents`}
                      className="text-xs text-[hsl(var(--accent))] hover:underline flex-shrink-0 font-semibold"
                    >
                      View in Vault
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Edit Profile Modal */}
      {editOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[hsl(var(--text-primary))]">
                Edit Parent Profile
              </h2>
              <button type="button" onClick={() => setEditOpen(false)} aria-label="Close">
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                    First Name *
                  </label>
                  <input
                    required
                    value={editFirst}
                    onChange={(e) => setEditFirst(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                    Last Name *
                  </label>
                  <input
                    required
                    value={editLast}
                    onChange={(e) => setEditLast(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                    Phone Number *
                  </label>
                  <input
                    required
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                    Occupation
                  </label>
                  <input
                    value={editOccupation}
                    onChange={(e) => setEditOccupation(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                    Address
                  </label>
                  <input
                    value={editAddress}
                    onChange={(e) => setEditAddress(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {busyAction ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Send Direct Notice Modal */}
      {msgOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[hsl(var(--text-primary))]">
                Send Direct Notice to {parent.name}
              </h2>
              <button type="button" onClick={() => setMsgOpen(false)} aria-label="Close">
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>
            <form onSubmit={handleSendDirectMessage} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                  Subject *
                </label>
                <input
                  required
                  value={msgTitle}
                  onChange={(e) => setMsgTitle(e.target.value)}
                  placeholder="e.g. Fee Reminder or Meeting Request"
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                    Channel
                  </label>
                  <select
                    value={msgChannel}
                    onChange={(e) => setMsgChannel(e.target.value as 'in_app' | 'email' | 'sms')}
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm"
                  >
                    <option value="in_app">In-App Portal</option>
                    <option value="email">Email</option>
                    <option value="sms">SMS</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                    Priority
                  </label>
                  <select
                    value={msgPriority}
                    onChange={(e) =>
                      setMsgPriority(e.target.value as 'low' | 'normal' | 'high' | 'urgent')
                    }
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm"
                  >
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                  Message *
                </label>
                <textarea
                  required
                  rows={4}
                  value={msgBody}
                  onChange={(e) => setMsgBody(e.target.value)}
                  className="w-full p-3 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMsgOpen(false)}
                  className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {busyAction ? 'Sending...' : 'Send Notice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Link Child Modal */}
      {linkOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[hsl(var(--text-primary))]">
                Link Student to {parent.name}
              </h2>
              <button type="button" onClick={() => setLinkOpen(false)} aria-label="Close">
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>
            <form onSubmit={handleLinkChild} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                  Student
                </label>
                <select
                  required
                  value={linkStudentId}
                  onChange={(e) => setLinkStudentId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm"
                >
                  {studentOptions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} {s.admissionNumber ? `(${s.admissionNumber})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                  Relationship
                </label>
                <select
                  value={linkRelationship}
                  onChange={(e) => setLinkRelationship(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-primary))] border border-[hsl(var(--border))] text-sm"
                >
                  <option value="Father">Father</option>
                  <option value="Mother">Mother</option>
                  <option value="Guardian">Guardian</option>
                  <option value="Sponsor">Sponsor</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div className="space-y-2 text-xs text-[hsl(var(--text-secondary))]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={linkPrimary}
                    onChange={(e) => setLinkPrimary(e.target.checked)}
                  />
                  Primary billing &amp; academic guardian
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={linkEmergency}
                    onChange={(e) => setLinkEmergency(e.target.checked)}
                  />
                  Authorized emergency &amp; pickup contact
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLinkOpen(false)}
                  className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyAction || !linkStudentId}
                  className="px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {busyAction ? 'Linking...' : 'Save Link'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Unlink Confirmation Modal */}
      {unlinkTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] p-6 space-y-4 shadow-xl">
            <h2 className="text-base font-bold text-[hsl(var(--text-primary))]">
              Unlink {unlinkTarget.name}?
            </h2>
            <p className="text-xs text-[hsl(var(--text-secondary))]">
              This removes the guardian relationship between {parent.name} and {unlinkTarget.name}. Neither record is deleted.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUnlinkTarget(null)}
                className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleUnlinkChild()}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold disabled:opacity-50"
              >
                {busyAction ? 'Unlinking...' : 'Unlink'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Parent Confirmation Modal */}
      {deleteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] p-6 space-y-4 shadow-xl">
            <h2 className="text-base font-bold text-[hsl(var(--text-primary))]">
              Delete {parent.name}?
            </h2>
            <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
              This permanently removes the parent record and student relationship links. If official school documents are attached, deletion is blocked and you should suspend portal access instead.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteOpen(false)}
                className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleDeleteParent()}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold disabled:opacity-50"
              >
                {busyAction ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
