/**
 * Public API: Submit job application
 */

import { NextRequest, NextResponse } from 'next/server';
import { submitApplication } from '@/lib/actions/applications';
import type { CreateApplicationInput } from '@/lib/types/application';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const body = await request.json();

    // Verify vacancy exists and get its ID
    const supabase = await (await import('@/lib/supabase/server')).createClient();
    const { data: vacancy } = await supabase
      .from('job_vacancies')
      .select('id')
      .eq('slug', slug)
      .eq('status', 'published')
      .single();

    if (!vacancy) {
      return NextResponse.json(
        { error: 'Vacancy not found or not accepting applications' },
        { status: 404 }
      );
    }

    const input: CreateApplicationInput = {
      vacancy_id: vacancy.id,
      first_name: body.first_name,
      last_name: body.last_name,
      email: body.email,
      phone: body.phone,
      address: body.address,
      city: body.city,
      country: body.country || 'Sierra Leone',
      cover_letter: body.cover_letter,
      resume_url: body.resume_url,
      portfolio_url: body.portfolio_url,
      linkedin_url: body.linkedin_url,
      current_employer: body.current_employer,
      current_position: body.current_position,
      notice_period: body.notice_period,
      expected_salary: body.expected_salary,
      metadata: body.metadata,
    };

    // Validate required fields
    if (!input.first_name || !input.last_name || !input.email) {
      return NextResponse.json(
        { error: 'First name, last name, and email are required' },
        { status: 400 }
      );
    }

    const { application, error } = await submitApplication(input);

    if (error) {
      return NextResponse.json(
        { error },
        { status: 400 }
      );
    }

    return NextResponse.json({ application, message: 'Application submitted successfully' });
  } catch (error) {
    console.error('Error submitting application:', error);
    return NextResponse.json(
      { error: 'Failed to submit application' },
      { status: 500 }
    );
  }
}
