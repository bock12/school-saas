'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
  APILoadingStatus,
} from '@vis.gl/react-google-maps';
import {
  Crosshair,
  ExternalLink,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  Navigation,
  Plus,
  Search,
} from 'lucide-react';
import type { SchoolCmsMapLandmark } from '@/lib/types/school-website-cms';

const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];
const DEFAULT_MAP_ID = 'DEMO_MAP_ID';

function toValidCoord(
  lat: unknown,
  lng: unknown
): { lat: number; lng: number } | null {
  if (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  ) {
    return { lat, lng };
  }
  return null;
}

function isQuotaError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null
      ? JSON.stringify(err)
      : String(err ?? '');
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('QuotaExceededError') ||
    msg.includes('OverQuotaMapError')
  );
}

function notifyQuotaExceeded() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

export interface MapMarkerPoint {
  id: string;
  name: string;
  detail: string;
  position: { lat: number; lng: number };
  isPrimary?: boolean;
}

interface LandmarkMarkerProps {
  point: MapMarkerPoint;
  isSelected: boolean;
  onSelect: (id: string) => void;
}

function LandmarkMarker({ point, isSelected, onSelect }: LandmarkMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={point.position}
        title={point.name}
        zIndex={isSelected ? 30 : point.isPrimary ? 20 : 10}
        onClick={() => onSelect(point.id)}
      >
        <Pin
          background={point.isPrimary ? '#0A224E' : isSelected ? '#DC2626' : '#F5B82E'}
          borderColor={point.isPrimary ? '#F5B82E' : '#0A224E'}
          glyphColor={point.isPrimary ? '#F5B82E' : isSelected ? '#FFFFFF' : '#0A224E'}
          scale={isSelected || point.isPrimary ? 1.15 : 0.95}
        />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={260} onCloseClick={() => onSelect('')}>
          <div className="p-1 text-slate-900">
            <p className="font-bold text-xs text-[#0A224E]">{point.name}</p>
            {point.detail && (
              <p className="mt-1 text-[11px] leading-snug text-slate-600">{point.detail}</p>
            )}
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${point.position.lat},${point.position.lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] hover:underline"
            >
              <span>Directions in Google Maps</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface CampusMapInnerProps {
  schoolName: string;
  schoolAddress: string;
  schoolCity: string;
  schoolCountry: string;
  schoolPhone: string;
  configuredLat?: number | null;
  configuredLng?: number | null;
  configuredZoom: number;
  mapAddressLabel?: string;
  directionsText?: string;
  landmarks: SchoolCmsMapLandmark[];
  mapExpanded: boolean;
  onToggleExpand: () => void;
  showDirections: boolean;
  onToggleDirections: () => void;
}

function CampusMapInner({
  schoolName,
  schoolAddress,
  schoolCity,
  schoolCountry,
  schoolPhone,
  configuredLat,
  configuredLng,
  configuredZoom,
  mapAddressLabel,
  directionsText,
  landmarks,
  mapExpanded,
  onToggleExpand,
  showDirections,
  onToggleDirections,
}: CampusMapInnerProps) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const loadingStatus = useApiLoadingStatus();

  const configuredCenter = toValidCoord(configuredLat, configuredLng);
  const hasConfiguredCenter = configuredCenter !== null;
  const [fetchedCenter, setFetchedCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [resolvedFormattedAddress, setResolvedFormattedAddress] = useState<string>('');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [mapQuery, setMapQuery] = useState('');
  const [selectedMarkerId, setSelectedMarkerId] = useState<string>('campus-primary');

  const resolvedCenter = configuredCenter ?? fetchedCenter;

  const lastFetchedKeyRef = useRef<string>('');
  const inFlightRef = useRef<{ key: string; promise: Promise<void> } | null>(null);

  // When no manual CMS coordinates are saved yet, resolve coordinates via Google Places API (New) once.
  const lookupKey = hasConfiguredCenter
    ? ''
    : `${schoolName.trim()}|${schoolAddress.trim()}|${schoolCity.trim()}|${schoolCountry.trim()}`;

  useEffect(() => {
    if (!lookupKey || !placesLib) return;
    if (lastFetchedKeyRef.current === lookupKey) return;
    if (inFlightRef.current?.key === lookupKey) return;

    let cancelled = false;
    const { Place } = placesLib;

    const runLookup = async () => {
      try {
        const queries = [
          `${schoolName}, ${schoolAddress}`.trim(),
          schoolAddress.trim(),
          [schoolCity, schoolCountry].filter(Boolean).join(', '),
        ].filter(Boolean);

        for (const textQuery of queries) {
          const response = await Place.searchByText({
            textQuery,
            fields: ['id', 'displayName', 'formattedAddress', 'location'],
            maxResultCount: 1,
          });
          const place = response?.places?.[0];
          const loc = place?.location;
          if (loc) {
            const rawLat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
            const rawLng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
            const valid = toValidCoord(rawLat, rawLng);
            if (valid) {
              if (!cancelled) {
                setFetchedCenter(valid);
                setResolvedFormattedAddress(place.formattedAddress || '');
                setLookupError(null);
                lastFetchedKeyRef.current = lookupKey;
              }
              return;
            }
          }
        }

        if (!cancelled) {
          lastFetchedKeyRef.current = lookupKey;
          setLookupError(
            'Exact campus coordinates have not been pinned in CMS settings yet.'
          );
        }
      } catch (err) {
        if (isQuotaError(err)) {
          notifyQuotaExceeded();
        }
        if (!cancelled) {
          lastFetchedKeyRef.current = lookupKey;
          setLookupError('Unable to locate the school address on Google Maps right now.');
        }
      } finally {
        if (inFlightRef.current?.key === lookupKey) {
          inFlightRef.current = null;
        }
      }
    };

    const promise = runLookup();
    inFlightRef.current = { key: lookupKey, promise };

    return () => {
      cancelled = true;
    };
  }, [lookupKey, placesLib, schoolName, schoolAddress, schoolCity, schoolCountry]);

  const markerPoints = useMemo<MapMarkerPoint[]>(() => {
    const list: MapMarkerPoint[] = [];
    if (resolvedCenter) {
      list.push({
        id: 'campus-primary',
        name: mapAddressLabel?.trim() || schoolName,
        detail: resolvedFormattedAddress || schoolAddress,
        position: resolvedCenter,
        isPrimary: true,
      });
    }

    landmarks.forEach((lm) => {
      const lmCoord = toValidCoord(lm.lat, lm.lng);
      if (lmCoord) {
        list.push({
          id: lm.id,
          name: lm.name,
          detail: lm.detail,
          position: lmCoord,
        });
      }
    });

    return list;
  }, [resolvedCenter, mapAddressLabel, schoolName, resolvedFormattedAddress, schoolAddress, landmarks]);

  const matchingPoints = useMemo(() => {
    const q = mapQuery.trim().toLowerCase();
    if (!q) return markerPoints;
    return markerPoints.filter(
      (pt) =>
        pt.name.toLowerCase().includes(q) || pt.detail.toLowerCase().includes(q)
    );
  }, [mapQuery, markerPoints]);

  const activePoint =
    markerPoints.find((pt) => pt.id === selectedMarkerId) ||
    matchingPoints[0] ||
    markerPoints[0] ||
    null;

  const focusPoint = useCallback(
    (point: MapMarkerPoint) => {
      setSelectedMarkerId(point.id);
      if (map) {
        map.panTo(point.position);
        const currentZoom = map.getZoom();
        if (typeof currentZoom === 'number' && currentZoom < configuredZoom) {
          map.setZoom(configuredZoom);
        }
      }
    },
    [map, configuredZoom]
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (matchingPoints.length > 0) {
      focusPoint(matchingPoints[0]);
    }
  };

  const directionsHref = resolvedCenter
    ? `https://www.google.com/maps/dir/?api=1&destination=${resolvedCenter.lat},${resolvedCenter.lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(schoolAddress)}`;

  const apiFailed =
    loadingStatus === APILoadingStatus.FAILED ||
    loadingStatus === APILoadingStatus.AUTH_FAILURE;

  return (
    <div className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-xs">
      <div
        className={`relative w-full overflow-hidden transition-all duration-300 ${
          mapExpanded ? 'h-[400px] sm:h-[460px]' : 'h-[300px] sm:h-[360px]'
        }`}
      >
        {apiFailed || !resolvedCenter ? (
          <div className="flex h-full w-full flex-col items-center justify-center bg-slate-100 px-6 text-center">
            <MapPin className="h-8 w-8 text-[#0A224E] mb-2" />
            <p className="text-sm font-semibold text-[#0A224E]">{schoolName}</p>
            <p className="mt-1 max-w-md text-xs text-slate-600">
              {apiFailed
                ? 'Interactive map preview could not load right now.'
                : lookupError || 'Locating campus on Google Maps...'}
            </p>
            <a
              href={directionsHref}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#0A224E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#13336B]"
            >
              <span>Open in Google Maps</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        ) : (
          <GoogleMap
            mapId={DEFAULT_MAP_ID}
            defaultCenter={resolvedCenter}
            defaultZoom={configuredZoom}
            gestureHandling="greedy"
            disableDefaultUI={true}
            internalUsageAttributionIds={ATTRIBUTION_IDS}
            className="h-full w-full"
          >
            {markerPoints.map((pt) => (
              <LandmarkMarker
                key={pt.id}
                point={pt}
                isSelected={selectedMarkerId === pt.id}
                onSelect={(id) => {
                  if (!id) {
                    setSelectedMarkerId('');
                    return;
                  }
                  const found = markerPoints.find((m) => m.id === id);
                  if (found) focusPoint(found);
                }}
              />
            ))}
          </GoogleMap>
        )}

        {/* Top-left Landmark Search Box */}
        {markerPoints.length > 0 && (
          <form
            onSubmit={handleSearchSubmit}
            className="absolute left-3 right-14 sm:right-auto sm:w-72 top-3 z-10"
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="search"
                aria-label="Search campus landmarks or gates"
                value={mapQuery}
                onChange={(e) => setMapQuery(e.target.value)}
                placeholder="Filter campus landmarks..."
                className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-white/95 pl-9 pr-3 py-1.5 text-base sm:text-xs text-slate-900 placeholder:text-slate-400 shadow-sm focus:border-[#0A224E] focus:outline-none"
              />
            </div>
          </form>
        )}

        {/* Top-right Expand Toggle */}
        <button
          type="button"
          aria-label={mapExpanded ? 'Collapse campus map' : 'Expand campus map'}
          onClick={onToggleExpand}
          className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white/95 text-[#0A224E] shadow-sm hover:bg-white cursor-pointer"
        >
          {mapExpanded ? (
            <Minimize2 className="h-4 w-4" />
          ) : (
            <Maximize2 className="h-4 w-4" />
          )}
        </button>

        {/* Bottom-left Active Campus / Landmark Summary */}
        {activePoint && (
          <div className="absolute left-3 right-16 sm:right-auto bottom-3 z-10 sm:w-80 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur-xs">
            <p className="font-school-serif text-[13.5px] font-bold text-[#0A224E] leading-snug truncate">
              {activePoint.name}
            </p>
            <p className="mt-0.5 text-[11.5px] text-slate-600 line-clamp-2">
              {activePoint.detail}
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onToggleDirections}
                  className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[#1D4ED8] hover:underline cursor-pointer"
                >
                  <Navigation className="h-3 w-3" />
                  <span>{showDirections ? 'Hide Details' : 'Visit Info'}</span>
                </button>
                <a
                  href={directionsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[#0A224E] hover:underline"
                >
                  <span>Directions</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              {markerPoints.length > 1 && (
                <div className="flex items-center gap-1.5">
                  {markerPoints.map((pt, idx) => (
                    <button
                      key={pt.id}
                      type="button"
                      aria-label={`Select ${pt.name}`}
                      onClick={() => {
                        setMapQuery('');
                        focusPoint(pt);
                      }}
                      className={`h-2.5 w-2.5 rounded-full transition-colors cursor-pointer ${
                        activePoint.id === pt.id
                          ? 'bg-[#0A224E]'
                          : 'bg-slate-300 hover:bg-slate-400'
                      }`}
                      title={`${idx + 1}. ${pt.name}`}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Bottom-right Zoom & Re-center Controls */}
        {resolvedCenter && (
          <div className="absolute right-3 bottom-3 z-10 flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white/95 shadow-sm">
            <button
              type="button"
              aria-label="Reset map center"
              onClick={() => {
                setMapQuery('');
                setSelectedMarkerId('campus-primary');
                if (map) {
                  map.panTo(resolvedCenter);
                  map.setZoom(configuredZoom);
                }
              }}
              className="flex h-9 w-9 items-center justify-center border-b border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Crosshair className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Zoom in map"
              onClick={() => {
                if (map) {
                  const z = map.getZoom() ?? configuredZoom;
                  map.setZoom(Math.min(20, z + 1));
                }
              }}
              className="flex h-9 w-9 items-center justify-center border-b border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Zoom out map"
              onClick={() => {
                if (map) {
                  const z = map.getZoom() ?? configuredZoom;
                  map.setZoom(Math.max(4, z - 1));
                }
              }}
              className="flex h-9 w-9 items-center justify-center text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Minus className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Landmark Switcher Bar (when landmarks have pinned coordinates) */}
      {markerPoints.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto border-t border-slate-200 bg-white px-4 py-2.5">
          {markerPoints.map((pt) => {
            const selected = activePoint?.id === pt.id;
            return (
              <button
                key={pt.id}
                type="button"
                onClick={() => {
                  setMapQuery('');
                  focusPoint(pt);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  selected
                    ? 'border-[#0A224E] bg-[#0A224E] text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <MapPin className="h-3 w-3 shrink-0" />
                <span>{pt.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Expandable Arrival & Directions Strip */}
      {showDirections && (
        <div className="border-t border-slate-200 bg-white px-4 sm:px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs text-slate-600">
          <div>
            <p className="font-bold text-[#0A224E]">
              Directions to {schoolName} ({schoolAddress})
            </p>
            <p className="mt-0.5">
              {directionsText?.trim() ||
                `Visitor parking and main reception security are immediately inside the Main Gate in ${schoolCity}.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <span className="font-semibold text-[#0A224E] tabular-nums">
              Gate Reception: {schoolPhone}
            </span>
            <a
              href={directionsHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg bg-[#0A224E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#13336B]"
            >
              <span>Get Google Maps Route</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

export interface CampusGoogleMapProps {
  mapsApiKey: string;
  schoolName: string;
  schoolAddress: string;
  schoolCity: string;
  schoolCountry: string;
  schoolPhone: string;
  configuredLat?: number | null;
  configuredLng?: number | null;
  configuredZoom?: number;
  mapAddressLabel?: string;
  directionsText?: string;
  landmarks: SchoolCmsMapLandmark[];
}

export function CampusGoogleMap({
  mapsApiKey,
  schoolName,
  schoolAddress,
  schoolCity,
  schoolCountry,
  schoolPhone,
  configuredLat,
  configuredLng,
  configuredZoom = 15,
  mapAddressLabel,
  directionsText,
  landmarks,
}: CampusGoogleMapProps) {
  const [mapExpanded, setMapExpanded] = useState(false);
  const [showDirections, setShowDirections] = useState(false);

  const configuredFallback = toValidCoord(configuredLat, configuredLng);
  const fallbackMapsUrl = configuredFallback
    ? `https://www.google.com/maps/dir/?api=1&destination=${configuredFallback.lat},${configuredFallback.lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(schoolAddress)}`;

  if (!mapsApiKey.trim()) {
    return (
      <div className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-6 sm:p-8 text-center">
        <MapPin className="mx-auto h-8 w-8 text-[#0A224E]" />
        <h3 className="mt-2 font-school-serif text-base font-bold text-[#0A224E]">
          {mapAddressLabel?.trim() || schoolName}
        </h3>
        <p className="mt-1 text-xs sm:text-sm text-slate-600">{schoolAddress}</p>
        {directionsText?.trim() && (
          <p className="mt-2 max-w-xl mx-auto text-xs text-slate-500">{directionsText}</p>
        )}
        <a
          href={fallbackMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#0A224E] px-5 py-2 text-xs font-bold text-white hover:bg-[#13336B]"
        >
          <span>Open in Google Maps</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    );
  }

  return (
    <APIProvider apiKey={mapsApiKey} language="en" libraries={['marker', 'places']}>
      <CampusMapInner
        schoolName={schoolName}
        schoolAddress={schoolAddress}
        schoolCity={schoolCity}
        schoolCountry={schoolCountry}
        schoolPhone={schoolPhone}
        configuredLat={configuredLat}
        configuredLng={configuredLng}
        configuredZoom={Math.min(20, Math.max(4, configuredZoom || 15))}
        mapAddressLabel={mapAddressLabel}
        directionsText={directionsText}
        landmarks={landmarks}
        mapExpanded={mapExpanded}
        onToggleExpand={() => setMapExpanded((prev) => !prev)}
        showDirections={showDirections}
        onToggleDirections={() => setShowDirections((prev) => !prev)}
      />
    </APIProvider>
  );
}

/* ── Admin CMS Location Picker Map ───────────────────────────────────────── */

interface CmsLocationPickerInnerProps {
  campusLat: number | null | undefined;
  campusLng: number | null | undefined;
  zoom: number;
  campusLabel: string;
  landmarks: SchoolCmsMapLandmark[];
  activeTarget: 'campus' | number;
  onPickCoordinate: (lat: number, lng: number) => void;
  onChangeZoom: (zoom: number) => void;
}

function CmsLocationPickerInner({
  campusLat,
  campusLng,
  zoom,
  campusLabel,
  landmarks,
  activeTarget,
  onPickCoordinate,
  onChangeZoom,
}: CmsLocationPickerInnerProps) {
  const map = useMap();
  const loadingStatus = useApiLoadingStatus();
  const clampedZoom = Math.min(20, Math.max(4, zoom || 15));
  const campusCenter = toValidCoord(campusLat, campusLng);
  const hasCampusCoord = campusCenter !== null;
  const center = campusCenter ?? { lat: 0, lng: 0 };

  useEffect(() => {
    const coord = toValidCoord(campusLat, campusLng);
    if (map && coord) {
      map.panTo(coord);
      if ((map.getZoom() ?? 2) < 4) {
        map.setZoom(clampedZoom);
      }
    }
  }, [map, campusLat, campusLng, clampedZoom]);

  useEffect(() => {
    if (!map || !hasCampusCoord) return;
    const current = Math.round(map.getZoom() ?? -1);
    if (current !== clampedZoom) {
      map.setZoom(clampedZoom);
    }
  }, [map, hasCampusCoord, clampedZoom]);

  if (
    loadingStatus === APILoadingStatus.FAILED ||
    loadingStatus === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <div className="flex h-[320px] w-full items-center justify-center rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-6 text-center text-xs text-[hsl(var(--text-secondary))]">
        Interactive Google Map preview unavailable. You can still configure exact latitude and longitude coordinates above.
      </div>
    );
  }

  return (
    <div className="relative h-[320px] sm:h-[360px] w-full overflow-hidden rounded-xl border border-[hsl(var(--border))]">
      <GoogleMap
        mapId={DEFAULT_MAP_ID}
        defaultCenter={center}
        defaultZoom={hasCampusCoord ? clampedZoom : 2}
        gestureHandling="greedy"
        internalUsageAttributionIds={ATTRIBUTION_IDS}
        className="h-full w-full"
        onZoomChanged={(ev) => {
          const z = ev.detail.zoom;
          if (hasCampusCoord && typeof z === 'number' && Number.isFinite(z)) {
            const rounded = Math.min(20, Math.max(4, Math.round(z)));
            if (rounded !== clampedZoom) {
              onChangeZoom(rounded);
            }
          }
        }}
        onClick={(ev) => {
          const picked = toValidCoord(ev.detail?.latLng?.lat, ev.detail?.latLng?.lng);
          if (picked) {
            onPickCoordinate(
              Number(picked.lat.toFixed(6)),
              Number(picked.lng.toFixed(6))
            );
          }
        }}
      >
        {campusCenter && (
          <AdvancedMarker
            position={campusCenter}
            title={campusLabel || 'Campus Pin'}
            draggable={activeTarget === 'campus'}
            onDragEnd={(ev) => {
              const pos = ev.latLng;
              if (pos) {
                const picked = toValidCoord(pos.lat(), pos.lng());
                if (picked) {
                  onPickCoordinate(
                    Number(picked.lat.toFixed(6)),
                    Number(picked.lng.toFixed(6))
                  );
                }
              }
            }}
          >
            <Pin
              background="#0A224E"
              borderColor="#F5B82E"
              glyphColor="#F5B82E"
              scale={1.15}
            />
          </AdvancedMarker>
        )}

        {landmarks.map((lm, idx) => {
          const lmCoord = toValidCoord(lm.lat, lm.lng);
          if (!lmCoord) return null;
          const isEditingThis = activeTarget === idx;
          return (
            <AdvancedMarker
              key={lm.id}
              position={lmCoord}
              title={lm.name}
              draggable={isEditingThis}
              onDragEnd={(ev) => {
                const pos = ev.latLng;
                if (pos && isEditingThis) {
                  const picked = toValidCoord(pos.lat(), pos.lng());
                  if (picked) {
                    onPickCoordinate(
                      Number(picked.lat.toFixed(6)),
                      Number(picked.lng.toFixed(6))
                    );
                  }
                }
              }}
            >
              <Pin
                background={isEditingThis ? '#DC2626' : '#F5B82E'}
                borderColor="#0A224E"
                glyphColor={isEditingThis ? '#FFFFFF' : '#0A224E'}
                scale={isEditingThis ? 1.15 : 0.95}
              />
            </AdvancedMarker>
          );
        })}
      </GoogleMap>
    </div>
  );
}

export interface CmsLocationPickerMapProps {
  mapsApiKey: string;
  campusLat?: number | null;
  campusLng?: number | null;
  zoom: number;
  campusLabel: string;
  landmarks: SchoolCmsMapLandmark[];
  activeTarget: 'campus' | number;
  onPickCoordinate: (lat: number, lng: number) => void;
  onChangeZoom: (zoom: number) => void;
}

export function CmsLocationPickerMap({
  mapsApiKey,
  campusLat,
  campusLng,
  zoom,
  campusLabel,
  landmarks,
  activeTarget,
  onPickCoordinate,
  onChangeZoom,
}: CmsLocationPickerMapProps) {
  if (!mapsApiKey.trim()) {
    return (
      <div className="rounded-xl border border-dashed border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-6 text-center text-xs text-[hsl(var(--text-secondary))]">
        Google Maps API key is not configured. Enter latitude and longitude coordinates manually above, and the Contact Us page will link directly to Google Maps.
      </div>
    );
  }

  return (
    <APIProvider apiKey={mapsApiKey} language="en" libraries={['marker', 'places']}>
      <CmsLocationPickerInner
        campusLat={campusLat}
        campusLng={campusLng}
        zoom={zoom}
        campusLabel={campusLabel}
        landmarks={landmarks}
        activeTarget={activeTarget}
        onPickCoordinate={onPickCoordinate}
        onChangeZoom={onChangeZoom}
      />
    </APIProvider>
  );
}
