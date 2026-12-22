import { and, eq } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { getJakartaDateKey } from '../../shared/engine';
import type {
  AiStatusDTO,
  CountryScope,
  JobLevel,
  ProfileDTO,
  SearchConfigDTO,
  WorkMode,
  WorkspaceMode,
} from '../../shared/types';
import * as schema from '../db/schema';
import { extractHrEmail, inferCountryScope, inferLevel, inferSkills, inferWorkMode } from './email-parser';

export interface WorkersAIBinding {
  run(
    model: string,
    input: { messages: Array<{ role: string; content: string }>; max_tokens?: number }
  ): Promise<{ response?: string }>;
}

export interface AiEnv {
  AI?: WorkersAIBinding;
  AI_MODEL?: string;
  AI_DAILY_NEURON_LIMIT?: string;
}

const DEFAULT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const ESTIMATED_NEURONS_PER_DRAFT = 180;

/**
 * Strip PII (email, phone) before sending profile evidence to an AI model (PRD Bagian 8).
 */
export function sanitizeProfileForAi(profile: ProfileDTO): {
  cvSummary: string;
  verifiedFacts: Array<{ title: string; category: string; summary: string; skills: string[] }>;
} {
  return {
    cvSummary: profile.cvSummary
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email disembunyikan]')
      .replace(/(\+62|08)\d[\d\s-]{7,13}/g, '[telepon disembunyikan]'),
    verifiedFacts: profile.facts
      .filter((f) => f.verified)
      .map((f) => ({
        title: f.title,
        category: f.category,
        summary: f.summary,
        skills: f.skills,
      })),
  };
}

export async function getAiStatus(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode,
  env: AiEnv
): Promise<AiStatusDTO> {
  const dateKey = getJakartaDateKey();
  const limit = Number(env.AI_DAILY_NEURON_LIMIT || '10000');
  const model = env.AI_MODEL || DEFAULT_MODEL;

  const usageRows = await db
    .select()
    .from(schema.aiUsage)
    .where(and(eq(schema.aiUsage.workspace, workspace), eq(schema.aiUsage.dateKey, dateKey)))
    .limit(1);

  const deferredRows = await db
    .select()
    .from(schema.jobQueue)
    .where(
      and(eq(schema.jobQueue.workspace, workspace), eq(schema.jobQueue.status, 'deferred_ai_quota'))
    );

  const used = usageRows[0]?.neuronsUsed ?? 0;
  const quotaExhausted = used >= limit;

  return {
    provider: env.AI ? 'workers-ai' : 'local-fallback',
    model,
    neuronsUsedToday: used,
    dailyLimit: limit,
    available: !quotaExhausted,
    deferredCount: deferredRows.length,
    notice: quotaExhausted
      ? 'Kuota AI gratis harian tercapai. Impor dan filter tetap berjalan; pembuatan draf AI ditunda tanpa panggilan berbayar.'
      : null,
  };
}

export async function recordAiUsage(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode,
  neuronsDelta: number,
  dailyLimit: number,
  lastError: string | null = null
): Promise<void> {
  const dateKey = getJakartaDateKey();
  const now = new Date().toISOString();
  const existing = await db
    .select()
    .from(schema.aiUsage)
    .where(and(eq(schema.aiUsage.workspace, workspace), eq(schema.aiUsage.dateKey, dateKey)))
    .limit(1);

  if (existing.length > 0) {
    await db
      .update(schema.aiUsage)
      .set({
        neuronsUsed: existing[0].neuronsUsed + neuronsDelta,
        requestsCount: existing[0].requestsCount + 1,
        lastError,
        updatedAt: now,
      })
      .where(eq(schema.aiUsage.id, existing[0].id));
  } else {
    await db.insert(schema.aiUsage).values({
      id: `ai-${workspace}-${dateKey}`,
      workspace,
      dateKey,
      neuronsUsed: neuronsDelta,
      dailyLimit,
      requestsCount: 1,
      lastError,
      updatedAt: now,
    });
  }
}

export async function generateGroundedDrafts(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode,
  env: AiEnv,
  input: {
    profile: ProfileDTO;
    config: SearchConfigDTO | null;
    jobTitle: string;
    company: string;
    requiredSkills: string[];
    answerQuestion?: string;
  }
): Promise<{
  deferred: boolean;
  cvDraft: string;
  letterDraft: string;
  answerDraft: string;
  provider: 'workers-ai' | 'local-fallback';
}> {
  const status = await getAiStatus(db, workspace, env);

  // FR-26: Never make paid calls if free AI daily quota is exhausted
  if (!status.available) {
    return {
      deferred: true,
      cvDraft: `${input.jobTitle}\n\n${input.profile.cvSummary}`,
      letterDraft: '',
      answerDraft: '',
      provider: status.provider,
    };
  }

  const focusSkills =
    input.requiredSkills.length > 0
      ? input.requiredSkills.join(', ')
      : input.config?.requiredSkills.join(', ') || 'React, JavaScript';

  // Local grounded fallback (always strictly grounded on profile.cvSummary & verified facts)
  const localCvDraft = `${input.jobTitle}\n\n${input.profile.cvSummary}\n\nFokus pengembangan\n${focusSkills}`;
  const localLetterDraft =
    input.config?.language === 'en'
      ? `Dear ${input.company} Hiring Team,\n\nI am interested in applying for the ${input.jobTitle} position. ${input.profile.cvSummary} I would welcome the opportunity to contribute these verified project experiences to your team.\n\nBest regards,\n${input.profile.displayName}`
      : `Yth. Tim Rekrutmen ${input.company},\n\nSaya tertarik melamar posisi ${input.jobTitle}. ${input.profile.cvSummary} Saya ingin membawa pengalaman ini untuk membantu tim mengembangkan produk yang mudah digunakan.\n\nSalam,\n${input.profile.displayName}`;
  const localAnswerDraft = `Saya tertarik dengan posisi ${input.jobTitle} karena ingin terlibat dalam pengembangan produk dari antarmuka sampai proses di baliknya. ${input.profile.cvSummary}`;

  if (!env.AI || workspace === 'demo') {
    return {
      deferred: false,
      cvDraft: localCvDraft,
      letterDraft: localLetterDraft,
      answerDraft: localAnswerDraft,
      provider: 'local-fallback',
    };
  }

  // Real Cloudflare Workers AI execution (strictly grounded prompt, PII stripped)
  const sanitized = sanitizeProfileForAi(input.profile);
  try {
    const res = await env.AI.run(status.model, {
      messages: [
        {
          role: 'system',
          content:
            'Anda adalah asisten penyusun draf lamaran kerja berbahasa Indonesia. DILARANG menambah pengalaman kerja, angka pencapaian, atau sertifikasi yang tidak ada di fakta profil. Kembalikan JSON dengan kunci: cvDraft, letterDraft, answerDraft.',
        },
        {
          role: 'user',
          content: JSON.stringify({
            posisi: input.jobTitle,
            perusahaan: input.company,
            skillDiminta: focusSkills,
            pertanyaan: input.answerQuestion || 'Mengapa tertarik dengan posisi ini?',
            faktaProfilTerverifikasi: sanitized,
          }),
        },
      ],
      max_tokens: 700,
    });

    await recordAiUsage(db, workspace, ESTIMATED_NEURONS_PER_DRAFT, status.dailyLimit, null);

    if (res?.response) {
      const jsonMatch = res.response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as {
          cvDraft?: string;
          letterDraft?: string;
          answerDraft?: string;
        };
        return {
          deferred: false,
          cvDraft: parsed.cvDraft?.trim() || localCvDraft,
          letterDraft: parsed.letterDraft?.trim() || localLetterDraft,
          answerDraft: parsed.answerDraft?.trim() || localAnswerDraft,
          provider: 'workers-ai',
        };
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal menghubungi Workers AI';
    await recordAiUsage(db, workspace, 0, status.dailyLimit, msg);
  }

  return {
    deferred: false,
    cvDraft: localCvDraft,
    letterDraft: localLetterDraft,
    answerDraft: localAnswerDraft,
    provider: 'local-fallback',
  };
}

export interface ExtractedJobRequirements {
  requiredSkills: string[];
  preferredSkills: string[];
  level: JobLevel;
  workMode: WorkMode;
  countryScope: CountryScope;
  requiredExpMonths: number | null;
  preferredExpMonths: number | null;
  hrEmail: string | null;
  hrEmailSubject: string | null;
  usedAi: boolean;
}

/**
 * Modul 1: Extract structured requirements & HR email from raw job description using Workers AI
 * (only spends neurons when description is substantial and Workers AI is bound & within free quota).
 */
export async function extractJobRequirementsWithAi(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode,
  env: AiEnv,
  input: {
    title: string;
    company: string;
    location: string;
    description: string;
  }
): Promise<ExtractedJobRequirements> {
  const combined = `${input.title} ${input.location} ${input.description}`;
  const hr = extractHrEmail(input.description);
  const expMatch = input.description.match(
    /(?:minimal|min\.?|at least|minimum)\s*(\d+)\s*(?:\+?\s*)?(tahun|years?)/i
  );
  const fallback: ExtractedJobRequirements = {
    requiredSkills: inferSkills(combined),
    preferredSkills: [],
    level: inferLevel(input.title, input.description),
    workMode: inferWorkMode(combined),
    countryScope: inferCountryScope(input.location, input.description),
    requiredExpMonths: expMatch ? Number(expMatch[1]) * 12 : null,
    preferredExpMonths: null,
    hrEmail: hr.hrEmail,
    hrEmailSubject: hr.hrEmailSubject,
    usedAi: false,
  };

  if (!env.AI || workspace === 'demo' || input.description.trim().length < 100) {
    return fallback;
  }

  const status = await getAiStatus(db, workspace, env);
  if (!status.available) return fallback;

  try {
    const res = await env.AI.run(status.model, {
      messages: [
        {
          role: 'system',
          content:
            'Ekstrak syarat lowongan kerja ke JSON murni tanpa markdown dengan kunci: requiredSkills (array string), preferredSkills (array string), level ("fresh_graduate"|"junior"|"mid"|"senior"|"unknown"), workMode ("remote"|"hybrid"|"onsite"|"unknown"), countryScope ("indonesia"|"global"|"other"|"unknown"), requiredExpMonths (number|null), preferredExpMonths (number|null), hrEmail (string|null), hrEmailSubject (string|null). Jangan mengarang data yang tidak ada di teks.',
        },
        {
          role: 'user',
          content: JSON.stringify({
            title: input.title,
            company: input.company,
            location: input.location,
            description: input.description.slice(0, 3500),
          }),
        },
      ],
      max_tokens: 350,
    });

    await recordAiUsage(db, workspace, 110, status.dailyLimit, null);

    if (res?.response) {
      const jsonMatch = res.response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as Partial<ExtractedJobRequirements>;
        return {
          requiredSkills:
            Array.isArray(parsed.requiredSkills) && parsed.requiredSkills.length > 0
              ? parsed.requiredSkills.map(String)
              : fallback.requiredSkills,
          preferredSkills: Array.isArray(parsed.preferredSkills)
            ? parsed.preferredSkills.map(String)
            : [],
          level: parsed.level || fallback.level,
          workMode: parsed.workMode || fallback.workMode,
          countryScope: parsed.countryScope || fallback.countryScope,
          requiredExpMonths:
            typeof parsed.requiredExpMonths === 'number'
              ? parsed.requiredExpMonths
              : fallback.requiredExpMonths,
          preferredExpMonths:
            typeof parsed.preferredExpMonths === 'number'
              ? parsed.preferredExpMonths
              : fallback.preferredExpMonths,
          hrEmail: parsed.hrEmail || fallback.hrEmail,
          hrEmailSubject: parsed.hrEmailSubject || fallback.hrEmailSubject,
          usedAi: true,
        };
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal ekstraksi JD Workers AI';
    await recordAiUsage(db, workspace, 0, status.dailyLimit, msg);
  }

  return fallback;
}

/**
 * Modul 2: Generate a grounded answer for a custom job form question triggered by Chrome Extension.
 */
export async function generateCustomFormAnswerWithAi(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode,
  env: AiEnv,
  input: {
    profile: ProfileDTO;
    jobTitle: string;
    company: string;
    question: string;
  }
): Promise<{ answer: string; provider: 'workers-ai' | 'local-fallback' }> {
  const localAnswer = `Berdasarkan pengalaman saya (${input.profile.cvSummary}), saya siap berkontribusi pada posisi ${input.jobTitle} di ${input.company}.`;
  if (!env.AI || workspace === 'demo') {
    return { answer: localAnswer, provider: 'local-fallback' };
  }

  const status = await getAiStatus(db, workspace, env);
  if (!status.available) {
    return { answer: localAnswer, provider: 'local-fallback' };
  }

  const sanitized = sanitizeProfileForAi(input.profile);
  try {
    const res = await env.AI.run(status.model, {
      messages: [
        {
          role: 'system',
          content:
            'Jawab pertanyaan formulir lamaran kerja secara ringkas (2-4 kalimat) menggunakan bahasa yang sama dengan pertanyaan. DILARANG mengarang pengalaman, tahun kerja, atau sertifikasi yang tidak ada di fakta terverifikasi.',
        },
        {
          role: 'user',
          content: JSON.stringify({
            posisi: input.jobTitle,
            perusahaan: input.company,
            pertanyaan: input.question,
            faktaTerverifikasi: sanitized,
          }),
        },
      ],
      max_tokens: 240,
    });

    await recordAiUsage(db, workspace, 90, status.dailyLimit, null);
    if (res?.response?.trim()) {
      return { answer: res.response.trim(), provider: 'workers-ai' };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal membuat jawaban form';
    await recordAiUsage(db, workspace, 0, status.dailyLimit, msg);
  }

  return { answer: localAnswer, provider: 'local-fallback' };
}
