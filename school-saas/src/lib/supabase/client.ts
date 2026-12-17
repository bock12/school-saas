'use client';

import { createBrowserClient } from '@supabase/ssr';
import { getSupabaseCookieOptions } from './cookie-options';

export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';
  const isSecure = typeof window !== 'undefined' && window.location.protocol === 'https:';

  return createBrowserClient(url, anonKey, {
    cookieOptions: getSupabaseCookieOptions(isSecure),
  });
}
