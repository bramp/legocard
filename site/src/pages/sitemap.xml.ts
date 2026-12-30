import type { APIRoute } from 'astro';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { getLegoSets } from '../lib/sets.js';
import { SITE_CONFIG } from '../../../shared/config.ts';

const W3C_DATETIME_RE = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/;

function getRepoRoot(): string {
  const parentDir = path.resolve(process.cwd(), '..');
  if (fs.existsSync(path.join(parentDir, '.git'))) {
    return parentDir;
  }
  return process.cwd();
}

function getGitLastMod(repoRoot: string, repoPaths: string[]): string | undefined {
  try {
    const pathspecs = repoPaths.map((p) => `:(literal)${p}`);
    const output = execFileSync(
      'git',
      ['log', '-1', '--format=%cI', '--', ...pathspecs],
      { cwd: repoRoot, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim();
    return W3C_DATETIME_RE.test(output) ? output : undefined;
  } catch {
    return undefined;
  }
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

interface SitemapEntry {
  loc: string;
  lastmod?: string;
}

export const GET: APIRoute = ({ site }) => {
  const siteOrigin = site ?? new URL(SITE_CONFIG.siteUrl);
  const toUrl = (pathname: string) => new URL(pathname, siteOrigin).href;
  const repoRoot = getRepoRoot();

  const indexLastMod = getGitLastMod(repoRoot, ['site/src/pages/index.astro', 'data/sets.json']);
  const qrGeneratorLastMod = getGitLastMod(repoRoot, ['site/src/pages/qr-generator.astro']);
  const printTagsLastMod = getGitLastMod(repoRoot, [
    'site/src/pages/print-tags/[...page].astro',
    'data/sets.json',
  ]);
  const setPageLastMod = getGitLastMod(repoRoot, [
    'site/src/pages/sets/[id].astro',
    'data/sets.json',
  ]);

  const sets = getLegoSets();
  const entries: SitemapEntry[] = [
    { loc: toUrl('/'), lastmod: indexLastMod },
    { loc: toUrl('/qr-generator/'), lastmod: qrGeneratorLastMod },
    { loc: toUrl('/print-tags/'), lastmod: printTagsLastMod },
    ...sets.map((set) => ({
      loc: toUrl(`/sets/${encodeURIComponent(set.id)}/`),
      lastmod: setPageLastMod,
    })),
  ];

  const urlsXml = entries
    .map(({ loc, lastmod }) => {
      const lastmodTag = lastmod ? `\n    <lastmod>${escapeXml(lastmod)}</lastmod>` : '';
      return `  <url>\n    <loc>${escapeXml(loc)}</loc>${lastmodTag}\n  </url>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsXml}\n</urlset>\n`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
};
