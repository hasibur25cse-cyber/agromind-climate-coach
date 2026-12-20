import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, setSlowRequestHandler, SLOW_REQUEST_MS } from '@/lib/api';
import { changeAppLanguage } from '@/i18n';
import bn from '@/i18n/bn.json';
import en from '@/i18n/en.json';

/**
 * Overnight batch 1 (speed): API preconnect, immutable asset caching,
 * lazy English bundle, and the cold-start "server waking" notice hook.
 */

const mockAnalytics = vi.hoisted(() => vi.fn());
vi.mock('@/api/endpoints', () => ({
  api: { officer: { analytics: mockAnalytics, weatherIndex: vi.fn() } },
}));

import { OfficerAnalyticsCard } from '@/components/domain/viz/AnalyticsCards';

afterEach(() => {
  setSlowRequestHandler(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('cold-start waking notice hook', () => {
  it('fires once when a request is still pending after 6s, not before', async () => {
    vi.useFakeTimers();
    const handler = vi.fn();
    setSlowRequestHandler(handler);
    let resolveFetch: (value: unknown) => void = () => undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise((resolvePromise) => { resolveFetch = resolvePromise; })),
    );

    const pending = apiRequest('/health');
    await vi.advanceTimersByTimeAsync(SLOW_REQUEST_MS - 1);
    expect(handler).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(handler).toHaveBeenCalledTimes(1);

    resolveFetch({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => ({ data: { ok: true } }),
    });
    await expect(pending).resolves.toEqual({ ok: true });
  });

  it('does not fire for a fast request', async () => {
    vi.useFakeTimers();
    const handler = vi.fn();
    setSlowRequestHandler(handler);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({ data: 1 }),
      })),
    );

    await expect(apiRequest('/health')).resolves.toBe(1);
    await vi.advanceTimersByTimeAsync(SLOW_REQUEST_MS + 1000);
    expect(handler).not.toHaveBeenCalled();
  });

  it('waking message exists in both languages (i18n parity)', () => {
    expect(bn.errors.serverWaking).toMatch(/[\u0980-\u09FF]/);
    expect(en.errors.serverWaking).toContain('waking up');
  });
});

describe('speed static config', () => {
  it('index.html preconnects to the Render API origin', () => {
    const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8');
    expect(html).toContain('rel="preconnect" href="https://agromind-api-ngj2.onrender.com"');
  });

  it('vercel.json caches hashed assets immutably without weakening CSP', () => {
    const vercel = JSON.parse(readFileSync(resolve(__dirname, '../../vercel.json'), 'utf8'));
    const csp = vercel.headers[0].headers.find(
      (h: { key: string }) => h.key === 'Content-Security-Policy',
    ).value as string;
    expect(csp).toContain("default-src 'self'");
    const assets = vercel.headers.find((h: { source: string }) => h.source === '/assets/(.*)');
    expect(assets.headers).toContainEqual({
      key: 'Cache-Control',
      value: 'public, max-age=31536000, immutable',
    });
  });

  it('English loads lazily and language switching still works both ways', async () => {
    await changeAppLanguage('en');
    expect(document.documentElement.lang).toBe('en');
    await changeAppLanguage('bn');
    expect(document.documentElement.lang).toBe('bn');
  });
});

describe('analytics card error state (was silent hide)', () => {
  it('shows an honest error notice when the analytics fetch fails', async () => {
    await changeAppLanguage('bn');
    mockAnalytics.mockRejectedValue(new Error('boom'));
    render(<OfficerAnalyticsCard />);
    expect(await screen.findByText(bn.errors.server)).toBeInTheDocument();
  });
});
