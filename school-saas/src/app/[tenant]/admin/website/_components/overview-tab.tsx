'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  BookOpen,
  FileText,
  Globe,
  Home,
  Image as ImageIcon,
  Inbox,
  Newspaper,
  Phone,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import { tenantPath } from '@/lib/tenant-url';
import type {
  SchoolWebsiteConfig,
  WebsiteCmsTab,
} from '@/lib/types/school-website-cms';

interface OverviewTabProps {
  tenantSlug: string;
  schoolName: string;
  config: SchoolWebsiteConfig;
  inquiryCount: number;
  newInquiryCount: number;
  savingPublish: boolean;
  onTogglePublish: (next: boolean) => void;
  onSelectTab: (tab: WebsiteCmsTab) => void;
}

export function OverviewTab({
  tenantSlug,
  schoolName,
  config,
  inquiryCount,
  newInquiryCount,
  savingPublish,
  onTogglePublish,
  onSelectTab,
}: OverviewTabProps) {
  const modules: Array<{
    tab: WebsiteCmsTab;
    title: string;
    description: string;
    summary: string;
    route: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      tab: 'home',
      title: 'Home Page',
      description: 'Hero slider, Principal welcome, Discover cards, admissions banner, testimonials, and core values.',
      summary: `${config.home.heroSlides.length} slides · ${config.home.testimonials.length} testimonials`,
      route: '/',
      icon: Home,
    },
    {
      tab: 'about',
      title: 'About Us',
      description: 'History, mission, vision, core values, Principal letter, and school leadership directory.',
      summary: `${config.about.leadership.length} leaders`,
      route: '/about',
      icon: Users,
    },
    {
      tab: 'academics',
      title: 'Academics',
      description: 'Curriculum pathways, subject highlights, learner support programs, and department showcase.',
      summary: `${config.academics.pathways.length} pathways`,
      route: '/academics',
      icon: BookOpen,
    },
    {
      tab: 'admissions',
      title: 'Admissions',
      description: 'Four-step journey, JSS/SSS entry requirements, important dates, tuition, and scholarships.',
      summary: `${config.admissions.steps.length} steps · ${config.admissions.importantDates.length} dates`,
      route: '/admissions',
      icon: UserPlus,
    },
    {
      tab: 'student-life',
      title: 'Student Life',
      description: 'Campus stats, sports programs, clubs & societies, inter-house colors, and student council.',
      summary: `${config.studentLife.sports.length} sports · ${config.studentLife.clubs.length} clubs · ${config.studentLife.houses.length} houses`,
      route: '/student-life',
      icon: Trophy,
    },
    {
      tab: 'news',
      title: 'News & Events',
      description: 'Featured stories, latest school updates, newsletter banner, and article publishing.',
      summary: `${config.news.articles.filter((a) => a.isPublished).length} published articles`,
      route: '/news',
      icon: Newspaper,
    },
    {
      tab: 'contact',
      title: 'Contact & Header',
      description: 'Campus address, working hours, office contacts, map landmarks, FAQs, social links, and footer.',
      summary: `${config.contact.officeContacts.length} offices · ${config.contact.faqs.length} FAQs`,
      route: '/contact',
      icon: Phone,
    },
    {
      tab: 'media',
      title: 'Media Library',
      description: 'Manage verified campus photography, portraits, and event images used across every page.',
      summary: `${config.media.length} assets`,
      route: '/',
      icon: ImageIcon,
    },
    {
      tab: 'inquiries',
      title: 'Inquiries Inbox',
      description: 'Review and respond to Contact Us and Admissions inquiries submitted on the public site.',
      summary: `${newInquiryCount} new · ${inquiryCount} total`,
      route: '/contact',
      icon: Inbox,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Status & Publishing Summary */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-[hsl(var(--border))]">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-[hsl(var(--text-tertiary))]">
            <span>{config.isPublished ? 'Published' : 'Draft Mode'}</span>
            {config.updatedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  Updated {new Date(config.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </span>
              </>
            )}
          </div>
          <h2 className="text-xl font-semibold text-[hsl(var(--text-primary))] tracking-tight">
            {schoolName} Public Website
          </h2>
          <p className="text-sm text-[hsl(var(--text-secondary))] max-w-2xl">
            Manage content, photography, leadership profiles, news stories, admissions dates, and parent inquiries across all seven public website pages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            disabled={savingPublish}
            onClick={() => onTogglePublish(!config.isPublished)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Globe className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
            {config.isPublished ? 'Switch to Default Content' : 'Publish Custom Changes'}
          </button>
          <Link
            href={tenantPath(tenantSlug, '/')}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
          >
            View Live Website
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Quick Stats Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[hsl(var(--border))] border border-[hsl(var(--border))] rounded-xl overflow-hidden">
        <div className="bg-[hsl(var(--bg-secondary))] p-4">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Public Pages</p>
          <p className="mt-1 text-2xl font-semibold text-[hsl(var(--text-primary))] tabular-nums">7</p>
        </div>
        <div className="bg-[hsl(var(--bg-secondary))] p-4">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">News Articles</p>
          <p className="mt-1 text-2xl font-semibold text-[hsl(var(--text-primary))] tabular-nums">
            {config.news.articles.filter((a) => a.isPublished).length}
          </p>
        </div>
        <div className="bg-[hsl(var(--bg-secondary))] p-4">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Media Assets</p>
          <p className="mt-1 text-2xl font-semibold text-[hsl(var(--text-primary))] tabular-nums">
            {config.media.length}
          </p>
        </div>
        <div className="bg-[hsl(var(--bg-secondary))] p-4">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">New Inquiries</p>
          <p className="mt-1 text-2xl font-semibold text-[hsl(var(--text-primary))] tabular-nums">
            {newInquiryCount}
          </p>
        </div>
      </div>

      {/* CMS Modules Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {modules.map((mod) => {
          const Icon = mod.icon;
          return (
            <div
              key={mod.tab}
              className="flex flex-col justify-between p-5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:border-[hsl(var(--accent)/0.45)] transition-colors"
            >
              <div>
                <div className="flex items-center justify-between gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[hsl(var(--accent)/0.1)] text-[hsl(var(--accent))] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <Link
                    href={tenantPath(tenantSlug, mod.route)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] whitespace-nowrap shrink-0"
                  >
                    Preview
                    <ArrowUpRight className="w-3 h-3" />
                  </Link>
                </div>
                <h3 className="mt-4 text-base font-semibold text-[hsl(var(--text-primary))]">
                  {mod.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[hsl(var(--text-secondary))]">
                  {mod.description}
                </p>
              </div>
              <div className="mt-5 pt-3 border-t border-[hsl(var(--border))] flex items-center justify-between gap-3">
                <span className="text-[11px] text-[hsl(var(--text-tertiary))] tabular-nums truncate">
                  {mod.summary}
                </span>
                <button
                  type="button"
                  onClick={() => onSelectTab(mod.tab)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[hsl(var(--accent))] hover:opacity-80 transition-opacity whitespace-nowrap shrink-0"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Edit Module
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
