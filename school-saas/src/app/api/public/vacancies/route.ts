/**
 * Public API: List published job vacancies
 * Used by landing page and job board
 */

import { NextRequest, NextResponse } from 'next/server';
import { getPublishedVacancies } from '@/lib/actions/vacancies';
import type { VacancyType } from '@/lib/types/vacancy';

const VALID_TYPES = new Set<VacancyType>(['teaching', 'non_teaching', 'leadership', 'support']);
const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{0,119}$/i;

function parseBoundedInt(raw: string | null, fallback: number, min: number, max: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);

    const featured = searchParams.get('featured');
    const showOnLanding = searchParams.get('show_on_landing');
    const tenant = searchParams.get('tenant')?.trim().toLowerCase() || undefined;
    const rawType = searchParams.get('type')?.trim() || undefined;

    if (tenant && !SLUG_REGEX.test(tenant)) {
      return NextResponse.json({ vacancies: [] });
    }

    const type = rawType && VALID_TYPES.has(rawType as VacancyType)
      ? (rawType as VacancyType)
      : undefined;

    const vacancies = await getPublishedVacancies({
      featured: featured === 'true' ? true : featured === 'false' ? false : undefined,
      show_on_landing:
        showOnLanding === 'false'
          ? false
          : showOnLanding === 'true'
            ? true
            : tenant
              ? undefined
              : true,
      tenantSlug: tenant,
      limit: parseBoundedInt(searchParams.get('limit'), 10, 1, 100),
      offset: parseBoundedInt(searchParams.get('offset'), 0, 0, 10000),
      type,
    });

    return NextResponse.json({ vacancies });
  } catch (error) {
    console.error('Error fetching published vacancies:', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json(
      { error: 'Failed to fetch vacancies' },
      { status: 500 }
    );
  }
}