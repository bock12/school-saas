'use client';

import React, { useState } from 'react';
import { Loader2, LocateFixed, MapPin, Plus, Search } from 'lucide-react';
import { geocodeSchoolAddressAction } from '@/app/actions/school-website-cms';
import { CmsLocationPickerMap } from '@/components/school-site/CampusGoogleMap';
import type {
  SchoolCmsMediaItem,
  SchoolContactCmsConfig,
  SchoolSiteGeneralConfig,
} from '@/lib/types/school-website-cms';
import {
  CmsField,
  CmsImagePickerField,
  CmsItemActions,
  CmsSectionHeader,
  cmsInputClass,
  cmsOutlineBtnClass,
  cmsPrimaryBtnClass,
  cmsTextareaClass,
  moveArrayItem,
} from './cms-ui-primitives';

interface ContactSettingsEditorProps {
  tenantSlug: string;
  schoolName: string;
  mapsApiKey?: string;
  general: SchoolSiteGeneralConfig;
  contact: SchoolContactCmsConfig;
  media: SchoolCmsMediaItem[];
  saving: boolean;
  isDirty: boolean;
  onChangeGeneral: (next: SchoolSiteGeneralConfig) => void;
  onChangeContact: (next: SchoolContactCmsConfig) => void;
  onSave: () => void;
  onReset: () => void;
}

export function ContactSettingsEditor({
  tenantSlug,
  schoolName,
  mapsApiKey = '',
  general,
  contact,
  media,
  saving,
  isDirty,
  onChangeGeneral,
  onChangeContact,
  onSave,
  onReset,
}: ContactSettingsEditorProps) {
  const [addressLookupQuery, setAddressLookupQuery] = useState(general.address || schoolName);
  const [geocoding, setGeocoding] = useState(false);
  const [geocodeStatus, setGeocodeStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [activePinTarget, setActivePinTarget] = useState<'campus' | number>('campus');

  const handleLocateAddress = async () => {
    const query = (addressLookupQuery || general.address || schoolName).trim();
    if (!query) return;
    setGeocoding(true);
    setGeocodeStatus(null);
    const res = await geocodeSchoolAddressAction(tenantSlug, query);
    setGeocoding(false);

    if (res.quotaExceeded && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }

    if (res.success && typeof res.lat === 'number' && typeof res.lng === 'number') {
      const nextLat = Number(res.lat.toFixed(6));
      const nextLng = Number(res.lng.toFixed(6));
      onChangeContact({
        ...contact,
        mapLat: nextLat,
        mapLng: nextLng,
        mapPlaceId: res.placeId || contact.mapPlaceId,
        mapAddressLabel: contact.mapAddressLabel?.trim() || schoolName,
      });
      setGeocodeStatus({
        type: 'success',
        text: `Pinned "${res.formattedAddress || query}" (${nextLat}, ${nextLng}). Click Save to publish.`,
      });
    } else {
      setGeocodeStatus({
        type: 'error',
        text: res.error || 'Could not resolve coordinates for that address.',
      });
    }
  };
  const updateOffice = (
    index: number,
    patch: Partial<SchoolContactCmsConfig['officeContacts'][number]>
  ) => {
    onChangeContact({
      ...contact,
      officeContacts: contact.officeContacts.map((o, i) =>
        i === index ? { ...o, ...patch } : o
      ),
    });
  };

  const updateLandmark = (
    index: number,
    patch: Partial<SchoolContactCmsConfig['landmarks'][number]>
  ) => {
    onChangeContact({
      ...contact,
      landmarks: contact.landmarks.map((l, i) => (i === index ? { ...l, ...patch } : l)),
    });
  };

  const updateFaq = (
    index: number,
    patch: Partial<SchoolContactCmsConfig['faqs'][number]>
  ) => {
    onChangeContact({
      ...contact,
      faqs: contact.faqs.map((f, i) => (i === index ? { ...f, ...patch } : f)),
    });
  };

  return (
    <div className="space-y-8">
      <CmsSectionHeader
        title="Contact, Header & Footer"
        description="Manage school contact details, office directory, campus map landmarks, FAQs, social media links, and site-wide chrome."
        saving={saving}
        isDirty={isDirty}
        onSave={onSave}
        onReset={onReset}
      />

      {/* Global Header, Footer & Contact Details */}
      <section className="space-y-4">
        <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
          Global School Contact &amp; Footer
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <CmsField label="Primary Phone">
            <input
              type="text"
              value={general.phone}
              onChange={(e) => onChangeGeneral({ ...general, phone: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="Alternative Phone">
            <input
              type="text"
              value={general.altPhone}
              onChange={(e) => onChangeGeneral({ ...general, altPhone: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="General Email">
            <input
              type="email"
              value={general.email}
              onChange={(e) => onChangeGeneral({ ...general, email: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="Header Primary Button Label">
            <input
              type="text"
              value={general.ctaLabel}
              onChange={(e) => onChangeGeneral({ ...general, ctaLabel: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
        </div>

        <CmsField label="Campus Address">
          <input
            type="text"
            value={general.address}
            onChange={(e) => onChangeGeneral({ ...general, address: e.target.value })}
            className={cmsInputClass}
          />
        </CmsField>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <CmsField label="Working Hours">
            <input
              type="text"
              value={general.workingHours}
              onChange={(e) => onChangeGeneral({ ...general, workingHours: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="Working Hours Note">
            <input
              type="text"
              value={general.workingHoursNote}
              onChange={(e) => onChangeGeneral({ ...general, workingHoursNote: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
        </div>

        <CmsField label="Footer Motto / Tagline">
          <input
            type="text"
            value={general.tagline}
            onChange={(e) => onChangeGeneral({ ...general, tagline: e.target.value })}
            className={cmsInputClass}
          />
        </CmsField>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <CmsField label="Facebook URL (optional)">
            <input
              type="url"
              value={general.facebookUrl}
              onChange={(e) => onChangeGeneral({ ...general, facebookUrl: e.target.value })}
              placeholder="https://facebook.com/..."
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="YouTube URL (optional)">
            <input
              type="url"
              value={general.youtubeUrl}
              onChange={(e) => onChangeGeneral({ ...general, youtubeUrl: e.target.value })}
              placeholder="https://youtube.com/..."
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="LinkedIn URL (optional)">
            <input
              type="url"
              value={general.linkedinUrl}
              onChange={(e) => onChangeGeneral({ ...general, linkedinUrl: e.target.value })}
              placeholder="https://linkedin.com/..."
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="WhatsApp URL (optional)">
            <input
              type="url"
              value={general.whatsappUrl}
              onChange={(e) => onChangeGeneral({ ...general, whatsappUrl: e.target.value })}
              placeholder="https://wa.me/..."
              className={cmsInputClass}
            />
          </CmsField>
        </div>

        <div className="p-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
                Top Announcement Notice
              </p>
              <p className="text-xs text-[hsl(var(--text-tertiary))]">
                Optional site-wide notice shown above the school navigation header.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[hsl(var(--text-primary))] cursor-pointer">
              <input
                type="checkbox"
                checked={general.announcementEnabled}
                onChange={(e) =>
                  onChangeGeneral({ ...general, announcementEnabled: e.target.checked })
                }
                className="w-4 h-4 rounded border-[hsl(var(--border))]"
              />
              Show Notice
            </label>
          </div>
          <input
            type="text"
            value={general.announcementBanner}
            onChange={(e) => onChangeGeneral({ ...general, announcementBanner: e.target.value })}
            placeholder="e.g. Admissions 2027 entrance exams take place May 15."
            className={cmsInputClass}
          />
        </div>
      </section>

      {/* Contact Page Hero */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
          Contact Page Banner
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <CmsField label="Eyebrow Label">
            <input
              type="text"
              value={contact.heroKicker}
              onChange={(e) => onChangeContact({ ...contact, heroKicker: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="Headline">
            <input
              type="text"
              value={contact.heroTitle}
              onChange={(e) => onChangeContact({ ...contact, heroTitle: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
        </div>
        <CmsField label="Subtitle">
          <input
            type="text"
            value={contact.heroSubtitle}
            onChange={(e) => onChangeContact({ ...contact, heroSubtitle: e.target.value })}
            className={cmsInputClass}
          />
        </CmsField>
        <CmsImagePickerField
          label="Banner Photo"
          value={contact.heroImage}
          onChange={(url) => onChangeContact({ ...contact, heroImage: url })}
          media={media}
        />
      </section>

      {/* Office Contacts */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <div className="flex items-center justify-between gap-4">
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            Specific Office Contacts
          </h3>
          <button
            type="button"
            onClick={() =>
              onChangeContact({
                ...contact,
                officeContacts: [
                  ...contact.officeContacts,
                  { id: `off-${Date.now()}`, name: 'New Office', phone: '', email: '' },
                ],
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Office
          </button>
        </div>
        <div className="divide-y divide-[hsl(var(--border))] border border-[hsl(var(--border))] rounded-xl bg-[hsl(var(--bg-secondary))]">
          {contact.officeContacts.map((office, index) => (
            <div key={office.id} className="p-4 flex flex-col md:flex-row md:items-end gap-3">
              <div className="flex-1">
                <CmsField label="Office Name">
                  <input
                    type="text"
                    value={office.name}
                    onChange={(e) => updateOffice(index, { name: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
              </div>
              <div className="flex-1">
                <CmsField label="Phone">
                  <input
                    type="text"
                    value={office.phone}
                    onChange={(e) => updateOffice(index, { phone: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
              </div>
              <div className="flex-1">
                <CmsField label="Email">
                  <input
                    type="email"
                    value={office.email}
                    onChange={(e) => updateOffice(index, { email: e.target.value })}
                    className={cmsInputClass}
                  />
                </CmsField>
              </div>
              <CmsItemActions
                index={index}
                total={contact.officeContacts.length}
                onMoveUp={() =>
                  onChangeContact({
                    ...contact,
                    officeContacts: moveArrayItem(contact.officeContacts, index, -1),
                  })
                }
                onMoveDown={() =>
                  onChangeContact({
                    ...contact,
                    officeContacts: moveArrayItem(contact.officeContacts, index, 1),
                  })
                }
                onDelete={() =>
                  onChangeContact({
                    ...contact,
                    officeContacts: contact.officeContacts.filter((_, i) => i !== index),
                  })
                }
              />
            </div>
          ))}
        </div>
      </section>

      {/* Location & Google Map Configuration */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
              Location &amp; Google Map Configuration
            </h3>
            <p className="text-xs text-[hsl(var(--text-secondary))]">
              Configure your school&apos;s map coordinates, default zoom, arrival instructions, and interactive map pin shown on the Contact Us page.
            </p>
          </div>
          <span className="text-xs font-medium text-[hsl(var(--text-tertiary))] tabular-nums">
            {activePinTarget === 'campus'
              ? 'Map Click Mode: Campus Main Pin'
              : `Map Click Mode: Landmark #${activePinTarget + 1}`}
          </span>
        </div>

        <div className="p-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1">
              <CmsField
                label="Find Coordinates by Address or Place Name"
                hint="Searches via Google Maps Geocoding API and updates your campus pin"
              >
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={addressLookupQuery}
                    onChange={(e) => setAddressLookupQuery(e.target.value)}
                    placeholder="e.g. 12 Education Drive, Freetown, Sierra Leone"
                    className={`${cmsInputClass} pl-8`}
                  />
                </div>
              </CmsField>
            </div>
            <button
              type="button"
              disabled={geocoding}
              onClick={() => void handleLocateAddress()}
              className={`${cmsPrimaryBtnClass} shrink-0`}
            >
              {geocoding ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LocateFixed className="w-3.5 h-3.5" />
              )}
              {geocoding ? 'Locating...' : 'Find Coordinates'}
            </button>
          </div>

          {geocodeStatus && (
            <p
              className={`text-xs font-medium ${
                geocodeStatus.type === 'success'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {geocodeStatus.text}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <CmsField label="Campus Latitude">
              <input
                type="number"
                step="0.000001"
                value={
                  typeof contact.mapLat === 'number' && Number.isFinite(contact.mapLat)
                    ? contact.mapLat
                    : ''
                }
                onChange={(e) => {
                  const val = e.target.value.trim();
                  if (val === '') {
                    onChangeContact({ ...contact, mapLat: null });
                    return;
                  }
                  const parsed = Number(val);
                  if (Number.isFinite(parsed)) {
                    onChangeContact({ ...contact, mapLat: parsed });
                  }
                }}
                placeholder="e.g. 8.465677"
                className={`${cmsInputClass} tabular-nums`}
              />
            </CmsField>
            <CmsField label="Campus Longitude">
              <input
                type="number"
                step="0.000001"
                value={
                  typeof contact.mapLng === 'number' && Number.isFinite(contact.mapLng)
                    ? contact.mapLng
                    : ''
                }
                onChange={(e) => {
                  const val = e.target.value.trim();
                  if (val === '') {
                    onChangeContact({ ...contact, mapLng: null });
                    return;
                  }
                  const parsed = Number(val);
                  if (Number.isFinite(parsed)) {
                    onChangeContact({ ...contact, mapLng: parsed });
                  }
                }}
                placeholder="e.g. -13.231722"
                className={`${cmsInputClass} tabular-nums`}
              />
            </CmsField>
            <CmsField label="Default Map Zoom (4-20)">
              <input
                type="number"
                min={4}
                max={20}
                value={contact.mapZoom ?? 15}
                onChange={(e) =>
                  onChangeContact({
                    ...contact,
                    mapZoom: Math.min(20, Math.max(4, Number(e.target.value) || 15)),
                  })
                }
                className={`${cmsInputClass} tabular-nums`}
              />
            </CmsField>
            <CmsField label="Primary Map Pin Title">
              <input
                type="text"
                value={contact.mapAddressLabel ?? schoolName}
                onChange={(e) =>
                  onChangeContact({ ...contact, mapAddressLabel: e.target.value })
                }
                placeholder={schoolName}
                className={cmsInputClass}
              />
            </CmsField>
          </div>

          <CmsField label="Visitor Arrival & Directions Note">
            <textarea
              value={contact.directionsText ?? ''}
              onChange={(e) =>
                onChangeContact({ ...contact, directionsText: e.target.value })
              }
              placeholder="e.g. Visitor parking and main reception security are immediately inside the Main Gate."
              className={cmsTextareaClass}
            />
          </CmsField>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[hsl(var(--text-secondary))]">
                Click anywhere on the map or drag the active pin to set coordinates accurately.
              </span>
              {activePinTarget !== 'campus' && (
                <button
                  type="button"
                  onClick={() => setActivePinTarget('campus')}
                  className={cmsOutlineBtnClass}
                >
                  Switch Back to Campus Main Pin
                </button>
              )}
            </div>
            <CmsLocationPickerMap
              mapsApiKey={mapsApiKey}
              campusLat={contact.mapLat}
              campusLng={contact.mapLng}
              zoom={contact.mapZoom ?? 15}
              campusLabel={contact.mapAddressLabel || schoolName}
              landmarks={contact.landmarks}
              activeTarget={activePinTarget}
              onChangeZoom={(z) => {
                const nextZoom = Math.min(20, Math.max(4, z));
                if (nextZoom !== (contact.mapZoom ?? 15)) {
                  onChangeContact({
                    ...contact,
                    mapZoom: nextZoom,
                  });
                }
              }}
              onPickCoordinate={(lat, lng) => {
                if (activePinTarget === 'campus') {
                  onChangeContact({
                    ...contact,
                    mapLat: lat,
                    mapLng: lng,
                  });
                } else {
                  updateLandmark(activePinTarget, { lat, lng });
                }
              }}
            />
          </div>
        </div>
      </section>

      {/* Campus Map Landmarks */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
              Campus Map Landmarks
            </h3>
            <p className="text-xs text-[hsl(var(--text-tertiary))]">
              Optional secondary pins (e.g. Admissions Office, Sports Field). Leave coordinates blank or click &ldquo;Pick on Map&rdquo; to place a pin.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onChangeContact({
                ...contact,
                landmarks: [
                  ...contact.landmarks,
                  {
                    id: `lm-${Date.now()}`,
                    name: 'New Landmark',
                    detail: 'Building description',
                    lat: contact.mapLat ?? null,
                    lng: contact.mapLng ?? null,
                  },
                ],
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Landmark
          </button>
        </div>

        <div className="divide-y divide-[hsl(var(--border))] border border-[hsl(var(--border))] rounded-xl bg-[hsl(var(--bg-secondary))]">
          {contact.landmarks.map((lm, index) => {
            const isPicking = activePinTarget === index;
            return (
              <div key={lm.id} className="p-4 flex flex-col xl:flex-row xl:items-end gap-3">
                <div className="flex-1 min-w-0">
                  <CmsField label="Landmark Name">
                    <input
                      type="text"
                      value={lm.name}
                      onChange={(e) => updateLandmark(index, { name: e.target.value })}
                      className={cmsInputClass}
                    />
                  </CmsField>
                </div>
                <div className="flex-1 min-w-0">
                  <CmsField label="Detail / Address">
                    <input
                      type="text"
                      value={lm.detail}
                      onChange={(e) => updateLandmark(index, { detail: e.target.value })}
                      className={cmsInputClass}
                    />
                  </CmsField>
                </div>
                <div className="w-full sm:w-32 shrink-0">
                  <CmsField label="Latitude">
                    <input
                      type="number"
                      step="0.000001"
                      value={
                        typeof lm.lat === 'number' && Number.isFinite(lm.lat)
                          ? lm.lat
                          : ''
                      }
                      onChange={(e) => {
                        const val = e.target.value.trim();
                        if (val === '') {
                          updateLandmark(index, { lat: null });
                          return;
                        }
                        const parsed = Number(val);
                        if (Number.isFinite(parsed)) {
                          updateLandmark(index, { lat: parsed });
                        }
                      }}
                      placeholder="Lat"
                      className={`${cmsInputClass} tabular-nums`}
                    />
                  </CmsField>
                </div>
                <div className="w-full sm:w-32 shrink-0">
                  <CmsField label="Longitude">
                    <input
                      type="number"
                      step="0.000001"
                      value={
                        typeof lm.lng === 'number' && Number.isFinite(lm.lng)
                          ? lm.lng
                          : ''
                      }
                      onChange={(e) => {
                        const val = e.target.value.trim();
                        if (val === '') {
                          updateLandmark(index, { lng: null });
                          return;
                        }
                        const parsed = Number(val);
                        if (Number.isFinite(parsed)) {
                          updateLandmark(index, { lng: parsed });
                        }
                      }}
                      placeholder="Lng"
                      className={`${cmsInputClass} tabular-nums`}
                    />
                  </CmsField>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setActivePinTarget(isPicking ? 'campus' : index)
                    }
                    className={
                      isPicking ? cmsPrimaryBtnClass : cmsOutlineBtnClass
                    }
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    {isPicking ? 'Picking...' : 'Pick Pin'}
                  </button>
                  <CmsItemActions
                    index={index}
                    total={contact.landmarks.length}
                    onMoveUp={() =>
                      onChangeContact({
                        ...contact,
                        landmarks: moveArrayItem(contact.landmarks, index, -1),
                      })
                    }
                    onMoveDown={() =>
                      onChangeContact({
                        ...contact,
                        landmarks: moveArrayItem(contact.landmarks, index, 1),
                      })
                    }
                    onDelete={() => {
                      if (activePinTarget === index) {
                        setActivePinTarget('campus');
                      }
                      onChangeContact({
                        ...contact,
                        landmarks: contact.landmarks.filter((_, i) => i !== index),
                      });
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Quick Questions FAQ */}
      <section className="space-y-4 pt-6 border-t border-[hsl(var(--border))]">
        <div className="flex items-center justify-between gap-4">
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            Quick Questions &amp; FAQ
          </h3>
          <button
            type="button"
            onClick={() =>
              onChangeContact({
                ...contact,
                faqs: [
                  ...contact.faqs,
                  { id: `faq-${Date.now()}`, question: '', answer: '' },
                ],
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add FAQ
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <CmsField label="FAQ Callout Heading">
            <input
              type="text"
              value={contact.faqTitle}
              onChange={(e) => onChangeContact({ ...contact, faqTitle: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
          <CmsField label="FAQ Callout Subtitle">
            <input
              type="text"
              value={contact.faqSubtitle}
              onChange={(e) => onChangeContact({ ...contact, faqSubtitle: e.target.value })}
              className={cmsInputClass}
            />
          </CmsField>
        </div>

        <div className="divide-y divide-[hsl(var(--border))] border border-[hsl(var(--border))] rounded-xl bg-[hsl(var(--bg-secondary))]">
          {contact.faqs.map((faq, index) => (
            <div key={faq.id} className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[hsl(var(--text-tertiary))] tabular-nums">
                  Question {index + 1}
                </span>
                <CmsItemActions
                  index={index}
                  total={contact.faqs.length}
                  onMoveUp={() =>
                    onChangeContact({ ...contact, faqs: moveArrayItem(contact.faqs, index, -1) })
                  }
                  onMoveDown={() =>
                    onChangeContact({ ...contact, faqs: moveArrayItem(contact.faqs, index, 1) })
                  }
                  onDelete={() =>
                    onChangeContact({
                      ...contact,
                      faqs: contact.faqs.filter((_, i) => i !== index),
                    })
                  }
                />
              </div>
              <CmsField label="Question">
                <input
                  type="text"
                  value={faq.question}
                  onChange={(e) => updateFaq(index, { question: e.target.value })}
                  className={cmsInputClass}
                />
              </CmsField>
              <CmsField label="Answer">
                <textarea
                  value={faq.answer}
                  onChange={(e) => updateFaq(index, { answer: e.target.value })}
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
