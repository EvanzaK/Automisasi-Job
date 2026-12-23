import { describe, expect, it } from 'vitest';
import {
  auditDraftClaims,
  computeVerifiedWorkExpMonths,
  evaluateJobAgainstConfig,
  findDuplicateJob,
  matchAnswerBank,
  selectWinningConfig,
  validateThresholds,
} from '../shared/engine';
import type { AnswerBankItemDTO, ProfileDTO, SearchConfigDTO } from '../shared/types';
import { createApp, type AppEnv } from '../server/app';
import { createLocalD1 } from '../server/db/d1-local';
import { drizzle } from 'drizzle-orm/d1';
import * as schema from '../server/db/schema';
import { runActiveDiscovery } from '../server/services/discovery';
import { generateAtsCvPdfBytes } from '../shared/pdf-generator';

const sampleProfile: ProfileDTO = {
  id: 'p1',
  workspace: 'private',
  displayName: 'Kepin',
  initials: 'EK',
  email: 'kepin@example.invalid',
  phone: '',
  linkedinUrl: '',
  githubUrl: '',
  portfolioUrl: '',
  location: 'Semarang, Indonesia',
  cvSummary:
    'Fresh graduate Teknik Informatika dengan pengalaman proyek frontend menggunakan React dan JavaScript.',
  cvVersion: 1,
  facts: [
    {
      id: 'f-work',
      category: 'work',
      title: 'Junior Web Developer',
      durationMonths: 6,
      summary: 'Mengembangkan antarmuka React.',
      skills: ['React', 'JavaScript'],
      verified: true,
    },
    {
      id: 'f-intern',
      category: 'internship',
      title: 'Magang Frontend',
      durationMonths: 6,
      summary: 'Magang React.',
      skills: ['React'],
      verified: true,
    },
    {
      id: 'f-proj',
      category: 'project',
      title: 'Aplikasi Manajemen Uang',
      durationMonths: 4,
      summary: 'Proyek pribadi.',
      skills: ['React', 'TypeScript'],
      verified: true,
    },
  ],
  monitoringEnabled: true,
  globalDailyQuota: 10,
  activeHoursStart: '08:00',
  activeHoursEnd: '17:00',
  timezone: 'Asia/Jakarta',
  syncIntervalMinutes: 15,
  lastSyncAt: new Date().toISOString(),
  sources: [],
  updatedAt: new Date().toISOString(),
};

const baseConfig: SearchConfigDTO = {
  id: 'cfg-fe',
  workspace: 'private',
  name: 'Frontend Indonesia',
  targetRoles: ['Junior Frontend Developer'],
  synonyms: [],
  acceptedLevels: ['fresh_graduate', 'junior'],
  excludedLevels: ['senior'],
  location: 'Indonesia',
  workModes: ['remote', 'hybrid'],
  contractTypes: ['Penuh waktu'],
  requiredSkills: ['React', 'JavaScript'],
  preferredSkills: ['TypeScript'],
  excludedSkills: [],
  excludedCompanies: [],
  salaryMin: null,
  salaryCurrency: 'IDR',
  salaryPeriod: 'monthly',
  emptySalaryPolicy: 'continue',
  experienceToleranceMonths: 6,
  companyLimitCount: 1,
  companyLimitDays: 7,
  reviewThreshold: 65,
  priorityThreshold: 85,
  dailyQuota: 6,
  priorityOrder: 1,
  packageName: 'Paket Frontend',
  language: 'id',
  mode: 'simulation',
  enabled: true,
  sources: ['linkedin', 'glints'],
  usedToday: 0,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

describe('PRD Decision Engine (FR-05, FR-06, FR-14, FR-18, FR-19, FR-20, FR-21, FR-23)', () => {
  it('FR-18: validates thresholds strictly and classifies boundaries 64, 65, 84, 85', () => {
    expect(validateThresholds(65, 85)).toBeNull();
    expect(validateThresholds(85, 65)).not.toBeNull();
    expect(validateThresholds(85, 85)).not.toBeNull();
    expect(validateThresholds(-1, 85)).not.toBeNull();

    const evalWithScore = (score: number) =>
      evaluateJobAgainstConfig(
        {
          id: `j-${score}`,
          title: 'Junior Frontend',
          company: 'Acme',
          companyKey: 'acme',
          location: 'Jakarta',
          workMode: 'hybrid',
          countryScope: 'indonesia',
          level: 'junior',
          description: 'Lengkap untuk React dan JavaScript.',
          descriptionComplete: true,
          requiredSkills: ['React', 'JavaScript'],
          preferredSkills: [],
          requiredExpMonths: null,
          preferredExpMonths: null,
          salaryMin: null,
          salaryMax: null,
          salaryCurrency: 'IDR',
          salaryPeriod: 'monthly',
          primarySource: 'linkedin',
          sources: ['linkedin'],
          isClosed: false,
          isReopened: false,
          manualScoreOverride: score,
        },
        baseConfig,
        sampleProfile,
        { activeOrSentJobIds: new Set(), unconfirmedJobIds: new Set(), recentCompanyApplications: [] }
      );

    expect(evalWithScore(64).selectionStatus).toBe('skipped');
    expect(evalWithScore(65).selectionStatus).toBe('new');
    expect(evalWithScore(84).selectionStatus).toBe('new');
    expect(evalWithScore(85).selectionStatus).toBe('prioritized');
  });

  it('FR-05 & FR-19 & FR-20: handles remote without Indonesia, preferred vs mandatory exp, and empty salary policy', () => {
    const emptyHistory = {
      activeOrSentJobIds: new Set<string>(),
      unconfirmedJobIds: new Set<string>(),
      recentCompanyApplications: [],
    };

    // Remote without Indonesia proof -> needs_info
    const remoteUnknown = evaluateJobAgainstConfig(
      {
        id: 'j-rem',
        title: 'Junior React',
        company: 'GlobalCo',
        companyKey: 'globalco',
        location: 'Remote',
        workMode: 'remote',
        countryScope: 'unknown',
        level: 'junior',
        description: 'Remote React developer position with full details provided here.',
        descriptionComplete: true,
        requiredSkills: ['React'],
        preferredSkills: [],
        requiredExpMonths: null,
        preferredExpMonths: null,
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: 'IDR',
        salaryPeriod: 'monthly',
        primarySource: 'linkedin',
        sources: ['linkedin'],
        isClosed: false,
        isReopened: false,
      },
      baseConfig,
      sampleProfile,
      emptyHistory
    );
    expect(remoteUnknown.selectionStatus).toBe('needs_info');
    expect(remoteUnknown.missingFields).toContain('countryScope');

    // FR-19: preferred exp deficit of 6 months within tolerance (6m) still considered, mandatory exp skipped
    const prefExpOk = evaluateJobAgainstConfig(
      {
        id: 'j-pref',
        title: 'Junior React',
        company: 'IndoCo',
        companyKey: 'indoco',
        location: 'Jakarta',
        workMode: 'hybrid',
        countryScope: 'indonesia',
        level: 'junior',
        description: 'Full description for React developer.',
        descriptionComplete: true,
        requiredSkills: ['React', 'JavaScript'],
        preferredSkills: [],
        requiredExpMonths: null,
        preferredExpMonths: 12, // candidate has 6m work -> deficit 6m <= tolerance 6m
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: 'IDR',
        salaryPeriod: 'monthly',
        primarySource: 'linkedin',
        sources: ['linkedin'],
        isClosed: false,
        isReopened: false,
      },
      baseConfig,
      sampleProfile,
      emptyHistory
    );
    expect(prefExpOk.selectionStatus).not.toBe('skipped');

    const mandatoryExpFail = evaluateJobAgainstConfig(
      {
        id: 'j-mand',
        title: 'Junior React',
        company: 'IndoCo',
        companyKey: 'indoco',
        location: 'Jakarta',
        workMode: 'hybrid',
        countryScope: 'indonesia',
        level: 'junior',
        description: 'Full description for React developer.',
        descriptionComplete: true,
        requiredSkills: ['React', 'JavaScript'],
        preferredSkills: [],
        requiredExpMonths: 12, // mandatory 12m > verified 6m -> MUST skip
        preferredExpMonths: null,
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: 'IDR',
        salaryPeriod: 'monthly',
        primarySource: 'linkedin',
        sources: ['linkedin'],
        isClosed: false,
        isReopened: false,
      },
      baseConfig,
      sampleProfile,
      emptyHistory
    );
    expect(mandatoryExpFail.selectionStatus).toBe('skipped');

    // FR-20: same job with empty salary -> review on config A, skip on config B
    const skipSalCfg: SearchConfigDTO = { ...baseConfig, emptySalaryPolicy: 'skip' };
    const reviewSalCfg: SearchConfigDTO = { ...baseConfig, emptySalaryPolicy: 'review' };
    const jobEmptySal = {
      id: 'j-sal',
      title: 'Junior React',
      company: 'IndoCo',
      companyKey: 'indoco',
      location: 'Jakarta',
      workMode: 'hybrid' as const,
      countryScope: 'indonesia' as const,
      level: 'junior' as const,
      description: 'Full description for React developer.',
      descriptionComplete: true,
      requiredSkills: ['React', 'JavaScript'],
      preferredSkills: [],
      requiredExpMonths: null,
      preferredExpMonths: null,
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: 'IDR',
      salaryPeriod: 'monthly' as const,
      primarySource: 'linkedin' as const,
      sources: ['linkedin' as const],
      isClosed: false,
      isReopened: false,
    };
    expect(evaluateJobAgainstConfig(jobEmptySal, skipSalCfg, sampleProfile, emptyHistory).selectionStatus).toBe('skipped');
    expect(evaluateJobAgainstConfig(jobEmptySal, reviewSalCfg, sampleProfile, emptyHistory).selectionStatus).toBe('needs_info');
  });

  it('FR-06, FR-14, FR-23: professional exp excludes internship/projects, answer bank respects period/scope, claims audit flags fabrications', () => {
    // Only work (6m), NOT internship (6m) or project (4m)
    expect(computeVerifiedWorkExpMonths(sampleProfile.facts)).toBe(6);

    const bank: AnswerBankItemDTO[] = [
      {
        id: 'a1',
        workspace: 'private',
        questionPattern: 'Ekspektasi gaji bulanan',
        category: 'salary',
        language: 'id',
        currency: 'IDR',
        period: 'monthly',
        answerText: 'Rp8.000.000',
        origin: 'user',
        scope: 'reusable',
        revoked: false,
        version: 1,
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'a2',
        workspace: 'private',
        questionPattern: 'Motivasi',
        category: 'motivation',
        language: 'id',
        currency: null,
        period: 'none',
        answerText: 'Sekali pakai',
        origin: 'user',
        scope: 'once',
        revoked: false,
        version: 1,
        createdAt: '',
        updatedAt: '',
      },
    ];

    // Monthly salary must NOT match yearly salary question
    expect(
      matchAnswerBank('Ekspektasi gaji tahunan', {
        category: 'salary',
        language: 'id',
        currency: 'IDR',
        period: 'yearly',
      }, bank)
    ).toBeNull();

    // Monthly salary matches monthly question
    expect(
      matchAnswerBank('Ekspektasi gaji bulanan', {
        category: 'salary',
        language: 'id',
        currency: 'IDR',
        period: 'monthly',
      }, bank)?.id
    ).toBe('a1');

    // Once-only answer never reused
    expect(
      matchAnswerBank('Motivasi', { category: 'motivation', language: 'id', period: 'none' }, bank)
    ).toBeNull();

    // FR-14: Fabricated 5 years exp or unverified certification is caught
    const claims = auditDraftClaims(
      'Saya memiliki 5 tahun pengalaman profesional dan AWS Certified Solutions Architect.',
      sampleProfile
    );
    expect(claims.some((c) => !c.verified)).toBe(true);
  });

  it('detects exact duplicates by companyJobId/URL and ties between configs with different packages', () => {
    const dup = findDuplicateJob(
      {
        title: 'Frontend Junior',
        company: 'Gojek',
        companyJobId: 'GJK-101',
        primarySource: 'glints',
      },
      [
        {
          id: 'j-1',
          title: 'Junior Frontend',
          company: 'PT Gojek Indonesia',
          companyKey: 'gojek',
          companyJobId: 'GJK-101',
          primarySource: 'linkedin',
        },
      ]
    );
    expect(dup.kind).toBe('exact');
    expect(dup.matchedJobId).toBe('j-1');

    // Tied priority with different packageName -> conflictConfigIds
    const cfgB: SearchConfigDTO = {
      ...baseConfig,
      id: 'cfg-fs',
      name: 'Fullstack Indonesia',
      packageName: 'Paket Fullstack',
      priorityOrder: 1,
    };
    const multi = selectWinningConfig(
      {
        id: 'j-tie',
        title: 'Junior Fullstack',
        company: 'Startup',
        companyKey: 'startup',
        location: 'Jakarta',
        workMode: 'hybrid',
        countryScope: 'indonesia',
        level: 'junior',
        description: 'Full description for React and JavaScript.',
        descriptionComplete: true,
        requiredSkills: ['React', 'JavaScript'],
        preferredSkills: [],
        requiredExpMonths: null,
        preferredExpMonths: null,
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: 'IDR',
        salaryPeriod: 'monthly',
        primarySource: 'linkedin',
        sources: ['linkedin'],
        isClosed: false,
        isReopened: false,
      },
      [baseConfig, cfgB],
      sampleProfile,
      { activeOrSentJobIds: new Set(), unconfirmedJobIds: new Set(), recentCompanyApplications: [] }
    );
    expect(multi.conflictConfigIds.length).toBe(2);
    expect(multi.selectionStatus).toBe('needs_info');
  });
});

describe('Full-Stack API Compliance (FR-03, FR-08, FR-10, FR-17, FR-22, FR-24, FR-29, FR-31)', () => {
  async function setupTestApp() {
    const localD1 = await createLocalD1(null);
    const env: AppEnv = {
      DB: localD1,
      OWNER_PASSWORD: 'secret-test-password',
      SESSION_SECRET: 'test-session-secret',
      IMPORT_WEBHOOK_SECRET: 'test-webhook-secret',
      AI_DAILY_NEURON_LIMIT: '10000',
    };
    return { app: createApp(() => env), env, localD1 };
  }

  it('FR-17 & FR-31: isolates demo from private and rejects unauthenticated private/import access', async () => {
    const { app, localD1 } = await setupTestApp();
    try {
      // Demo accessible without auth
      const demoRes = await app.request('/api/w/demo/snapshot');
      expect(demoRes.status).toBe(200);
      const demoData = (await demoRes.json()) as { jobs: unknown[]; profile: { displayName: string } };
      expect(demoData.profile.displayName).toBe('Kepin');
      expect(demoData.jobs.length).toBe(16);

      // Private blocked without auth
      const privBlocked = await app.request('/api/w/private/snapshot');
      expect(privBlocked.status).toBe(401);

      // Import blocked without webhook token
      const impBlocked = await app.request('/api/import/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspace: 'private',
          source: 'linkedin',
          messageId: 'm1',
          subject: 'Jobs',
          bodyText: 'Junior Frontend - Acme - Jakarta\nhttps://linkedin.com/jobs/view/123',
        }),
      });
      expect(impBlocked.status).toBe(401);

      // Owner login succeeds and unlocks private workspace
      const loginRes = await app.request('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'secret-test-password' }),
      });
      expect(loginRes.status).toBe(200);
      const { token } = (await loginRes.json()) as { token: string };

      const privOk = await app.request('/api/w/private/snapshot', {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(privOk.status).toBe(200);
    } finally {
      localD1.close();
    }
  });

  it('FR-03 & FR-29: parses multi-job email, prevents duplicate re-import, flags broken format', async () => {
    const { app, localD1 } = await setupTestApp();
    try {
      const multiEmailBody = [
        'Junior Frontend Developer - CompanyOne - Jakarta\nhttps://www.linkedin.com/jobs/view/1001\nMencari React dan JavaScript developer di Indonesia untuk tim web.',
        'React Developer - CompanyTwo - Remote\nhttps://www.linkedin.com/jobs/view/1002\nTerbuka untuk kandidat Indonesia dengan pengalaman proyek React.',
        'UI Engineer - CompanyThree - Semarang\nhttps://www.linkedin.com/jobs/view/1003\nMembangun komponen antarmuka modern berbasis React dan Tailwind CSS.',
      ].join('\n\n');

      const first = await app.request('/api/import/email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Temu-Import-Token': 'test-webhook-secret',
        },
        body: JSON.stringify({
          workspace: 'private',
          source: 'linkedin',
          messageId: 'msg-multi-1',
          subject: '3 lowongan baru',
          bodyText: multiEmailBody,
        }),
      });
      expect(first.status).toBe(200);
      const firstJson = (await first.json()) as { importedCount: number; duplicateCount: number };
      expect(firstJson.importedCount).toBe(3);

      // Re-processing identical message adds 0 new entries
      const second = await app.request('/api/import/email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Temu-Import-Token': 'test-webhook-secret',
        },
        body: JSON.stringify({
          workspace: 'private',
          source: 'linkedin',
          messageId: 'msg-multi-1',
          subject: '3 lowongan baru',
          bodyText: multiEmailBody,
        }),
      });
      const secondJson = (await second.json()) as { importedCount: number };
      expect(secondJson.importedCount).toBe(0);

      // FR-29: broken email format -> needsCheck=true, importedCount=0
      const broken = await app.request('/api/import/email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Temu-Import-Token': 'test-webhook-secret',
        },
        body: JSON.stringify({
          workspace: 'private',
          source: 'glints',
          messageId: 'msg-broken-1',
          subject: 'Promo tidak dikenal',
          bodyText: 'Halo pengguna, klik tombol di bawah untuk informasi umum.',
        }),
      });
      const brokenJson = (await broken.json()) as { needsCheck: boolean; importedCount: number };
      expect(brokenJson.needsCheck).toBe(true);
      expect(brokenJson.importedCount).toBe(0);
    } finally {
      localD1.close();
    }
  });

  it('FR-08, FR-10, FR-22, FR-24: enforces mandatory review, CV update re-review, and prevents duplicate/unconfirmed resend', async () => {
    const { app, localD1 } = await setupTestApp();
    try {
      // Unreviewed job (job-demo-01) CANNOT be sent
      const blockedApply = await app.request('/api/w/demo/jobs/job-demo-01/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'simulation' }),
      });
      expect(blockedApply.status).toBe(409);

      // Ready job (job-demo-04) simulates disconnect -> unconfirmed -> second send MUST be blocked
      const disconnectRes = await app.request('/api/w/demo/jobs/job-demo-04/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'simulate_disconnect' }),
      });
      expect(disconnectRes.status).toBe(200);
      const disconnectJson = (await disconnectRes.json()) as { deliveryStatus: string };
      expect(disconnectJson.deliveryStatus).toBe('unconfirmed');

      const retryBlocked = await app.request('/api/w/demo/jobs/job-demo-04/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'simulation' }),
      });
      expect(retryBlocked.status).toBe(409);

      // FR-22: Updating CV utama increments version & reopens review on approved unsent job (job-demo-02)
      const updateProf = await app.request('/api/w/demo/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: 'Kepin',
          cvSummary:
            'Fresh graduate Teknik Informatika dengan pengalaman proyek React, JavaScript, dan TypeScript (versi diperbarui).',
        }),
      });
      expect(updateProf.status).toBe(200);
      const updatedSnap = (await updateProf.json()) as {
        profile: { cvVersion: number };
        jobs: Array<{ id: string; cvApproved: boolean; cvNeedsReReview: boolean }>;
      };
      expect(updatedSnap.profile.cvVersion).toBe(2);
      const job02 = updatedSnap.jobs.find((j) => j.id === 'job-demo-02');
      expect(job02?.cvApproved).toBe(false);
      expect(job02?.cvNeedsReReview).toBe(true);
    } finally {
      localD1.close();
    }
  });

  it('Modul 1, 2, 3: HTML card parsing, Chrome Extension clip/autofill, batch approve & HR email outbox flow', async () => {
    const { app, localD1 } = await setupTestApp();
    try {
      // Login as owner
      const loginRes = await app.request('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'secret-test-password' }),
      });
      const { token } = (await loginRes.json()) as { token: string };
      const authHeaders = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };

      // Modul 1: Parse real HTML LinkedIn job alert cards
      const sampleHtml = `
        <table>
          <tr><td>
            <a href="https://www.linkedin.com/comm/jobs/view/88112233?trk=email">Junior Frontend Developer</a>
            <div>Nusantara Tech · Jakarta, Indonesia</div>
            <div>Mencari developer React dan JavaScript. Kirim CV ke hr@nusantaratech.id dengan subjek: Lamaran Frontend.</div>
          </td></tr>
        </table>
      `;
      const htmlImport = await app.request('/api/import/email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Temu-Import-Token': 'test-webhook-secret',
        },
        body: JSON.stringify({
          workspace: 'private',
          source: 'linkedin',
          messageId: 'html-msg-1',
          subject: 'LinkedIn Job Alerts',
          bodyText: '',
          bodyHtml: sampleHtml,
        }),
      });
      expect(htmlImport.status).toBe(200);
      const htmlRes = (await htmlImport.json()) as { importedCount: number; jobIds: string[] };
      expect(htmlRes.importedCount).toBe(1);
      const importedJobId = htmlRes.jobIds[0];

      // Modul 2: Chrome Extension clip & autofill
      const clipRes = await app.request('/api/w/private/jobs/clip', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          title: 'React Web Developer',
          company: 'Karya Digital',
          location: 'Jakarta, Indonesia',
          applyUrl: 'https://karyadigital.id/careers/react-dev',
          description:
            'Posisi Junior React Web Developer di Jakarta Indonesia. Skill wajib React dan JavaScript. Kirim lamaran ke careers@karyadigital.id.',
          source: 'manual',
        }),
      });
      expect(clipRes.status).toBe(200);
      const clipJson = (await clipRes.json()) as { job: { id: string; hrEmail: string | null } };
      expect(clipJson.job.hrEmail).toBe('careers@karyadigital.id');

      const autofillRes = await app.request(
        `/api/w/private/autofill?url=${encodeURIComponent('https://karyadigital.id/careers/react-dev')}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      expect(autofillRes.status).toBe(200);
      const autofillJson = (await autofillRes.json()) as { matchedJob: { id: string } | null };
      expect(autofillJson.matchedJob?.id).toBe(clipJson.job.id);

      // Modul 3: Batch approve + auto-queue HR email outbox + Apps Script poll & report sent
      const batchRes = await app.request('/api/w/private/jobs/batch-approve', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          jobIds: [importedJobId, clipJson.job.id],
          confirmedReviewed: true,
          queueHrEmails: true,
        }),
      });
      expect(batchRes.status).toBe(200);
      const batchJson = (await batchRes.json()) as {
        approvedIds: string[];
        queuedOutboxIds: string[];
      };
      expect(batchJson.approvedIds.length).toBe(2);
      expect(batchJson.queuedOutboxIds.length).toBeGreaterThanOrEqual(1);

      const pendingRes = await app.request('/api/outbox/pending', {
        headers: { 'X-Temu-Import-Token': 'test-webhook-secret' },
      });
      expect(pendingRes.status).toBe(200);
      const pendingJson = (await pendingRes.json()) as { items: Array<{ id: string; cvHtml: string }> };
      expect(pendingJson.items.length).toBeGreaterThanOrEqual(1);
      expect(pendingJson.items[0].cvHtml).toContain('<!doctype html>');

      // Report sent back from Apps Script
      const reportRes = await app.request(`/api/outbox/${pendingJson.items[0].id}/result`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Temu-Import-Token': 'test-webhook-secret',
        },
        body: JSON.stringify({ status: 'sent', gmailMessageId: 'gmail-msg-999' }),
      });
      expect(reportRes.status).toBe(200);

      // Demo workspace MUST block real HR email outbox sending (FR-17)
      const demoEmailBlocked = await app.request('/api/w/demo/jobs/job-demo-04/queue-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toEmail: 'hr@example.com' }),
      });
      expect(demoEmailBlocked.status).toBe(409);
    } finally {
      localD1.close();
    }
  });

  it('Active Internet Discovery, Pure-JS ATS PDF Generator, Batch Clip & Batch AI Answers', async () => {
    const { app, env, localD1 } = await setupTestApp();
    try {
      // 1. Pure-JS PDF generator produces valid selectable PDF 1.4 bytes
      const pdfBytes = generateAtsCvPdfBytes({
        profile: sampleProfile,
        jobTitle: 'Junior Frontend Developer',
        company: 'Gojek',
      });
      const pdfText = new TextDecoder().decode(pdfBytes);
      expect(pdfText.startsWith('%PDF-1.4')).toBe(true);
      expect(pdfText).toContain('Kepin');
      expect(pdfText).toContain('Aplikasi Manajemen Uang');
      expect(pdfText.trim().endsWith('%%EOF')).toBe(true);

      // Login as owner
      const loginRes = await app.request('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'secret-test-password' }),
      });
      const { token } = (await loginRes.json()) as { token: string };
      const authHeaders = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };

      // Profile CV PDF endpoint returns real application/pdf
      const pdfHttp = await app.request('/api/w/private/profile/cv.pdf', {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(pdfHttp.status).toBe(200);
      expect(pdfHttp.headers.get('content-type')).toContain('application/pdf');

      // 2. Active Internet Discovery with mocked external APIs (filters out Senior & US-only, imports Junior Worldwide)
      const db = drizzle(localD1 as unknown as Parameters<typeof drizzle>[0], { schema });
      const mockFetch = (async (url: string | URL) => {
        const u = String(url);
        if (u.includes('remotive.com')) {
          return new Response(
            JSON.stringify({
              jobs: [
                {
                  id: 501,
                  title: 'Junior Frontend Developer (React)',
                  company_name: 'RemoteIndo',
                  candidate_required_location: 'Worldwide',
                  url: 'https://remotive.com/jobs/501',
                  description:
                    '<p>Build web apps with React and JavaScript. Open worldwide including Indonesia.</p>',
                },
                {
                  id: 502,
                  title: 'Senior Principal Architect',
                  company_name: 'BigCorp',
                  candidate_required_location: 'Worldwide',
                  url: 'https://remotive.com/jobs/502',
                  description: '<p>Requires 10 years experience.</p>',
                },
                {
                  id: 503,
                  title: 'Junior Frontend Developer',
                  company_name: 'USOnlyCo',
                  candidate_required_location: 'US Only',
                  url: 'https://remotive.com/jobs/503',
                  description: '<p>US only React role.</p>',
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response('Not found', { status: 404 });
      }) as unknown as typeof fetch;

      const discSummary = await runActiveDiscovery(db, 'private', env, {
        fetchFn: mockFetch,
        maxImportPerRun: 10,
      });
      expect(discSummary.totalImported).toBe(1);
      expect(discSummary.totalMatchedFilter).toBe(1);

      // 3. Batch Clip (Glints search page) & Batch AI Answers
      const batchClip = await app.request('/api/w/private/jobs/clip-batch', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          source: 'glints',
          items: [
            {
              title: 'Junior Frontend Developer',
              company: 'StartupA',
              location: 'Jakarta',
              applyUrl: 'https://glints.com/id/opportunities/jobs/startup-a-fe',
              description: 'React JavaScript developer in Jakarta Indonesia.',
            },
            {
              title: 'Web Developer',
              company: 'StartupB',
              location: 'Semarang',
              applyUrl: 'https://glints.com/id/opportunities/jobs/startup-b-web',
              description: 'React Laravel developer in Semarang Indonesia.',
            },
          ],
        }),
      });
      expect(batchClip.status).toBe(200);
      const batchClipJson = (await batchClip.json()) as { importedCount: number };
      expect(batchClipJson.importedCount).toBe(2);

      const batchAnswers = await app.request('/api/w/private/autofill/answers-batch', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          jobTitle: 'Junior Frontend Developer',
          company: 'StartupA',
          questions: [
            { fieldId: 'temu-q-1', question: 'Ceritakan proyek React terbaik yang pernah Anda bangun?' },
          ],
        }),
      });
      expect(batchAnswers.status).toBe(200);
      const batchAnsJson = (await batchAnswers.json()) as {
        answers: Array<{ fieldId: string; answer: string }>;
      };
      expect(batchAnsJson.answers.length).toBe(1);
      expect(batchAnsJson.answers[0].answer.length).toBeGreaterThan(10);
    } finally {
      localD1.close();
    }
  });
});
