'use client';

import React, { useState } from 'react';
import { Plus, Star } from 'lucide-react';
import type {
  SchoolCmsMediaItem,
  SchoolCmsNewsArticle,
  SchoolCmsNewsFilterGroup,
  SchoolNewsCmsConfig,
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

interface NewsEditorProps {
  value: SchoolNewsCmsConfig;
  media: SchoolCmsMediaItem[];
  saving: boolean;
  isDirty: boolean;
  onChange: (next: SchoolNewsCmsConfig) => void;
  onSave: () => void;
  onReset: () => void;
}

const FILTER_GROUPS: SchoolCmsNewsFilterGroup[] = [
  'School News',
  'Academic Updates',
  'Sports News',
  'Upcoming Events',
  'Announcements',
];

export function NewsEditor({
  value,
  media,
  saving,
  isDirty,
  onChange,
  onSave,
  onReset,
}: NewsEditorProps) {
  const [filterStatus, setFilterStatus] = useState<'all' | 'published' | 'draft'>('all');

  const updateArticle = (id: string, patch: Partial<SchoolCmsNewsArticle>) => {
    onChange({
      ...value,
      articles: value.articles.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    });
  };

  const setFeatured = (id: string) => {
    onChange({
      ...value,
      articles: value.articles.map((a) => ({ ...a, isFeatured: a.id === id })),
    });
  };

  const addArticle = () => {
    const today = new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
    });
    const newArticle: SchoolCmsNewsArticle = {
      id: `story-${Date.now()}`,
      dateLabel: today,
      badge: 'SCHOOL NEWS',
      filterGroup: 'School News',
      title: 'New School Story',
      excerpt: 'Brief one-sentence summary shown on the News & Events grid.',
      fullText: ['Full story text appears when visitors click Read More.'],
      author: 'Administration',
      sectionLabel: 'School News',
      location: 'Main Campus',
      image: '/hero/campus.jpg',
      isFeatured: value.articles.length === 0,
      isPublished: true,
    };
    onChange({ ...value, articles: [newArticle, ...value.articles] });
  };

  const visibleArticles = value.articles.filter((a) => {
    if (filterStatus === 'published') return a.isPublished;
    if (filterStatus === 'draft') return !a.isPublished;
    return true;
  });

  return (
    <div className="space-y-8">
      <CmsSectionHeader
        title="News & Events"
        description="Publish featured stories, school announcements, sports news, and newsletter copy. Upcoming calendar events sync automatically from the Academic Calendar."
        saving={saving}
        isDirty={isDirty}
        onSave={onSave}
        onReset={onReset}
      />

      {/* Banner & Newsletter */}
      <section className="space-y-4">
        <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
          Page Banner &amp; Newsletter Strip
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <CmsField label="Banner Eyebrow">
            <input
              type="text"
              value={value.heroKicker}
              onChange={(e) => onChange({ ...value, heroKicker: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="Banner Headline">
            <input
              type="text"
              value={value.heroTitle}
              onChange={(e) => onChange({ ...value, heroTitle: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
        </div>
        <CmsField label="Banner Subtitle">
          <input
            type="text"
            value={value.heroSubtitle}
            onChange={(e) => onChange({ ...value, heroSubtitle: e.target.value })}
            className={cmsInputClass}
          />
        </CmsField>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <CmsField label="Newsletter Heading">
            <input
              type="text"
              value={value.newsletterHeading}
              onChange={(e) => onChange({ ...value, newsletterHeading: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="Newsletter Subtitle">
            <input
              type="text"
              value={value.newsletterSubtitle}
              onChange={(e) => onChange({ ...value, newsletterSubtitle: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
        </div>
        <CmsImagePickerField
          label="Banner Photo"
          value={value.heroImage}
          onChange={(url) => onChange({ ...value, heroImage: url })}
          media={media}
        />
      </section>

      {/* Articles */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[hsl(var(--bg-tertiary))] w-fit">
            {(['all', 'published', 'draft'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setFilterStatus(status)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 ${
                  filterStatus === status
                    ? 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] shadow-sm'
                    : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
                }`}
              >
                {status === 'all'
                  ? `All (${value.articles.length})`
                  : status === 'published'
                  ? `Published (${value.articles.filter((a) => a.isPublished).length})`
                  : `Drafts (${value.articles.filter((a) => !a.isPublished).length})`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={addArticle}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            New Article
          </button>
        </div>

        {visibleArticles.length === 0 ? (
          <div className="p-10 text-center rounded-xl border border-dashed border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
            <p className="text-sm text-[hsl(var(--text-secondary))]">
              No articles match this filter yet.
            </p>
            <button
              type="button"
              onClick={addArticle}
              className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
            >
              <Plus className="w-3.5 h-3.5" />
              Create First Article
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[hsl(var(--border))] border border-[hsl(var(--border))] rounded-xl bg-[hsl(var(--bg-secondary))]">
            {visibleArticles.map((article) => {
              const realIndex = value.articles.findIndex((a) => a.id === article.id);
              return (
                <div key={article.id} className="p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs text-[hsl(var(--text-tertiary))]">
                      <span>{article.isPublished ? 'Published' : 'Draft'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{article.dateLabel}</span>
                      {article.isFeatured && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[hsl(var(--accent))] font-medium">Featured Story</span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setFeatured(article.id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          article.isFeatured
                            ? 'border-[hsl(var(--accent))] text-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.08)]'
                            : 'border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
                        }`}
                      >
                        <Star className="w-3.5 h-3.5" />
                        {article.isFeatured ? 'Featured' : 'Set Featured'}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          updateArticle(article.id, { isPublished: !article.isPublished })
                        }
                        className="px-2.5 py-1.5 rounded-md border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] whitespace-nowrap shrink-0"
                      >
                        {article.isPublished ? 'Unpublish' : 'Publish'}
                      </button>

                      <CmsItemActions
                        index={realIndex}
                        total={value.articles.length}
                        onMoveUp={() =>
                          onChange({
                            ...value,
                            articles: moveArrayItem(value.articles, realIndex, -1),
                          })
                        }
                        onMoveDown={() =>
                          onChange({
                            ...value,
                            articles: moveArrayItem(value.articles, realIndex, 1),
                          })
                        }
                        onDelete={() =>
                          onChange({
                            ...value,
                            articles: value.articles.filter((a) => a.id !== article.id),
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="md:col-span-2">
                      <CmsField label="Headline">
                        <input
                          type="text"
                          value={article.title}
                          onChange={(e) => updateArticle(article.id, { title: e.target.value })}
                          className={cmsInputClass}
                        />
                      </CmsField>
                    </div>
                    <CmsField label="Date Label">
                      <input
                        type="text"
                        value={article.dateLabel}
                        onChange={(e) => updateArticle(article.id, { dateLabel: e.target.value })}
                        placeholder="Dec 18, 2026"
                        className={cmsInputClass}
                      />
                    </CmsField>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <CmsField label="Filter Tab">
                      <select
                        value={article.filterGroup}
                        onChange={(e) =>
                          updateArticle(article.id, {
                            filterGroup: e.target.value as SchoolCmsNewsFilterGroup,
                          })
                        }
                        className={cmsInputClass}
                      >
                        {FILTER_GROUPS.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </CmsField>
                    <CmsField label="Category Label">
                      <input
                        type="text"
                        value={article.badge}
                        onChange={(e) => updateArticle(article.id, { badge: e.target.value })}
                        className={cmsInputClass}
                      />
                    </CmsField>
                    <CmsField label="Author">
                      <input
                        type="text"
                        value={article.author}
                        onChange={(e) => updateArticle(article.id, { author: e.target.value })}
                        className={cmsInputClass}
                      />
                    </CmsField>
                    <CmsField label="Location">
                      <input
                        type="text"
                        value={article.location}
                        onChange={(e) => updateArticle(article.id, { location: e.target.value })}
                        className={cmsInputClass}
                      />
                    </CmsField>
                  </div>

                  <CmsField label="Short Excerpt">
                    <textarea
                      value={article.excerpt}
                      onChange={(e) => updateArticle(article.id, { excerpt: e.target.value })}
                      className={cmsTextareaClass}
                    />
                  </CmsField>

                  <CmsField label="Full Story Body (separate paragraphs with blank lines)">
                    <textarea
                      value={article.fullText.join('\n\n')}
                      onChange={(e) =>
                        updateArticle(article.id, {
                          fullText: e.target.value
                            .split(/\n{2,}/)
                            .map((p) => p.trim())
                            .filter(Boolean),
                        })
                      }
                      className={`${cmsTextareaClass} min-h-[110px]`}
                    />
                  </CmsField>

                  <CmsImagePickerField
                    label="Article Cover Image"
                    value={article.image}
                    onChange={(url) => updateArticle(article.id, { image: url })}
                    media={media}
                  />
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
