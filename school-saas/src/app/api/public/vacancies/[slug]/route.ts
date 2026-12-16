/**
 * Public API: Get single job vacancy by slug
 */

import { NextRequest, NextResponse } from 'next/server';
import { getVacancyBySlug } from '@/lib/actions/vacancies';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const vacancy = await getVacancyBySlug(slug);

    if (!vacancy) {
      return NextResponse.json(
        { error: 'Vacancy not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({ vacancy });
  } catch (error) {
    console.error('Error fetching vacancy:', error);
    return NextResponse.json(
      { error: 'Failed to fetch vacancy' },
      { status: 500 }
    );
  }
}