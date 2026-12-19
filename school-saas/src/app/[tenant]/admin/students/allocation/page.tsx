'use client';

import { useState } from 'react';
import { Layers, AlertTriangle } from 'lucide-react';

const ALLOCATION_MODES = [
  { id: 'single', shortLabel: 'Single', fullLabel: 'Single allocation' },
  { id: 'bulk', shortLabel: 'Bulk', fullLabel: 'Bulk allocation' },
  { id: 'auto', shortLabel: 'Auto', fullLabel: 'Auto allocation' },
] as const;

type AllocationMode = (typeof ALLOCATION_MODES)[number]['id'];

const mockStreams = [
  { id: '1', class: 'Grade 10', section: 'A', stream: 'Science', current: 28, capacity: 30, genderBalance: '14 M / 14 F' },
  { id: '2', class: 'Grade 10', section: 'B', stream: 'Arts', current: 25, capacity: 25, genderBalance: '12 M / 13 F' },
  { id: '3', class: 'Grade 10', section: 'C', stream: 'Commercial', current: 22, capacity: 30, genderBalance: '10 M / 12 F' },
];

export default function ClassAllocationPage() {
  const [allocationMode, setAllocationMode] = useState<AllocationMode>('single');
  const [capacityOverride, setCapacityOverride] = useState(false);

  return (
    <div className="space-y-4 sm:space-y-6 max-w-[1600px] animate-fade-in">
      <div className="min-w-0">
        <h1 className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))]">
          Class &amp; Resource Allocation
        </h1>
        <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
          Manage streams, house allotments, hostel rooms, and classroom capacities.
        </p>
      </div>

      {/* Mode selection tabs */}
      <div
        role="tablist"
        aria-label="Allocation mode"
        className="glass-card p-1 grid grid-cols-3 sm:inline-flex sm:w-fit gap-1 w-full"
      >
        {ALLOCATION_MODES.map((mode) => {
          const isActive = allocationMode === mode.id;
          return (
            <button
              key={mode.id}
              role="tab"
              type="button"
              aria-selected={isActive}
              onClick={() => setAllocationMode(mode.id)}
              className={`min-h-[42px] sm:min-h-[38px] px-2.5 sm:px-4 py-2 rounded-lg text-xs font-semibold uppercase tracking-wide sm:tracking-wider transition-all whitespace-nowrap flex items-center justify-center ${
                isActive
                  ? 'bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.15)]'
                  : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] border border-transparent'
              }`}
            >
              <span className="sm:hidden">{mode.shortLabel}</span>
              <span className="hidden sm:inline">{mode.fullLabel}</span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        {/* Allocation forms panel */}
        <div className="lg:col-span-2 space-y-4 sm:space-y-6 min-w-0">
          {allocationMode === 'single' && (
            <div className="glass-card p-4 sm:p-5 space-y-4">
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
                Single Student Allocation
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                <div className="min-w-0">
                  <label
                    htmlFor="alloc-student"
                    className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                  >
                    Select Student
                  </label>
                  <select
                    id="alloc-student"
                    className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
                  >
                    <option>Select Student...</option>
                    <option>Amara Johnson (STU-001)</option>
                    <option>David Okafor (STU-002)</option>
                  </select>
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="alloc-class"
                    className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                  >
                    Target Class &amp; Stream
                  </label>
                  <select
                    id="alloc-class"
                    className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
                  >
                    <option>Select Class Section...</option>
                    <option>Grade 10 A (Science Stream) - 28/30</option>
                    <option>Grade 10 B (Arts Stream) - 25/25 (FULL)</option>
                  </select>
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="alloc-house"
                    className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                  >
                    House Assignment
                  </label>
                  <select
                    id="alloc-house"
                    className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
                  >
                    <option>Select House...</option>
                    <option>Blue House</option>
                    <option>Red House</option>
                    <option>Green House</option>
                  </select>
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="alloc-hostel"
                    className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5"
                  >
                    Hostel Assignment
                  </label>
                  <select
                    id="alloc-hostel"
                    className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
                  >
                    <option>Select Hostel block...</option>
                    <option>Nelson Mandela Block - Room 102</option>
                    <option>Kofi Annan Block - Room 204</option>
                  </select>
                </div>
              </div>

              {/* Overrides warnings */}
              <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-400 space-y-2">
                <p className="flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="w-4 h-4 shrink-0" /> Capacity Check Warning
                </p>
                <p className="text-[hsl(var(--text-secondary))] leading-relaxed">
                  Assigning to Grade 10 B exceeds class capacity rules. Authorized system administrator override required.
                </p>
                <label className="flex items-center gap-2.5 min-h-[36px] cursor-pointer font-semibold pt-1">
                  <input
                    type="checkbox"
                    checked={capacityOverride}
                    onChange={(e) => setCapacityOverride(e.target.checked)}
                    className="w-4 h-4 shrink-0 accent-[hsl(var(--accent))]"
                  />
                  <span>Force override capacity locks</span>
                </label>
              </div>

              <button
                type="button"
                className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-semibold hover:opacity-95 transition-opacity"
              >
                Allocate Resources
              </button>
            </div>
          )}

          {allocationMode === 'bulk' && (
            <div className="glass-card p-4 sm:p-5 space-y-4">
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
                Bulk Class Allocation
              </h2>
              <p className="text-xs text-[hsl(var(--text-tertiary))] leading-relaxed">
                Download the allocation template spreadsheet, allocate class sections, and upload.
              </p>
              <div className="border border-dashed border-[hsl(var(--border))] p-5 sm:p-6 rounded-xl text-center space-y-3">
                <Layers className="w-8 h-8 text-[hsl(var(--text-tertiary))] mx-auto" />
                <p className="text-xs text-[hsl(var(--text-secondary))] font-medium">
                  Drag &amp; drop allocation roster CSV template here
                </p>
                <button
                  type="button"
                  className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] px-4 py-2 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-lg text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--border))] transition-colors"
                >
                  Choose File
                </button>
              </div>
            </div>
          )}

          {allocationMode === 'auto' && (
            <div className="glass-card p-4 sm:p-5 space-y-4">
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
                Smart Auto Allocation Engine
              </h2>
              <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
                The promotion engine automatically distributes unallocated candidates into classrooms matching balancing algorithms.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 text-xs text-[hsl(var(--text-secondary))]">
                <label className="flex items-center gap-2.5 min-h-[44px] sm:min-h-[40px] p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border)/0.6)] cursor-pointer">
                  <input type="checkbox" defaultChecked className="w-4 h-4 shrink-0 accent-[hsl(var(--accent))]" />
                  <span>Balance male/female ratios in streams</span>
                </label>
                <label className="flex items-center gap-2.5 min-h-[44px] sm:min-h-[40px] p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border)/0.6)] cursor-pointer">
                  <input type="checkbox" defaultChecked className="w-4 h-4 shrink-0 accent-[hsl(var(--accent))]" />
                  <span>Limit enrollments strictly to capacity limits</span>
                </label>
                <label className="flex items-center gap-2.5 min-h-[44px] sm:min-h-[40px] p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border)/0.6)] cursor-pointer sm:col-span-2">
                  <input type="checkbox" defaultChecked className="w-4 h-4 shrink-0 accent-[hsl(var(--accent))]" />
                  <span>Keep sibling house alignment locks</span>
                </label>
              </div>
              <button
                type="button"
                className="w-full min-h-[44px] py-2.5 px-4 rounded-lg bg-[hsl(var(--accent))] text-white text-sm font-semibold hover:opacity-95 transition-opacity"
              >
                Run Auto-Allocator
              </button>
            </div>
          )}
        </div>

        {/* Capacity overview stats */}
        <div className="glass-card p-4 sm:p-5 space-y-4 h-fit min-w-0">
          <h2 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
            Stream Load Limits
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
            {mockStreams.map((stream) => {
              const isFull = stream.current >= stream.capacity;
              const pct = Math.min(100, Math.round((stream.current / stream.capacity) * 100));
              return (
                <div
                  key={stream.id}
                  className="rounded-xl border border-[hsl(var(--border)/0.7)] bg-[hsl(var(--bg-secondary)/0.5)] p-3.5 sm:p-4 lg:p-0 lg:border-0 lg:bg-transparent space-y-1.5 min-w-0"
                >
                  <div className="flex items-baseline justify-between gap-2 text-xs font-semibold">
                    <span className="text-[hsl(var(--text-primary))] truncate">
                      {stream.class} {stream.section} ({stream.stream})
                    </span>
                    <span
                      className={`tabular-nums shrink-0 ${
                        isFull ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {stream.current}/{stream.capacity}
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-valuenow={stream.current}
                    aria-valuemin={0}
                    aria-valuemax={stream.capacity}
                    aria-label={`${stream.class} ${stream.section} ${stream.stream} capacity`}
                    className="h-2 rounded-full bg-[hsl(var(--bg-tertiary))] overflow-hidden"
                  >
                    <div
                      className={`h-full rounded-full transition-all ${
                        isFull ? 'bg-rose-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-[hsl(var(--text-tertiary))]">
                    <span className="tabular-nums">Balance: {stream.genderBalance}</span>
                    {isFull && (
                      <span className="font-semibold text-rose-400 flex items-center gap-1 whitespace-nowrap shrink-0">
                        <AlertTriangle className="w-3.5 h-3.5" /> FULL
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
