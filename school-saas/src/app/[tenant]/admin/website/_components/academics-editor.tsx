'use client';

import React from 'react';
import { Plus } from 'lucide-react';
import type {
  SchoolAcademicsCmsConfig,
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

interface AcademicsEditorProps {
  value: SchoolAcademicsCmsConfig;
  media: SchoolCmsMediaItem[];
  saving: boolean;
  isDirty: boolean;
  onChange: (next: SchoolAcademicsCmsConfig) => void;
  onSave: () => void;
  onReset: () => void;
}

export function AcademicsEditor({
  value,
  media,
  saving,
  isDirty,
  onChange,
  onSave,
  onReset,
}: AcademicsEditorProps) {
  const updatePathway = (
    index: number,
    patch: Partial<SchoolAcademicsCmsConfig['pathways'][number]>
  ) => {
    onChange({
      ...value,
      pathways: value.pathways.map((p, i) => (i === index ? { ...p, ...patch } : p)),
    });
  };

  const updateSupport = (
    index: number,
    patch: Partial<SchoolAcademicsCmsConfig['supportItems'][number]>
  ) => {
    onChange({
      ...value,
      supportItems: value.supportItems.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    });
  };

  return (
    <div className="space-y-8">
      <CmsSectionHeader
        title="Academics"
        description="Configure academic pathways, core subject lists, and learner support programs. Departments sync automatically from Academic Management."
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

      {/* Pathways */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <div>
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            Academic Pathways
          </h3>
          <p className="text-xs text-[hsl(var(--text-tertiary))]">
            Tabs shown for Junior Secondary, Senior Sciences, and Arts &amp; Commercial tracks.
          </p>
        </div>
        <div className="divide-y divide-[hsl(var(--border))] border border-[hsl(var(--border))] rounded-xl bg-[hsl(var(--bg-secondary))]">
          {value.pathways.map((pathway, index) => (
            <div key={pathway.key} className="p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <CmsField label="Tab Label">
                  <input
                    type="text"
                    value={pathway.tabLabel}
                    onChange={(e) => updatePathway(index, { tabLabel: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="Stage Label">
                  <input
                    type="text"
                    value={pathway.stageLabel}
                    onChange={(e) => updatePathway(index, { stageLabel: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="Pathway Title">
                  <input
                    type="text"
                    value={pathway.title}
                    onChange={(e) => updatePathway(index, { title: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
              </div>
              <CmsField label="Summary">
                <textarea
                  value={pathway.summary}
                  onChange={(e) => updatePathway(index, { summary: e.target.value })}
                  className={cmsTextareaClass}
                />
              </CmsField>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <CmsField label="Focus Areas (one per line)">
                  <textarea
                    value={pathway.focusAreas.join('\n')}
                    onChange={(e) =>
                      updatePathway(index, {
                        focusAreas: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean),
                      })
                    }
                    className={cmsTextareaClass}
                  />
                </CmsField>
                <CmsField label="Core Subjects (comma-separated)">
                  <textarea
                    value={pathway.coreSubjects.join(', ')}
                    onChange={(e) =>
                      updatePathway(index, {
                        coreSubjects: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    className={cmsTextareaClass}
                  />
                </CmsField>
              </div>
              <CmsField label="Assessment Overview">
                <input
                  type="text"
                  value={pathway.assessment}
                  onChange={(e) => updatePathway(index, { assessment: e.target.value })}
                  className={cmsInputClass}
                />
              </CmsField>
              <CmsImagePickerField
                label="Pathway Photo"
                value={pathway.image}
                onChange={(url) => updatePathway(index, { image: url })}
                media={media}
              />
            </div>
          ))}
        </div>
      </section>

      {/* Support Highlights */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
              Learner Support Highlights
            </h3>
            <p className="text-xs text-[hsl(var(--text-tertiary))]">
              Cards explaining advisory care, tutoring, and family progress reporting.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...value,
                supportItems: [
                  ...value.supportItems,
                  { id: `sup-${Date.now()}`, title: 'New Support Program', description: '' },
                ],
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Item
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <CmsField label="Section Heading">
            <input
              type="text"
              value={value.supportHeading}
              onChange={(e) => onChange({ ...value, supportHeading: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="Subtitle">
            <input
              type="text"
              value={value.supportSubtitle}
              onChange={(e) => onChange({ ...value, supportSubtitle: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
        </div>

        <div className="divide-y divide-[hsl(var(--border))] border border-[hsl(var(--border))] rounded-xl bg-[hsl(var(--bg-secondary))]">
          {value.supportItems.map((item, index) => (
            <div key={item.id} className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-[hsl(var(--text-tertiary))] tabular-nums">
                  Item {index + 1}
                </span>
                <CmsItemActions
                  index={index}
                  total={value.supportItems.length}
                  onMoveUp={() =>
                    onChange({
                      ...value,
                      supportItems: moveArrayItem(value.supportItems, index, -1),
                    })
                  }
                  onMoveDown={() =>
                    onChange({
                      ...value,
                      supportItems: moveArrayItem(value.supportItems, index, 1),
                    })
                  }
                  onDelete={() =>
                    onChange({
                      ...value,
                      supportItems: value.supportItems.filter((_, i) => i !== index),
                    })
                  }
                />
              </div>
              <CmsField label="Title">
                <input
                  type="text"
                  value={item.title}
                  onChange={(e) => updateSupport(index, { title: e.target.value })}
                  className={cmsInputClass}
                />
              </CmsField>
              <CmsField label="Description">
                <textarea
                  value={item.description}
                  onChange={(e) => updateSupport(index, { description: e.target.value })}
                  className={cmsTextareaClass}
                />
              </CmsField>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
