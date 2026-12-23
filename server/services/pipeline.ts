import { and, desc, eq } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import {
  auditDraftClaims,
  deriveJobActionState,
  findDuplicateJob,
  getJakartaDateKey,
  matchAnswerBank,
  normalizeCompanyKey,
  selectWinningConfig,
  type EngineHistoryContext,
  type EngineJobInput,
} from '../../shared/engine';
import type {
  AnalyticsSummaryDTO,
  AnswerBankItemDTO,
  AnswerCategory,
  ChannelCapability,
  ClaimAuditItem,
  CountryScope,
  DeliveryStatus,
  DiscoverySource,
  EmailOutboxItemDTO,
  JobItemDTO,
  JobLevel,
  NotificationItemDTO,
  ProfileDTO,
  QuotaSummaryDTO,
  RecruitmentStatus,
  ScoreBreakdown,
  SearchConfigDTO,
  SelectionStatus,
  SourceHealth,
  VerifiedFact,
  WorkMode,
  WorkspaceMode,
  WorkspaceSnapshotDTO,
} from '../../shared/types';
import * as schema from '../db/schema';
import { ensureWorkspaceSeeded } from '../db/seed';
import {
  extractJobRequirementsWithAi,
  generateGroundedDrafts,
  getAiStatus,
  type AiEnv,
} from './ai';
import { parseNotificationEmail } from './email-parser';
import { loadDiscoverySources } from './discovery';
import { subtleCrypto } from './webcrypto';

function safeJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function uid(prefix: string): string {
  const bytes = new Uint8Array(6);
  subtleCrypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${prefix}-${Date.now().toString(36)}-${hex}`;
}

// In-process reservation lock per (workspace, jobId) to guard concurrent send attempts (FR-08/FR-09)
const activeReservationLocks = new Set<string>();

export async function loadProfile(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode
): Promise<ProfileDTO> {
  await ensureWorkspaceSeeded(db, workspace);
  const rows = await db
    .select()
    .from(schema.profiles)
    .where(eq(schema.profiles.workspace, workspace))
    .limit(1);
  const row = rows[0];
  return {
    id: row.id,
    workspace,
    displayName: row.displayName,
    initials: row.initials,
    email: row.email,
    phone: row.phone ?? '',
    linkedinUrl: row.linkedinUrl ?? '',
    githubUrl: row.githubUrl ?? '',
    portfolioUrl: row.portfolioUrl ?? '',
    location: row.location,
    cvSummary: row.cvSummary,
    cvVersion: row.cvVersion,
    facts: safeJson<VerifiedFact[]>(row.factsJson, []),
    monitoringEnabled: row.monitoringEnabled === 1,
    globalDailyQuota: row.globalDailyQuota,
    activeHoursStart: row.activeHoursStart,
    activeHoursEnd: row.activeHoursEnd,
    timezone: row.timezone,
    syncIntervalMinutes: row.syncIntervalMinutes,
    lastSyncAt: row.lastSyncAt,
    sources: safeJson<SourceHealth[]>(row.sourcesJson, []),
    updatedAt: row.updatedAt,
  };
}

export async function loadConfigs(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode
): Promise<SearchConfigDTO[]> {
  const todayKey = getJakartaDateKey();
  const rows = await db
    .select()
    .from(schema.searchConfigs)
    .where(eq(schema.searchConfigs.workspace, workspace));

  const appsToday = await db
    .select()
    .from(schema.applications)
    .where(
      and(eq(schema.applications.workspace, workspace), eq(schema.applications.quotaDate, todayKey))
    );

  const usedByConfig = new Map<string, number>();
  for (const app of appsToday) {
    if (['sent', 'reserved', 'sending', 'unconfirmed'].includes(app.deliveryStatus) && app.configId) {
      usedByConfig.set(app.configId, (usedByConfig.get(app.configId) ?? 0) + 1);
    }
  }

  return rows
    .map((r) => ({
      id: r.id,
      workspace,
      name: r.name,
      targetRoles: safeJson<string[]>(r.targetRolesJson, []),
      synonyms: safeJson<string[]>(r.synonymsJson, []),
      acceptedLevels: safeJson<JobLevel[]>(r.acceptedLevelsJson, ['fresh_graduate', 'junior']),
      excludedLevels: safeJson<JobLevel[]>(r.excludedLevelsJson, ['senior']),
      location: r.location,
      workModes: safeJson<WorkMode[]>(r.workModesJson, ['remote', 'hybrid']),
      contractTypes: safeJson<string[]>(r.contractTypesJson, []),
      requiredSkills: safeJson<string[]>(r.requiredSkillsJson, []),
      preferredSkills: safeJson<string[]>(r.preferredSkillsJson, []),
      excludedSkills: safeJson<string[]>(r.excludedSkillsJson, []),
      excludedCompanies: safeJson<string[]>(r.excludedCompaniesJson, []),
      salaryMin: r.salaryMin,
      salaryCurrency: r.salaryCurrency,
      salaryPeriod: (r.salaryPeriod as 'monthly' | 'yearly') || 'monthly',
      emptySalaryPolicy: (r.emptySalaryPolicy as 'skip' | 'review' | 'continue') || 'continue',
      experienceToleranceMonths: r.experienceToleranceMonths,
      companyLimitCount: r.companyLimitCount,
      companyLimitDays: r.companyLimitDays,
      reviewThreshold: r.reviewThreshold,
      priorityThreshold: r.priorityThreshold,
      dailyQuota: r.dailyQuota,
      priorityOrder: r.priorityOrder,
      packageName: r.packageName,
      language: (r.language as 'id' | 'en') || 'id',
      mode: (r.mode as 'simulation' | 'hybrid') || 'simulation',
      enabled: r.enabled === 1,
      sources: safeJson<DiscoverySource[]>(r.sourcesJson, ['linkedin', 'glints']),
      usedToday: usedByConfig.get(r.id) ?? 0,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }))
    .sort((a, b) => a.priorityOrder - b.priorityOrder);
}

export async function buildHistoryContext(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode
): Promise<EngineHistoryContext> {
  const apps = await db
    .select()
    .from(schema.applications)
    .where(eq(schema.applications.workspace, workspace));
  const allJobs = await db.select().from(schema.jobs).where(eq(schema.jobs.workspace, workspace));
  const jobMap = new Map(allJobs.map((j) => [j.id, j]));

  const activeOrSentJobIds = new Set<string>();
  const unconfirmedJobIds = new Set<string>();
  const recentCompanyApplications: EngineHistoryContext['recentCompanyApplications'] = [];

  for (const app of apps) {
    if (app.deliveryStatus === 'unconfirmed') {
      unconfirmedJobIds.add(app.jobId);
      activeOrSentJobIds.add(app.jobId);
    } else if (['sent', 'sending', 'reserved'].includes(app.deliveryStatus)) {
      activeOrSentJobIds.add(app.jobId);
    }
    if (['sent', 'unconfirmed'].includes(app.deliveryStatus)) {
      const job = jobMap.get(app.jobId);
      if (job) {
        recentCompanyApplications.push({
          companyKey: job.companyKey,
          appliedAt: app.appliedAt,
          jobId: app.jobId,
        });
      }
    }
  }

  return {
    activeOrSentJobIds,
    unconfirmedJobIds,
    recentCompanyApplications,
  };
}

export async function syncNotificationForJob(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode,
  jobId: string,
  actionKind: string,
  actionLabel: string,
  needsAction: boolean
): Promise<void> {
  const now = new Date().toISOString();
  const existing = await db
    .select()
    .from(schema.notifications)
    .where(
      and(eq(schema.notifications.workspace, workspace), eq(schema.notifications.jobId, jobId))
    )
    .limit(1);

  if (!needsAction) {
    if (existing.length > 0 && existing[0].resolved === 0) {
      await db
        .update(schema.notifications)
        .set({ resolved: 1, resolvedAt: now })
        .where(eq(schema.notifications.id, existing[0].id));
    }
    return;
  }

  if (existing.length > 0) {
    await db
      .update(schema.notifications)
      .set({
        actionKind,
        actionLabel,
        resolved: 0,
        resolvedAt: null,
      })
      .where(eq(schema.notifications.id, existing[0].id));
  } else {
    await db.insert(schema.notifications).values({
      id: uid('notif'),
      workspace,
      jobId,
      actionKind,
      actionLabel,
      resolved: 0,
      createdAt: now,
      resolvedAt: null,
    });
  }
}

export async function evaluateAndUpsertPackage(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode,
  jobId: string,
  env: AiEnv,
  options?: {
    preferredConfigId?: string | null;
    preserveApprovals?: boolean;
    forceReviewReady?: boolean;
  }
): Promise<void> {
  const jobRows = await db
    .select()
    .from(schema.jobs)
    .where(and(eq(schema.jobs.workspace, workspace), eq(schema.jobs.id, jobId)))
    .limit(1);
  if (!jobRows.length) return;

  const jobRow = jobRows[0];
  const profile = await loadProfile(db, workspace);
  const configs = await loadConfigs(db, workspace);
  const history = await buildHistoryContext(db, workspace);

  const existingPkgRows = await db
    .select()
    .from(schema.jobPackages)
    .where(and(eq(schema.jobPackages.workspace, workspace), eq(schema.jobPackages.jobId, jobId)))
    .limit(1);
  const existingPkg = existingPkgRows[0];

  // Never overwrite already-sent or unconfirmed delivery status on re-evaluation
  if (existingPkg && ['sent', 'unconfirmed'].includes(existingPkg.deliveryStatus)) {
    return;
  }

  const engineJob: EngineJobInput = {
    id: jobRow.id,
    title: jobRow.title,
    company: jobRow.company,
    companyKey: jobRow.companyKey,
    location: jobRow.location,
    workMode: jobRow.workMode as WorkMode,
    countryScope: jobRow.countryScope as CountryScope,
    level: jobRow.level as JobLevel,
    description: jobRow.description,
    descriptionComplete: jobRow.descriptionComplete === 1,
    requiredSkills: safeJson<string[]>(jobRow.requiredSkillsJson, []),
    preferredSkills: safeJson<string[]>(jobRow.preferredSkillsJson, []),
    requiredExpMonths: jobRow.requiredExpMonths,
    preferredExpMonths: jobRow.preferredExpMonths,
    salaryMin: jobRow.salaryMin,
    salaryMax: jobRow.salaryMax,
    salaryCurrency: jobRow.salaryCurrency,
    salaryPeriod: (jobRow.salaryPeriod as 'monthly' | 'yearly') || 'monthly',
    sourceJobId: jobRow.sourceJobId,
    companyJobId: jobRow.companyJobId,
    applyUrl: jobRow.applyUrl,
    primarySource: jobRow.primarySource as DiscoverySource,
    sources: safeJson<DiscoverySource[]>(jobRow.sourcesJson, ['linkedin']),
    isClosed: jobRow.isClosed === 1,
    isReopened: jobRow.isReopened === 1,
    manualScoreOverride: jobRow.manualScoreOverride,
  };

  const decision = selectWinningConfig(
    engineJob,
    configs,
    profile,
    history,
    options?.preferredConfigId ?? existingPkg?.configId ?? null
  );

  const winCfg = decision.winningConfig
    ? configs.find((c) => c.id === decision.winningConfig!.configId) ?? null
    : null;

  let cvDraft = existingPkg?.cvDraftText || '';
  let letterDraft = existingPkg?.letterDraftText || '';
  let answerDraft = existingPkg?.answerDraftText || '';
  let answerSource: 'ai' | 'bank' | 'user' = (existingPkg?.answerSource as 'ai' | 'bank' | 'user') || 'ai';

  const shouldGenerateDrafts =
    !cvDraft && (decision.selectionStatus === 'prioritized' || options?.forceReviewReady);

  if (shouldGenerateDrafts) {
    const generated = await generateGroundedDrafts(db, workspace, env, {
      profile,
      config: winCfg,
      jobTitle: jobRow.title,
      company: jobRow.company,
      requiredSkills: engineJob.requiredSkills,
      answerQuestion: existingPkg?.answerQuestion || 'Mengapa tertarik dengan posisi ini?',
    });
    cvDraft = generated.cvDraft;
    letterDraft = generated.letterDraft || letterDraft;
    answerDraft = generated.answerDraft || answerDraft;

    if (generated.deferred) {
      await db.insert(schema.jobQueue).values({
        id: uid('q'),
        workspace,
        taskType: 'generate_draft',
        payloadJson: JSON.stringify({ jobId }),
        status: 'deferred_ai_quota',
        attempts: 0,
        lockedAt: null,
        lastError: 'Kuota AI gratis harian habis; ditunda otomatis.',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }
  } else if (!cvDraft) {
    cvDraft = `${jobRow.title}\n\n${profile.cvSummary}\n\nFokus pengembangan\n${
      engineJob.requiredSkills.join(', ') || winCfg?.requiredSkills.join(', ') || 'React, JavaScript'
    }`;
  }

  // Match verified answer bank if answer required & empty
  const answerBankRows = await db
    .select()
    .from(schema.answerBank)
    .where(eq(schema.answerBank.workspace, workspace));
  const bankItems: AnswerBankItemDTO[] = answerBankRows.map((a) => ({
    id: a.id,
    workspace,
    questionPattern: a.questionPattern,
    category: a.category as AnswerCategory,
    language: (a.language as 'id' | 'en') || 'id',
    currency: a.currency,
    period: (a.period as 'monthly' | 'yearly' | 'none') || 'none',
    answerText: a.answerText,
    origin: (a.origin as 'user' | 'ai_verified') || 'user',
    scope: (a.scope as 'reusable' | 'once') || 'reusable',
    revoked: a.revoked === 1,
    version: a.version,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  }));

  const answerContext = safeJson<{
    category: AnswerCategory;
    language: 'id' | 'en';
    currency?: string;
    period?: 'monthly' | 'yearly' | 'none';
  } | null>(existingPkg?.answerContextJson, {
    category: 'motivation',
    language: winCfg?.language ?? 'id',
    period: 'none',
  });

  if (existingPkg?.answerRequired === 1 && !answerDraft && answerContext) {
    const matched = matchAnswerBank(
      existingPkg.answerQuestion || 'Mengapa tertarik dengan posisi ini?',
      answerContext,
      bankItems
    );
    if (matched) {
      answerDraft = matched.answerText;
      answerSource = 'bank';
    }
  }

  const claimsAudit = auditDraftClaims(`${cvDraft}\n${letterDraft}\n${answerDraft}`, profile);
  const hasUnverifiedClaim = claimsAudit.some((c) => !c.verified);

  const cvApproved = options?.preserveApprovals ? existingPkg?.cvApproved === 1 : false;
  const letterRequired = existingPkg?.letterRequired === 1;
  const letterApproved = options?.preserveApprovals ? existingPkg?.letterApproved === 1 : false;
  const answerRequired = existingPkg?.answerRequired === 1;
  const answerApproved = options?.preserveApprovals ? existingPkg?.answerApproved === 1 : false;
  const cvNeedsReReview = existingPkg ? existingPkg.cvVersionRef !== profile.cvVersion : false;

  let deliveryStatus: DeliveryStatus = 'draft';
  if (decision.selectionStatus === 'prioritized' || options?.forceReviewReady) {
    const allReviewed =
      cvApproved &&
      !cvNeedsReReview &&
      !hasUnverifiedClaim &&
      (!letterRequired || letterApproved) &&
      (!answerRequired || answerApproved);
    deliveryStatus = allReviewed ? 'ready' : 'needs_review';
  } else if (decision.selectionStatus === 'needs_info') {
    deliveryStatus = 'draft';
  } else if (decision.selectionStatus === 'skipped') {
    deliveryStatus = 'draft';
  }

  const derived = deriveJobActionState({
    selectionStatus: decision.selectionStatus,
    deliveryStatus,
    recruitmentStatus: existingPkg?.recruitmentStatus ?? 'none',
    missingFields: decision.missingFields,
    conflictConfigIds: decision.conflictConfigIds,
    cvApproved,
    cvNeedsReReview,
    letterRequired,
    letterApproved,
    answerRequired,
    answerApproved,
    hasUnverifiedClaim,
  });

  const now = new Date().toISOString();
  const payload = {
    configId: winCfg?.id ?? null,
    selectionStatus: decision.selectionStatus,
    deliveryStatus,
    actionKind: derived.actionKind,
    score: decision.score,
    scoreMin: decision.scoreMin,
    scoreMax: decision.scoreMax,
    scoreBreakdownJson: JSON.stringify(decision.breakdown),
    reasonsJson: JSON.stringify(decision.reasons),
    missingFieldsJson: JSON.stringify(decision.missingFields),
    conflictConfigIdsJson: JSON.stringify(decision.conflictConfigIds),
    cvOriginText: profile.cvSummary,
    cvDraftText: cvDraft,
    cvApproved: cvApproved && !cvNeedsReReview ? 1 : 0,
    cvVersionRef: existingPkg?.cvVersionRef ?? profile.cvVersion,
    cvNeedsReReview: cvNeedsReReview ? 1 : 0,
    letterRequired: letterRequired ? 1 : 0,
    letterDraftText: letterDraft,
    letterApproved: letterApproved ? 1 : 0,
    answerRequired: answerRequired ? 1 : 0,
    answerQuestion: existingPkg?.answerQuestion || 'Mengapa tertarik dengan posisi ini?',
    answerContextJson: JSON.stringify(answerContext),
    answerDraftText: answerDraft,
    answerApproved: answerApproved ? 1 : 0,
    answerSource,
    claimsAuditJson: JSON.stringify(claimsAudit),
    updatedAt: now,
  };

  if (existingPkg) {
    await db
      .update(schema.jobPackages)
      .set(payload)
      .where(eq(schema.jobPackages.id, existingPkg.id));
  } else {
    await db.insert(schema.jobPackages).values({
      id: uid('pkg'),
      workspace,
      jobId,
      recruitmentStatus: 'none',
      ...payload,
    });
  }

  await syncNotificationForJob(
    db,
    workspace,
    jobId,
    derived.actionKind,
    derived.statusLabel,
    derived.needsAction
  );
}

export async function getQuotaSummary(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode
): Promise<QuotaSummaryDTO> {
  const profile = await loadProfile(db, workspace);
  const configs = await loadConfigs(db, workspace);
  const dateKey = getJakartaDateKey();

  const appsToday = await db
    .select()
    .from(schema.applications)
    .where(
      and(eq(schema.applications.workspace, workspace), eq(schema.applications.quotaDate, dateKey))
    );

  const activeApps = appsToday.filter((a) =>
    ['sent', 'reserved', 'sending', 'unconfirmed'].includes(a.deliveryStatus)
  );
  const globalUsed = activeApps.length;
  const globalRemaining = Math.max(0, profile.globalDailyQuota - globalUsed);

  return {
    dateKey,
    timezone: profile.timezone,
    globalUsed,
    globalLimit: profile.globalDailyQuota,
    globalRemaining,
    configs: configs.map((c) => ({
      configId: c.id,
      name: c.name,
      used: c.usedToday,
      limit: c.dailyQuota,
      effectiveRemaining: Math.min(globalRemaining, Math.max(0, c.dailyQuota - c.usedToday)),
    })),
  };
}

/**
 * FR-08, FR-09, FR-10, FR-21, FR-24, FR-25, FR-32:
 * Atomic reservation & send/apply for simulation or real manual channel.
 */
export async function executeApplicationSend(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode,
  jobId: string,
  options: {
    mode: 'simulation' | 'manual_start' | 'manual_confirm' | 'manual_cancel' | 'simulate_disconnect';
    proofNote?: string;
  }
): Promise<{
  ok: boolean;
  error?: string;
  applicationId?: string;
  deliveryStatus?: DeliveryStatus;
}> {
  const lockKey = `${workspace}:${jobId}`;
  if (activeReservationLocks.has(lockKey)) {
    return { ok: false, error: 'Lamaran ini sedang diproses oleh permintaan lain.' };
  }
  activeReservationLocks.add(lockKey);

  try {
    const profile = await loadProfile(db, workspace);
    const configs = await loadConfigs(db, workspace);
    const jobRows = await db
      .select()
      .from(schema.jobs)
      .where(and(eq(schema.jobs.workspace, workspace), eq(schema.jobs.id, jobId)))
      .limit(1);
    const pkgRows = await db
      .select()
      .from(schema.jobPackages)
      .where(and(eq(schema.jobPackages.workspace, workspace), eq(schema.jobPackages.jobId, jobId)))
      .limit(1);

    if (!jobRows.length || !pkgRows.length) {
      return { ok: false, error: 'Lowongan atau paket lamaran tidak ditemukan.' };
    }

    const job = jobRows[0];
    const pkg = pkgRows[0];
    const cfg = configs.find((c) => c.id === pkg.configId) ?? null;

    // Handle manual cancel of an existing reservation (releases slot)
    if (options.mode === 'manual_cancel') {
      const existingRes = await db
        .select()
        .from(schema.applications)
        .where(
          and(
            eq(schema.applications.workspace, workspace),
            eq(schema.applications.jobId, jobId),
            eq(schema.applications.deliveryStatus, 'reserved')
          )
        )
        .limit(1);
      if (existingRes.length > 0) {
        const now = new Date().toISOString();
        await db
          .update(schema.applications)
          .set({ deliveryStatus: 'cancelled', updatedAt: now })
          .where(eq(schema.applications.id, existingRes[0].id));
        await db
          .update(schema.jobPackages)
          .set({ deliveryStatus: 'ready', actionKind: 'ready_to_apply', updatedAt: now })
          .where(eq(schema.jobPackages.id, pkg.id));
      }
      return { ok: true, deliveryStatus: 'ready' };
    }

    // Handle confirming an already reserved manual application
    if (options.mode === 'manual_confirm') {
      const existingRes = await db
        .select()
        .from(schema.applications)
        .where(
          and(
            eq(schema.applications.workspace, workspace),
            eq(schema.applications.jobId, jobId),
            eq(schema.applications.deliveryStatus, 'reserved')
          )
        )
        .limit(1);
      if (existingRes.length > 0) {
        const now = new Date().toISOString();
        await db
          .update(schema.applications)
          .set({
            deliveryStatus: 'sent',
            recruitmentStatus: 'received',
            proofText:
              options.proofNote?.trim() ||
              `Dikonfirmasi melamar manual melalui tautan resmi ${job.company}.`,
            proofType: 'manual_note',
            appliedAt: now,
            quotaDate: getJakartaDateKey(),
            updatedAt: now,
          })
          .where(eq(schema.applications.id, existingRes[0].id));
        await db
          .update(schema.jobPackages)
          .set({
            deliveryStatus: 'sent',
            recruitmentStatus: 'received',
            actionKind: 'sent',
            updatedAt: now,
          })
          .where(eq(schema.jobPackages.id, pkg.id));
        await syncNotificationForJob(db, workspace, jobId, 'sent', 'Terkirim', false);
        return { ok: true, applicationId: existingRes[0].id, deliveryStatus: 'sent' };
      }
    }

    // FR-09: Pause check
    if (!profile.monitoringEnabled && options.mode === 'simulation') {
      return { ok: false, error: 'Pemantauan sedang dijeda. Aktifkan pemantauan untuk mengirim.' };
    }
    if (cfg && !cfg.enabled && options.mode === 'simulation') {
      return { ok: false, error: `Konfigurasi "${cfg.name}" sedang dijeda.` };
    }

    // FR-24 & FR-14: Mandatory review & zero unverified claims check
    const claims = safeJson<ClaimAuditItem[]>(pkg.claimsAuditJson, []);
    if (claims.some((c) => !c.verified)) {
      return {
        ok: false,
        error: 'Masih ada klaim tanpa bukti terverifikasi pada draf. Perbaiki sebelum melamar.',
      };
    }
    if (
      pkg.cvApproved !== 1 ||
      pkg.cvNeedsReReview === 1 ||
      (pkg.letterRequired === 1 && pkg.letterApproved !== 1) ||
      (pkg.answerRequired === 1 && pkg.answerApproved !== 1)
    ) {
      return {
        ok: false,
        error: 'Semua tulisan AI (CV, surat, jawaban) wajib ditinjau dan disetujui sebelum melamar.',
      };
    }

    // FR-08 & FR-10: Prevent duplicate active/sent/unconfirmed send
    const priorApps = await db
      .select()
      .from(schema.applications)
      .where(and(eq(schema.applications.workspace, workspace), eq(schema.applications.jobId, jobId)));
    const blocking = priorApps.find((a) =>
      ['sent', 'sending', 'reserved', 'unconfirmed'].includes(a.deliveryStatus)
    );
    if (blocking) {
      return {
        ok: false,
        error:
          blocking.deliveryStatus === 'unconfirmed'
            ? 'Pengiriman sebelumnya belum terkonfirmasi; pengiriman ulang dicegah sampai hasil dipastikan.'
            : 'Lowongan ini sudah memiliki lamaran aktif atau terkirim.',
      };
    }

    // FR-21: Rolling company limit check across ALL sources & configs
    const history = await buildHistoryContext(db, workspace);
    const activeConfigs = configs.filter((c) => c.enabled);
    const strictestLimitCount =
      activeConfigs.length > 0
        ? Math.min(...activeConfigs.map((c) => c.companyLimitCount))
        : cfg?.companyLimitCount ?? 1;
    const strictestLimitDays =
      activeConfigs.length > 0
        ? Math.max(...activeConfigs.map((c) => c.companyLimitDays))
        : cfg?.companyLimitDays ?? 7;

    const windowMs = strictestLimitDays * 24 * 60 * 60 * 1000;
    const recentSameCo = history.recentCompanyApplications.filter((a) => {
      if (a.companyKey !== job.companyKey || a.jobId === job.id) return false;
      const diff = Date.now() - new Date(a.appliedAt).getTime();
      return diff >= 0 && diff < windowMs;
    });
    if (recentSameCo.length >= strictestLimitCount) {
      return {
        ok: false,
        error: `Batas posisi per perusahaan (${strictestLimitCount} posisi dalam ${strictestLimitDays} hari) untuk ${job.company} telah tercapai.`,
      };
    }

    // FR-09 & FR-25: Dual quota check (global AND per-config)
    const quota = await getQuotaSummary(db, workspace);
    if (quota.globalRemaining <= 0) {
      return { ok: false, error: 'Kuota harian gabungan sudah habis untuk hari ini.' };
    }
    if (cfg) {
      const cfgQuota = quota.configs.find((c) => c.configId === cfg.id);
      if (cfgQuota && cfgQuota.effectiveRemaining <= 0) {
        return {
          ok: false,
          error: `Kuota harian untuk konfigurasi "${cfg.name}" sudah habis.`,
        };
      }
    }

    const now = new Date().toISOString();
    const appId = uid('app');
    const snapshot = {
      cvVersion: pkg.cvVersionRef,
      cvOriginText: pkg.cvOriginText,
      cvDraftText: pkg.cvDraftText,
      letterDraftText: pkg.letterRequired === 1 ? pkg.letterDraftText : null,
      answerQuestion: pkg.answerRequired === 1 ? pkg.answerQuestion : null,
      answerDraftText: pkg.answerRequired === 1 ? pkg.answerDraftText : null,
    };

    const isSim = options.mode === 'simulation' || options.mode === 'simulate_disconnect' || workspace === 'demo';
    const appDeliveryStatus: DeliveryStatus | 'reserved' =
      options.mode === 'simulate_disconnect'
        ? 'unconfirmed'
        : options.mode === 'manual_start'
          ? 'reserved'
          : 'sent';
    const pkgDeliveryStatus: DeliveryStatus =
      appDeliveryStatus === 'reserved' ? 'needs_manual' : appDeliveryStatus;

    const recruitmentStatus: RecruitmentStatus = appDeliveryStatus === 'sent' ? 'received' : 'none';
    const proofText =
      options.mode === 'simulate_disconnect'
        ? 'Koneksi terputus setelah permintaan dikirim. Status ditahan belum terkonfirmasi untuk mencegah pengiriman ganda.'
        : options.mode === 'manual_start'
          ? 'Slot kuota direservasi untuk pelamaran manual. Konfirmasi setelah mengirim di situs resmi.'
          : isSim
            ? `Pengiriman simulasi tercatat tanpa menghubungi ${job.company}.`
            : options.proofNote?.trim() || `Dikonfirmasi melamar manual pada situs resmi ${job.company}.`;

    await db.insert(schema.applications).values({
      id: appId,
      workspace,
      jobId,
      configId: pkg.configId,
      packageSnapshotJson: JSON.stringify(snapshot),
      channel: isSim ? 'simulation' : 'manual',
      isSimulation: isSim ? 1 : 0,
      deliveryStatus: appDeliveryStatus,
      recruitmentStatus,
      proofText,
      proofType: isSim ? 'simulation' : 'manual_note',
      quotaDate: getJakartaDateKey(),
      appliedAt: now,
      updatedAt: now,
    });

    const nextAction =
      appDeliveryStatus === 'unconfirmed'
        ? 'unconfirmed'
        : appDeliveryStatus === 'sent'
          ? 'sent'
          : 'ready_to_apply';

    await db
      .update(schema.jobPackages)
      .set({
        deliveryStatus: pkgDeliveryStatus,
        recruitmentStatus,
        actionKind: nextAction,
        updatedAt: now,
      })
      .where(eq(schema.jobPackages.id, pkg.id));

    await syncNotificationForJob(
      db,
      workspace,
      jobId,
      nextAction,
      appDeliveryStatus === 'unconfirmed' ? 'Belum terkonfirmasi' : 'Terkirim',
      appDeliveryStatus === 'unconfirmed'
    );

    return { ok: true, applicationId: appId, deliveryStatus: pkgDeliveryStatus };
  } finally {
    activeReservationLocks.delete(lockKey);
  }
}

/**
 * FR-03 & FR-29: Import email notification from LinkedIn / Glints with deduplication & format change safety.
 */
export async function importEmailNotification(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode,
  env: AiEnv,
  payload: {
    source: DiscoverySource;
    messageId: string;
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
  }
): Promise<{
  importedCount: number;
  duplicateCount: number;
  needsCheck: boolean;
  errorMessage: string | null;
  jobIds: string[];
}> {
  await ensureWorkspaceSeeded(db, workspace);
  const now = new Date().toISOString();

  // Check if entire messageId was already processed
  const existingLogs = await db
    .select()
    .from(schema.importLogs)
    .where(
      and(
        eq(schema.importLogs.workspace, workspace),
        eq(schema.importLogs.source, payload.source),
        eq(schema.importLogs.messageId, payload.messageId)
      )
    );
  if (existingLogs.length > 0) {
    return {
      importedCount: 0,
      duplicateCount: existingLogs.length,
      needsCheck: false,
      errorMessage: null,
      jobIds: [],
    };
  }

  const parsed = parseNotificationEmail({
    source: payload.source,
    subject: payload.subject,
    bodyText: payload.bodyText,
    bodyHtml: payload.bodyHtml,
    structuredItems: payload.structuredItems,
  });

  if (parsed.needsCheck) {
    await db.insert(schema.importLogs).values({
      id: uid('imp'),
      workspace,
      source: payload.source,
      messageId: payload.messageId,
      itemIndex: 0,
      status: 'needs_check',
      rawSnippet: payload.bodyText.slice(0, 400),
      errorMessage: parsed.errorMessage,
      createdAt: now,
    });
    return {
      importedCount: 0,
      duplicateCount: 0,
      needsCheck: true,
      errorMessage: parsed.errorMessage,
      jobIds: [],
    };
  }

  const existingJobs = await db
    .select()
    .from(schema.jobs)
    .where(eq(schema.jobs.workspace, workspace));

  const searchableExisting = existingJobs.map((j) => ({
    id: j.id,
    title: j.title,
    company: j.company,
    companyKey: j.companyKey,
    sourceJobId: j.sourceJobId,
    companyJobId: j.companyJobId,
    applyUrl: j.applyUrl,
    primarySource: j.primarySource as DiscoverySource,
  }));

  let importedCount = 0;
  let duplicateCount = 0;
  const createdJobIds: string[] = [];

  for (const item of parsed.items) {
    const dup = findDuplicateJob(
      {
        title: item.title,
        company: item.company,
        sourceJobId: item.sourceJobId,
        companyJobId: item.companyJobId,
        applyUrl: item.applyUrl,
        primarySource: payload.source,
      },
      searchableExisting
    );

    if (dup.kind === 'exact' && dup.matchedJobId) {
      // Merge discovery source into existing job without creating a second entry
      const existingRow = existingJobs.find((j) => j.id === dup.matchedJobId);
      if (existingRow) {
        const mergedSources = Array.from(
          new Set([...safeJson<string[]>(existingRow.sourcesJson, []), payload.source])
        );
        await db
          .update(schema.jobs)
          .set({ sourcesJson: JSON.stringify(mergedSources), updatedAt: now })
          .where(eq(schema.jobs.id, existingRow.id));
      }
      duplicateCount++;
      await db.insert(schema.importLogs).values({
        id: uid('imp'),
        workspace,
        source: payload.source,
        messageId: payload.messageId,
        itemIndex: item.itemIndex,
        status: 'duplicate',
        rawSnippet: `${item.title} - ${item.company}`,
        errorMessage: dup.reason,
        createdAt: now,
      });
      continue;
    }

    const newJobId = uid('job');
    const companyKey = normalizeCompanyKey(item.company);
    const logoKey = ['gojek', 'traveloka', 'xendit', 'tokopedia', 'dana', 'bukalapak', 'linear', 'vercel'].includes(
      companyKey
    )
      ? companyKey
      : 'default';

    // Modul 1: Enrich with Workers AI JD extraction when description is substantial
    const extracted = await extractJobRequirementsWithAi(db, workspace, env, {
      title: item.title,
      company: item.company,
      location: item.location,
      description: item.description,
    });
    const finalSkills =
      extracted.requiredSkills.length > 0 ? extracted.requiredSkills : item.requiredSkills;
    const finalHrEmail = item.hrEmail || extracted.hrEmail;
    const finalHrSubject = item.hrEmailSubject || extracted.hrEmailSubject;

    await db.insert(schema.jobs).values({
      id: newJobId,
      workspace,
      title: item.title,
      company: item.company,
      companyKey,
      location: item.location,
      workMode: extracted.workMode !== 'unknown' ? extracted.workMode : item.workMode,
      countryScope:
        extracted.countryScope !== 'unknown' ? extracted.countryScope : item.countryScope,
      level: extracted.level !== 'unknown' ? extracted.level : item.level,
      description: item.description,
      descriptionComplete: item.descriptionComplete ? 1 : 0,
      requiredSkillsJson: JSON.stringify(finalSkills),
      preferredSkillsJson: JSON.stringify(extracted.preferredSkills),
      requiredExpMonths: extracted.requiredExpMonths,
      preferredExpMonths: extracted.preferredExpMonths,
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: 'IDR',
      salaryPeriod: 'monthly',
      sourceJobId: item.sourceJobId,
      companyJobId: item.companyJobId,
      applyUrl: item.applyUrl,
      hrEmail: finalHrEmail,
      hrEmailSubject: finalHrSubject,
      aiExtractedJson: extracted.usedAi ? JSON.stringify(extracted) : null,
      channelCapability:
        workspace === 'demo' ? 'simulation' : finalHrEmail ? 'email_hr' : 'manual',
      primarySource: payload.source,
      sourcesJson: JSON.stringify([payload.source]),
      isClosed: 0,
      isReopened: 0,
      suspectedDuplicateOf: dup.kind === 'suspected' ? dup.matchedJobId : null,
      logoKey,
      manualScoreOverride: null,
      createdAt: now,
      updatedAt: now,
    });

    searchableExisting.push({
      id: newJobId,
      title: item.title,
      company: item.company,
      companyKey,
      sourceJobId: item.sourceJobId,
      companyJobId: item.companyJobId,
      applyUrl: item.applyUrl,
      primarySource: payload.source,
    });

    // Record in queue & process immediately (FR-30 guarantees recoverable persistence)
    const queueId = uid('q');
    await db.insert(schema.jobQueue).values({
      id: queueId,
      workspace,
      taskType: 'evaluate_job',
      payloadJson: JSON.stringify({ jobId: newJobId }),
      status: 'pending',
      attempts: 0,
      lockedAt: null,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    });

    await db.insert(schema.importLogs).values({
      id: uid('imp'),
      workspace,
      source: payload.source,
      messageId: payload.messageId,
      itemIndex: item.itemIndex,
      status: 'imported',
      rawSnippet: `${item.title} - ${item.company}`,
      errorMessage: null,
      createdAt: now,
    });

    importedCount++;
    createdJobIds.push(newJobId);
  }

  // Update source lastSuccessAt without touching existing open jobs (FR-04)
  const profile = await loadProfile(db, workspace);
  const updatedSources = profile.sources.map((s) =>
    s.id === payload.source ? { ...s, status: 'active', lastSuccessAt: now, lastError: null } : s
  );
  await db
    .update(schema.profiles)
    .set({ lastSyncAt: now, sourcesJson: JSON.stringify(updatedSources), updatedAt: now })
    .where(eq(schema.profiles.id, profile.id));

  await processPendingQueue(db, workspace, env);

  return {
    importedCount,
    duplicateCount,
    needsCheck: false,
    errorMessage: null,
    jobIds: createdJobIds,
  };
}

/**
 * FR-15 & FR-30: Recover and process pending/deferred queue items safely without duplicating sends.
 */
export async function processPendingQueue(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode,
  env: AiEnv
): Promise<{ processed: number }> {
  const aiStatus = await getAiStatus(db, workspace, env);
  const pendingRows = await db
    .select()
    .from(schema.jobQueue)
    .where(eq(schema.jobQueue.workspace, workspace));

  let processed = 0;
  for (const task of pendingRows) {
    if (task.status === 'done') continue;
    if (task.status === 'deferred_ai_quota' && !aiStatus.available) continue;
    if (task.attempts >= 3) continue;

    const now = new Date().toISOString();
    await db
      .update(schema.jobQueue)
      .set({ status: 'processing', lockedAt: now, attempts: task.attempts + 1, updatedAt: now })
      .where(eq(schema.jobQueue.id, task.id));

    try {
      const data = safeJson<{ jobId?: string }>(task.payloadJson, {});
      if (data.jobId && (task.taskType === 'evaluate_job' || task.taskType === 'generate_draft')) {
        await evaluateAndUpsertPackage(db, workspace, data.jobId, env, {
          preserveApprovals: true,
        });
      }
      await db
        .update(schema.jobQueue)
        .set({ status: 'done', lockedAt: null, lastError: null, updatedAt: new Date().toISOString() })
        .where(eq(schema.jobQueue.id, task.id));
      processed++;
    } catch (err) {
      await db
        .update(schema.jobQueue)
        .set({
          status: 'failed',
          lockedAt: null,
          lastError: err instanceof Error ? err.message : 'Gagal memproses antrean',
          updatedAt: new Date().toISOString(),
        })
        .where(eq(schema.jobQueue.id, task.id));
    }
  }
  return { processed };
}

export async function getWorkspaceSnapshot(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode,
  authenticated: boolean,
  env: AiEnv
): Promise<WorkspaceSnapshotDTO> {
  await ensureWorkspaceSeeded(db, workspace);

  const profile = await loadProfile(db, workspace);
  const configs = await loadConfigs(db, workspace);
  const configMap = new Map(configs.map((c) => [c.id, c]));

  const jobRows = await db
    .select()
    .from(schema.jobs)
    .where(eq(schema.jobs.workspace, workspace));
  const pkgRows = await db
    .select()
    .from(schema.jobPackages)
    .where(eq(schema.jobPackages.workspace, workspace));
  const appRows = await db
    .select()
    .from(schema.applications)
    .where(eq(schema.applications.workspace, workspace));
  const notifRows = await db
    .select()
    .from(schema.notifications)
    .where(
      and(eq(schema.notifications.workspace, workspace), eq(schema.notifications.resolved, 0))
    );
  const bankRows = await db
    .select()
    .from(schema.answerBank)
    .where(eq(schema.answerBank.workspace, workspace))
    .orderBy(desc(schema.answerBank.updatedAt));
  const importLogRows = await db
    .select()
    .from(schema.importLogs)
    .where(eq(schema.importLogs.workspace, workspace));
  const queueRows = await db
    .select()
    .from(schema.jobQueue)
    .where(eq(schema.jobQueue.workspace, workspace));
  const outboxRows = await db
    .select()
    .from(schema.emailOutbox)
    .where(eq(schema.emailOutbox.workspace, workspace))
    .orderBy(desc(schema.emailOutbox.createdAt));

  const pkgByJob = new Map(pkgRows.map((p) => [p.jobId, p]));
  const latestAppByJob = new Map<string, (typeof appRows)[number]>();
  for (const app of appRows) {
    const prev = latestAppByJob.get(app.jobId);
    if (!prev || app.updatedAt > prev.updatedAt) {
      latestAppByJob.set(app.jobId, app);
    }
  }

  const jobItems: JobItemDTO[] = jobRows.map((j) => {
    const pkg = pkgByJob.get(j.id);
    const app = latestAppByJob.get(j.id);
    const cfg = pkg?.configId ? configMap.get(pkg.configId) ?? null : null;
    const claims = safeJson<ClaimAuditItem[]>(pkg?.claimsAuditJson, []);
    const hasUnverifiedClaim = claims.some((c) => !c.verified);
    const missingFields = safeJson<string[]>(pkg?.missingFieldsJson, []);
    const conflictConfigIds = safeJson<string[]>(pkg?.conflictConfigIdsJson, []);

    const selectionStatus = (pkg?.selectionStatus as SelectionStatus) ?? 'new';
    const deliveryStatus = (pkg?.deliveryStatus as DeliveryStatus) ?? 'draft';
    const recruitmentStatus = (pkg?.recruitmentStatus as RecruitmentStatus) ?? 'none';

    const derived = deriveJobActionState({
      selectionStatus,
      deliveryStatus,
      recruitmentStatus,
      missingFields,
      conflictConfigIds,
      cvApproved: pkg?.cvApproved === 1,
      cvNeedsReReview: pkg?.cvNeedsReReview === 1,
      letterRequired: pkg?.letterRequired === 1,
      letterApproved: pkg?.letterApproved === 1,
      answerRequired: pkg?.answerRequired === 1,
      answerApproved: pkg?.answerApproved === 1,
      hasUnverifiedClaim,
    });

    return {
      id: j.id,
      workspace,
      title: j.title,
      company: j.company,
      companyKey: j.companyKey,
      location: j.location,
      workMode: j.workMode as WorkMode,
      countryScope: j.countryScope as CountryScope,
      level: j.level as JobLevel,
      description: j.description,
      descriptionComplete: j.descriptionComplete === 1,
      requiredSkills: safeJson<string[]>(j.requiredSkillsJson, []),
      preferredSkills: safeJson<string[]>(j.preferredSkillsJson, []),
      requiredExpMonths: j.requiredExpMonths,
      preferredExpMonths: j.preferredExpMonths,
      salaryMin: j.salaryMin,
      salaryMax: j.salaryMax,
      salaryCurrency: j.salaryCurrency,
      salaryPeriod: (j.salaryPeriod as 'monthly' | 'yearly') || 'monthly',
      companyJobId: j.companyJobId,
      applyUrl: j.applyUrl,
      hrEmail: j.hrEmail ?? null,
      hrEmailSubject: j.hrEmailSubject ?? null,
      channelCapability: j.channelCapability as ChannelCapability,
      primarySource: j.primarySource as DiscoverySource,
      sources: safeJson<DiscoverySource[]>(j.sourcesJson, ['linkedin']),
      isClosed: j.isClosed === 1,
      isReopened: j.isReopened === 1,
      suspectedDuplicateOf: j.suspectedDuplicateOf,
      logoKey: j.logoKey,
      configId: pkg?.configId ?? null,
      configName: cfg?.name ?? null,
      selectionStatus,
      deliveryStatus,
      recruitmentStatus,
      actionKind: derived.actionKind,
      statusLabel: derived.statusLabel,
      ctaLabel: derived.ctaLabel,
      score: pkg?.score ?? 0,
      scoreMin: pkg?.scoreMin ?? 0,
      scoreMax: pkg?.scoreMax ?? 0,
      scoreBreakdown: safeJson<ScoreBreakdown>(pkg?.scoreBreakdownJson, {
        score: pkg?.score ?? 0,
        scoreMin: pkg?.scoreMin ?? 0,
        scoreMax: pkg?.scoreMax ?? 0,
        insufficientData: false,
        crossesThreshold: false,
        components: [],
      }),
      reasons: safeJson<string[]>(pkg?.reasonsJson, []),
      missingFields,
      conflictConfigIds,
      cvOriginText: pkg?.cvOriginText ?? profile.cvSummary,
      cvDraftText: pkg?.cvDraftText ?? '',
      cvApproved: pkg?.cvApproved === 1,
      cvVersionRef: pkg?.cvVersionRef ?? profile.cvVersion,
      cvNeedsReReview: pkg?.cvNeedsReReview === 1,
      letterRequired: pkg?.letterRequired === 1,
      letterDraftText: pkg?.letterDraftText ?? '',
      letterApproved: pkg?.letterApproved === 1,
      answerRequired: pkg?.answerRequired === 1,
      answerQuestion: pkg?.answerQuestion ?? 'Mengapa tertarik dengan posisi ini?',
      answerContext: safeJson(pkg?.answerContextJson, null),
      answerDraftText: pkg?.answerDraftText ?? '',
      answerApproved: pkg?.answerApproved === 1,
      answerSource: (pkg?.answerSource as 'ai' | 'bank' | 'user') ?? 'ai',
      claimsAudit: claims,
      hasUnverifiedClaim,
      isSimulationMode: workspace === 'demo' || (cfg?.mode ?? 'simulation') === 'simulation',
      appliedAt: app?.appliedAt ?? null,
      applicationId: app?.id ?? null,
      applicationProof: app?.proofText ?? null,
      createdAt: j.createdAt,
      updatedAt: j.updatedAt,
    };
  });

  const jobMap = new Map(jobItems.map((j) => [j.id, j]));
  const notifications: NotificationItemDTO[] = notifRows
    .map((n) => {
      const j = jobMap.get(n.jobId);
      if (!j) return null;
      return {
        id: n.id,
        workspace,
        jobId: n.jobId,
        title: j.title,
        company: j.company,
        location: j.location,
        logoKey: j.logoKey,
        actionLabel: j.statusLabel,
        actionKind: j.actionKind,
        resolved: n.resolved === 1,
        createdAt: n.createdAt,
      };
    })
    .filter((x): x is NotificationItemDTO => x !== null);

  const answerBank: AnswerBankItemDTO[] = bankRows.map((a) => ({
    id: a.id,
    workspace,
    questionPattern: a.questionPattern,
    category: a.category as AnswerCategory,
    language: (a.language as 'id' | 'en') || 'id',
    currency: a.currency,
    period: (a.period as 'monthly' | 'yearly' | 'none') || 'none',
    answerText: a.answerText,
    origin: (a.origin as 'user' | 'ai_verified') || 'user',
    scope: (a.scope as 'reusable' | 'once') || 'reusable',
    revoked: a.revoked === 1,
    version: a.version,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  }));

  const quota = await getQuotaSummary(db, workspace);
  const analytics = computeAnalytics(workspace, jobItems, appRows, configs, profile);
  const aiStatus = await getAiStatus(db, workspace, env);
  const discoverySources = await loadDiscoverySources(db, workspace);
  const outbox: EmailOutboxItemDTO[] = outboxRows.map((o) => ({
    id: o.id,
    workspace,
    jobId: o.jobId,
    applicationId: o.applicationId,
    toEmail: o.toEmail,
    subject: o.subject,
    bodyText: o.bodyText,
    cvFilename: o.cvFilename,
    status: o.status as EmailOutboxItemDTO['status'],
    gmailMessageId: o.gmailMessageId,
    errorMessage: o.errorMessage,
    createdAt: o.createdAt,
    sentAt: o.sentAt,
  }));

  return {
    workspace,
    authenticated,
    profile,
    configs,
    jobs: jobItems,
    notifications,
    answerBank,
    outbox,
    discoverySources,
    quota,
    analytics,
    aiStatus,
    importLogsCount: importLogRows.length,
    pendingQueueCount: queueRows.filter((q) => q.status === 'pending' || q.status === 'deferred_ai_quota').length,
  };
}

/**
 * FR-27 & FR-28: Accurate analytics.
 * In private workspace, simulation applications are strictly excluded from real statistics!
 * In demo workspace, simulation records are explicitly labeled as simulation data.
 */
function computeAnalytics(
  workspace: WorkspaceMode,
  jobs: JobItemDTO[],
  appRows: Array<typeof schema.applications.$inferSelect>,
  configs: SearchConfigDTO[],
  profile: ProfileDTO
): AnalyticsSummaryDTO {
  const sentApps = appRows.filter((a) => {
    if (a.deliveryStatus !== 'sent') return false;
    // FR-27: Exclude simulation records from real stats in private workspace
    if (workspace === 'private' && a.isSimulation === 1) return false;
    return true;
  });

  // Deduplicate by jobId (one position counted once)
  const uniqueSentByJob = new Map<string, (typeof appRows)[number]>();
  for (const app of sentApps) {
    if (!uniqueSentByJob.has(app.jobId)) {
      uniqueSentByJob.set(app.jobId, app);
    }
  }
  const uniqueSent = Array.from(uniqueSentByJob.values());
  const jobMap = new Map(jobs.map((j) => [j.id, j]));

  const sentCount = uniqueSent.length;
  // Substantive responses exclude automatic "received" receipts
  const respondedCount = uniqueSent.filter((a) =>
    ['technical_test', 'interview', 'offer', 'rejected'].includes(a.recruitmentStatus)
  ).length;
  const interviewCount = uniqueSent.filter((a) =>
    ['interview', 'offer'].includes(a.recruitmentStatus)
  ).length;
  const offerCount = uniqueSent.filter((a) => a.recruitmentStatus === 'offer').length;

  const sourceCounts = new Map<string, number>([
    ['linkedin', 0],
    ['glints', 0],
  ]);
  const configCounts = new Map<string, number>();
  for (const c of configs) {
    configCounts.set(c.id, 0);
  }

  for (const app of uniqueSent) {
    const job = jobMap.get(app.jobId);
    const src = job?.primarySource ?? 'linkedin';
    sourceCounts.set(src, (sourceCounts.get(src) ?? 0) + 1);
    if (app.configId) {
      configCounts.set(app.configId, (configCounts.get(app.configId) ?? 0) + 1);
    }
  }

  // Missing skills insight (separate unverified vs missing)
  const verifiedSkillSet = new Set(
    profile.facts.filter((f) => f.verified).flatMap((f) => f.skills.map((s) => s.toLowerCase()))
  );
  const missingSkillMap = new Map<string, number>();
  for (const j of jobs) {
    for (const sk of [...j.requiredSkills, ...j.preferredSkills]) {
      if (!verifiedSkillSet.has(sk.toLowerCase())) {
        missingSkillMap.set(sk, (missingSkillMap.get(sk) ?? 0) + 1);
      }
    }
  }
  const missingSkills = Array.from(missingSkillMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([skill, count]) => ({ skill, count, isUnverified: true }));

  const minSample = 10;
  const maxGroupCount = Math.max(0, ...Array.from(configCounts.values()));
  const aiRecommendationReady = sentCount >= minSample && maxGroupCount >= minSample;

  const bySource = [
    { source: 'linkedin', label: 'LinkedIn', count: sourceCounts.get('linkedin') ?? 0, total: sentCount },
    { source: 'glints', label: 'Glints', count: sourceCounts.get('glints') ?? 0, total: sentCount },
  ];
  if ((sourceCounts.get('manual') ?? 0) > 0) {
    bySource.push({
      source: 'manual',
      label: 'Manual',
      count: sourceCounts.get('manual') ?? 0,
      total: sentCount,
    });
  }

  const byConfig = configs.map((c) => ({
    configId: c.id,
    name: c.name,
    count: configCounts.get(c.id) ?? 0,
    total: sentCount,
  }));

  const formatRate = (num: number, den: number) =>
    den === 0 ? 'belum ada data' : `${Math.round((num / den) * 100)}% (${num}/${den})`;

  return {
    sentCount,
    respondedCount,
    interviewCount,
    offerCount,
    uniqueJobsCount: jobs.length,
    readyPackagesCount: jobs.filter((j) => j.actionKind === 'ready_to_apply').length,
    needsReviewCount: jobs.filter((j) =>
      ['review_cv', 'review_letter', 'review_answer', 'complete_data', 'resolve_conflict'].includes(
        j.actionKind
      )
    ).length,
    responseRate: {
      numerator: respondedCount,
      denominator: sentCount,
      label: formatRate(respondedCount, sentCount),
    },
    interviewRate: {
      numerator: interviewCount,
      denominator: sentCount,
      label: formatRate(interviewCount, sentCount),
    },
    bySource,
    byConfig,
    missingSkills,
    aiRecommendationReady,
    aiRecommendationNotice: aiRecommendationReady
      ? `Analisis berbasis ${sentCount} lamaran terkirim dalam jendela 14 hari.`
      : workspace === 'demo'
        ? 'Data simulasi hari ini. Rekomendasi AI menunggu setidaknya 10 lamaran per kelompok dalam 14 hari.'
        : 'Sampel belum mencukupi. Rekomendasi AI menunggu setidaknya 10 lamaran nyata per kelompok dalam 14 hari.',
    aiRecommendations: aiRecommendationReady
      ? [
          {
            title: 'Prioritaskan kanal dengan respons tertinggi',
            detail: `Tingkat respons saat ini ${formatRate(respondedCount, sentCount)} dari ${sentCount} lamaran nyata.`,
            sampleSize: sentCount,
          },
        ]
      : [],
    periodLabel: '14 hari terakhir',
    includesSimulationData: workspace === 'demo',
  };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildAtsCvHtml(profile: ProfileDTO, jobTitle: string, company: string, cvDraftText: string): string {
  const contact = [profile.location, profile.email, profile.phone, profile.linkedinUrl, profile.portfolioUrl]
    .filter(Boolean)
    .map(escapeHtml)
    .join(' | ');
  const factsHtml = profile.facts
    .filter((f) => f.verified)
    .map(
      (f) =>
        `<div style="margin-bottom:8px;"><strong>${escapeHtml(f.title)}</strong>${
          f.organization ? ` - ${escapeHtml(f.organization)}` : ''
        }<br/><span>${escapeHtml(f.summary)}</span>${
          f.skills.length > 0 ? `<br/><small style="color:#444;">Skill: ${escapeHtml(f.skills.join(', '))}</small>` : ''
        }</div>`
    )
    .join('');

  return `<!doctype html>
<html lang="id"><head><meta charset="utf-8" /><style>
  body { font-family: Arial, Helvetica, sans-serif; color: #111; line-height: 1.5; padding: 28px; max-width: 760px; margin: 0 auto; }
  h1 { font-size: 22px; margin: 0 0 4px 0; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.05em; border-bottom: 1px solid #ccc; padding-bottom: 4px; margin: 18px 0 10px 0; }
  p, div { font-size: 12px; }
</style></head><body>
  <h1>${escapeHtml(profile.displayName)}</h1>
  <div style="color:#444;margin-bottom:14px;">${contact}</div>
  <h2>Ringkasan Profil - ${escapeHtml(jobTitle)} (${escapeHtml(company)})</h2>
  <div style="white-space:pre-line;">${escapeHtml(cvDraftText)}</div>
  ${factsHtml ? `<h2>Pengalaman, Proyek &amp; Pendidikan Terverifikasi</h2>${factsHtml}` : ''}
</body></html>`;
}

/**
 * Modul 3: Queue a verified HR Email application into D1 email_outbox for automated Gmail Apps Script sending.
 * Enforces mandatory review, anti-hallucination, dual quota, company limit, and demo isolation (FR-17).
 */
export async function queueHrEmailSend(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode,
  jobId: string,
  options?: {
    toEmail?: string;
    subject?: string;
    bodyText?: string;
  }
): Promise<{ ok: boolean; error?: string; outboxId?: string; applicationId?: string }> {
  if (workspace === 'demo') {
    return {
      ok: false,
      error: 'Pengiriman email HR nyata dinonaktifkan di Mode Simulasi demi menjaga isolasi demo.',
    };
  }

  const lockKey = `${workspace}:${jobId}`;
  if (activeReservationLocks.has(lockKey)) {
    return { ok: false, error: 'Lamaran ini sedang diproses.' };
  }
  activeReservationLocks.add(lockKey);

  try {
    const profile = await loadProfile(db, workspace);
    const configs = await loadConfigs(db, workspace);
    const jobRows = await db
      .select()
      .from(schema.jobs)
      .where(and(eq(schema.jobs.workspace, workspace), eq(schema.jobs.id, jobId)))
      .limit(1);
    const pkgRows = await db
      .select()
      .from(schema.jobPackages)
      .where(and(eq(schema.jobPackages.workspace, workspace), eq(schema.jobPackages.jobId, jobId)))
      .limit(1);

    if (!jobRows.length || !pkgRows.length) {
      return { ok: false, error: 'Lowongan atau paket tidak ditemukan.' };
    }

    const job = jobRows[0];
    const pkg = pkgRows[0];
    const cfg = configs.find((c) => c.id === pkg.configId) ?? null;

    const toEmail = (options?.toEmail || job.hrEmail || '').trim();
    if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
      return { ok: false, error: 'Alamat email HR yang valid wajib diisi sebelum masuk antrean kirim.' };
    }

    // Mandatory review & claims check (FR-14, FR-24)
    const claims = safeJson<ClaimAuditItem[]>(pkg.claimsAuditJson, []);
    if (claims.some((c) => !c.verified)) {
      return { ok: false, error: 'Masih ada klaim tanpa bukti pada draf. Perbaiki sebelum mengirim.' };
    }
    if (
      pkg.cvApproved !== 1 ||
      pkg.cvNeedsReReview === 1 ||
      (pkg.letterRequired === 1 && pkg.letterApproved !== 1) ||
      (pkg.answerRequired === 1 && pkg.answerApproved !== 1)
    ) {
      return { ok: false, error: 'Semua tulisan AI wajib ditinjau dan disetujui sebelum dikirim ke HR.' };
    }

    // Duplicate & unconfirmed guard (FR-08, FR-10)
    const priorApps = await db
      .select()
      .from(schema.applications)
      .where(and(eq(schema.applications.workspace, workspace), eq(schema.applications.jobId, jobId)));
    const blocking = priorApps.find((a) =>
      ['sent', 'sending', 'reserved', 'unconfirmed'].includes(a.deliveryStatus)
    );
    if (blocking) {
      return { ok: false, error: 'Lowongan ini sudah pernah dikirim atau sedang mengantre di outbox.' };
    }

    // Company rolling limit (FR-21)
    const history = await buildHistoryContext(db, workspace);
    const activeConfigs = configs.filter((c) => c.enabled);
    const strictestLimitCount =
      activeConfigs.length > 0
        ? Math.min(...activeConfigs.map((c) => c.companyLimitCount))
        : cfg?.companyLimitCount ?? 1;
    const strictestLimitDays =
      activeConfigs.length > 0
        ? Math.max(...activeConfigs.map((c) => c.companyLimitDays))
        : cfg?.companyLimitDays ?? 7;

    const windowMs = strictestLimitDays * 24 * 60 * 60 * 1000;
    const recentSameCo = history.recentCompanyApplications.filter((a) => {
      if (a.companyKey !== job.companyKey || a.jobId === job.id) return false;
      const diff = Date.now() - new Date(a.appliedAt).getTime();
      return diff >= 0 && diff < windowMs;
    });
    if (recentSameCo.length >= strictestLimitCount) {
      return {
        ok: false,
        error: `Batas posisi per perusahaan (${strictestLimitCount} dalam ${strictestLimitDays} hari) untuk ${job.company} tercapai.`,
      };
    }

    // Dual quota check (FR-09, FR-25)
    const quota = await getQuotaSummary(db, workspace);
    if (quota.globalRemaining <= 0) {
      return { ok: false, error: 'Kuota harian gabungan sudah habis.' };
    }
    if (cfg) {
      const cfgQuota = quota.configs.find((c) => c.configId === cfg.id);
      if (cfgQuota && cfgQuota.effectiveRemaining <= 0) {
        return { ok: false, error: `Kuota harian untuk "${cfg.name}" sudah habis.` };
      }
    }

    const now = new Date().toISOString();
    const appId = uid('app');
    const outboxId = uid('out');
    const subject =
      options?.subject?.trim() ||
      job.hrEmailSubject?.trim() ||
      `Lamaran ${job.title} - ${profile.displayName}`;
    const bodyText =
      options?.bodyText?.trim() ||
      pkg.letterDraftText?.trim() ||
      `Yth. Tim Rekrutmen ${job.company},\n\nSaya tertarik melamar posisi ${job.title}. Bersama email ini saya lampirkan CV saya untuk bahan pertimbangan.\n\nSalam,\n${profile.displayName}`;

    const cvHtml = buildAtsCvHtml(profile, job.title, job.company, pkg.cvDraftText);
    const safeName = `${profile.displayName}_${job.title}`.replace(/[^a-z0-9]+/gi, '_');
    const cvFilename = `CV_${safeName}.pdf`;

    const snapshot = {
      cvVersion: pkg.cvVersionRef,
      cvOriginText: pkg.cvOriginText,
      cvDraftText: pkg.cvDraftText,
      letterDraftText: bodyText,
      toEmail,
      subject,
    };

    await db.insert(schema.applications).values({
      id: appId,
      workspace,
      jobId,
      configId: pkg.configId,
      packageSnapshotJson: JSON.stringify(snapshot),
      channel: 'email_hr',
      isSimulation: 0,
      deliveryStatus: 'sending',
      recruitmentStatus: 'none',
      proofText: `Mengantre di Gmail Outbox menuju ${toEmail}.`,
      proofType: 'provider',
      quotaDate: getJakartaDateKey(),
      appliedAt: now,
      updatedAt: now,
    });

    await db.insert(schema.emailOutbox).values({
      id: outboxId,
      workspace,
      jobId,
      applicationId: appId,
      toEmail,
      subject,
      bodyText,
      cvHtml,
      cvFilename,
      status: 'queued',
      gmailMessageId: null,
      errorMessage: null,
      attempts: 0,
      createdAt: now,
      sentAt: null,
      updatedAt: now,
    });

    await db
      .update(schema.jobs)
      .set({ hrEmail: toEmail, hrEmailSubject: subject, channelCapability: 'email_hr', updatedAt: now })
      .where(eq(schema.jobs.id, jobId));

    await db
      .update(schema.jobPackages)
      .set({ deliveryStatus: 'sending', actionKind: 'queued', updatedAt: now })
      .where(eq(schema.jobPackages.id, pkg.id));

    await syncNotificationForJob(db, workspace, jobId, 'queued', 'Mengantre email HR', false);

    return { ok: true, outboxId, applicationId: appId };
  } finally {
    activeReservationLocks.delete(lockKey);
  }
}

export async function reportOutboxResult(
  db: DrizzleD1Database<typeof schema>,
  outboxId: string,
  result: {
    status: 'sent' | 'failed';
    gmailMessageId?: string | null;
    errorMessage?: string | null;
  }
): Promise<{ ok: boolean; error?: string }> {
  const rows = await db
    .select()
    .from(schema.emailOutbox)
    .where(eq(schema.emailOutbox.id, outboxId))
    .limit(1);
  if (!rows.length) return { ok: false, error: 'Item outbox tidak ditemukan.' };

  const item = rows[0];
  const now = new Date().toISOString();

  await db
    .update(schema.emailOutbox)
    .set({
      status: result.status,
      gmailMessageId: result.gmailMessageId ?? item.gmailMessageId,
      errorMessage: result.errorMessage ?? null,
      attempts: item.attempts + 1,
      sentAt: result.status === 'sent' ? now : item.sentAt,
      updatedAt: now,
    })
    .where(eq(schema.emailOutbox.id, outboxId));

  if (result.status === 'sent') {
    await db
      .update(schema.applications)
      .set({
        deliveryStatus: 'sent',
        recruitmentStatus: 'received',
        proofText: `Terkirim melalui Gmail ke ${item.toEmail}${
          result.gmailMessageId ? ` (ID: ${result.gmailMessageId})` : ''
        }. Catatan: bukti terkirim penyedia tidak otomatis berarti sudah dibaca HR.`,
        proofType: 'provider',
        appliedAt: now,
        quotaDate: getJakartaDateKey(),
        updatedAt: now,
      })
      .where(eq(schema.applications.id, item.applicationId));

    await db
      .update(schema.jobPackages)
      .set({
        deliveryStatus: 'sent',
        recruitmentStatus: 'received',
        actionKind: 'sent',
        updatedAt: now,
      })
      .where(
        and(
          eq(schema.jobPackages.workspace, item.workspace),
          eq(schema.jobPackages.jobId, item.jobId)
        )
      );
  } else {
    // Definite failure before delivery releases quota slot (PRD Bagian 8)
    await db
      .update(schema.applications)
      .set({
        deliveryStatus: 'failed',
        proofText: `Gagal mengirim email ke ${item.toEmail}: ${result.errorMessage || 'Kesalahan penyedia'}`,
        updatedAt: now,
      })
      .where(eq(schema.applications.id, item.applicationId));

    await db
      .update(schema.jobPackages)
      .set({
        deliveryStatus: 'ready',
        actionKind: 'ready_to_apply',
        updatedAt: now,
      })
      .where(
        and(
          eq(schema.jobPackages.workspace, item.workspace),
          eq(schema.jobPackages.jobId, item.jobId)
        )
      );
  }

  return { ok: true };
}
