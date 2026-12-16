/**
 * Public API: List published job vacancies
 * Used by landing page and job board
 */

import { NextRequest, NextResponse } from 'next/server';
import { getPublishedVacancies } from '@/lib/actions/vacancies';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);

    const featured = searchParams.get('featured');
    const showOnLanding = searchParams.get('show_on_landing');
    const limit = searchParams.get('limit');
    const offset = searchParams.get('offset');
    const type = searchParams.get('type');

    const vacancies = await getPublishedVacancies({
      featured: featured === 'true' ? true : featured === 'false' ? false : undefined,
      show_on_landing: showOnLanding === 'false' ? false : true,
      limit: limit ? parseInt(limit, 10) : 10,
      offset: offset ? parseInt(offset, 10) : 0,
      type: type as any,
    });

    return NextResponse.json({ vacancies });
  } catch (error) {
    console.error('Error fetching published vacancies:', error);
    return NextResponse.json(
      { error: 'Failed to fetch vacancies' },
      { status: 500 }
    );
  }
}