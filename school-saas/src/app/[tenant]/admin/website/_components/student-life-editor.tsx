'use client';

import React from 'react';
import { Plus } from 'lucide-react';
import type {
  SchoolCmsClubItem,
  SchoolCmsMediaItem,
  SchoolStudentLifeCmsConfig,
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

interface StudentLifeEditorProps {
  value: SchoolStudentLifeCmsConfig;
  media: SchoolCmsMediaItem[];
  saving: boolean;
  isDirty: boolean;
  onChange: (next: SchoolStudentLifeCmsConfig) => void;
  onSave: () => void;
  onReset: () => void;
}

export function StudentLifeEditor({
  value,
  media,
  saving,
  isDirty,
  onChange,
  onSave,
  onReset,
}: StudentLifeEditorProps) {
  const updateStat = (
    index: number,
    patch: Partial<SchoolStudentLifeCmsConfig['stats'][number]>
  ) => {
    onChange({
      ...value,
      stats: value.stats.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    });
  };

  const updateSport = (
    index: number,
    patch: Partial<SchoolStudentLifeCmsConfig['sports'][number]>
  ) => {
    onChange({
      ...value,
      sports: value.sports.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    });
  };

  const updateClub = (index: number, patch: Partial<SchoolCmsClubItem>) => {
    onChange({
      ...value,
      clubs: value.clubs.map((c, i) => (i === index ? { ...c, ...patch } : c)),
    });
  };

  const updateHouse = (
    index: number,
    patch: Partial<SchoolStudentLifeCmsConfig['houses'][number]>
  ) => {
    onChange({
      ...value,
      houses: value.houses.map((h, i) => (i === index ? { ...h, ...patch } : h)),
    });
  };

  return (
    <div className="space-y-8">
      <CmsSectionHeader
        title="Student Life"
        description="Manage campus experience stats, sports programs, clubs & societies, inter-house tradition, and student leadership council."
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

      {/* Experience & Stats */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
          Student Experience Intro &amp; Key Stats
        </h3>
        <CmsField label="Heading">
          <input
            type="text"
            value={value.experienceHeading}
            onChange={(e) => onChange({ ...value, experienceHeading: e.target.value })}
            className={cmsInputClass}
          />
        </CmsField>
        <CmsField label="Overview Paragraph">
          <textarea
            value={value.experienceText}
            onChange={(e) => onChange({ ...value, experienceText: e.target.value })}
            className={cmsTextareaClass}
          />
        </CmsField>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {value.stats.map((stat, index) => (
            <div
              key={stat.id}
              className="p-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] space-y-3"
            >
              <CmsField label={`Stat ${index + 1} Value`}>
                <input
                  type="text"
                  value={stat.value}
                  onChange={(e) => updateStat(index, { value: e.target.value })}
                  className={cmsInputClass}
                />
              </CmsField>
              <CmsField label={`Stat ${index + 1} Label`}>
                <input
                  type="text"
                  value={stat.label}
                  onChange={(e) => updateStat(index, { label: e.target.value })}
                  className={cmsInputClass}
                />
              </CmsField>
            </div>
          ))}
        </div>
      </section>

      {/* Sports */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <div className="flex items-center justify-between gap-4">
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            Sports &amp; Athletics
          </h3>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...value,
                sports: [
                  ...value.sports,
                  {
                    id: `sp-${Date.now()}`,
                    title: 'New Sport',
                    image: '/school-site/football.jpg',
                    summary: '',
                    schedule: 'Wed · 15:00',
                    venue: 'Sports Ground',
                  },
                ],
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Sport
          </button>
        </div>

        <div className="divide-y divide-[hsl(var(--border))] border border-[hsl(var(--border))] rounded-xl bg-[hsl(var(--bg-secondary))]">
          {value.sports.map((sport, index) => (
            <div key={sport.id} className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[hsl(var(--text-secondary))]">
                  {sport.title || `Sport ${index + 1}`}
                </span>
                <CmsItemActions
                  index={index}
                  total={value.sports.length}
                  onMoveUp={() =>
                    onChange({ ...value, sports: moveArrayItem(value.sports, index, -1) })
                  }
                  onMoveDown={() =>
                    onChange({ ...value, sports: moveArrayItem(value.sports, index, 1) })
                  }
                  onDelete={() =>
                    onChange({
                      ...value,
                      sports: value.sports.filter((_, i) => i !== index),
                    })
                  }
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <CmsField label="Title">
                  <input
                    type="text"
                    value={sport.title}
                    onChange={(e) => updateSport(index, { title: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="Practice Schedule">
                  <input
                    type="text"
                    value={sport.schedule}
                    onChange={(e) => updateSport(index, { schedule: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="Venue">
                  <input
                    type="text"
                    value={sport.venue}
                    onChange={(e) => updateSport(index, { venue: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
              </div>
              <CmsField label="Summary">
                <textarea
                  value={sport.summary}
                  onChange={(e) => updateSport(index, { summary: e.target.value })}
                  className={cmsTextareaClass}
                />
              </CmsField>
              <CmsImagePickerField
                label="Sport Photo"
                value={sport.image}
                onChange={(url) => updateSport(index, { image: url })}
                media={media}
              />
            </div>
          ))}
        </div>
      </section>

      {/* Clubs */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <div className="flex items-center justify-between gap-4">
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            Student Clubs &amp; Societies
          </h3>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...value,
                clubs: [
                  ...value.clubs,
                  {
                    id: `cl-${Date.now()}`,
                    title: 'New Club',
                    summary: '',
                    meetingTime: 'Fridays · 14:30',
                    advisor: 'Faculty Advisor',
                    icon: 'flask',
                  },
                ],
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Club
          </button>
        </div>

        <div className="divide-y divide-[hsl(var(--border))] border border-[hsl(var(--border))] rounded-xl bg-[hsl(var(--bg-secondary))]">
          {value.clubs.map((club, index) => (
            <div key={club.id} className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[hsl(var(--text-secondary))]">
                  {club.title || `Club ${index + 1}`}
                </span>
                <CmsItemActions
                  index={index}
                  total={value.clubs.length}
                  onMoveUp={() =>
                    onChange({ ...value, clubs: moveArrayItem(value.clubs, index, -1) })
                  }
                  onMoveDown={() =>
                    onChange({ ...value, clubs: moveArrayItem(value.clubs, index, 1) })
                  }
                  onDelete={() =>
                    onChange({
                      ...value,
                      clubs: value.clubs.filter((_, i) => i !== index),
                    })
                  }
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <CmsField label="Club Name">
                  <input
                    type="text"
                    value={club.title}
                    onChange={(e) => updateClub(index, { title: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="Meeting Time">
                  <input
                    type="text"
                    value={club.meetingTime}
                    onChange={(e) => updateClub(index, { meetingTime: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="Advisor">
                  <input
                    type="text"
                    value={club.advisor}
                    onChange={(e) => updateClub(index, { advisor: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="Icon">
                  <select
                    value={club.icon}
                    onChange={(e) =>
                      updateClub(index, { icon: e.target.value as SchoolCmsClubItem['icon'] })
                    }
                    className={cmsInputClass}
                  >
                    <option value="mic">Microphone (Debate)</option>
                    <option value="camera">Camera (Media)</option>
                    <option value="flask">Flask (Science / STEM)</option>
                    <option value="palette">Palette (Art &amp; Culture)</option>
                    <option value="music">Music (Choir / Band)</option>
                    <option value="service">Cross (Service / Red Cross)</option>
                  </select>
                </CmsField>
              </div>
              <CmsField label="Description">
                <textarea
                  value={club.summary}
                  onChange={(e) => updateClub(index, { summary: e.target.value })}
                  className={cmsTextareaClass}
                />
              </CmsField>
            </div>
          ))}
        </div>
      </section>

      {/* Houses */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <div className="flex items-center justify-between gap-4">
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            The Inter-House Tradition
          </h3>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...value,
                houses: [
                  ...value.houses,
                  { id: `h-${Date.now()}`, name: 'New House', motto: 'Unity & Honor', color: '#0f766e' },
                ],
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add House
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {value.houses.map((house, index) => (
            <div
              key={house.id}
              className="p-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[hsl(var(--text-secondary))]">
                  {house.name || `House ${index + 1}`}
                </span>
                <CmsItemActions
                  index={index}
                  total={value.houses.length}
                  onMoveUp={() =>
                    onChange({ ...value, houses: moveArrayItem(value.houses, index, -1) })
                  }
                  onMoveDown={() =>
                    onChange({ ...value, houses: moveArrayItem(value.houses, index, 1) })
                  }
                  onDelete={() =>
                    onChange({
                      ...value,
                      houses: value.houses.filter((_, i) => i !== index),
                    })
                  }
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <CmsField label="House Name">
                  <input
                    type="text"
                    value={house.name}
                    onChange={(e) => updateHouse(index, { name: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="Motto">
                  <input
                    type="text"
                    value={house.motto}
                    onChange={(e) => updateHouse(index, { motto: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="House Color">
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={house.color}
                      onChange={(e) => updateHouse(index, { color: e.target.value })}
                      className="w-10 h-10 rounded-lg border border-[hsl(var(--border))] bg-transparent cursor-pointer shrink-0"
                    />
                    <input
                      type="text"
                      value={house.color}
                      onChange={(e) => updateHouse(index, { color: e.target.value })}
                      className={`${cmsInputClass} font-mono`}
                    />
                  </div>
                </CmsField>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Student Council & CTA */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
          Student Council &amp; Visit Callout
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <CmsField label="Council Title">
            <input
              type="text"
              value={value.councilTitle}
              onChange={(e) => onChange({ ...value, councilTitle: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="Bottom CTA Title">
            <input
              type="text"
              value={value.ctaTitle}
              onChange={(e) => onChange({ ...value, ctaTitle: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
        </div>
        <CmsField label="Council Description">
          <textarea
            value={value.councilDescription}
            onChange={(e) => onChange({ ...value, councilDescription: e.target.value })}
            className={cmsTextareaClass}
          />
        </CmsField>
        <CmsField label="Bottom CTA Subtitle">
          <input
            type="text"
            value={value.ctaSubtitle}
            onChange={(e) => onChange({ ...value, ctaSubtitle: e.target.value })}
            className={cmsInputClass}
          />
        </CmsField>
        <CmsImagePickerField
          label="Council Feature Photo"
          value={value.councilImage}
          onChange={(url) => onChange({ ...value, councilImage: url })}
          media={media}
        />
      </section>
    </div>
  );
}
