'use client';

import { useEffect } from 'react';

const CHUNK_RELOAD_STORAGE_KEY = 'schoolsaas:chunk-reload-ts';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

const CHUNK_ERROR_PATTERNS = [
  'failed to load chunk',
  'loading chunk',
  'loading css chunk',
  'failed to fetch dynamically imported module',
  'importing a module script failed',
];

function extractErrorText(error: unknown): { name: string; message: string } {
  if (!error) {
    return { name: '', message: '' };
  }
  if (typeof error === 'string') {
    return { name: '', message: error };
  }
  if (typeof error === 'object') {
    const record = error as { name?: unknown; message?: unknown; cause?: unknown };
    const name = typeof record.name === 'string' ? record.name : '';
    const message = typeof record.message === 'string' ? record.message : '';
    if (name || message) {
      return { name, message };
    }
    if (record.cause) {
      return extractErrorText(record.cause);
    }
  }
  return { name: '', message: '' };
}

export function isChunkLoadError(error: unknown): boolean {
  const { name, message } = extractErrorText(error);
  if (name === 'ChunkLoadError') {
    return true;
  }
  const normalized = message.toLowerCase();
  if (!normalized) {
    return false;
  }
  return CHUNK_ERROR_PATTERNS.some((pattern) => normalized.includes(pattern));
}

/**
 * Triggers a single full-document reload when a stale or interrupted asset chunk
 * fails to load, guarded by a short cooldown to prevent reload loops.
 */
let reloadScheduled = false;

export function attemptChunkReload(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  if (reloadScheduled) {
    return true;
  }
  try {
    const now = Date.now();
    const lastAttemptRaw = window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    const lastAttempt = lastAttemptRaw ? Number.parseInt(lastAttemptRaw, 10) : 0;
    if (Number.isFinite(lastAttempt) && now - lastAttempt < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
    reloadScheduled = true;
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

export function ChunkLoadRecovery() {
  useEffect(() => {
    const handleError = (event: ErrorEvent) => {
      if (isChunkLoadError(event.error) || isChunkLoadError(event.message)) {
        event.preventDefault();
        attemptChunkReload();
      }
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (isChunkLoadError(event.reason)) {
        event.preventDefault();
        attemptChunkReload();
      }
    };

    window.addEventListener('error', handleError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    return () => {
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, []);

  return null;
}
