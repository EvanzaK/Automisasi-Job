import type { CountryScope, DiscoverySource, JobLevel, WorkMode } from '../../shared/types';

export interface ParsedEmailJobItem {
  itemIndex: number;
  title: string;
  company: string;
  location: string;
  workMode: WorkMode;
  countryScope: CountryScope;
  level: JobLevel;
  description: string;
  descriptionComplete: boolean;
  requiredSkills: string[];
  applyUrl: string | null;
  sourceJobId: string | null;
  companyJobId: string | null;
  hrEmail: string | null;
  hrEmailSubject: string | null;
}

export interface EmailParseResult {
  source: DiscoverySource;
  items: ParsedEmailJobItem[];
  needsCheck: boolean;
  errorMessage: string | null;
}

export function inferWorkMode(text: string): WorkMode {
  const lower = text.toLowerCase();
  if (lower.includes('remote') || lower.includes('wfh')) return 'remote';
  if (lower.includes('hybrid') || lower.includes('hibrida')) return 'hybrid';
  if (lower.includes('onsite') || lower.includes('on-site') || lower.includes('wfo')) return 'onsite';
  return 'unknown';
}

export function inferCountryScope(location: string, text: string): CountryScope {
  const combined = `${location} ${text}`.toLowerCase();
  if (
    combined.includes('indonesia') ||
    combined.includes('jakarta') ||
    combined.includes('semarang') ||
    combined.includes('bandung') ||
    combined.includes('surabaya') ||
    combined.includes('yogyakarta') ||
    combined.includes('jogja') ||
    combined.includes('tangerang') ||
    combined.includes('bekasi') ||
    combined.includes('depok') ||
    combined.includes('bali') ||
    combined.includes('medan') ||
    combined.includes('makassar')
  ) {
    return 'indonesia';
  }
  if (combined.includes('worldwide') || combined.includes('anywhere') || combined.includes('global')) {
    return 'global';
  }
  if (
    combined.includes('us only') ||
    combined.includes('eu only') ||
    combined.includes('singapore only') ||
    combined.includes('united states only')
  ) {
    return 'other';
  }
  return 'unknown';
}

export function inferLevel(title: string, desc: string): JobLevel {
  const titleLower = title.toLowerCase();
  // Check job title first so phrases like "work with senior engineers" in description don't misclassify junior roles
  if (/\b(senior|sr\.?|lead|principal|staff|architect|head of|vp|vice president|director|manager)\b/.test(titleLower)) {
    return 'senior';
  }
  if (/\b(fresh graduate|lulusan baru|entry level|intern|magang|trainee|graduate)\b/.test(titleLower)) {
    return 'fresh_graduate';
  }
  if (/\b(junior|jr\.?|associate)\b/.test(titleLower)) return 'junior';
  if (/\b(mid|middle|intermediate)\b/.test(titleLower)) return 'mid';

  // Only fall back to explicit experience-requirement phrasing in description
  const descLower = desc.toLowerCase();
  if (/\b(5\+?\s*years?|6\+?\s*years?|7\+?\s*years?|8\+?\s*years?|5\+?\s*tahun|senior-level)\b/.test(descLower)) {
    return 'senior';
  }
  if (/\b(fresh graduate|lulusan baru|entry-level|0-1\s*year|0-2\s*year)\b/.test(descLower)) {
    return 'fresh_graduate';
  }
  return 'junior';
}

export function inferSkills(text: string): string[] {
  const lower = text.toLowerCase();
  const catalog: Array<[string, RegExp]> = [
    ['React', /\breact(\.js)?\b/],
    ['TypeScript', /\btypescript\b/],
    ['JavaScript', /\bjavascript\b/],
    ['Laravel', /\blaravel\b/],
    ['PHP', /\bphp\b/],
    ['Node.js', /\bnode(\.js)?\b/],
    ['Next.js', /\bnext(\.js)?\b/],
    ['Tailwind CSS', /\btailwind\b/],
    ['SQL', /\b(sql|postgresql|mysql)\b/],
    ['Vue', /\bvue(\.js)?\b/],
    ['HTML', /\bhtml5?\b/],
    ['CSS', /\bcss3?\b/],
    ['Git', /\bgit\b/],
    ['REST API', /\brest\s*api\b/],
    ['Python', /\bpython\b/],
    ['Go', /\bgolang\b/],
  ];
  return catalog.filter(([, re]) => re.test(lower)).map(([label]) => label);
}

export function extractHrEmail(text: string): { hrEmail: string | null; hrEmailSubject: string | null } {
  const matches = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [];
  const blockedDomains = /(linkedin\.com|glints\.com|example\.|noreply|no-reply|donotreply|mailer-daemon)/i;
  const candidate = matches.find((email) => !blockedDomains.test(email)) ?? null;

  let hrEmailSubject: string | null = null;
  if (candidate) {
    const subjMatch = text.match(/(?:subjek|subject)\s*[:\-]\s*["“]?([^\n"”]{3,120})["”]?/i);
    if (subjMatch) {
      hrEmailSubject = subjMatch[1].trim();
    }
  }
  return { hrEmail: candidate, hrEmailSubject };
}

function cleanJobUrl(rawUrl: string): string {
  const decoded = rawUrl.replace(/&amp;/g, '&').trim();
  const liMatch = decoded.match(/linkedin\.com\/(?:comm\/)?jobs\/view\/(\d+)/i);
  if (liMatch) {
    return `https://www.linkedin.com/jobs/view/${liMatch[1]}`;
  }
  const glMatch = decoded.match(/(https?:\/\/[^"'\s<>]*glints\.com\/[^"'\s<>?]*opportunities\/jobs\/[a-z0-9-]+)/i);
  if (glMatch) {
    return glMatch[1];
  }
  return decoded;
}

function extractSourceJobId(url: string | null): string | null {
  if (!url) return null;
  const linkedinMatch = url.match(/jobs\/view\/(\d+)/i);
  if (linkedinMatch) return `li-${linkedinMatch[1]}`;
  const glintsMatch = url.match(/opportunities\/jobs\/([a-z0-9-]+)/i);
  if (glintsMatch) return `gl-${glintsMatch[1]}`;
  return null;
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6]|td)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&middot;|&#183;/gi, '·')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

/**
 * Modul 1: Parse real HTML job alert cards from LinkedIn and Glints emails.
 */
function parseHtmlJobCards(source: DiscoverySource, html: string): ParsedEmailJobItem[] {
  const items: ParsedEmailJobItem[] = [];
  const seenUrls = new Set<string>();

  const anchorRegex =
    /<a\b[^>]*href=["']([^"']*(?:linkedin\.com\/(?:comm\/)?jobs\/view\/\d+|glints\.com\/[^"']*opportunities\/jobs\/[a-z0-9-]+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;

  let match: RegExpExecArray | null;
  while ((match = anchorRegex.exec(html)) !== null) {
    const cleanUrl = cleanJobUrl(match[1]);
    if (seenUrls.has(cleanUrl)) continue;

    const anchorText = stripHtml(match[2]).replace(/\s+/g, ' ').trim();
    if (
      !anchorText ||
      anchorText.length < 3 ||
      /^(lihat|view|apply|lamar|selengkapnya|see job|see all)/i.test(anchorText)
    ) {
      continue;
    }

    // Read surrounding ~500 chars after the anchor to find Company & Location inside the same HTML card
    const afterStart = match.index + match[0].length;
    const contextChunk = html.slice(afterStart, afterStart + 650);
    const contextLines = stripHtml(contextChunk)
      .split('\n')
      .map((l) => l.trim())
      .filter(
        (l) =>
          l.length > 1 &&
          !/^(easy apply|lamar mudah|actively recruiting|promoted|dipromosikan|lihat lowongan|apply now|lamar sekarang)/i.test(
            l
          )
      );

    let title = anchorText;
    let company = '';
    let location = 'Indonesia';

    // Handle "Title - Company" inside anchor text
    const inlineParts = anchorText.split(/\s+(?:-|·|\|)\s+/);
    if (inlineParts.length >= 2) {
      title = inlineParts[0].trim();
      company = inlineParts[1].trim();
      if (inlineParts[2]) location = inlineParts[2].trim();
    }

    if (!company && contextLines.length >= 1) {
      const firstLineParts = contextLines[0].split(/\s*[·•|]\s*/);
      company = firstLineParts[0].trim();
      if (firstLineParts[1]) {
        location = firstLineParts[1].trim();
      } else if (contextLines[1]) {
        location = contextLines[1].trim();
      }
    }

    if (!company || company.length < 2) {
      company = source === 'linkedin' ? 'Perusahaan LinkedIn' : 'Perusahaan Glints';
    }

    seenUrls.add(cleanUrl);
    const description = contextLines.slice(2, 5).join(' ').trim();
    const combined = `${title} ${location} ${description}`;
    const hr = extractHrEmail(combined);

    items.push({
      itemIndex: items.length,
      title: title.slice(0, 120),
      company: company.slice(0, 100),
      location: location.slice(0, 100),
      workMode: inferWorkMode(combined),
      countryScope: inferCountryScope(location, description),
      level: inferLevel(title, description),
      description,
      descriptionComplete: description.length >= 60,
      requiredSkills: inferSkills(combined),
      applyUrl: cleanUrl,
      sourceJobId: extractSourceJobId(cleanUrl),
      companyJobId: null,
      hrEmail: hr.hrEmail,
      hrEmailSubject: hr.hrEmailSubject,
    });
  }

  return items;
}

/**
 * FR-03, FR-29 & Modul 1: Parse multi-job LinkedIn & Glints notification emails (structured, HTML cards, or plain text).
 * Never fabricates fake jobs when format breaks; flags needsCheck=true instead.
 */
export function parseNotificationEmail(payload: {
  source: DiscoverySource;
  subject: string;
  bodyText: string;
  bodyHtml?: string;
  structuredItems?: Array<{
    title?: string;
    company?: string;
    location?: string;
    applyUrl?: string;
    description?: string;
    companyJobId?: string;
    hrEmail?: string;
    hrEmailSubject?: string;
  }>;
}): EmailParseResult {
  const items: ParsedEmailJobItem[] = [];

  // 1. Prefer structured items extracted by Google Apps Script / Chrome Extension when present
  if (Array.isArray(payload.structuredItems) && payload.structuredItems.length > 0) {
    payload.structuredItems.forEach((raw, idx) => {
      const title = (raw.title || '').trim();
      const company = (raw.company || '').trim();
      const location = (raw.location || 'Indonesia').trim();
      const desc = (raw.description || '').trim();
      if (!title || !company) return;

      const combined = `${title} ${location} ${desc}`;
      const hr = extractHrEmail(combined);
      const cleanUrl = raw.applyUrl?.trim() ? cleanJobUrl(raw.applyUrl.trim()) : null;

      items.push({
        itemIndex: idx,
        title,
        company,
        location,
        workMode: inferWorkMode(combined),
        countryScope: inferCountryScope(location, desc),
        level: inferLevel(title, desc),
        description: desc,
        descriptionComplete: desc.length >= 60,
        requiredSkills: inferSkills(combined),
        applyUrl: cleanUrl,
        sourceJobId: extractSourceJobId(cleanUrl),
        companyJobId: raw.companyJobId?.trim() || null,
        hrEmail: raw.hrEmail?.trim() || hr.hrEmail,
        hrEmailSubject: raw.hrEmailSubject?.trim() || hr.hrEmailSubject,
      });
    });

    if (items.length === 0) {
      return {
        source: payload.source,
        items: [],
        needsCheck: true,
        errorMessage: 'Format item terstruktur tidak memuat judul atau perusahaan yang valid.',
      };
    }

    return { source: payload.source, items, needsCheck: false, errorMessage: null };
  }

  // 2. Try HTML card extraction when bodyHtml is supplied (real LinkedIn & Glints emails)
  if (payload.bodyHtml && payload.bodyHtml.trim().length > 0) {
    const htmlItems = parseHtmlJobCards(payload.source, payload.bodyHtml);
    if (htmlItems.length > 0) {
      return { source: payload.source, items: htmlItems, needsCheck: false, errorMessage: null };
    }
  }

  // 3. Fallback plain-text parser for multi-job digest blocks
  const blocks = payload.bodyText
    .split(/\n{2,}|(?=^[-*•]\s+)/m)
    .map((b) => b.trim())
    .filter((b) => b.length > 0);

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.replace(/^[-*•]\s*/, '').trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    const urlMatch = block.match(/https?:\/\/[^\s)>\]]+/i);
    const applyUrl = urlMatch ? cleanJobUrl(urlMatch[0]) : null;
    const hr = extractHrEmail(block);

    // FR-29: Require either a valid apply URL or an explicit HR recruitment email
    if (!applyUrl && !hr.hrEmail) {
      continue;
    }

    const sepMatch = lines[0].match(
      /^(.+?)\s+(?:-|–|\||·|at|di)\s+(.+?)(?:\s+(?:-|–|\||·)\s+(.+))?$/i
    );
    let title = '';
    let company = '';
    let location = 'Indonesia';

    if (sepMatch) {
      title = sepMatch[1].trim();
      company = sepMatch[2].trim();
      location = (sepMatch[3] || lines[1] || 'Indonesia').trim();
    } else if (lines.length >= 2) {
      title = lines[0];
      const compLoc = lines[1].split(/[·|,-]/).map((s) => s.trim());
      company = compLoc[0] || '';
      location = compLoc[1] || 'Indonesia';
    }

    if (!title || !company || title.length < 3 || company.length < 2) {
      continue;
    }

    if (/^(unsubscribe|berhenti berlangganan|lihat semua|view all)/i.test(title)) {
      continue;
    }

    const description = lines.slice(2).join(' ').replace(/https?:\/\/\S+/g, '').trim();
    const combined = `${title} ${location} ${description}`;

    items.push({
      itemIndex: items.length,
      title,
      company,
      location,
      workMode: inferWorkMode(combined),
      countryScope: inferCountryScope(location, description),
      level: inferLevel(title, description),
      description,
      descriptionComplete: description.length >= 60,
      requiredSkills: inferSkills(combined),
      applyUrl,
      sourceJobId: extractSourceJobId(applyUrl),
      companyJobId: null,
      hrEmail: hr.hrEmail,
      hrEmailSubject: hr.hrEmailSubject,
    });
  }

  if (items.length === 0) {
    return {
      source: payload.source,
      items: [],
      needsCheck: true,
      errorMessage:
        'Judul posisi atau tautan tidak dapat dikenali dari format email. Pesan ditandai untuk pemeriksaan manual.',
    };
  }

  return { source: payload.source, items, needsCheck: false, errorMessage: null };
}
