/**
 * Public API: Submit job application
 */

import { NextRequest, NextResponse } from 'next/server';
import { getVacancyBySlug } from '@/lib/actions/vacancies';
import { submitApplication } from '@/lib/actions/applications';
import type { CreateApplicationInput } from '@/lib/types/application';

function asOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      return NextResponse.json({ error: 'Request body must be a JSON object' }, { status: 400 });
    }

    const body = rawBody as Record<string, unknown>;

    const vacancy = await getVacancyBySlug(slug);
    if (!vacancy) {
      return NextResponse.json(
        { error: 'Vacancy not found or not accepting applications' },
        { status: 404 }
      );
    }

    const firstName = asOptionalString(body.first_name)?.trim() ?? '';
    const lastName = asOptionalString(body.last_name)?.trim() ?? '';
    const email = asOptionalString(body.email)?.trim() ?? '';

    if (!firstName || !lastName || !email) {
      return NextResponse.json(
        { error: 'First name, last name, and email are required' },
        { status: 400 }
      );
    }

    let expectedSalary: number | undefined;
    if (body.expected_salary !== undefined && body.expected_salary !== null && body.expected_salary !== '') {
      const parsed =
        typeof body.expected_salary === 'number'
          ? body.expected_salary
          : Number(String(body.expected_salary));
      if (!Number.isFinite(parsed) || parsed < 0) {
        return NextResponse.json(
          { error: 'Expected salary must be a valid non-negative number' },
          { status: 400 }
        );
      }
      expectedSalary = parsed;
    }

    let metadata: Record<string, unknown> | undefined;
    if (body.metadata !== undefined && body.metadata !== null) {
      if (typeof body.metadata !== 'object' || Array.isArray(body.metadata)) {
        return NextResponse.json({ error: 'Metadata must be a JSON object' }, { status: 400 });
      }
      metadata = body.metadata as Record<string, unknown>;
    }

    const input: CreateApplicationInput = {
      vacancy_id: vacancy.id,
      first_name: firstName,
      last_name: lastName,
      email,
      phone: asOptionalString(body.phone),
      address: asOptionalString(body.address),
      city: asOptionalString(body.city),
      country: asOptionalString(body.country) || 'Sierra Leone',
      cover_letter: asOptionalString(body.cover_letter),
      resume_url: asOptionalString(body.resume_url),
      portfolio_url: asOptionalString(body.portfolio_url),
      linkedin_url: asOptionalString(body.linkedin_url),
      current_employer: asOptionalString(body.current_employer),
      current_position: asOptionalString(body.current_position),
      notice_period: asOptionalString(body.notice_period),
      expected_salary: expectedSalary,
      metadata,
    };

    const { application, error } = await submitApplication(input);

    if (error || !application) {
      return NextResponse.json(
        { error: error || 'Failed to submit application' },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        application: {
          id: application.id,
          vacancy_id: application.vacancy_id,
          status: application.status,
          created_at: application.created_at,
        },
        message: 'Application submitted successfully',
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error submitting application:', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json({ error: 'Failed to submit application' }, { status: 500 });
  }
}
