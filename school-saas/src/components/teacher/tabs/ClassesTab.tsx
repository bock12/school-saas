'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { TeacherData } from '../TeacherDashboardContent';
import {
  getTeacherAssignedClasses,
  type TeacherAssignedClassRecord,
} from '@/app/actions/academics-hub';
import {
  Users,
  Eye,
  CheckSquare,
  Award,
  Star,
  Loader2,
  AlertCircle,
  BookOpen,
} from 'lucide-react';

function getScoreColor(score: number) {
  if (score >= 75) return 'text-emerald-400';
  if (score >= 60) return 'text-amber-400';
  return 'text-red-400';
}

function getAttendanceColor(rate: number) {
  if (rate >= 90) return '#10b981';
  if (rate >= 75) return '#f59e0b';
  return '#ef4444';
}

export function ClassesTab({ teacher }: { teacher: TeacherData }) {
  const router = useRouter();
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [classes, setClasses] = useState<TeacherAssignedClassRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [teacherFound, setTeacherFound] = useState(true);
  const [academicYearName, setAcademicYearName] = useState<string | null>(null);

  const loadClasses = useCallback(async () => {
    if (!teacher.tenantSlug) return;
    setLoading(true);
    setError(null);
    const res = await getTeacherAssignedClasses(teacher.tenantSlug);
    if (!res.success) {
      setError(res.error || 'Failed to load assigned classes.');
      setClasses([]);
    } else {
      setClasses(res.data);
      setTeacherFound(res.teacherFound);
      setAcademicYearName(res.academicYearName);
    }
    setLoading(false);
  }, [teacher.tenantSlug]);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  const navigateToTab = (tab: string) => {
    router.push(`/${teacher.tenantSlug}/teacher?tab=${tab}`);
  };

  const totalStudents = classes.reduce((sum, c) => sum + c.students, 0);
  const formMasterCount = classes.filter((c) => c.isFormMaster).length;

  const attendanceClasses = classes.filter((c) => c.attendanceRate !== null);
  const avgAttendanceLabel =
    attendanceClasses.length > 0
      ? `${Math.round(
          attendanceClasses.reduce((s, c) => s + (c.attendanceRate ?? 0), 0) /
            attendanceClasses.length
        )}%`
      : '—';

  const scoredClasses = classes.filter((c) => c.avgScore !== null);
  const avgScoreLabel =
    scoredClasses.length > 0
      ? `${Math.round(
          scoredClasses.reduce((s, c) => s + (c.avgScore ?? 0), 0) /
            scoredClasses.length
        )}%`
      : '—';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-[hsl(var(--text-primary))]">My Classes</h1>
          <p className="text-sm text-[hsl(var(--text-secondary))]">
            {classes.length} class{classes.length === 1 ? '' : 'es'} assigned · {totalStudents} total students
            {academicYearName ? ` · ${academicYearName}` : ''}
          </p>
        </div>
        <div className="flex gap-2">
          {(['grid', 'list'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                view === v
                  ? 'bg-[hsl(var(--accent))] text-white'
                  : 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
              }`}
            >
              {v.charAt(0).toUpperCase() + v.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 flex items-center gap-2.5 text-xs font-semibold text-rose-400">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total Classes', value: classes.length, icon: Users, color: 'bg-indigo-500' },
          { label: 'Form Master', value: formMasterCount, icon: Star, color: 'bg-amber-500' },
          { label: 'Avg Attendance', value: avgAttendanceLabel, icon: CheckSquare, color: 'bg-emerald-500' },
          { label: 'Avg Performance', value: avgScoreLabel, icon: Award, color: 'bg-purple-500' },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="glass-card rounded-2xl p-4 flex items-center gap-3">
              <div className={`w-9 h-9 rounded-xl ${stat.color} flex items-center justify-center flex-shrink-0`}>
                <Icon className="w-4.5 h-4.5 text-white" />
              </div>
              <div>
                <p className="text-lg font-black text-[hsl(var(--text-primary))]">{stat.value}</p>
                <p className="text-[10px] text-[hsl(var(--text-tertiary))]">{stat.label}</p>
              </div>
            </div>
          );
        })}
      </div>

      {loading ? (
        <div className="glass-card rounded-2xl py-16 flex items-center justify-center gap-2.5 text-sm text-[hsl(var(--text-secondary))]">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading assigned classes…
        </div>
      ) : classes.length === 0 ? (
        <div className="glass-card rounded-2xl p-10 text-center space-y-2">
          <BookOpen className="w-8 h-8 text-[hsl(var(--text-tertiary))] mx-auto" />
          <p className="text-sm font-bold text-[hsl(var(--text-primary))]">
            {teacherFound ? 'No classes assigned yet' : 'No active teacher profile linked'}
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto">
            {teacherFound
              ? 'Once an administrator assigns you as Form Master or allocates subject offerings, your classes will appear here.'
              : 'Your account is not currently linked to an active staff teacher record in this school.'}
          </p>
        </div>
      ) : view === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {classes.map((cls) => (
            <div key={cls.id} className="glass-card rounded-2xl p-5 hover:shadow-lg transition-all group">
              {/* Card Header */}
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[hsl(var(--accent)/0.2)] to-[hsl(var(--accent)/0.05)] flex items-center justify-center">
                    <span className="text-sm font-black text-[hsl(var(--accent))]">
                      {cls.sectionName.substring(0, 3).toUpperCase()}
                    </span>
                  </div>
                  <div>
                    <p className="font-black text-[hsl(var(--text-primary))] text-base">{cls.name}</p>
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">
                      {cls.department} · {cls.level}
                    </p>
                  </div>
                </div>
                {cls.isFormMaster && (
                  <span className="text-[9px] px-2 py-1 rounded-lg bg-amber-500/15 text-amber-400 font-black flex items-center gap-1">
                    <Star className="w-3 h-3" />Form Master
                  </span>
                )}
              </div>

              {/* Subjects */}
              <div className="flex flex-wrap gap-1 mb-4 min-h-[22px]">
                {cls.subjects.length > 0 ? (
                  cls.subjects.map((s) => (
                    <span key={s} className="text-[10px] px-2 py-0.5 rounded-md bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] font-semibold">
                      {s}
                    </span>
                  ))
                ) : (
                  <span className="text-[10px] px-2 py-0.5 rounded-md bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))]">
                    Form Tutor Section
                  </span>
                )}
              </div>

              {/* Stats */}
              <div className="space-y-3 mb-4">
                <div className="flex justify-between text-xs">
                  <span className="text-[hsl(var(--text-tertiary))]">Students</span>
                  <span className="font-bold text-[hsl(var(--text-primary))]">
                    {cls.students}/{cls.capacity}
                  </span>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[hsl(var(--text-tertiary))]">Attendance (30d)</span>
                    <span
                      className="font-bold"
                      style={{
                        color:
                          cls.attendanceRate !== null
                            ? getAttendanceColor(cls.attendanceRate)
                            : 'hsl(var(--text-tertiary))',
                      }}
                    >
                      {cls.attendanceRate !== null ? `${cls.attendanceRate}%` : 'No logs'}
                    </span>
                  </div>
                  <div className="h-1.5 bg-[hsl(var(--bg-tertiary))] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${cls.attendanceRate ?? 0}%`,
                        background:
                          cls.attendanceRate !== null
                            ? getAttendanceColor(cls.attendanceRate)
                            : 'transparent',
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[hsl(var(--text-tertiary))]">Avg Score</span>
                    <span
                      className={`font-bold ${
                        cls.avgScore !== null ? getScoreColor(cls.avgScore) : 'text-[hsl(var(--text-tertiary))]'
                      }`}
                    >
                      {cls.avgScore !== null ? `${cls.avgScore}%` : 'No marks'}
                    </span>
                  </div>
                  <div className="h-1.5 bg-[hsl(var(--bg-tertiary))] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all bg-purple-500"
                      style={{ width: `${cls.avgScore ?? 0}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[hsl(var(--border)/0.5)]">
                {[
                  { icon: Eye, label: 'Students', tab: 'students' },
                  { icon: CheckSquare, label: 'Attendance', tab: 'attendance' },
                  { icon: Award, label: 'Results', tab: 'gradebook' },
                ].map((action) => {
                  const Icon = action.icon;
                  return (
                    <button
                      key={action.label}
                      type="button"
                      onClick={() => navigateToTab(action.tab)}
                      className="flex flex-col items-center gap-1 p-2 rounded-lg hover:bg-[hsl(var(--bg-tertiary))] transition-colors group/btn"
                    >
                      <Icon className="w-4 h-4 text-[hsl(var(--text-tertiary))] group-hover/btn:text-[hsl(var(--accent))] transition-colors" />
                      <span className="text-[9px] text-[hsl(var(--text-tertiary))] group-hover/btn:text-[hsl(var(--text-secondary))]">
                        {action.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              <p className="text-[10px] text-[hsl(var(--text-tertiary))] mt-2 text-center">
                Last attendance: {cls.lastAttendance || 'Not recorded'}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <div className="glass-card rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.5)]">
                  {['Class', 'Department', 'Students', 'Attendance', 'Avg Score', 'Subjects', 'Actions'].map((h) => (
                    <th key={h} className="text-left py-3 px-4 text-[10px] font-black uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border)/0.5)]">
                {classes.map((cls) => (
                  <tr key={cls.id} className="hover:bg-[hsl(var(--bg-tertiary)/0.3)] transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <span className="font-black text-[hsl(var(--text-primary))]">{cls.name}</span>
                        {cls.isFormMaster && <Star className="w-3 h-3 text-amber-400" />}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[hsl(var(--text-secondary))]">{cls.department}</td>
                    <td className="py-3 px-4 font-semibold text-[hsl(var(--text-primary))]">
                      {cls.students}/{cls.capacity}
                    </td>
                    <td className="py-3 px-4">
                      {cls.attendanceRate !== null ? (
                        <span className="font-bold text-sm" style={{ color: getAttendanceColor(cls.attendanceRate) }}>
                          {cls.attendanceRate}%
                        </span>
                      ) : (
                        <span className="text-xs text-[hsl(var(--text-tertiary))]">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {cls.avgScore !== null ? (
                        <span className={`font-bold text-sm ${getScoreColor(cls.avgScore)}`}>{cls.avgScore}%</span>
                      ) : (
                        <span className="text-xs text-[hsl(var(--text-tertiary))]">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1">
                        {cls.subjects.length > 0 ? (
                          cls.subjects.map((s) => (
                            <span key={s} className="text-[10px] px-1.5 py-0.5 rounded bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))]">
                              {s}
                            </span>
                          ))
                        ) : (
                          <span className="text-[10px] text-[hsl(var(--text-tertiary))]">Form Tutor</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => navigateToTab('students')}
                          aria-label={`View students in ${cls.name}`}
                          className="p-1 rounded hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--accent))]"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => navigateToTab('attendance')}
                          aria-label={`Take attendance for ${cls.name}`}
                          className="p-1 rounded hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))]"
                        >
                          <CheckSquare className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => navigateToTab('gradebook')}
                          aria-label={`View results for ${cls.name}`}
                          className="p-1 rounded hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))]"
                        >
                          <Award className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
