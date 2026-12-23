import { and, eq } from 'drizzle-orm';
import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  auditDraftClaims,
  deriveJobActionState,
  findDuplicateJob,
  normalizeCompanyKey,
  validateThresholds,
} from '../shared/engine';
import type {
  CountryScope,
  DiscoverySource,
  JobLevel,
  RecruitmentStatus,
  WorkMode,
  WorkspaceMode,
} from '../shared/types';
import type { D1DatabaseLike } from './db/d1-local';
import * as schema from './db/schema';
import { ensureWorkspaceSeeded, resetDemoWorkspace } from './db/seed';
import type { AiEnv } from './services/ai';
import {
  createOwnerSession,
  isOwnerAuthenticated,
  revokeOwnerSession,
  verifyOwnerPassword,
  verifyWebhookSecret,
  type AuthEnv,
} from './services/auth';
import {
  evaluateAndUpsertPackage,
  executeApplicationSend,
  getWorkspaceSnapshot,
  importEmailNotification,
  loadProfile,
  processPendingQueue,
  queueHrEmailSend,
  reportOutboxResult,
  syncNotificationForJob,
  uid,
} from './services/pipeline';
import {
  extractJobRequirementsWithAi,
  generateCustomFormAnswerWithAi,
} from './services/ai';
import { addDiscoverySource, runActiveDiscovery } from './services/discovery';
import { generateAtsCvPdfBytes } from '../shared/pdf-generator';
import { matchAnswerBank } from '../shared/engine';

export interface AppEnv extends AuthEnv, AiEnv {
  DB: D1DatabaseLike;
  TIMEZONE?: string;
}

function getDb(env: AppEnv): DrizzleD1Database<typeof schema> {
  // drizzle-orm/d1 accepts any D1Database-compatible binding
  return drizzle(env.DB as unknown as Parameters<typeof drizzle>[0], { schema });
}

function parseWorkspaceParam(raw: string): WorkspaceMode | null {
  if (raw === 'demo' || raw === 'private') return raw;
  return null;
}

export function createApp(getEnv: () => AppEnv) {
  const app = new Hono();

  // Allow Chrome Extension popup/content calls safely with explicit Origin echo
  app.use('/api/*', async (c, next) => {
    const origin = c.req.header('origin') || '';
    if (origin.startsWith('chrome-extension://') || origin.startsWith('http://127.0.0.1:')) {
      c.header('Access-Control-Allow-Origin', origin);
      c.header('Access-Control-Allow-Credentials', 'true');
      c.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Temu-Import-Token');
      c.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      if (c.req.method === 'OPTIONS') {
        return c.body(null, 204);
      }
    }
    await next();
  });

  // Health endpoint
  app.get('/api/health', (c) => {
    return c.json({ ok: true, service: 'temu-api', timestamp: new Date().toISOString() });
  });

  // Auth endpoints (FR-31: protect private owner workspace)
  app.get('/api/auth/session', async (c) => {
    const env = getEnv();
    const db = getDb(env);
    const authenticated = await isOwnerAuthenticated(
      db,
      c.req.header('cookie'),
      c.req.header('authorization'),
      env
    );
    return c.json({ authenticated });
  });

  app.post('/api/auth/login', async (c) => {
    const env = getEnv();
    const db = getDb(env);
    const body = await c.req.json().catch(() => ({}));
    const parsed = z.object({ password: z.string().min(1) }).safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Kata sandi wajib diisi.' }, 400);
    }
    const valid = await verifyOwnerPassword(parsed.data.password, env);
    if (!valid) {
      return c.json({ error: 'Kata sandi pemilik tidak sesuai.' }, 401);
    }
    const { token, cookieHeader } = await createOwnerSession(db, env);
    c.header('Set-Cookie', cookieHeader);
    return c.json({ ok: true, authenticated: true, token });
  });

  app.post('/api/auth/logout', async (c) => {
    const env = getEnv();
    const db = getDb(env);
    const clearCookie = await revokeOwnerSession(db, c.req.header('cookie'));
    c.header('Set-Cookie', clearCookie);
    return c.json({ ok: true, authenticated: false });
  });

  // Authenticated Gmail Apps Script webhook importer (FR-03, FR-29, FR-31)
  app.post('/api/import/email', async (c) => {
    const env = getEnv();
    const db = getDb(env);

    const webhookValid = verifyWebhookSecret(
      c.req.header('authorization'),
      c.req.header('x-temu-import-token'),
      env
    );
    const ownerValid = await isOwnerAuthenticated(
      db,
      c.req.header('cookie'),
      c.req.header('authorization'),
      env
    );

    if (!webhookValid && !ownerValid) {
      return c.json(
        { error: 'Autentikasi impor ditolak. Sertakan token webhook yang valid.' },
        401
      );
    }

    const body = await c.req.json().catch(() => ({}));
    const parsed = z
      .object({
        workspace: z.enum(['demo', 'private']).default('private'),
        source: z.enum(['linkedin', 'glints', 'manual']),
        messageId: z.string().min(1),
        subject: z.string().default(''),
        bodyText: z.string().default(''),
        bodyHtml: z.string().optional(),
        structuredItems: z
          .array(
            z.object({
              title: z.string().optional(),
              company: z.string().optional(),
              location: z.string().optional(),
              applyUrl: z.string().optional(),
              description: z.string().optional(),
              companyJobId: z.string().optional(),
              hrEmail: z.string().optional(),
              hrEmailSubject: z.string().optional(),
            })
          )
          .optional(),
      })
      .safeParse(body);

    if (!parsed.success) {
      return c.json({ error: 'Format payload impor email tidak valid.' }, 400);
    }

    const result = await importEmailNotification(db, parsed.data.workspace, env, {
      source: parsed.data.source,
      messageId: parsed.data.messageId,
      subject: parsed.data.subject,
      bodyText: parsed.data.bodyText,
      bodyHtml: parsed.data.bodyHtml,
      structuredItems: parsed.data.structuredItems,
    });

    return c.json(result);
  });

  // Modul 3: Authenticated Gmail Apps Script Outbox endpoints (poll queued HR emails & report sent/failed)
  app.get('/api/outbox/pending', async (c) => {
    const env = getEnv();
    const db = getDb(env);
    const webhookValid = verifyWebhookSecret(
      c.req.header('authorization'),
      c.req.header('x-temu-import-token'),
      env
    );
    const ownerValid = await isOwnerAuthenticated(
      db,
      c.req.header('cookie'),
      c.req.header('authorization'),
      env
    );
    if (!webhookValid && !ownerValid) {
      return c.json({ error: 'Autentikasi outbox ditolak.' }, 401);
    }

    const rows = await db
      .select()
      .from(schema.emailOutbox)
      .where(and(eq(schema.emailOutbox.workspace, 'private'), eq(schema.emailOutbox.status, 'queued')));

    return c.json({
      items: rows.slice(0, 5).map((r) => ({
        id: r.id,
        jobId: r.jobId,
        applicationId: r.applicationId,
        toEmail: r.toEmail,
        subject: r.subject,
        bodyText: r.bodyText,
        cvHtml: r.cvHtml,
        cvFilename: r.cvFilename,
      })),
    });
  });

  app.post('/api/outbox/:id/result', async (c) => {
    const env = getEnv();
    const db = getDb(env);
    const webhookValid = verifyWebhookSecret(
      c.req.header('authorization'),
      c.req.header('x-temu-import-token'),
      env
    );
    const ownerValid = await isOwnerAuthenticated(
      db,
      c.req.header('cookie'),
      c.req.header('authorization'),
      env
    );
    if (!webhookValid && !ownerValid) {
      return c.json({ error: 'Autentikasi outbox ditolak.' }, 401);
    }

    const body = await c.req.json().catch(() => ({}));
    const parsed = z
      .object({
        status: z.enum(['sent', 'failed']),
        gmailMessageId: z.string().nullable().optional(),
        errorMessage: z.string().nullable().optional(),
      })
      .safeParse(body);
    if (!parsed.success) return c.json({ error: 'Payload hasil outbox tidak valid.' }, 400);

    const res = await reportOutboxResult(db, c.req.param('id'), parsed.data);
    if (!res.ok) return c.json({ error: res.error }, 404);
    return c.json({ ok: true });
  });

  // Strict workspace guard middleware for all /api/w/:workspace/* routes (FR-17 & FR-31)
  app.use('/api/w/:workspace/*', async (c, next) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'));
    if (!ws) {
      return c.json({ error: 'Workspace tidak valid.' }, 400);
    }
    if (ws === 'private') {
      const env = getEnv();
      const db = getDb(env);
      const authed = await isOwnerAuthenticated(
        db,
        c.req.header('cookie'),
        c.req.header('authorization'),
        env
      );
      if (!authed) {
        return c.json(
          { error: 'Akses ditolak. Masuk sebagai pemilik untuk mengakses data pribadi.' },
          401
        );
      }
    }
    await next();
  });

  // Full workspace snapshot
  app.get('/api/w/:workspace/snapshot', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const env = getEnv();
    const db = getDb(env);
    const authed = await isOwnerAuthenticated(
      db,
      c.req.header('cookie'),
      c.req.header('authorization'),
      env
    );
    const snapshot = await getWorkspaceSnapshot(db, ws, authed, env);
    return c.json(snapshot);
  });

  // Reset demo workspace (only allowed on demo workspace - FR-17)
  app.post('/api/w/:workspace/reset-demo', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    if (ws !== 'demo') {
      return c.json({ error: 'Reset demo hanya tersedia pada mode simulasi.' }, 403);
    }
    const env = getEnv();
    const db = getDb(env);
    await resetDemoWorkspace(db);
    const snapshot = await getWorkspaceSnapshot(db, 'demo', false, env);
    return c.json(snapshot);
  });

  // Update profile & CV utama (FR-01, FR-22: increments cvVersion & invalidates active draft reviews)
  app.put('/api/w/:workspace/profile', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const env = getEnv();
    const db = getDb(env);
    const body = await c.req.json().catch(() => ({}));
    const parsed = z
      .object({
        displayName: z.string().min(1).max(80),
        cvSummary: z.string().min(10).max(5000),
        email: z.string().optional(),
        phone: z.string().optional(),
        linkedinUrl: z.string().optional(),
        githubUrl: z.string().optional(),
        portfolioUrl: z.string().optional(),
        location: z.string().optional(),
        facts: z
          .array(
            z.object({
              id: z.string(),
              category: z.enum(['work', 'internship', 'project', 'education', 'skill']),
              title: z.string(),
              organization: z.string().optional(),
              durationMonths: z.number().optional(),
              summary: z.string(),
              skills: z.array(z.string()),
              verified: z.boolean(),
              needsCheck: z.boolean().optional(),
            })
          )
          .optional(),
      })
      .safeParse(body);

    if (!parsed.success) {
      return c.json({ error: 'Nama panggilan dan ringkasan CV utama wajib diisi.' }, 400);
    }

    const current = await loadProfile(db, ws);
    const now = new Date().toISOString();
    const cvChanged =
      parsed.data.cvSummary.trim() !== current.cvSummary.trim() ||
      (parsed.data.facts !== undefined &&
        JSON.stringify(parsed.data.facts) !== JSON.stringify(current.facts));

    const nextVersion = cvChanged ? current.cvVersion + 1 : current.cvVersion;
    const words = parsed.data.displayName.trim().split(/\s+/);
    const initials =
      words.length >= 2
        ? `${words[0][0]}${words[1][0]}`.toUpperCase()
        : parsed.data.displayName.trim().slice(0, 2).toUpperCase();

    await db
      .update(schema.profiles)
      .set({
        displayName: parsed.data.displayName.trim(),
        initials: parsed.data.displayName.trim() === 'Kepin' ? 'EK' : initials,
        email: parsed.data.email ?? current.email,
        phone: parsed.data.phone ?? current.phone,
        linkedinUrl: parsed.data.linkedinUrl ?? current.linkedinUrl,
        githubUrl: parsed.data.githubUrl ?? current.githubUrl,
        portfolioUrl: parsed.data.portfolioUrl ?? current.portfolioUrl,
        location: parsed.data.location ?? current.location,
        cvSummary: parsed.data.cvSummary.trim(),
        cvVersion: nextVersion,
        factsJson: parsed.data.facts ? JSON.stringify(parsed.data.facts) : JSON.stringify(current.facts),
        updatedAt: now,
      })
      .where(eq(schema.profiles.id, current.id));

    // FR-22: When CV utama changes, reopen review for active (unsent) packages without altering sent history!
    if (cvChanged) {
      const pkgs = await db
        .select()
        .from(schema.jobPackages)
        .where(eq(schema.jobPackages.workspace, ws));

      for (const pkg of pkgs) {
        if (['sent', 'unconfirmed'].includes(pkg.deliveryStatus)) continue;
        const wasApprovedOrReady =
          pkg.cvApproved === 1 || pkg.deliveryStatus === 'ready' || pkg.deliveryStatus === 'needs_review';
        if (wasApprovedOrReady) {
          await db
            .update(schema.jobPackages)
            .set({
              cvOriginText: parsed.data.cvSummary.trim(),
              cvApproved: 0,
              cvNeedsReReview: 1,
              deliveryStatus: 'needs_review',
              actionKind: 'review_cv',
              updatedAt: now,
            })
            .where(eq(schema.jobPackages.id, pkg.id));
          await syncNotificationForJob(db, ws, pkg.jobId, 'review_cv', 'Tinjau CV', true);
        } else {
          await db
            .update(schema.jobPackages)
            .set({
              cvOriginText: parsed.data.cvSummary.trim(),
              updatedAt: now,
            })
            .where(eq(schema.jobPackages.id, pkg.id));
        }
      }
    }

    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    return c.json(await getWorkspaceSnapshot(db, ws, authed, env));
  });

  // Update monitoring toggle or source health
  app.patch('/api/w/:workspace/monitoring', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const env = getEnv();
    const db = getDb(env);
    const body = await c.req.json().catch(() => ({}));
    const parsed = z
      .object({
        monitoringEnabled: z.boolean().optional(),
        activeHoursStart: z.string().optional(),
        activeHoursEnd: z.string().optional(),
        syncIntervalMinutes: z.number().int().min(5).max(120).optional(),
        simulateSourceError: z
          .object({ sourceId: z.enum(['linkedin', 'glints']), error: z.string().nullable() })
          .optional(),
      })
      .safeParse(body);

    if (!parsed.success) return c.json({ error: 'Parameter pemantauan tidak valid.' }, 400);

    const profile = await loadProfile(db, ws);
    const now = new Date().toISOString();
    let sources = profile.sources;

    // FR-04: Recording source failure preserves lastSuccessAt & never closes open jobs
    if (parsed.data.simulateSourceError) {
      const { sourceId, error } = parsed.data.simulateSourceError;
      sources = sources.map((s) =>
        s.id === sourceId
          ? {
              ...s,
              status: error ? 'error' : 'active',
              lastError: error,
              lastSuccessAt: error ? s.lastSuccessAt : now,
            }
          : s
      );
    }

    await db
      .update(schema.profiles)
      .set({
        monitoringEnabled:
          parsed.data.monitoringEnabled !== undefined
            ? parsed.data.monitoringEnabled
              ? 1
              : 0
            : profile.monitoringEnabled
              ? 1
              : 0,
        activeHoursStart: parsed.data.activeHoursStart ?? profile.activeHoursStart,
        activeHoursEnd: parsed.data.activeHoursEnd ?? profile.activeHoursEnd,
        syncIntervalMinutes: parsed.data.syncIntervalMinutes ?? profile.syncIntervalMinutes,
        sourcesJson: JSON.stringify(sources),
        updatedAt: now,
      })
      .where(eq(schema.profiles.id, profile.id));

    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    return c.json(await getWorkspaceSnapshot(db, ws, authed, env));
  });

  // Update daily quotas (global + per-config - FR-09, FR-25)
  app.put('/api/w/:workspace/quota', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const env = getEnv();
    const db = getDb(env);
    const body = await c.req.json().catch(() => ({}));
    const parsed = z
      .object({
        globalDailyQuota: z.number().int().min(0).max(200),
        configQuotas: z.array(
          z.object({
            configId: z.string(),
            dailyQuota: z.number().int().min(0).max(200),
          })
        ),
      })
      .safeParse(body);

    if (!parsed.success) return c.json({ error: 'Nilai kuota harian tidak valid.' }, 400);

    const profile = await loadProfile(db, ws);
    const now = new Date().toISOString();
    await db
      .update(schema.profiles)
      .set({ globalDailyQuota: parsed.data.globalDailyQuota, updatedAt: now })
      .where(eq(schema.profiles.id, profile.id));

    for (const cq of parsed.data.configQuotas) {
      await db
        .update(schema.searchConfigs)
        .set({ dailyQuota: cq.dailyQuota, updatedAt: now })
        .where(
          and(eq(schema.searchConfigs.workspace, ws), eq(schema.searchConfigs.id, cq.configId))
        );
    }

    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    return c.json(await getWorkspaceSnapshot(db, ws, authed, env));
  });

  // Create search config (FR-02, FR-18, FR-19, FR-20, FR-21)
  const configBodySchema = z.object({
    name: z.string().min(1).max(100),
    location: z.string().min(1).max(120),
    workModes: z.array(z.enum(['remote', 'hybrid', 'onsite', 'unknown'])).min(1),
    requiredSkills: z.array(z.string()).default([]),
    preferredSkills: z.array(z.string()).default([]),
    excludedSkills: z.array(z.string()).default([]),
    excludedCompanies: z.array(z.string()).default([]),
    acceptedLevels: z.array(z.enum(['fresh_graduate', 'junior', 'mid', 'senior', 'unknown'])).default(['fresh_graduate', 'junior']),
    excludedLevels: z.array(z.enum(['fresh_graduate', 'junior', 'mid', 'senior', 'unknown'])).default(['senior']),
    salaryMin: z.number().int().nonnegative().nullable().optional(),
    emptySalaryPolicy: z.enum(['skip', 'review', 'continue']).default('continue'),
    experienceToleranceMonths: z.number().int().min(0).max(60).default(6),
    companyLimitCount: z.number().int().min(1).max(20).default(1),
    companyLimitDays: z.number().int().min(1).max(90).default(7),
    reviewThreshold: z.number().int(),
    priorityThreshold: z.number().int(),
    dailyQuota: z.number().int().min(0).max(100),
    priorityOrder: z.number().int().min(1).max(99).optional(),
    packageName: z.string().optional(),
    language: z.enum(['id', 'en']).default('id'),
    mode: z.enum(['simulation', 'hybrid']).default('simulation'),
    enabled: z.boolean().default(true),
  });

  app.post('/api/w/:workspace/configs', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const env = getEnv();
    const db = getDb(env);
    await ensureWorkspaceSeeded(db, ws);

    const body = await c.req.json().catch(() => ({}));
    const parsed = configBodySchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Data aturan pencarian belum lengkap atau tidak valid.' }, 400);
    }

    const thresholdErr = validateThresholds(
      parsed.data.reviewThreshold,
      parsed.data.priorityThreshold
    );
    if (thresholdErr) {
      return c.json({ error: thresholdErr }, 400);
    }

    const existing = await db
      .select()
      .from(schema.searchConfigs)
      .where(eq(schema.searchConfigs.workspace, ws));
    const now = new Date().toISOString();
    const id = uid('cfg');

    await db.insert(schema.searchConfigs).values({
      id,
      workspace: ws,
      name: parsed.data.name.trim(),
      targetRolesJson: JSON.stringify([parsed.data.name.trim()]),
      synonymsJson: JSON.stringify([]),
      acceptedLevelsJson: JSON.stringify(parsed.data.acceptedLevels),
      excludedLevelsJson: JSON.stringify(parsed.data.excludedLevels),
      location: parsed.data.location.trim(),
      workModesJson: JSON.stringify(parsed.data.workModes),
      contractTypesJson: JSON.stringify(['Penuh waktu', 'Kontrak']),
      requiredSkillsJson: JSON.stringify(parsed.data.requiredSkills),
      preferredSkillsJson: JSON.stringify(parsed.data.preferredSkills),
      excludedSkillsJson: JSON.stringify(parsed.data.excludedSkills),
      excludedCompaniesJson: JSON.stringify(parsed.data.excludedCompanies),
      salaryMin: parsed.data.salaryMin ?? null,
      salaryCurrency: 'IDR',
      salaryPeriod: 'monthly',
      emptySalaryPolicy: parsed.data.emptySalaryPolicy,
      experienceToleranceMonths: parsed.data.experienceToleranceMonths,
      companyLimitCount: parsed.data.companyLimitCount,
      companyLimitDays: parsed.data.companyLimitDays,
      reviewThreshold: parsed.data.reviewThreshold,
      priorityThreshold: parsed.data.priorityThreshold,
      dailyQuota: parsed.data.dailyQuota,
      priorityOrder: parsed.data.priorityOrder ?? existing.length + 1,
      packageName: parsed.data.packageName?.trim() || `Paket ${parsed.data.name.trim()}`,
      language: parsed.data.language,
      mode: parsed.data.mode,
      enabled: parsed.data.enabled ? 1 : 0,
      sourcesJson: JSON.stringify(['linkedin', 'glints']),
      createdAt: now,
      updatedAt: now,
    });

    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    return c.json(await getWorkspaceSnapshot(db, ws, authed, env), 201);
  });

  // Update search config (or toggle enabled independently - FR-13)
  app.put('/api/w/:workspace/configs/:id', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const id = c.req.param('id');
    const env = getEnv();
    const db = getDb(env);

    const existingRows = await db
      .select()
      .from(schema.searchConfigs)
      .where(and(eq(schema.searchConfigs.workspace, ws), eq(schema.searchConfigs.id, id)))
      .limit(1);
    if (!existingRows.length) return c.json({ error: 'Konfigurasi tidak ditemukan.' }, 404);

    const body = await c.req.json().catch(() => ({}));
    const parsed = configBodySchema.partial().safeParse(body);
    if (!parsed.success) return c.json({ error: 'Perubahan konfigurasi tidak valid.' }, 400);

    const nextReview = parsed.data.reviewThreshold ?? existingRows[0].reviewThreshold;
    const nextPriority = parsed.data.priorityThreshold ?? existingRows[0].priorityThreshold;
    const thresholdErr = validateThresholds(nextReview, nextPriority);
    if (thresholdErr) return c.json({ error: thresholdErr }, 400);

    const now = new Date().toISOString();
    await db
      .update(schema.searchConfigs)
      .set({
        name: parsed.data.name?.trim() ?? existingRows[0].name,
        location: parsed.data.location?.trim() ?? existingRows[0].location,
        workModesJson: parsed.data.workModes
          ? JSON.stringify(parsed.data.workModes)
          : existingRows[0].workModesJson,
        requiredSkillsJson: parsed.data.requiredSkills
          ? JSON.stringify(parsed.data.requiredSkills)
          : existingRows[0].requiredSkillsJson,
        preferredSkillsJson: parsed.data.preferredSkills
          ? JSON.stringify(parsed.data.preferredSkills)
          : existingRows[0].preferredSkillsJson,
        excludedSkillsJson: parsed.data.excludedSkills
          ? JSON.stringify(parsed.data.excludedSkills)
          : existingRows[0].excludedSkillsJson,
        excludedCompaniesJson: parsed.data.excludedCompanies
          ? JSON.stringify(parsed.data.excludedCompanies)
          : existingRows[0].excludedCompaniesJson,
        acceptedLevelsJson: parsed.data.acceptedLevels
          ? JSON.stringify(parsed.data.acceptedLevels)
          : existingRows[0].acceptedLevelsJson,
        excludedLevelsJson: parsed.data.excludedLevels
          ? JSON.stringify(parsed.data.excludedLevels)
          : existingRows[0].excludedLevelsJson,
        salaryMin:
          parsed.data.salaryMin !== undefined ? parsed.data.salaryMin : existingRows[0].salaryMin,
        emptySalaryPolicy: parsed.data.emptySalaryPolicy ?? existingRows[0].emptySalaryPolicy,
        experienceToleranceMonths:
          parsed.data.experienceToleranceMonths ?? existingRows[0].experienceToleranceMonths,
        companyLimitCount: parsed.data.companyLimitCount ?? existingRows[0].companyLimitCount,
        companyLimitDays: parsed.data.companyLimitDays ?? existingRows[0].companyLimitDays,
        reviewThreshold: nextReview,
        priorityThreshold: nextPriority,
        dailyQuota: parsed.data.dailyQuota ?? existingRows[0].dailyQuota,
        priorityOrder: parsed.data.priorityOrder ?? existingRows[0].priorityOrder,
        packageName: parsed.data.packageName?.trim() ?? existingRows[0].packageName,
        language: parsed.data.language ?? existingRows[0].language,
        mode: parsed.data.mode ?? existingRows[0].mode,
        enabled:
          parsed.data.enabled !== undefined
            ? parsed.data.enabled
              ? 1
              : 0
            : existingRows[0].enabled,
        updatedAt: now,
      })
      .where(eq(schema.searchConfigs.id, id));

    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    return c.json(await getWorkspaceSnapshot(db, ws, authed, env));
  });

  // Add manual job (supports auto 4-component score OR optional simulation score override + dedupe)
  app.post('/api/w/:workspace/jobs', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const env = getEnv();
    const db = getDb(env);
    await ensureWorkspaceSeeded(db, ws);

    const body = await c.req.json().catch(() => ({}));
    const parsed = z
      .object({
        title: z.string().min(2).max(120),
        company: z.string().min(1).max(120),
        location: z.string().min(1).max(120).default('Remote'),
        workMode: z.enum(['remote', 'hybrid', 'onsite', 'unknown']).optional(),
        countryScope: z.enum(['indonesia', 'global', 'other', 'unknown']).optional(),
        level: z.enum(['fresh_graduate', 'junior', 'mid', 'senior', 'unknown']).default('junior'),
        primarySource: z.enum(['linkedin', 'glints', 'manual']).default('linkedin'),
        configId: z.string().nullable().optional(),
        manualScoreOverride: z.number().int().min(0).max(100).nullable().optional(),
        requiredSkills: z.array(z.string()).default([]),
        description: z.string().default(''),
        applyUrl: z.string().nullable().optional(),
        companyJobId: z.string().nullable().optional(),
        salaryMin: z.number().int().nullable().optional(),
        salaryMax: z.number().int().nullable().optional(),
        requiredExpMonths: z.number().int().nullable().optional(),
        preferredExpMonths: z.number().int().nullable().optional(),
      })
      .safeParse(body);

    if (!parsed.success) {
      return c.json({ error: 'Posisi dan perusahaan wajib diisi.' }, 400);
    }

    const existingJobs = await db.select().from(schema.jobs).where(eq(schema.jobs.workspace, ws));
    const dup = findDuplicateJob(
      {
        title: parsed.data.title,
        company: parsed.data.company,
        companyJobId: parsed.data.companyJobId,
        applyUrl: parsed.data.applyUrl,
        primarySource: parsed.data.primarySource,
      },
      existingJobs.map((j) => ({
        id: j.id,
        title: j.title,
        company: j.company,
        companyKey: j.companyKey,
        sourceJobId: j.sourceJobId,
        companyJobId: j.companyJobId,
        applyUrl: j.applyUrl,
        primarySource: j.primarySource as DiscoverySource,
      }))
    );

    const now = new Date().toISOString();

    if (dup.kind === 'exact' && dup.matchedJobId) {
      const target = existingJobs.find((j) => j.id === dup.matchedJobId)!;
      const merged = Array.from(
        new Set([...(JSON.parse(target.sourcesJson) as string[]), parsed.data.primarySource])
      );
      await db
        .update(schema.jobs)
        .set({ sourcesJson: JSON.stringify(merged), updatedAt: now })
        .where(eq(schema.jobs.id, target.id));

      const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
      const snapshot = await getWorkspaceSnapshot(db, ws, authed, env);
      return c.json({ ...snapshot, deduplicated: true, duplicateReason: dup.reason });
    }

    const companyKey = normalizeCompanyKey(parsed.data.company);
    const locLower = parsed.data.location.toLowerCase();
    const inferredWorkMode: WorkMode =
      parsed.data.workMode ??
      (locLower.includes('remote') ? 'remote' : locLower.includes('hybrid') ? 'hybrid' : 'hybrid');
    const inferredCountry: CountryScope =
      parsed.data.countryScope ??
      (locLower.includes('indonesia') ||
      locLower.includes('jakarta') ||
      locLower.includes('semarang') ||
      locLower.includes('bandung')
        ? 'indonesia'
        : locLower.includes('remote')
          ? 'indonesia'
          : 'indonesia');

    const logoKey = [
      'gojek',
      'traveloka',
      'xendit',
      'tokopedia',
      'dana',
      'bukalapak',
      'linear',
      'vercel',
    ].includes(companyKey)
      ? companyKey
      : 'default';

    const jobId = uid('job');
    await db.insert(schema.jobs).values({
      id: jobId,
      workspace: ws,
      title: parsed.data.title.trim(),
      company: parsed.data.company.trim(),
      companyKey,
      location: parsed.data.location.trim(),
      workMode: inferredWorkMode,
      countryScope: inferredCountry,
      level: parsed.data.level,
      description:
        parsed.data.description.trim() ||
        `Lowongan ${parsed.data.title.trim()} di ${parsed.data.company.trim()} (${parsed.data.location.trim()}).`,
      descriptionComplete: 1,
      requiredSkillsJson: JSON.stringify(
        parsed.data.requiredSkills.length > 0 ? parsed.data.requiredSkills : ['React', 'JavaScript']
      ),
      preferredSkillsJson: JSON.stringify([]),
      requiredExpMonths: parsed.data.requiredExpMonths ?? null,
      preferredExpMonths: parsed.data.preferredExpMonths ?? null,
      salaryMin: parsed.data.salaryMin ?? null,
      salaryMax: parsed.data.salaryMax ?? null,
      salaryCurrency: 'IDR',
      salaryPeriod: 'monthly',
      sourceJobId: null,
      companyJobId: parsed.data.companyJobId ?? null,
      applyUrl: parsed.data.applyUrl ?? null,
      channelCapability: ws === 'demo' ? 'simulation' : 'manual',
      primarySource: parsed.data.primarySource,
      sourcesJson: JSON.stringify([parsed.data.primarySource]),
      isClosed: 0,
      isReopened: 0,
      suspectedDuplicateOf: dup.kind === 'suspected' ? dup.matchedJobId : null,
      logoKey,
      manualScoreOverride: parsed.data.manualScoreOverride ?? null,
      createdAt: now,
      updatedAt: now,
    });

    await evaluateAndUpsertPackage(db, ws, jobId, env, {
      preferredConfigId: parsed.data.configId ?? null,
      forceReviewReady: true,
    });

    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    const snapshot = await getWorkspaceSnapshot(db, ws, authed, env);
    return c.json({ ...snapshot, createdJobId: jobId }, 201);
  });

  // Complete missing job data (04 · Lengkapi data -> FR-07 re-evaluate!)
  app.post('/api/w/:workspace/jobs/:jobId/complete-data', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const jobId = c.req.param('jobId');
    const env = getEnv();
    const db = getDb(env);

    const body = await c.req.json().catch(() => ({}));
    const parsed = z
      .object({
        countryScope: z.enum(['indonesia', 'global', 'other']).optional(),
        description: z.string().optional(),
        salaryMin: z.number().int().nullable().optional(),
        level: z.enum(['fresh_graduate', 'junior', 'mid', 'senior']).optional(),
        selectedConfigId: z.string().optional(),
      })
      .safeParse(body);

    if (!parsed.success) return c.json({ error: 'Data pelengkap tidak valid.' }, 400);

    const jobRows = await db
      .select()
      .from(schema.jobs)
      .where(and(eq(schema.jobs.workspace, ws), eq(schema.jobs.id, jobId)))
      .limit(1);
    if (!jobRows.length) return c.json({ error: 'Lowongan tidak ditemukan.' }, 404);

    const now = new Date().toISOString();
    await db
      .update(schema.jobs)
      .set({
        countryScope: parsed.data.countryScope ?? jobRows[0].countryScope,
        description: parsed.data.description?.trim() || jobRows[0].description,
        descriptionComplete:
          parsed.data.description && parsed.data.description.trim().length > 0
            ? 1
            : jobRows[0].descriptionComplete,
        salaryMin: parsed.data.salaryMin !== undefined ? parsed.data.salaryMin : jobRows[0].salaryMin,
        level: parsed.data.level ?? jobRows[0].level,
        updatedAt: now,
      })
      .where(eq(schema.jobs.id, jobId));

    await evaluateAndUpsertPackage(db, ws, jobId, env, {
      preferredConfigId: parsed.data.selectedConfigId ?? null,
      preserveApprovals: true,
      forceReviewReady: true,
    });

    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    return c.json(await getWorkspaceSnapshot(db, ws, authed, env));
  });

  // Skip job manually
  app.post('/api/w/:workspace/jobs/:jobId/skip', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const jobId = c.req.param('jobId');
    const env = getEnv();
    const db = getDb(env);
    const now = new Date().toISOString();

    await db
      .update(schema.jobPackages)
      .set({
        selectionStatus: 'skipped',
        actionKind: 'skipped',
        reasonsJson: JSON.stringify(['Dilewati secara manual oleh pengguna.']),
        updatedAt: now,
      })
      .where(and(eq(schema.jobPackages.workspace, ws), eq(schema.jobPackages.jobId, jobId)));

    await syncNotificationForJob(db, ws, jobId, 'skipped', 'Dilewati', false);
    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    return c.json(await getWorkspaceSnapshot(db, ws, authed, env));
  });

  // Review / save / approve CV, Letter, or Answer draft (05, 06, 07 -> FR-12, FR-14, FR-23, FR-24)
  app.post('/api/w/:workspace/jobs/:jobId/review', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const jobId = c.req.param('jobId');
    const env = getEnv();
    const db = getDb(env);

    const body = await c.req.json().catch(() => ({}));
    const parsed = z
      .object({
        itemType: z.enum(['cv', 'letter', 'answer']),
        text: z.string().min(1),
        approve: z.boolean(),
        saveToAnswerBank: z.enum(['none', 'once', 'reusable']).optional(),
      })
      .safeParse(body);

    if (!parsed.success) return c.json({ error: 'Isi draf tidak boleh kosong.' }, 400);

    const pkgRows = await db
      .select()
      .from(schema.jobPackages)
      .where(and(eq(schema.jobPackages.workspace, ws), eq(schema.jobPackages.jobId, jobId)))
      .limit(1);
    if (!pkgRows.length) return c.json({ error: 'Paket lamaran tidak ditemukan.' }, 404);

    const pkg = pkgRows[0];
    const profile = await loadProfile(db, ws);
    const now = new Date().toISOString();

    const nextCvText = parsed.data.itemType === 'cv' ? parsed.data.text : pkg.cvDraftText;
    const nextLetterText =
      parsed.data.itemType === 'letter' ? parsed.data.text : pkg.letterDraftText;
    const nextAnswerText =
      parsed.data.itemType === 'answer' ? parsed.data.text : pkg.answerDraftText;

    // Audit claims against verified profile facts (FR-14)
    const claimsAudit = auditDraftClaims(`${nextCvText}\n${nextLetterText}\n${nextAnswerText}`, profile);
    const hasUnverifiedClaim = claimsAudit.some((item) => !item.verified);

    if (parsed.data.approve && hasUnverifiedClaim) {
      return c.json(
        {
          error:
            'Draf mengandung klaim tanpa bukti pada profil terverifikasi. Hapus klaim tersebut atau verifikasi di profil terlebih dahulu.',
          claimsAudit,
        },
        400
      );
    }

    // If user edits text without approving, invalidate approval on that item (FR-12, FR-24)
    const nextCvApproved =
      parsed.data.itemType === 'cv' ? (parsed.data.approve ? 1 : 0) : pkg.cvApproved;
    const nextLetterApproved =
      parsed.data.itemType === 'letter' ? (parsed.data.approve ? 1 : 0) : pkg.letterApproved;
    const nextAnswerApproved =
      parsed.data.itemType === 'answer' ? (parsed.data.approve ? 1 : 0) : pkg.answerApproved;

    const allReviewed =
      nextCvApproved === 1 &&
      (pkg.letterRequired !== 1 || nextLetterApproved === 1) &&
      (pkg.answerRequired !== 1 || nextAnswerApproved === 1);

    const nextDelivery = allReviewed ? 'ready' : 'needs_review';
    const nextSelection = pkg.selectionStatus === 'new' ? 'prioritized' : pkg.selectionStatus;

    const derived = deriveJobActionState({
      selectionStatus: nextSelection as 'new' | 'prioritized' | 'needs_info' | 'skipped',
      deliveryStatus: nextDelivery,
      recruitmentStatus: pkg.recruitmentStatus,
      missingFields: JSON.parse(pkg.missingFieldsJson || '[]'),
      conflictConfigIds: JSON.parse(pkg.conflictConfigIdsJson || '[]'),
      cvApproved: nextCvApproved === 1,
      cvNeedsReReview: false,
      letterRequired: pkg.letterRequired === 1,
      letterApproved: nextLetterApproved === 1,
      answerRequired: pkg.answerRequired === 1,
      answerApproved: nextAnswerApproved === 1,
      hasUnverifiedClaim,
    });

    await db
      .update(schema.jobPackages)
      .set({
        selectionStatus: nextSelection,
        deliveryStatus: nextDelivery,
        actionKind: derived.actionKind,
        cvDraftText: nextCvText,
        cvApproved: nextCvApproved,
        cvVersionRef: parsed.data.itemType === 'cv' ? profile.cvVersion : pkg.cvVersionRef,
        cvNeedsReReview: parsed.data.itemType === 'cv' ? 0 : pkg.cvNeedsReReview,
        letterDraftText: nextLetterText,
        letterApproved: nextLetterApproved,
        answerDraftText: nextAnswerText,
        answerApproved: nextAnswerApproved,
        claimsAuditJson: JSON.stringify(claimsAudit),
        updatedAt: now,
      })
      .where(eq(schema.jobPackages.id, pkg.id));

    // FR-23: Separate action to save answer into Answer Bank (only when explicitly chosen & approved)
    if (
      parsed.data.itemType === 'answer' &&
      parsed.data.approve &&
      parsed.data.saveToAnswerBank &&
      parsed.data.saveToAnswerBank !== 'none'
    ) {
      const ctx = pkg.answerContextJson ? JSON.parse(pkg.answerContextJson) : {};
      await db.insert(schema.answerBank).values({
        id: uid('ans'),
        workspace: ws,
        questionPattern: pkg.answerQuestion || 'Mengapa tertarik dengan posisi ini?',
        category: ctx.category || 'motivation',
        language: ctx.language || 'id',
        currency: ctx.currency || null,
        period: ctx.period || 'none',
        answerText: parsed.data.text.trim(),
        origin: 'ai_verified',
        scope: parsed.data.saveToAnswerBank,
        revoked: 0,
        version: 1,
        createdAt: now,
        updatedAt: now,
      });
    }

    await syncNotificationForJob(db, ws, jobId, derived.actionKind, derived.statusLabel, derived.needsAction);
    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    return c.json(await getWorkspaceSnapshot(db, ws, authed, env));
  });

  // Apply / Simulate send / Manual confirm / Cancel (08 · Siap dilamar -> FR-08, FR-09, FR-10, FR-21, FR-25, FR-32)
  app.post('/api/w/:workspace/jobs/:jobId/apply', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const jobId = c.req.param('jobId');
    const env = getEnv();
    const db = getDb(env);

    const body = await c.req.json().catch(() => ({}));
    const parsed = z
      .object({
        mode: z
          .enum([
            'simulation',
            'manual_start',
            'manual_confirm',
            'manual_cancel',
            'simulate_disconnect',
          ])
          .default('simulation'),
        proofNote: z.string().optional(),
      })
      .safeParse(body);

    if (!parsed.success) return c.json({ error: 'Mode pengiriman tidak valid.' }, 400);

    const res = await executeApplicationSend(db, ws, jobId, parsed.data);
    if (!res.ok) {
      return c.json({ error: res.error }, 409);
    }

    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    const snapshot = await getWorkspaceSnapshot(db, ws, authed, env);
    return c.json({ ...snapshot, applicationId: res.applicationId, deliveryStatus: res.deliveryStatus });
  });

  // Update recruitment status (10 · Status lamaran -> FR-11)
  app.put('/api/w/:workspace/jobs/:jobId/recruitment-status', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const jobId = c.req.param('jobId');
    const env = getEnv();
    const db = getDb(env);

    const body = await c.req.json().catch(() => ({}));
    const parsed = z
      .object({
        recruitmentStatus: z.enum([
          'none',
          'received',
          'technical_test',
          'interview',
          'offer',
          'rejected',
          'withdrawn',
        ]),
        proofNote: z.string().optional(),
      })
      .safeParse(body);

    if (!parsed.success) return c.json({ error: 'Status rekrutmen tidak valid.' }, 400);

    const now = new Date().toISOString();
    await db
      .update(schema.jobPackages)
      .set({
        recruitmentStatus: parsed.data.recruitmentStatus,
        updatedAt: now,
      })
      .where(and(eq(schema.jobPackages.workspace, ws), eq(schema.jobPackages.jobId, jobId)));

    const apps = await db
      .select()
      .from(schema.applications)
      .where(and(eq(schema.applications.workspace, ws), eq(schema.applications.jobId, jobId)));
    if (apps.length > 0) {
      const latest = apps[apps.length - 1];
      await db
        .update(schema.applications)
        .set({
          recruitmentStatus: parsed.data.recruitmentStatus,
          proofText: parsed.data.proofNote?.trim() || latest.proofText,
          updatedAt: now,
        })
        .where(eq(schema.applications.id, latest.id));
    }

    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    return c.json(await getWorkspaceSnapshot(db, ws, authed, env));
  });

  // Answer Bank CRUD (FR-06, FR-23)
  app.post('/api/w/:workspace/answer-bank', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const env = getEnv();
    const db = getDb(env);
    const body = await c.req.json().catch(() => ({}));
    const parsed = z
      .object({
        questionPattern: z.string().min(2),
        category: z.enum(['motivation', 'experience_years', 'salary', 'availability', 'location', 'general']),
        language: z.enum(['id', 'en']).default('id'),
        currency: z.string().nullable().optional(),
        period: z.enum(['monthly', 'yearly', 'none']).default('none'),
        answerText: z.string().min(1),
        scope: z.enum(['reusable', 'once']).default('reusable'),
      })
      .safeParse(body);

    if (!parsed.success) return c.json({ error: 'Data bank jawaban tidak valid.' }, 400);

    const now = new Date().toISOString();
    await db.insert(schema.answerBank).values({
      id: uid('ans'),
      workspace: ws,
      questionPattern: parsed.data.questionPattern.trim(),
      category: parsed.data.category,
      language: parsed.data.language,
      currency: parsed.data.currency ?? null,
      period: parsed.data.period,
      answerText: parsed.data.answerText.trim(),
      origin: 'user',
      scope: parsed.data.scope,
      revoked: 0,
      version: 1,
      createdAt: now,
      updatedAt: now,
    });

    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    return c.json(await getWorkspaceSnapshot(db, ws, authed, env), 201);
  });

  app.post('/api/w/:workspace/answer-bank/:id/revoke', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const id = c.req.param('id');
    const env = getEnv();
    const db = getDb(env);
    await db
      .update(schema.answerBank)
      .set({ revoked: 1, updatedAt: new Date().toISOString() })
      .where(and(eq(schema.answerBank.workspace, ws), eq(schema.answerBank.id, id)));

    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    return c.json(await getWorkspaceSnapshot(db, ws, authed, env));
  });

  // Modul 3: Queue verified HR email into Gmail Outbox
  app.post('/api/w/:workspace/jobs/:jobId/queue-email', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const jobId = c.req.param('jobId');
    const env = getEnv();
    const db = getDb(env);

    const body = await c.req.json().catch(() => ({}));
    const parsed = z
      .object({
        toEmail: z.string().email().optional(),
        subject: z.string().optional(),
        bodyText: z.string().optional(),
      })
      .safeParse(body);
    if (!parsed.success) return c.json({ error: 'Alamat email HR tidak valid.' }, 400);

    const res = await queueHrEmailSend(db, ws, jobId, parsed.data);
    if (!res.ok) return c.json({ error: res.error }, 409);

    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    const snapshot = await getWorkspaceSnapshot(db, ws, authed, env);
    return c.json({ ...snapshot, outboxId: res.outboxId, applicationId: res.applicationId });
  });

  // Modul 3: Batch approve reviewed drafts (after user explicitly checks them in batch review)
  app.post('/api/w/:workspace/jobs/batch-approve', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const env = getEnv();
    const db = getDb(env);

    const body = await c.req.json().catch(() => ({}));
    const parsed = z
      .object({
        jobIds: z.array(z.string().min(1)).min(1).max(20),
        confirmedReviewed: z.literal(true),
        queueHrEmails: z.boolean().default(false),
      })
      .safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Pilih minimal satu lowongan dan centang konfirmasi tinjauan.' }, 400);
    }

    const profile = await loadProfile(db, ws);
    const now = new Date().toISOString();
    const approvedIds: string[] = [];
    const queuedOutboxIds: string[] = [];
    const skippedReasons: Array<{ jobId: string; reason: string }> = [];

    for (const jobId of parsed.data.jobIds) {
      const pkgRows = await db
        .select()
        .from(schema.jobPackages)
        .where(and(eq(schema.jobPackages.workspace, ws), eq(schema.jobPackages.jobId, jobId)))
        .limit(1);
      if (!pkgRows.length) continue;

      const pkg = pkgRows[0];
      const claims = auditDraftClaims(
        `${pkg.cvDraftText}\n${pkg.letterDraftText}\n${pkg.answerDraftText}`,
        profile
      );
      if (claims.some((cl) => !cl.verified)) {
        skippedReasons.push({ jobId, reason: 'Mengandung klaim tanpa bukti terverifikasi.' });
        continue;
      }

      await db
        .update(schema.jobPackages)
        .set({
          selectionStatus: pkg.selectionStatus === 'new' ? 'prioritized' : pkg.selectionStatus,
          deliveryStatus: 'ready',
          actionKind: 'ready_to_apply',
          cvApproved: 1,
          cvVersionRef: profile.cvVersion,
          cvNeedsReReview: 0,
          letterApproved: 1,
          answerApproved: 1,
          claimsAuditJson: JSON.stringify(claims),
          updatedAt: now,
        })
        .where(eq(schema.jobPackages.id, pkg.id));
      await syncNotificationForJob(db, ws, jobId, 'ready_to_apply', 'Siap dilamar', true);
      approvedIds.push(jobId);

      if (parsed.data.queueHrEmails && ws === 'private') {
        const qRes = await queueHrEmailSend(db, ws, jobId);
        if (qRes.ok && qRes.outboxId) {
          queuedOutboxIds.push(qRes.outboxId);
        }
      }
    }

    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    const snapshot = await getWorkspaceSnapshot(db, ws, authed, env);
    return c.json({ ...snapshot, approvedIds, queuedOutboxIds, skippedReasons });
  });

  // Modul 2: Chrome Extension 1-click Job Clip (captures full JD from open browser tab + AI screening)
  app.post('/api/w/:workspace/jobs/clip', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const env = getEnv();
    const db = getDb(env);
    await ensureWorkspaceSeeded(db, ws);

    const body = await c.req.json().catch(() => ({}));
    const parsed = z
      .object({
        title: z.string().min(2).max(160),
        company: z.string().min(1).max(140),
        location: z.string().default('Indonesia'),
        applyUrl: z.string().min(5),
        description: z.string().default(''),
        source: z.enum(['linkedin', 'glints', 'manual']).default('manual'),
      })
      .safeParse(body);
    if (!parsed.success) return c.json({ error: 'Data halaman lowongan belum lengkap.' }, 400);

    const extracted = await extractJobRequirementsWithAi(db, ws, env, {
      title: parsed.data.title,
      company: parsed.data.company,
      location: parsed.data.location,
      description: parsed.data.description,
    });

    const res = await importEmailNotification(db, ws, env, {
      source: parsed.data.source,
      messageId: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      subject: `Clip: ${parsed.data.title}`,
      bodyText: parsed.data.description,
      structuredItems: [
        {
          title: parsed.data.title,
          company: parsed.data.company,
          location: parsed.data.location,
          applyUrl: parsed.data.applyUrl,
          description: parsed.data.description,
          hrEmail: extracted.hrEmail ?? undefined,
          hrEmailSubject: extracted.hrEmailSubject ?? undefined,
        },
      ],
    });

    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    const snapshot = await getWorkspaceSnapshot(db, ws, authed, env);
    const clippedJob = res.jobIds[0]
      ? snapshot.jobs.find((j) => j.id === res.jobIds[0]) ?? null
      : snapshot.jobs.find((j) => j.applyUrl === parsed.data.applyUrl) ?? null;

    return c.json({
      ok: true,
      deduplicated: res.duplicateCount > 0 && res.importedCount === 0,
      job: clippedJob,
      extracted,
    });
  });

  // Modul 2: Chrome Extension Smart Autofill payload (profile + approved package + answer bank)
  app.get('/api/w/:workspace/autofill', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const urlParam = c.req.query('url') || '';
    const env = getEnv();
    const db = getDb(env);
    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    const snapshot = await getWorkspaceSnapshot(db, ws, authed, env);

    const matchedJob =
      (urlParam
        ? snapshot.jobs.find((j) => j.applyUrl && urlParam.toLowerCase().includes(j.applyUrl.toLowerCase().split('?')[0]))
        : null) ?? null;

    return c.json({
      profile: {
        displayName: snapshot.profile.displayName,
        email: snapshot.profile.email,
        phone: snapshot.profile.phone,
        location: snapshot.profile.location,
        linkedinUrl: snapshot.profile.linkedinUrl,
        githubUrl: snapshot.profile.githubUrl,
        portfolioUrl: snapshot.profile.portfolioUrl,
        cvSummary: snapshot.profile.cvSummary,
      },
      matchedJob: matchedJob
        ? {
            id: matchedJob.id,
            title: matchedJob.title,
            company: matchedJob.company,
            score: matchedJob.score,
            statusLabel: matchedJob.statusLabel,
            cvApproved: matchedJob.cvApproved,
            cvDraftText: matchedJob.cvApproved ? matchedJob.cvDraftText : snapshot.profile.cvSummary,
            letterDraftText: matchedJob.letterApproved ? matchedJob.letterDraftText : '',
            answerDraftText: matchedJob.answerApproved ? matchedJob.answerDraftText : '',
            hrEmail: matchedJob.hrEmail,
          }
        : null,
      answerBank: snapshot.answerBank.filter((a) => !a.revoked && a.scope === 'reusable'),
    });
  });

  // Modul 2: Chrome Extension on-demand grounded AI answer for an unknown form question
  app.post('/api/w/:workspace/autofill/answer', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const env = getEnv();
    const db = getDb(env);
    const body = await c.req.json().catch(() => ({}));
    const parsed = z
      .object({
        question: z.string().min(3).max(500),
        jobTitle: z.string().default('Posisi yang dilamar'),
        company: z.string().default('Perusahaan'),
      })
      .safeParse(body);
    if (!parsed.success) return c.json({ error: 'Pertanyaan tidak valid.' }, 400);

    const profile = await loadProfile(db, ws);
    const res = await generateCustomFormAnswerWithAi(db, ws, env, {
      profile,
      jobTitle: parsed.data.jobTitle,
      company: parsed.data.company,
      question: parsed.data.question,
    });
    return c.json(res);
  });

  // Modul 2 v2: Batch AI + Answer Bank resolution for all open-ended questions on a job form
  app.post('/api/w/:workspace/autofill/answers-batch', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const env = getEnv();
    const db = getDb(env);
    const body = await c.req.json().catch(() => ({}));
    const parsed = z
      .object({
        jobTitle: z.string().default('Posisi yang dilamar'),
        company: z.string().default('Perusahaan'),
        questions: z
          .array(
            z.object({
              fieldId: z.string(),
              question: z.string().min(2).max(500),
            })
          )
          .min(1)
          .max(10),
      })
      .safeParse(body);
    if (!parsed.success) return c.json({ error: 'Daftar pertanyaan tidak valid.' }, 400);

    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    const snapshot = await getWorkspaceSnapshot(db, ws, authed, env);
    const results: Array<{ fieldId: string; question: string; answer: string; source: 'bank' | 'ai' }> =
      [];

    for (const q of parsed.data.questions) {
      const qLower = q.question.toLowerCase();
      const category = /gaji|salary|kompensasi/.test(qLower)
        ? 'salary'
        : /mulai|start|notice|availability/.test(qLower)
          ? 'availability'
          : /pengalaman|experience|tahun|years/.test(qLower)
            ? 'experience_years'
            : /mengapa|why|tertarik|motivation/.test(qLower)
              ? 'motivation'
              : 'general';
      const language = /\b(why|what|how|tell|describe|salary|notice|experience|your)\b/i.test(
        q.question
      )
        ? 'en'
        : 'id';

      const bankMatch = matchAnswerBank(
        q.question,
        {
          category,
          language,
          currency: category === 'salary' ? 'IDR' : undefined,
          period: category === 'salary' ? 'monthly' : 'none',
        },
        snapshot.answerBank
      );

      if (bankMatch) {
        results.push({
          fieldId: q.fieldId,
          question: q.question,
          answer: bankMatch.answerText,
          source: 'bank',
        });
      } else {
        const aiRes = await generateCustomFormAnswerWithAi(db, ws, env, {
          profile: snapshot.profile,
          jobTitle: parsed.data.jobTitle,
          company: parsed.data.company,
          question: q.question,
        });
        results.push({
          fieldId: q.fieldId,
          question: q.question,
          answer: aiRes.answer,
          source: 'ai',
        });
      }
    }

    return c.json({ answers: results });
  });

  // Modul 2 v2: Batch clip listing cards from Glints / LinkedIn / web loker search results
  app.post('/api/w/:workspace/jobs/clip-batch', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const env = getEnv();
    const db = getDb(env);
    await ensureWorkspaceSeeded(db, ws);

    const body = await c.req.json().catch(() => ({}));
    const parsed = z
      .object({
        source: z.enum(['linkedin', 'glints', 'manual']).default('manual'),
        items: z
          .array(
            z.object({
              title: z.string().min(2).max(160),
              company: z.string().min(1).max(140),
              location: z.string().default('Indonesia'),
              applyUrl: z.string().min(5),
              description: z.string().default(''),
            })
          )
          .min(1)
          .max(25),
      })
      .safeParse(body);
    if (!parsed.success) return c.json({ error: 'Daftar lowongan halaman tidak valid.' }, 400);

    const res = await importEmailNotification(db, ws, env, {
      source: parsed.data.source,
      messageId: `clip-batch-${Date.now()}`,
      subject: `Batch Clip (${parsed.data.items.length} loker)`,
      bodyText: '',
      structuredItems: parsed.data.items,
    });

    return c.json({
      ok: true,
      importedCount: res.importedCount,
      duplicateCount: res.duplicateCount,
      jobIds: res.jobIds,
    });
  });

  // Real binary ATS-friendly CV PDF download (for Chrome Extension <input type="file"> auto-attach & dashboard download)
  app.get('/api/w/:workspace/profile/cv.pdf', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const env = getEnv();
    const db = getDb(env);
    const profile = await loadProfile(db, ws);
    const bytes = generateAtsCvPdfBytes({ profile });
    const safeName = `CV_${profile.displayName.replace(/[^a-z0-9]+/gi, '_')}.pdf`;
    return new Response(bytes as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${safeName}"`,
        'Cache-Control': 'no-store',
      },
    });
  });

  app.get('/api/w/:workspace/jobs/:jobId/cv.pdf', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const jobId = c.req.param('jobId');
    const env = getEnv();
    const db = getDb(env);
    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    const snapshot = await getWorkspaceSnapshot(db, ws, authed, env);
    const job = snapshot.jobs.find((j) => j.id === jobId);
    if (!job) return c.json({ error: 'Lowongan tidak ditemukan.' }, 404);
    if (!job.cvApproved || job.cvNeedsReReview || job.hasUnverifiedClaim) {
      return c.json(
        { error: 'Ekspor PDF diblokir sebelum draf CV untuk posisi ini ditinjau dan disetujui.' },
        409
      );
    }

    const bytes = generateAtsCvPdfBytes({
      profile: snapshot.profile,
      jobTitle: job.title,
      company: job.company,
      cvDraftText: job.cvDraftText,
    });
    const safeName = `CV_${snapshot.profile.displayName}_${job.title}`
      .replace(/[^a-z0-9]+/gi, '_')
      .slice(0, 80);
    return new Response(bytes as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${safeName}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  });

  // Active Internet Job Discovery endpoints
  app.post('/api/w/:workspace/discovery/run', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const env = getEnv();
    const db = getDb(env);
    const summary = await runActiveDiscovery(db, ws, env, { maxImportPerRun: 12 });
    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    const snapshot = await getWorkspaceSnapshot(db, ws, authed, env);
    return c.json({ ...snapshot, discoverySummary: summary });
  });

  app.post('/api/w/:workspace/discovery/sources', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const env = getEnv();
    const db = getDb(env);
    const body = await c.req.json().catch(() => ({}));
    const parsed = z
      .object({
        provider: z.enum(['remotive', 'jobicy', 'arbeitnow', 'greenhouse', 'lever', 'ashby']),
        label: z.string().min(2).max(100),
        target: z.string().max(120).default(''),
      })
      .safeParse(body);
    if (!parsed.success) return c.json({ error: 'Data sumber pencarian internet tidak valid.' }, 400);

    await addDiscoverySource(db, ws, parsed.data);
    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    return c.json(await getWorkspaceSnapshot(db, ws, authed, env), 201);
  });

  app.patch('/api/w/:workspace/discovery/sources/:id', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const id = c.req.param('id');
    const env = getEnv();
    const db = getDb(env);
    const body = await c.req.json().catch(() => ({}));
    const parsed = z.object({ enabled: z.boolean() }).safeParse(body);
    if (!parsed.success) return c.json({ error: 'Status sumber tidak valid.' }, 400);

    await db
      .update(schema.discoverySources)
      .set({ enabled: parsed.data.enabled ? 1 : 0, updatedAt: new Date().toISOString() })
      .where(and(eq(schema.discoverySources.workspace, ws), eq(schema.discoverySources.id, id)));

    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    return c.json(await getWorkspaceSnapshot(db, ws, authed, env));
  });

  app.delete('/api/w/:workspace/discovery/sources/:id', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const id = c.req.param('id');
    const env = getEnv();
    const db = getDb(env);
    await db
      .delete(schema.discoverySources)
      .where(and(eq(schema.discoverySources.workspace, ws), eq(schema.discoverySources.id, id)));

    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    return c.json(await getWorkspaceSnapshot(db, ws, authed, env));
  });

  // Trigger queue recovery & email sync test (FR-15, FR-30)
  app.post('/api/w/:workspace/queue/recover', async (c) => {
    const ws = parseWorkspaceParam(c.req.param('workspace'))!;
    const env = getEnv();
    const db = getDb(env);
    const result = await processPendingQueue(db, ws, env);
    const authed = await isOwnerAuthenticated(db, c.req.header('cookie'), c.req.header('authorization'), env);
    const snapshot = await getWorkspaceSnapshot(db, ws, authed, env);
    return c.json({ ...snapshot, recoveredCount: result.processed });
  });

  return app;
}
