'use client';

import React from 'react';
import { Plus } from 'lucide-react';
import type {
  SchoolAdmissionsCmsConfig,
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

interface AdmissionsEditorProps {
  value: SchoolAdmissionsCmsConfig;
  media: SchoolCmsMediaItem[];
  saving: boolean;
  isDirty: boolean;
  onChange: (next: SchoolAdmissionsCmsConfig) => void;
  onSave: () => void;
  onReset: () => void;
}

export function AdmissionsEditor({
  value,
  media,
  saving,
  isDirty,
  onChange,
  onSave,
  onReset,
}: AdmissionsEditorProps) {
  const updateStep = (
    index: number,
    patch: Partial<SchoolAdmissionsCmsConfig['steps'][number]>
  ) => {
    onChange({
      ...value,
      steps: value.steps.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    });
  };

  const updateReq = (
    index: number,
    patch: Partial<SchoolAdmissionsCmsConfig['requirements'][number]>
  ) => {
    onChange({
      ...value,
      requirements: value.requirements.map((r, i) => (i === index ? { ...r, ...patch } : r)),
    });
  };

  const updateDate = (
    index: number,
    patch: Partial<SchoolAdmissionsCmsConfig['importantDates'][number]>
  ) => {
    onChange({
      ...value,
      importantDates: value.importantDates.map((d, i) => (i === index ? { ...d, ...patch } : d)),
    });
  };

  const updateTuition = (
    index: number,
    patch: Partial<SchoolAdmissionsCmsConfig['tuitionCards'][number]>
  ) => {
    onChange({
      ...value,
      tuitionCards: value.tuitionCards.map((c, i) => (i === index ? { ...c, ...patch } : c)),
    });
  };

  return (
    <div className="space-y-8">
      <CmsSectionHeader
        title="Admissions"
        description="Edit the Admissions banner, 4-step journey, JSS/SSS entry requirements, key deadlines, and tuition/scholarship cards."
        saving={saving}
        isDirty={isDirty}
        onSave={onSave}
        onReset={onReset}
      />

      {/* Banner */}
      <section className="space-y-4">
        <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">Page Banner</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <CmsField label="Eyebrow Label">
            <input
              type="text"
              value={value.heroKicker}
              onChange={(e) => onChange({ ...value, heroKicker: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="Headline Line 1">
            <input
              type="text"
              value={value.heroTitleLine1}
              onChange={(e) => onChange({ ...value, heroTitleLine1: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="Headline Line 2">
            <input
              type="text"
              value={value.heroTitleLine2}
              onChange={(e) => onChange({ ...value, heroTitleLine2: e.target.value })}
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

      {/* Process Steps */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
          Admission Process &amp; Steps
        </h3>
        <div className="divide-y divide-[hsl(var(--border))] border border-[hsl(var(--border))] rounded-xl bg-[hsl(var(--bg-secondary))]">
          {value.steps.map((step, index) => (
            <div key={step.id} className="p-5 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <CmsField label="Step Number">
                  <input
                    type="text"
                    value={step.stepNumber}
                    onChange={(e) => updateStep(index, { stepNumber: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="Step Title">
                  <input
                    type="text"
                    value={step.title}
                    onChange={(e) => updateStep(index, { title: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="Button Label">
                  <input
                    type="text"
                    value={step.buttonLabel}
                    onChange={(e) => updateStep(index, { buttonLabel: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
              </div>
              <CmsField label="Description">
                <textarea
                  value={step.description}
                  onChange={(e) => updateStep(index, { description: e.target.value })}
                  className={cmsTextareaClass}
                />
              </CmsField>
            </div>
          ))}
        </div>
      </section>

      {/* Entry Requirements */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
          Entry Requirements &amp; Age Guidelines
        </h3>
        <div className="divide-y divide-[hsl(var(--border))] border border-[hsl(var(--border))] rounded-xl bg-[hsl(var(--bg-secondary))]">
          {value.requirements.map((req, index) => (
            <div key={req.id} className="p-5 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <CmsField label="Division Title">
                  <input
                    type="text"
                    value={req.title}
                    onChange={(e) => updateReq(index, { title: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="Age Requirement">
                  <input
                    type="text"
                    value={req.ageRange}
                    onChange={(e) => updateReq(index, { ageRange: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
              </div>
              <CmsField label="Required Documents">
                <textarea
                  value={req.requiredDocuments}
                  onChange={(e) => updateReq(index, { requiredDocuments: e.target.value })}
                  className={cmsTextareaClass}
                />
              </CmsField>
              <CmsField label="Assessment Note">
                <input
                  type="text"
                  value={req.assessment}
                  onChange={(e) => updateReq(index, { assessment: e.target.value })}
                  className={cmsInputClass}
                />
              </CmsField>
            </div>
          ))}
        </div>
      </section>

      {/* Important Dates */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <div className="flex items-center justify-between gap-4">
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            Important Dates &amp; Deadlines
          </h3>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...value,
                importantDates: [
                  ...value.importantDates,
                  { id: `d-${Date.now()}`, date: '', label: '' },
                ],
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Date
          </button>
        </div>

        <CmsField label="Table Heading">
          <input
            type="text"
            value={value.importantDatesHeading}
            onChange={(e) => onChange({ ...value, importantDatesHeading: e.target.value })}
            className={cmsInputClass}
          />
        </CmsField>

        <div className="divide-y divide-[hsl(var(--border))] border border-[hsl(var(--border))] rounded-xl bg-[hsl(var(--bg-secondary))]">
          {value.importantDates.map((d, index) => (
            <div key={d.id} className="p-4 flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="sm:w-52 shrink-0">
                <CmsField label="Date">
                  <input
                    type="text"
                    value={d.date}
                    onChange={(e) => updateDate(index, { date: e.target.value })}
                    placeholder="January 15, 2027"
                    className={cmsInputClass}
                  />
                </CmsField>
              </div>
              <div className="flex-1">
                <CmsField label="Milestone">
                  <input
                    type="text"
                    value={d.label}
                    onChange={(e) => updateDate(index, { label: e.target.value })}
                    placeholder="Application Window Opens"
                    className={cmsInputClass}
                  />
                </CmsField>
              </div>
              <CmsItemActions
                index={index}
                total={value.importantDates.length}
                onMoveUp={() =>
                  onChange({
                    ...value,
                    importantDates: moveArrayItem(value.importantDates, index, -1),
                  })
                }
                onMoveDown={() =>
                  onChange({
                    ...value,
                    importantDates: moveArrayItem(value.importantDates, index, 1),
                  })
                }
                onDelete={() =>
                  onChange({
                    ...value,
                    importantDates: value.importantDates.filter((_, i) => i !== index),
                  })
                }
              />
            </div>
          ))}
        </div>
      </section>

      {/* Tuition & Scholarships */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <div className="flex items-center justify-between gap-4">
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            Tuition, Fees &amp; Scholarships
          </h3>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...value,
                tuitionCards: [
                  ...value.tuitionCards,
                  { id: `tuit-${Date.now()}`, title: 'New Fee Card', description: '' },
                ],
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Card
          </button>
        </div>

        <div className="divide-y divide-[hsl(var(--border))] border border-[hsl(var(--border))] rounded-xl bg-[hsl(var(--bg-secondary))]">
          {value.tuitionCards.map((card, index) => (
            <div key={card.id} className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[hsl(var(--text-tertiary))]">
                  Card {index + 1}
                </span>
                <CmsItemActions
                  index={index}
                  total={value.tuitionCards.length}
                  onMoveUp={() =>
                    onChange({
                      ...value,
                      tuitionCards: moveArrayItem(value.tuitionCards, index, -1),
                    })
                  }
                  onMoveDown={() =>
                    onChange({
                      ...value,
                      tuitionCards: moveArrayItem(value.tuitionCards, index, 1),
                    })
                  }
                  onDelete={() =>
                    onChange({
                      ...value,
                      tuitionCards: value.tuitionCards.filter((_, i) => i !== index),
                    })
                  }
                />
              </div>
              <CmsField label="Title">
                <input
                  type="text"
                  value={card.title}
                  onChange={(e) => updateTuition(index, { title: e.target.value })}
                  className={cmsInputClass}
                />
              </CmsField>
              <CmsField label="Description">
                <textarea
                  value={card.description}
                  onChange={(e) => updateTuition(index, { description: e.target.value })}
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
