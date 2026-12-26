'use client';

import React, { useEffect, useState } from 'react';

declare global {
  interface Window {
    gm_authFailure?: () => void;
  }
}

/**
 * Top-level client listener and non-intrusive quota banner for Google Maps
 * Platform API quota / auth events so warnings persist across child unmounts.
 */
export function GoogleMapsQuotaGuard() {
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    const handleQuotaEvent = () => {
      setQuotaExceeded(true);
    };

    const previousAuthFailure = window.gm_authFailure;
    window.gm_authFailure = () => {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      if (typeof previousAuthFailure === 'function') {
        previousAuthFailure();
      }
    };

    const origError = console.error;
    console.error = (...args: unknown[]) => {
      origError.apply(console, args);
      const msg = args.map((a) => String(a)).join(' ');
      if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
    };

    window.addEventListener('gmp-quota-exceeded', handleQuotaEvent);

    return () => {
      window.removeEventListener('gmp-quota-exceeded', handleQuotaEvent);
      console.error = origError;
      window.gm_authFailure = previousAuthFailure;
    };
  }, []);

  if (!quotaExceeded) return null;

  return (
    <div
      role="alert"
      className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm"
    >
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  );
}
