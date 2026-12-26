'use client';

import React from 'react';
import { Plus } from 'lucide-react';
import type {
  SchoolAboutCmsConfig,
  SchoolCmsMediaItem,
} from '@/lib/types/school-website-cms';
import {
  CmsField,
  CmsImagePickerField,
  CmsItemActions,
  CmsSectionHeader,
  cmsInputClass,
  cmsTextareaClass,
  moveArrayItem,
} from './cms-ui-primitives';

interface AboutEditorProps {
  value: SchoolAboutCmsConfig;
  media: SchoolCmsMediaItem[];
  saving: boolean;
  isDirty: boolean;
  onChange: (next: SchoolAboutCmsConfig) => void;
  onSave: () => void;
  onReset: () => void;
}

export function AboutEditor({
  value,
  media,
  saving,
  isDirty,
  onChange,
  onSave,
  onReset,
}: AboutEditorProps) {
  const updateLeader = (
    index: number,
    patch: Partial<SchoolAboutCmsConfig['leadership'][number]>
  ) => {
    onChange({
      ...value,
      leadership: value.leadership.map((l, i) => (i === index ? { ...l, ...patch } : l)),
    });
  };

  return (
    <div className="space-y-8">
      <CmsSectionHeader
        title="About Us"
        description="Manage the About banner, Principal's full welcome letter, Mission/Vision/Values, History, and Leadership team."
        saving={saving}
        isDirty={isDirty}
        onSave={onSave}
        onReset={onReset}
      />

      {/* Hero */}
      <section className="space-y-4">
        <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">Page Banner</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <CmsField label="Eyebrow Label">
            <input
              type="text"
              value={value.heroKicker}
              onChange={(e) => onChange({ ...value, heroKicker: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="Headline">
            <input
              type="text"
              value={value.heroTitle}
              onChange={(e) => onChange({ ...value, heroTitle: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
        </div>
        <CmsField label="Subtitle">
          <input
            type="text"
            value={value.heroSubtitle}
            onChange={(e) => onChange({ ...value, heroSubtitle: e.target.value })}
            className={cmsInputClass}
          />
        </CmsField>
        <CmsImagePickerField
          label="Banner Photo"
          value={value.heroImage}
          onChange={(url) => onChange({ ...value, heroImage: url })}
          media={media}
        />
      </section>

      {/* Principal Letter */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
          Principal&apos;s Welcome Letter
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <CmsField label="Heading">
            <input
              type="text"
              value={value.principalHeading}
              onChange={(e) => onChange({ ...value, principalHeading: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="Principal Name">
            <input
              type="text"
              value={value.principalName}
              onChange={(e) => onChange({ ...value, principalName: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="Role / Title">
            <input
              type="text"
              value={value.principalRole}
              onChange={(e) => onChange({ ...value, principalRole: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
        </div>
        <CmsField label="Letter Paragraphs (separate paragraphs with blank lines)">
          <textarea
            value={value.principalParagraphs.join('\n\n')}
            onChange={(e) =>
              onChange({
                ...value,
                principalParagraphs: e.target.value
                  .split(/\n{2,}/)
                  .map((p) => p.trim())
                  .filter(Boolean),
              })
            }
            className={`${cmsTextareaClass} min-h-[130px]`}
          />
        </CmsField>
        <CmsImagePickerField
          label="Principal Photo"
          value={value.principalPhoto}
          onChange={(url) => onChange({ ...value, principalPhoto: url })}
          media={media}
        />
      </section>

      {/* Mission Vision Values */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
          Mission, Vision &amp; Core Values
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-3">
            <CmsField label="Mission Title">
              <input
                type="text"
                value={value.missionTitle}
                onChange={(e) => onChange({ ...value, missionTitle: e.target.value })}
                className={cmsInputClass}
              />
            </CmsField>
            <CmsField label="Mission Statement">
              <textarea
                value={value.missionText}
                onChange={(e) => onChange({ ...value, missionText: e.target.value })}
                className={cmsTextareaClass}
              />
            </CmsField>
          </div>
          <div className="space-y-3">
            <CmsField label="Vision Title">
              <input
                type="text"
                value={value.visionTitle}
                onChange={(e) => onChange({ ...value, visionTitle: e.target.value })}
                className={cmsInputClass}
              />
            </CmsField>
            <CmsField label="Vision Statement">
              <textarea
                value={value.visionText}
                onChange={(e) => onChange({ ...value, visionText: e.target.value })}
                className={cmsTextareaClass}
              />
            </CmsField>
          </div>
          <div className="space-y-3">
            <CmsField label="Values Title">
              <input
                type="text"
                value={value.valuesTitle}
                onChange={(e) => onChange({ ...value, valuesTitle: e.target.value })}
                className={cmsInputClass}
              />
            </CmsField>
            <CmsField label="Core Values Description">
              <textarea
                value={value.valuesText}
                onChange={(e) => onChange({ ...value, valuesText: e.target.value })}
                className={cmsTextareaClass}
              />
            </CmsField>
          </div>
        </div>
      </section>

      {/* History & Heritage */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
          History &amp; Heritage
        </h3>
        <CmsField label="Section Heading">
          <input
            type="text"
            value={value.historyHeading}
            onChange={(e) => onChange({ ...value, historyHeading: e.target.value })}
            className={cmsInputClass}
          />
        </CmsField>
        <CmsField label="History Paragraphs (separate with blank lines)">
          <textarea
            value={value.historyParagraphs.join('\n\n')}
            onChange={(e) =>
              onChange({
                ...value,
                historyParagraphs: e.target.value
                  .split(/\n{2,}/)
                  .map((p) => p.trim())
                  .filter(Boolean),
              })
            }
            className={`${cmsTextareaClass} min-h-[120px]`}
          />
        </CmsField>
        <CmsImagePickerField
          label="Heritage Photo"
          value={value.historyImage}
          onChange={(url) => onChange({ ...value, historyImage: url })}
          media={media}
        />
      </section>

      {/* Leadership Team */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
              Leadership &amp; Administration
            </h3>
            <p className="text-xs text-[hsl(var(--text-tertiary))]">
              Profiles displayed in the leadership grid and interactive bio modal.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...value,
                leadership: [
                  ...value.leadership,
                  {
                    id: `leader-${Date.now()}`,
                    name: 'New Leader',
                    role: 'Department Head',
                    initials: 'NL',
                    photo: '',
                    department: 'Administration',
                    bio: '',
                    priorities: [],
                  },
                ],
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Leader
          </button>
        </div>

        <div className="divide-y divide-[hsl(var(--border))] border border-[hsl(var(--border))] rounded-xl bg-[hsl(var(--bg-secondary))]">
          {value.leadership.map((leader, index) => (
            <div key={leader.id} className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[hsl(var(--text-secondary))]">
                  {leader.name || `Leader ${index + 1}`}
                </span>
                <CmsItemActions
                  index={index}
                  total={value.leadership.length}
                  onMoveUp={() =>
                    onChange({
                      ...value,
                      leadership: moveArrayItem(value.leadership, index, -1),
                    })
                  }
                  onMoveDown={() =>
                    onChange({
                      ...value,
                      leadership: moveArrayItem(value.leadership, index, 1),
                    })
                  }
                  onDelete={() =>
                    onChange({
                      ...value,
                      leadership: value.leadership.filter((_, i) => i !== index),
                    })
                  }
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <CmsField label="Full Name">
                  <input
                    type="text"
                    value={leader.name}
                    onChange={(e) => updateLeader(index, { name: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="Role / Title">
                  <input
                    type="text"
                    value={leader.role}
                    onChange={(e) => updateLeader(index, { role: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="Department / Office">
                  <input
                    type="text"
                    value={leader.department}
                    onChange={(e) => updateLeader(index, { department: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="Initials (Fallback)">
                  <input
                    type="text"
                    maxLength={3}
                    value={leader.initials}
                    onChange={(e) => updateLeader(index, { initials: e.target.value.toUpperCase() })}
                    className={cmsInputClass}
                  />
                </CmsField>
              </div>

              <CmsField label="Biography">
                <textarea
                  value={leader.bio}
                  onChange={(e) => updateLeader(index, { bio: e.target.value })}
                  className={cmsTextareaClass}
                />
              </CmsField>

              <CmsField label="Key Priorities (one per line)">
                <textarea
                  value={leader.priorities.join('\n')}
                  onChange={(e) =>
                    updateLeader(index, {
                      priorities: e.target.value.split('\n').map((p) => p.trim()).filter(Boolean),
                    })
                  }
                  className={cmsTextareaClass}
                />
              </CmsField>

              <CmsImagePickerField
                label="Portrait Photo (optional)"
                value={leader.photo}
                onChange={(url) => updateLeader(index, { photo: url })}
                media={media}
              />
            </div>
          ))}
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
          Community Call-to-Action Strip
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <CmsField label="Heading">
            <input
              type="text"
              value={value.ctaTitle}
              onChange={(e) => onChange({ ...value, ctaTitle: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="Subtitle">
            <input
              type="text"
              value={value.ctaSubtitle}
              onChange={(e) => onChange({ ...value, ctaSubtitle: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
        </div>
      </section>
    </div>
  );
}
