import { and, eq } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import type {
  DiscoveryProvider,
  DiscoverySourceDTO,
  SearchConfigDTO,
  WorkspaceMode,
} from '../../shared/types';
import * as schema from '../db/schema';
import type { AiEnv } from './ai';
import { extractHrEmail, inferCountryScope, inferLevel, inferSkills } from './email-parser';
import { importEmailNotification, loadConfigs, uid } from './pipeline';

export interface DiscoveredJobCandidate {
  title: string;
  company: string;
  location: string;
  applyUrl: string;
  description: string;
  companyJobId?: string;
  hrEmail?: string;
  hrEmailSubject?: string;
}

function stripTags(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function ensureDefaultDiscoverySources(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode
): Promise<void> {
  const existing = await db
    .select()
    .from(schema.discoverySources)
    .where(eq(schema.discoverySources.workspace, workspace))
    .limit(1);

  if (existing.length > 0) return;

  const now = new Date().toISOString();
  const defaults: Array<{
    id: string;
    provider: DiscoveryProvider;
    label: string;
    target: string;
    enabled: number;
  }> = [
    {
      id: `disc-${workspace}-remotive`,
      provider: 'remotive',
      label: 'Remotive · Software Dev',
      target: 'software-dev',
      enabled: 1,
    },
    {
      id: `disc-${workspace}-jobicy`,
      provider: 'jobicy',
      label: 'Jobicy · Remote Dev',
      target: 'dev',
      enabled: 1,
    },
    {
      id: `disc-${workspace}-arbeitnow`,
      provider: 'arbeitnow',
      label: 'Arbeitnow · Tech Jobs',
      target: 'remote',
      enabled: 1,
    },
  ];

  for (const d of defaults) {
    await db.insert(schema.discoverySources).values({
      id: d.id,
      workspace,
      provider: d.provider,
      label: d.label,
      target: d.target,
      enabled: d.enabled,
      lastRunAt: null,
      lastFoundCount: 0,
      lastImportedCount: 0,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    });
  }
}

export async function loadDiscoverySources(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode
): Promise<DiscoverySourceDTO[]> {
  await ensureDefaultDiscoverySources(db, workspace);
  const rows = await db
    .select()
    .from(schema.discoverySources)
    .where(eq(schema.discoverySources.workspace, workspace));

  return rows.map((r) => ({
    id: r.id,
    workspace,
    provider: r.provider as DiscoveryProvider,
    label: r.label,
    target: r.target,
    enabled: r.enabled === 1,
    lastRunAt: r.lastRunAt,
    lastFoundCount: r.lastFoundCount,
    lastImportedCount: r.lastImportedCount,
    lastError: r.lastError,
  }));
}

async function fetchFromProvider(
  provider: DiscoveryProvider,
  target: string,
  fetchFn: typeof fetch
): Promise<DiscoveredJobCandidate[]> {
  const headers = {
    Accept: 'application/json',
    'User-Agent': 'TemuJobAssistant/1.0 (+https://temu-asisten-lamaran.autopelamaran.workers.dev)',
  };

  if (provider === 'remotive') {
    const cat = encodeURIComponent(target || 'software-dev');
    const res = await fetchFn(`https://remotive.com/api/remote-jobs?category=${cat}&limit=30`, {
      headers,
    });
    if (!res.ok) throw new Error(`Remotive HTTP ${res.status}`);
    const data = (await res.json()) as {
      jobs?: Array<{
        id: number;
        title: string;
        company_name: string;
        candidate_required_location?: string;
        url: string;
        description?: string;
      }>;
    };
    return (data.jobs ?? []).map((j) => {
      const desc = stripTags(j.description || '').slice(0, 3500);
      const hr = extractHrEmail(desc);
      return {
        title: j.title,
        company: j.company_name,
        location: j.candidate_required_location || 'Remote',
        applyUrl: j.url,
        description: desc,
        companyJobId: `remotive-${j.id}`,
        hrEmail: hr.hrEmail ?? undefined,
        hrEmailSubject: hr.hrEmailSubject ?? undefined,
      };
    });
  }

  if (provider === 'jobicy') {
    const tag = encodeURIComponent(target || 'dev');
    const res = await fetchFn(`https://jobicy.com/api/v2/remote-jobs?count=30&tag=${tag}`, {
      headers,
    });
    if (!res.ok) throw new Error(`Jobicy HTTP ${res.status}`);
    const data = (await res.json()) as {
      jobs?: Array<{
        id: number;
        jobTitle: string;
        companyName: string;
        jobGeo?: string;
        url: string;
        jobDescription?: string;
        jobExcerpt?: string;
      }>;
    };
    return (data.jobs ?? []).map((j) => {
      const desc = stripTags(j.jobDescription || j.jobExcerpt || '').slice(0, 3500);
      const hr = extractHrEmail(desc);
      return {
        title: j.jobTitle,
        company: j.companyName,
        location: j.jobGeo ? `${j.jobGeo} (Remote)` : 'Remote',
        applyUrl: j.url,
        description: desc,
        companyJobId: `jobicy-${j.id}`,
        hrEmail: hr.hrEmail ?? undefined,
        hrEmailSubject: hr.hrEmailSubject ?? undefined,
      };
    });
  }

  if (provider === 'arbeitnow') {
    const res = await fetchFn('https://www.arbeitnow.com/api/job-board-api', { headers });
    if (!res.ok) throw new Error(`Arbeitnow HTTP ${res.status}`);
    const data = (await res.json()) as {
      data?: Array<{
        slug: string;
        title: string;
        company_name: string;
        location?: string;
        remote?: boolean;
        url: string;
        description?: string;
      }>;
    };
    return (data.data ?? []).slice(0, 35).map((j) => {
      const desc = stripTags(j.description || '').slice(0, 3500);
      const hr = extractHrEmail(desc);
      return {
        title: j.title,
        company: j.company_name,
        location: j.remote ? `${j.location || 'Worldwide'} (Remote)` : j.location || 'Remote',
        applyUrl: j.url,
        description: desc,
        companyJobId: `arbeitnow-${j.slug}`,
        hrEmail: hr.hrEmail ?? undefined,
        hrEmailSubject: hr.hrEmailSubject ?? undefined,
      };
    });
  }

  if (provider === 'greenhouse') {
    const slug = encodeURIComponent(target.trim());
    if (!slug) throw new Error('Slug papan Greenhouse kosong.');
    const res = await fetchFn(
      `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`,
      { headers }
    );
    if (!res.ok) throw new Error(`Greenhouse (${target}) HTTP ${res.status}`);
    const data = (await res.json()) as {
      jobs?: Array<{
        id: number;
        title: string;
        absolute_url: string;
        location?: { name?: string };
        content?: string;
      }>;
    };
    return (data.jobs ?? []).slice(0, 40).map((j) => {
      const desc = stripTags(j.content || '').slice(0, 3500);
      const hr = extractHrEmail(desc);
      return {
        title: j.title,
        company: target.charAt(0).toUpperCase() + target.slice(1),
        location: j.location?.name || 'Remote',
        applyUrl: j.absolute_url,
        description: desc,
        companyJobId: `gh-${slug}-${j.id}`,
        hrEmail: hr.hrEmail ?? undefined,
        hrEmailSubject: hr.hrEmailSubject ?? undefined,
      };
    });
  }

  if (provider === 'lever') {
    const slug = encodeURIComponent(target.trim());
    if (!slug) throw new Error('Slug papan Lever kosong.');
    const res = await fetchFn(`https://api.lever.co/v0/postings/${slug}?mode=json`, { headers });
    if (!res.ok) throw new Error(`Lever (${target}) HTTP ${res.status}`);
    const list = (await res.json()) as Array<{
      id: string;
      text: string;
      hostedUrl: string;
      categories?: { location?: string };
      descriptionPlain?: string;
    }>;
    return (Array.isArray(list) ? list : []).slice(0, 40).map((j) => {
      const desc = (j.descriptionPlain || '').slice(0, 3500);
      const hr = extractHrEmail(desc);
      return {
        title: j.text,
        company: target.charAt(0).toUpperCase() + target.slice(1),
        location: j.categories?.location || 'Remote',
        applyUrl: j.hostedUrl,
        description: desc,
        companyJobId: `lever-${slug}-${j.id}`,
        hrEmail: hr.hrEmail ?? undefined,
        hrEmailSubject: hr.hrEmailSubject ?? undefined,
      };
    });
  }

  if (provider === 'ashby') {
    const slug = encodeURIComponent(target.trim());
    if (!slug) throw new Error('Slug papan Ashby kosong.');
    const res = await fetchFn(`https://api.ashbyhq.com/posting-api/job-board/${slug}`, { headers });
    if (!res.ok) throw new Error(`Ashby (${target}) HTTP ${res.status}`);
    const data = (await res.json()) as {
      jobs?: Array<{
        id: string;
        title: string;
        jobUrl: string;
        location?: string;
        descriptionPlain?: string;
      }>;
    };
    return (data.jobs ?? []).slice(0, 40).map((j) => {
      const desc = (j.descriptionPlain || '').slice(0, 3500);
      const hr = extractHrEmail(desc);
      return {
        title: j.title,
        company: target.charAt(0).toUpperCase() + target.slice(1),
        location: j.location || 'Remote',
        applyUrl: j.jobUrl,
        description: desc,
        companyJobId: `ashby-${slug}-${j.id}`,
        hrEmail: hr.hrEmail ?? undefined,
        hrEmailSubject: hr.hrEmailSubject ?? undefined,
      };
    });
  }

  return [];
}

/**
 * Pre-filter raw internet candidates against the user's active search_configs
 * so only relevant circulating jobs enter D1 & AI screening.
 */
export function preFilterCandidateForConfigs(
  candidate: DiscoveredJobCandidate,
  configs: SearchConfigDTO[]
): { matched: boolean; reason: string } {
  const activeConfigs = configs.filter((c) => c.enabled);
  const pool = activeConfigs.length > 0 ? activeConfigs : configs;
  if (pool.length === 0) return { matched: false, reason: 'Tidak ada aturan pencarian aktif.' };

  const titleLower = candidate.title.toLowerCase();
  const fullText = `${candidate.title} ${candidate.location} ${candidate.description}`.toLowerCase();
  const level = inferLevel(candidate.title, candidate.description);
  const scope = inferCountryScope(candidate.location, candidate.description);
  const detectedSkills = inferSkills(fullText).map((s) => s.toLowerCase());

  // Always drop explicit non-Indonesia-restricted jobs (e.g. "US only", "EU only")
  if (scope === 'other') {
    return { matched: false, reason: 'Wilayah di luar Indonesia.' };
  }

  for (const cfg of pool) {
    if (cfg.excludedLevels.includes(level)) continue;
    if (cfg.excludedCompanies.some((ex) => candidate.company.toLowerCase().includes(ex.toLowerCase()))) {
      continue;
    }

    const roleKeywords = [cfg.name, ...cfg.targetRoles, ...cfg.synonyms]
      .flatMap((r) => r.toLowerCase().split(/\s+/))
      .filter((w) => w.length >= 3 && !['developer', 'engineer', 'indonesia', 'junior'].includes(w));

    const skillKeywords = [...cfg.requiredSkills, ...cfg.preferredSkills].map((s) =>
      s.toLowerCase()
    );

    const roleHit =
      roleKeywords.some((kw) => titleLower.includes(kw)) ||
      titleLower.includes('frontend') ||
      titleLower.includes('fullstack') ||
      titleLower.includes('full-stack') ||
      titleLower.includes('web developer') ||
      titleLower.includes('react');

    const skillHit =
      skillKeywords.length === 0 ||
      skillKeywords.some((sk) => detectedSkills.includes(sk) || fullText.includes(sk));

    if (roleHit && skillHit) {
      return { matched: true, reason: `Cocok pre-filter aturan ${cfg.name}` };
    }
  }

  return { matched: false, reason: 'Tidak cocok kata kunci peran/skill aturan aktif.' };
}

export interface DiscoveryRunSummary {
  sourcesChecked: number;
  totalFetched: number;
  totalMatchedFilter: number;
  totalImported: number;
  totalDuplicates: number;
  sourceResults: Array<{
    sourceId: string;
    label: string;
    fetched: number;
    matched: number;
    imported: number;
    error: string | null;
  }>;
}

/**
 * Run Active Internet Job Discovery across all enabled discovery_sources.
 * Gracefully isolates errors per source (FR-04) and caps per-run imports to keep Workers CPU & AI neurons within Rp0 free tier.
 */
export async function runActiveDiscovery(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode,
  env: AiEnv,
  options?: {
    maxImportPerRun?: number;
    fetchFn?: typeof fetch;
    onlyIfStaleMinutes?: number;
  }
): Promise<DiscoveryRunSummary> {
  const sources = await loadDiscoverySources(db, workspace);
  const configs = await loadConfigs(db, workspace);
  const enabledSources = sources.filter((s) => s.enabled);
  const fetchFn = options?.fetchFn ?? fetch;
  const maxImports = options?.maxImportPerRun ?? 12;

  const summary: DiscoveryRunSummary = {
    sourcesChecked: 0,
    totalFetched: 0,
    totalMatchedFilter: 0,
    totalImported: 0,
    totalDuplicates: 0,
    sourceResults: [],
  };

  for (const src of enabledSources) {
    if (options?.onlyIfStaleMinutes && src.lastRunAt) {
      const ageMin = (Date.now() - new Date(src.lastRunAt).getTime()) / 60_000;
      if (ageMin < options.onlyIfStaleMinutes) continue;
    }

    summary.sourcesChecked++;
    const now = new Date().toISOString();

    try {
      const rawCandidates = await fetchFromProvider(src.provider, src.target, fetchFn);
      summary.totalFetched += rawCandidates.length;

      const filtered = rawCandidates.filter((c) => preFilterCandidateForConfigs(c, configs).matched);
      summary.totalMatchedFilter += filtered.length;

      const remainingBudget = Math.max(0, maxImports - summary.totalImported);
      const batch = filtered.slice(0, remainingBudget);

      let importedForSrc = 0;
      let dupForSrc = 0;

      if (batch.length > 0) {
        const res = await importEmailNotification(db, workspace, env, {
          source: 'manual',
          messageId: `disc-${src.id}-${Date.now()}`,
          subject: `Active Discovery: ${src.label}`,
          bodyText: '',
          structuredItems: batch.map((b) => ({
            title: b.title,
            company: b.company,
            location: b.location,
            applyUrl: b.applyUrl,
            description: b.description,
            companyJobId: b.companyJobId,
            hrEmail: b.hrEmail,
            hrEmailSubject: b.hrEmailSubject,
          })),
        });
        importedForSrc = res.importedCount;
        dupForSrc = res.duplicateCount;
      }

      summary.totalImported += importedForSrc;
      summary.totalDuplicates += dupForSrc;

      await db
        .update(schema.discoverySources)
        .set({
          lastRunAt: now,
          lastFoundCount: filtered.length,
          lastImportedCount: importedForSrc,
          lastError: null,
          updatedAt: now,
        })
        .where(and(eq(schema.discoverySources.workspace, workspace), eq(schema.discoverySources.id, src.id)));

      summary.sourceResults.push({
        sourceId: src.id,
        label: src.label,
        fetched: rawCandidates.length,
        matched: filtered.length,
        imported: importedForSrc,
        error: null,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengambil lowongan dari sumber ini.';
      await db
        .update(schema.discoverySources)
        .set({
          lastRunAt: now,
          lastError: msg,
          updatedAt: now,
        })
        .where(and(eq(schema.discoverySources.workspace, workspace), eq(schema.discoverySources.id, src.id)));

      summary.sourceResults.push({
        sourceId: src.id,
        label: src.label,
        fetched: 0,
        matched: 0,
        imported: 0,
        error: msg,
      });
    }
  }

  return summary;
}

export async function addDiscoverySource(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode,
  input: { provider: DiscoveryProvider; label: string; target: string }
): Promise<string> {
  const id = uid('disc');
  const now = new Date().toISOString();
  await db.insert(schema.discoverySources).values({
    id,
    workspace,
    provider: input.provider,
    label: input.label.trim(),
    target: input.target.trim(),
    enabled: 1,
    lastRunAt: null,
    lastFoundCount: 0,
    lastImportedCount: 0,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  });
  return id;
}
