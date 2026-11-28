'use client';

/**
 * Reads a query parameter from window.location.search safely in client components.
 */
export function getUrlParam(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return new URLSearchParams(window.location.search).get(key);
  } catch {
    return null;
  }
}

/**
 * Updates URL query parameters in-place via window.history.replaceState
 * without triggering a Next.js full-route reload.
 */
export function setUrlParams(updates: Record<string, string | null | undefined>): void {
  if (typeof window === 'undefined') return;
  try {
    const params = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(updates)) {
      if (v === null || v === undefined || v === '') {
        params.delete(k);
      } else {
        params.set(k, v);
      }
    }
    const qs = params.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash || ''}`;
    if (nextUrl !== `${window.location.pathname}${window.location.search}${window.location.hash || ''}`) {
      window.history.replaceState(window.history.state, '', nextUrl);
    }
  } catch {
    // Ignore history API errors in restricted environments
  }
}
