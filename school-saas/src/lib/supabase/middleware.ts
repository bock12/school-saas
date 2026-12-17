import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseCookieOptions, isSecureRequest } from './cookie-options';

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return { supabaseResponse, user: null };
  }

  const cookieOptions = getSupabaseCookieOptions(isSecureRequest(request));

  const supabase = createServerClient(
    url,
    anonKey,
    {
      cookieOptions,
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, { ...options, ...cookieOptions })
          );
        },
      },
    }
  );

  // Refresh the session and get the user; fail closed if Supabase is unreachable
  try {
    const { data: { user } } = await supabase.auth.getUser();
    return { supabaseResponse, user };
  } catch (error) {
    console.warn('[proxy] Supabase session refresh failed:', error instanceof Error ? error.message : 'Unknown error');
    return { supabaseResponse, user: null };
  }
}
