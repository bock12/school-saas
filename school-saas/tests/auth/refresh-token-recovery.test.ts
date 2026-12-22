import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import {
  isInvalidRefreshTokenError,
  isSupabaseAuthCookieName,
} from '@/lib/supabase/cookie-options';
import { copyResponseCookies, updateSession } from '@/lib/supabase/middleware';

const ROOT = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

function encodeBase64UrlSession(payload: Record<string, unknown>): string {
  const json = JSON.stringify(payload);
  return 'base64-' + Buffer.from(json, 'utf8').toString('base64url');
}

describe('Auth Refresh Token Recovery & Stale Cookie Cleanup', () => {
  test('isSupabaseAuthCookieName matches session cookies and spares PKCE verifiers', () => {
    assert.equal(isSupabaseAuthCookieName('sb-abc123-auth-token'), true);
    assert.equal(isSupabaseAuthCookieName('sb-abc123-auth-token.0'), true);
    assert.equal(isSupabaseAuthCookieName('sb-abc123-auth-token.12'), true);
    assert.equal(isSupabaseAuthCookieName('sb-abc123-auth-token-code-verifier'), false);
    assert.equal(isSupabaseAuthCookieName('schoolsaas-theme'), false);
    assert.equal(isSupabaseAuthCookieName('session_id'), false);
  });

  test('isInvalidRefreshTokenError detects GoTrue invalid refresh token errors accurately', () => {
    assert.equal(
      isInvalidRefreshTokenError({
        name: 'AuthApiError',
        code: 'refresh_token_not_found',
        message: 'Invalid Refresh Token: Refresh Token Not Found',
        __isAuthError: true,
      }),
      true
    );
    assert.equal(
      isInvalidRefreshTokenError({
        code: 'refresh_token_already_used',
        message: 'Already used',
      }),
      true
    );
    assert.equal(
      isInvalidRefreshTokenError(new Error('Invalid Refresh Token: Refresh Token Not Found')),
      true
    );
    assert.equal(isInvalidRefreshTokenError({ code: 'invalid_credentials', message: 'Bad login' }), false);
    assert.equal(isInvalidRefreshTokenError(null), false);
    assert.equal(isInvalidRefreshTokenError('refresh_token_not_found'), false);
  });

  test('copyResponseCookies preserves deletion attributes across rewrites and redirects', () => {
    const source = NextResponse.next();
    source.cookies.set('sb-testref-auth-token', '', {
      path: '/',
      maxAge: 0,
      expires: new Date(0),
      sameSite: 'none',
      secure: true,
      partitioned: true,
      httpOnly: false,
    });

    const redirectTarget = copyResponseCookies(
      source,
      NextResponse.redirect(new URL('https://greenwood.example.com/login'))
    );
    const redirectCookie = redirectTarget.cookies.get('sb-testref-auth-token');
    assert.ok(redirectCookie, 'redirect response should retain cleared cookie');
    assert.equal(redirectCookie.value, '');
    assert.equal(redirectCookie.maxAge, 0);
    assert.equal(redirectCookie.sameSite, 'none');
    assert.equal(redirectCookie.secure, true);
    assert.equal(redirectCookie.partitioned, true);

    const rewriteTarget = copyResponseCookies(
      source,
      NextResponse.rewrite(new URL('https://greenwood.example.com/greenwood/dashboard'))
    );
    const rewriteCookie = rewriteTarget.cookies.get('sb-testref-auth-token');
    assert.ok(rewriteCookie, 'rewrite response should retain cleared cookie');
    assert.equal(rewriteCookie.maxAge, 0);
    assert.equal(rewriteCookie.partitioned, true);
  });

  test('updateSession purges dead refresh token cookies from request and response on AuthApiError', async () => {
    const server = http.createServer((req, res) => {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          code: 'refresh_token_not_found',
          message: 'Invalid Refresh Token: Refresh Token Not Found',
        })
      );
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const mockUrl = `http://127.0.0.1:${address.port}`;

    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = mockUrl;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';

    try {
      const expiredSessionCookie = encodeBase64UrlSession({
        access_token: 'expired.jwt.token',
        refresh_token: 'dead-refresh-token',
        expires_at: Math.floor(Date.now() / 1000) - 3600,
        expires_in: 3600,
        token_type: 'bearer',
      });

      const request = new NextRequest('https://app.example.com/greenwood/admin', {
        headers: {
          'x-forwarded-proto': 'https',
          cookie: `sb-127-auth-token=${expiredSessionCookie}; schoolsaas-theme=dark`,
        },
      });

      const { supabaseResponse, user } = await updateSession(request);

      assert.equal(user, null, 'invalid refresh token must fail closed to user: null');
      assert.equal(
        request.cookies.get('sb-127-auth-token'),
        undefined,
        'dead auth cookie must be deleted from incoming request.cookies so RSCs do not retry it'
      );
      assert.equal(
        request.cookies.get('schoolsaas-theme')?.value,
        'dark',
        'unrelated preference cookies must remain untouched'
      );

      const clearedResponseCookie = supabaseResponse.cookies.get('sb-127-auth-token');
      assert.ok(clearedResponseCookie, 'response must expire stale auth cookie for the browser');
      assert.equal(clearedResponseCookie.value, '');
      assert.equal(clearedResponseCookie.maxAge, 0);
      assert.equal(clearedResponseCookie.sameSite, 'none');
      assert.equal(clearedResponseCookie.secure, true);
      assert.equal(clearedResponseCookie.partitioned, true);
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevKey;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  test('proxy.ts forwards response cookies on all redirects and rewrites without stripping options', () => {
    const proxySrc = read('src/proxy.ts');
    assert.match(proxySrc, /copyResponseCookies/);
    assert.doesNotMatch(
      proxySrc,
      /rewriteResponse\.cookies\.set\(cookie\.name,\s*cookie\.value\)/,
      'proxy must not strip cookie attributes when copying to rewritten responses'
    );
    const bareRedirects = proxySrc.match(/return\s+NextResponse\.redirect\(/g);
    assert.equal(bareRedirects, null, 'all proxy redirects must wrap response with copyResponseCookies');
  });
});
