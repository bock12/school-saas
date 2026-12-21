import { NextResponse } from 'next/server';
import { getLandingPageSections, getCmsPlugins, getCmsSettings, getCmsPages } from '@/app/actions/landing-cms';

export async function GET() {
  try {
    const [secRes, plugRes, setRes, pageRes] = await Promise.all([
      getLandingPageSections('home'),
      getCmsPlugins(),
      getCmsSettings(),
      getCmsPages(),
    ]);

    return NextResponse.json(
      {
        sections: secRes.data || [],
        plugins: plugRes.data || [],
        settings: setRes.data,
        pages: pageRes.data || [],
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
        },
      }
    );
  } catch (err: any) {
    console.error('[API landing-sections] Error:', err);
    return NextResponse.json({ error: err.message || 'Internal error' }, { status: 500 });
  }
}
