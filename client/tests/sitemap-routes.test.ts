import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Regression: public/sitemap.xml listed /help, which is not a route
 * (help lives at /app/help behind auth, so crawlers got the NotFound
 * page), and omitted the real public /about-ai page. Every sitemap
 * URL must match a route actually defined in App.tsx.
 */
describe('sitemap.xml matches the router', () => {
  const sitemap = readFileSync(resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
  const appSource = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');

  const sitemapPaths = [...sitemap.matchAll(/<loc>https?:\/\/[^<]+?<\/loc>/g)].map((m) =>
    new URL(m[0].replace(/<\/?loc>/g, '')).pathname.replace(/\/$/, '') || '/',
  );

  const routePaths = new Set<string>(['/']);
  for (const match of appSource.matchAll(/<Route\s+path="([^"]+)"/g)) {
    if (match[1] !== '*') routePaths.add(`/${match[1]}`);
  }

  it('lists only paths that exist as routes', () => {
    expect(sitemapPaths.length).toBeGreaterThan(0);
    for (const path of sitemapPaths) {
      expect(routePaths.has(path), `sitemap path ${path} is not a defined route`).toBe(true);
    }
  });

  it('includes the public landing, docs and about-ai pages', () => {
    expect(sitemapPaths).toContain('/');
    expect(sitemapPaths).toContain('/docs');
    expect(sitemapPaths).toContain('/about-ai');
  });
});
