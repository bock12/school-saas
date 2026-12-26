'use client';

import React from 'react';
import { Plus } from 'lucide-react';
import type {
  SchoolCmsMediaItem,
  SchoolHomeCmsConfig,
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

interface HomeEditorProps {
  value: SchoolHomeCmsConfig;
  media: SchoolCmsMediaItem[];
  saving: boolean;
  isDirty: boolean;
  onChange: (next: SchoolHomeCmsConfig) => void;
  onSave: () => void;
  onReset: () => void;
}

export function HomeEditor({
  value,
  media,
  saving,
  isDirty,
  onChange,
  onSave,
  onReset,
}: HomeEditorProps) {
  const updateSlide = (index: number, patch: Partial<SchoolHomeCmsConfig['heroSlides'][number]>) => {
    const next = value.heroSlides.map((s, i) => (i === index ? { ...s, ...patch } : s));
    onChange({ ...value, heroSlides: next });
  };

  const addSlide = () => {
    onChange({
      ...value,
      heroSlides: [
        ...value.heroSlides,
        {
          id: `slide-${Date.now()}`,
          image: '/school-site/hero-students.jpg',
          headlineLine1: 'New Headline.',
          headlineAccentStart: 'Building ',
          headlineGold: 'Tomorrow.',
          subtitle: 'Add a short subtitle describing your school community.',
        },
      ],
    });
  };

  const updateCard = (
    index: number,
    patch: Partial<SchoolHomeCmsConfig['discoverCards'][number]>
  ) => {
    const next = value.discoverCards.map((c, i) => (i === index ? { ...c, ...patch } : c));
    onChange({ ...value, discoverCards: next });
  };

  const updateTestimonial = (
    index: number,
    patch: Partial<SchoolHomeCmsConfig['testimonials'][number]>
  ) => {
    const next = value.testimonials.map((t, i) => (i === index ? { ...t, ...patch } : t));
    onChange({ ...value, testimonials: next });
  };

  return (
    <div className="space-y-8">
      <CmsSectionHeader
        title="Home Page"
        description="Edit the hero carousel, Principal welcome panel, Discover Our School cards, admissions banner, and testimonials."
        saving={saving}
        isDirty={isDirty}
        onSave={onSave}
        onReset={onReset}
      />

      {/* Hero Carousel Slides */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
              Hero Carousel Slides
            </h3>
            <p className="text-xs text-[hsl(var(--text-tertiary))]">
              Featured banner slides shown at the top of your school homepage.
            </p>
          </div>
          <button
            type="button"
            onClick={addSlide}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Slide
          </button>
        </div>

        <div className="divide-y divide-[hsl(var(--border))] border border-[hsl(var(--border))] rounded-xl bg-[hsl(var(--bg-secondary))]">
          {value.heroSlides.map((slide, index) => (
            <div key={slide.id} className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[hsl(var(--text-secondary))] tabular-nums">
                  Slide {index + 1}
                </span>
                <CmsItemActions
                  index={index}
                  total={value.heroSlides.length}
                  onMoveUp={() =>
                    onChange({ ...value, heroSlides: moveArrayItem(value.heroSlides, index, -1) })
                  }
                  onMoveDown={() =>
                    onChange({ ...value, heroSlides: moveArrayItem(value.heroSlides, index, 1) })
                  }
                  onDelete={() => {
                    if (value.heroSlides.length <= 1) return;
                    onChange({
                      ...value,
                      heroSlides: value.heroSlides.filter((_, i) => i !== index),
                    });
                  }}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <CmsField label="Headline Line 1">
                  <input
                    type="text"
                    value={slide.headlineLine1}
                    onChange={(e) => updateSlide(index, { headlineLine1: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="Line 2 Prefix">
                  <input
                    type="text"
                    value={slide.headlineAccentStart}
                    onChange={(e) => updateSlide(index, { headlineAccentStart: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="Line 2 Highlight Word">
                  <input
                    type="text"
                    value={slide.headlineGold}
                    onChange={(e) => updateSlide(index, { headlineGold: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
              </div>

              <CmsField label="Subtitle">
                <input
                  type="text"
                  value={slide.subtitle}
                  onChange={(e) => updateSlide(index, { subtitle: e.target.value })}
                  className={cmsInputClass}
                />
              </CmsField>

              <CmsImagePickerField
                label="Background Photo"
                value={slide.image}
                onChange={(url) => updateSlide(index, { image: url })}
                media={media}
              />
            </div>
          ))}
        </div>
      </section>

      {/* Principal Welcome Section */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <div>
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            Principal&apos;s Welcome Block
          </h3>
          <p className="text-xs text-[hsl(var(--text-tertiary))]">
            Short welcome message shown beside the Principal&apos;s portrait on the homepage.
          </p>
        </div>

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
          <CmsField label="Title / Role">
            <input
              type="text"
              value={value.principalRole}
              onChange={(e) => onChange({ ...value, principalRole: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
        </div>

        <CmsField label="Welcome Message">
          <textarea
            value={value.principalExcerpt}
            onChange={(e) => onChange({ ...value, principalExcerpt: e.target.value })}
            className={cmsTextareaClass}
          />
        </CmsField>

        <CmsImagePickerField
          label="Principal Portrait"
          value={value.principalPhoto}
          onChange={(url) => onChange({ ...value, principalPhoto: url })}
          media={media}
        />
      </section>

      {/* Discover Our School Cards */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
          <CmsField label="Discover Section Heading">
            <input
              type="text"
              value={value.discoverTitle}
              onChange={(e) => onChange({ ...value, discoverTitle: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
        </div>

        <div className="divide-y divide-[hsl(var(--border))] border border-[hsl(var(--border))] rounded-xl bg-[hsl(var(--bg-secondary))]">
          {value.discoverCards.map((card, index) => (
            <div key={card.key} className="p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <CmsField label="Card Label">
                  <input
                    type="text"
                    value={card.label}
                    onChange={(e) => updateCard(index, { label: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="Modal Headline">
                  <input
                    type="text"
                    value={card.headline}
                    onChange={(e) => updateCard(index, { headline: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="Button Label">
                  <input
                    type="text"
                    value={card.ctaLabel}
                    onChange={(e) => updateCard(index, { ctaLabel: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
              </div>
              <CmsField label="Summary">
                <textarea
                  value={card.summary}
                  onChange={(e) => updateCard(index, { summary: e.target.value })}
                  className={cmsTextareaClass}
                />
              </CmsField>
              <CmsField label="Highlights (one per line)">
                <textarea
                  value={card.highlights.join('\n')}
                  onChange={(e) =>
                    updateCard(index, {
                      highlights: e.target.value.split('\n').map((line) => line.trim()).filter(Boolean),
                    })
                  }
                  className={cmsTextareaClass}
                />
              </CmsField>
              <CmsImagePickerField
                label="Card Photo"
                value={card.image}
                onChange={(url) => updateCard(index, { image: url })}
                media={media}
              />
            </div>
          ))}
        </div>
      </section>

      {/* Admissions Banner */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <div>
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            Admissions Callout Banner
          </h3>
          <p className="text-xs text-[hsl(var(--text-tertiary))]">
            Full-width promotional strip inviting prospective families to apply.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <CmsField label="Banner Title">
            <input
              type="text"
              value={value.admissionsBannerTitle}
              onChange={(e) => onChange({ ...value, admissionsBannerTitle: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="Banner Subtitle">
            <input
              type="text"
              value={value.admissionsBannerSubtitle}
              onChange={(e) => onChange({ ...value, admissionsBannerSubtitle: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="Button Label">
            <input
              type="text"
              value={value.admissionsBannerCta}
              onChange={(e) => onChange({ ...value, admissionsBannerCta: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
        </div>
        <CmsImagePickerField
          label="Banner Photo"
          value={value.admissionsBannerImage}
          onChange={(url) => onChange({ ...value, admissionsBannerImage: url })}
          media={media}
        />
      </section>

      {/* Testimonials & Core Values */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
              Testimonials &amp; Core Values Strip
            </h3>
            <p className="text-xs text-[hsl(var(--text-tertiary))]">
              Community quotes shown alongside your school&apos;s core values at the bottom of the homepage.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...value,
                testimonials: [
                  ...value.testimonials,
                  { id: `t-${Date.now()}`, quote: '', author: '' },
                ],
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Quote
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <CmsField label="Core Values Heading">
            <input
              type="text"
              value={value.coreValuesHeading}
              onChange={(e) => onChange({ ...value, coreValuesHeading: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="Core Values Line">
            <input
              type="text"
              value={value.coreValuesText}
              onChange={(e) => onChange({ ...value, coreValuesText: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
        </div>

        <div className="divide-y divide-[hsl(var(--border))] border border-[hsl(var(--border))] rounded-xl bg-[hsl(var(--bg-secondary))]">
          {value.testimonials.map((item, index) => (
            <div key={item.id} className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[hsl(var(--text-tertiary))] tabular-nums">
                  Quote {index + 1}
                </span>
                <CmsItemActions
                  index={index}
                  total={value.testimonials.length}
                  onMoveUp={() =>
                    onChange({
                      ...value,
                      testimonials: moveArrayItem(value.testimonials, index, -1),
                    })
                  }
                  onMoveDown={() =>
                    onChange({
                      ...value,
                      testimonials: moveArrayItem(value.testimonials, index, 1),
                    })
                  }
                  onDelete={() => {
                    if (value.testimonials.length <= 1) return;
                    onChange({
                      ...value,
                      testimonials: value.testimonials.filter((_, i) => i !== index),
                    });
                  }}
                />
              </div>
              <CmsField label="Quote">
                <textarea
                  value={item.quote}
                  onChange={(e) => updateTestimonial(index, { quote: e.target.value })}
                  className={cmsTextareaClass}
                />
              </CmsField>
              <CmsField label="Attribution (Name, Role)">
                <input
                  type="text"
                  value={item.author}
                  onChange={(e) => updateTestimonial(index, { author: e.target.value })}
                  className={cmsInputClass}
                />
              </CmsField>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
