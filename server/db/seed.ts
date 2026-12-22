import { eq } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { getJakartaDateKey, normalizeCompanyKey } from '../../shared/engine';
import type { SourceHealth, VerifiedFact, WorkspaceMode } from '../../shared/types';
import * as schema from './schema';

const DEMO_CV_SUMMARY =
  'Fresh graduate Teknik Informatika dengan pengalaman proyek frontend menggunakan React dan JavaScript. Membangun aplikasi manajemen uang serta sistem stok obat berbasis Laravel.';

const DEMO_FACTS: VerifiedFact[] = [
  {
    id: 'fact-edu-1',
    category: 'education',
    title: 'S1 Teknik Informatika',
    organization: 'Universitas Diponegoro',
    summary: 'Lulusan baru Teknik Informatika dengan fokus rekayasa perangkat lunak dan antarmuka web.',
    skills: ['JavaScript', 'HTML', 'CSS', 'SQL'],
    verified: true,
  },
  {
    id: 'fact-proj-1',
    category: 'project',
    title: 'Aplikasi Manajemen Uang',
    summary: 'Membangun aplikasi pencatatan pemasukan, anggaran, dan laporan keuangan interaktif berbasis React dan JavaScript.',
    skills: ['React', 'JavaScript', 'Tailwind CSS', 'TypeScript'],
    verified: true,
  },
  {
    id: 'fact-proj-2',
    category: 'project',
    title: 'Sistem Stok Obat',
    summary: 'Mengembangkan sistem pengelolaan inventaris dan pelaporan stok obat berbasis Laravel dan MySQL.',
    skills: ['Laravel', 'PHP', 'MySQL', 'REST API'],
    verified: true,
  },
  {
    id: 'fact-intern-1',
    category: 'internship',
    title: 'Magang Frontend Developer',
    organization: 'Studio Web Semarang',
    durationMonths: 6,
    summary: 'Mengimplementasikan komponen antarmuka responsif dan integrasi API untuk portal internal.',
    skills: ['React', 'JavaScript', 'CSS', 'Git'],
    verified: true,
  },
];

const DEFAULT_SOURCES: SourceHealth[] = [
  {
    id: 'linkedin',
    name: 'LinkedIn',
    enabled: true,
    status: 'active',
    lastSuccessAt: '2026-12-21T05:45:00.000Z',
    lastError: null,
  },
  {
    id: 'glints',
    name: 'Glints',
    enabled: true,
    status: 'active',
    lastSuccessAt: '2026-12-21T05:45:00.000Z',
    lastError: null,
  },
];

export async function ensureWorkspaceSeeded(
  db: DrizzleD1Database<typeof schema>,
  workspace: WorkspaceMode
): Promise<void> {
  const existing = await db
    .select()
    .from(schema.profiles)
    .where(eq(schema.profiles.workspace, workspace))
    .limit(1);

  if (existing.length > 0) return;

  if (workspace === 'demo') {
    await seedDemoWorkspace(db);
  } else {
    await seedPrivateWorkspace(db);
  }
}

export async function resetDemoWorkspace(db: DrizzleD1Database<typeof schema>): Promise<void> {
  await db.delete(schema.notifications).where(eq(schema.notifications.workspace, 'demo'));
  await db.delete(schema.applications).where(eq(schema.applications.workspace, 'demo'));
  await db.delete(schema.jobPackages).where(eq(schema.jobPackages.workspace, 'demo'));
  await db.delete(schema.jobs).where(eq(schema.jobs.workspace, 'demo'));
  await db.delete(schema.searchConfigs).where(eq(schema.searchConfigs.workspace, 'demo'));
  await db.delete(schema.answerBank).where(eq(schema.answerBank.workspace, 'demo'));
  await db.delete(schema.jobQueue).where(eq(schema.jobQueue.workspace, 'demo'));
  await db.delete(schema.importLogs).where(eq(schema.importLogs.workspace, 'demo'));
  await db.delete(schema.aiUsage).where(eq(schema.aiUsage.workspace, 'demo'));
  await db.delete(schema.profiles).where(eq(schema.profiles.workspace, 'demo'));
  await seedDemoWorkspace(db);
}

async function seedPrivateWorkspace(db: DrizzleD1Database<typeof schema>): Promise<void> {
  const now = new Date().toISOString();
  await db.insert(schema.profiles).values({
    id: 'profile-private',
    workspace: 'private',
    displayName: 'Pemilik Akun',
    initials: 'PA',
    email: '',
    location: 'Semarang, Indonesia',
    cvSummary: DEMO_CV_SUMMARY,
    cvVersion: 1,
    factsJson: JSON.stringify(DEMO_FACTS),
    monitoringEnabled: 1,
    globalDailyQuota: 10,
    activeHoursStart: '08:00',
    activeHoursEnd: '17:00',
    timezone: 'Asia/Jakarta',
    syncIntervalMinutes: 15,
    lastSyncAt: now,
    sourcesJson: JSON.stringify(DEFAULT_SOURCES),
    updatedAt: now,
  });

  await db.insert(schema.searchConfigs).values({
    id: 'cfg-private-frontend',
    workspace: 'private',
    name: 'Frontend Indonesia',
    targetRolesJson: JSON.stringify(['Junior Frontend Developer', 'React Developer']),
    synonymsJson: JSON.stringify(['Frontend Engineer', 'Web Developer']),
    acceptedLevelsJson: JSON.stringify(['fresh_graduate', 'junior']),
    excludedLevelsJson: JSON.stringify(['senior']),
    location: 'Indonesia',
    workModesJson: JSON.stringify(['remote', 'hybrid']),
    contractTypesJson: JSON.stringify(['Penuh waktu', 'Kontrak']),
    requiredSkillsJson: JSON.stringify(['React', 'JavaScript']),
    preferredSkillsJson: JSON.stringify(['TypeScript', 'Tailwind CSS']),
    excludedSkillsJson: JSON.stringify([]),
    excludedCompaniesJson: JSON.stringify([]),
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
    enabled: 1,
    sourcesJson: JSON.stringify(['linkedin', 'glints']),
    createdAt: now,
    updatedAt: now,
  });
}

async function seedDemoWorkspace(db: DrizzleD1Database<typeof schema>): Promise<void> {
  const now = '2026-12-21T05:45:00.000Z';
  const todayKey = getJakartaDateKey();

  await db.insert(schema.profiles).values({
    id: 'profile-demo',
    workspace: 'demo',
    displayName: 'Kepin',
    initials: 'EK',
    email: 'kepin.demo@example.invalid',
    location: 'Semarang, Indonesia',
    cvSummary: DEMO_CV_SUMMARY,
    cvVersion: 1,
    factsJson: JSON.stringify(DEMO_FACTS),
    monitoringEnabled: 1,
    globalDailyQuota: 10,
    activeHoursStart: '08:00',
    activeHoursEnd: '17:00',
    timezone: 'Asia/Jakarta',
    syncIntervalMinutes: 15,
    lastSyncAt: now,
    sourcesJson: JSON.stringify(DEFAULT_SOURCES),
    updatedAt: now,
  });

  await db.insert(schema.searchConfigs).values([
    {
      id: 'cfg-demo-frontend',
      workspace: 'demo',
      name: 'Frontend Developer',
      targetRolesJson: JSON.stringify(['Frontend Developer', 'React Developer', 'Frontend Engineer', 'UI Engineer']),
      synonymsJson: JSON.stringify(['Web Developer', 'UI Developer']),
      acceptedLevelsJson: JSON.stringify(['fresh_graduate', 'junior']),
      excludedLevelsJson: JSON.stringify(['senior']),
      location: 'Indonesia',
      workModesJson: JSON.stringify(['remote', 'hybrid']),
      contractTypesJson: JSON.stringify(['Penuh waktu', 'Kontrak']),
      requiredSkillsJson: JSON.stringify(['React', 'JavaScript']),
      preferredSkillsJson: JSON.stringify(['TypeScript', 'Tailwind CSS']),
      excludedSkillsJson: JSON.stringify([]),
      excludedCompaniesJson: JSON.stringify([]),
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
      enabled: 1,
      sourcesJson: JSON.stringify(['linkedin', 'glints']),
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cfg-demo-fullstack',
      workspace: 'demo',
      name: 'Fullstack Developer',
      targetRolesJson: JSON.stringify(['Fullstack Developer', 'Fullstack Engineer', 'Web Engineer']),
      synonymsJson: JSON.stringify(['Integration Engineer', 'Product Engineer']),
      acceptedLevelsJson: JSON.stringify(['fresh_graduate', 'junior']),
      excludedLevelsJson: JSON.stringify(['senior']),
      location: 'Semarang',
      workModesJson: JSON.stringify(['remote', 'hybrid', 'onsite']),
      contractTypesJson: JSON.stringify(['Penuh waktu', 'Kontrak']),
      requiredSkillsJson: JSON.stringify(['React', 'JavaScript', 'Laravel']),
      preferredSkillsJson: JSON.stringify(['MySQL', 'REST API']),
      excludedSkillsJson: JSON.stringify([]),
      excludedCompaniesJson: JSON.stringify([]),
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
      priorityOrder: 2,
      packageName: 'Paket Fullstack',
      language: 'id',
      mode: 'simulation',
      enabled: 1,
      sourcesJson: JSON.stringify(['linkedin', 'glints']),
      createdAt: now,
      updatedAt: now,
    },
  ]);

  await db.insert(schema.answerBank).values([
    {
      id: 'ans-demo-1',
      workspace: 'demo',
      questionPattern: 'Kapan bisa mulai bekerja?',
      category: 'availability',
      language: 'id',
      currency: null,
      period: 'none',
      answerText: 'Saya siap mulai bekerja segera setelah proses rekrutmen selesai.',
      origin: 'user',
      scope: 'reusable',
      revoked: 0,
      version: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'ans-demo-2',
      workspace: 'demo',
      questionPattern: 'Ekspektasi gaji bulanan (IDR)',
      category: 'salary',
      language: 'id',
      currency: 'IDR',
      period: 'monthly',
      answerText: 'Rp7.000.000 - Rp9.000.000 per bulan (terbuka untuk diskusi sesuai peran).',
      origin: 'user',
      scope: 'reusable',
      revoked: 0,
      version: 1,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  interface DemoJobSeed {
    id: string;
    title: string;
    company: string;
    logoKey: string;
    location: string;
    workMode: 'remote' | 'hybrid' | 'onsite';
    countryScope: 'indonesia' | 'global' | 'unknown';
    source: 'linkedin' | 'glints';
    configId: string;
    score: number;
    selectionStatus: 'prioritized' | 'needs_info' | 'new' | 'skipped';
    deliveryStatus: 'draft' | 'needs_review' | 'ready' | 'sent';
    recruitmentStatus: 'none' | 'received' | 'technical_test' | 'interview';
    actionKind:
      | 'review_cv'
      | 'review_letter'
      | 'review_answer'
      | 'ready_to_apply'
      | 'complete_data'
      | 'new'
      | 'sent';
    cvApproved: number;
    letterRequired: number;
    letterApproved: number;
    answerRequired: number;
    answerApproved: number;
    skills: string[];
    missingFields?: string[];
    answerQuestion?: string;
    applyUrl: string;
  }

  const demoJobs: DemoJobSeed[] = [
    // 6 Perlu tindakan
    {
      id: 'job-demo-01',
      title: 'Frontend Developer',
      company: 'Gojek',
      logoKey: 'gojek',
      location: 'Jakarta',
      workMode: 'hybrid',
      countryScope: 'indonesia',
      source: 'linkedin',
      configId: 'cfg-demo-frontend',
      score: 96,
      selectionStatus: 'prioritized',
      deliveryStatus: 'needs_review',
      recruitmentStatus: 'none',
      actionKind: 'review_cv',
      cvApproved: 0,
      letterRequired: 0,
      letterApproved: 0,
      answerRequired: 0,
      answerApproved: 0,
      skills: ['React', 'JavaScript'],
      applyUrl: 'https://www.linkedin.com/jobs/view/demo-gojek-fe',
    },
    {
      id: 'job-demo-02',
      title: 'React Developer',
      company: 'Traveloka',
      logoKey: 'traveloka',
      location: 'Remote',
      workMode: 'remote',
      countryScope: 'indonesia',
      source: 'linkedin',
      configId: 'cfg-demo-frontend',
      score: 92,
      selectionStatus: 'prioritized',
      deliveryStatus: 'needs_review',
      recruitmentStatus: 'none',
      actionKind: 'review_letter',
      cvApproved: 1,
      letterRequired: 1,
      letterApproved: 0,
      answerRequired: 0,
      answerApproved: 0,
      skills: ['React', 'JavaScript'],
      applyUrl: 'https://www.linkedin.com/jobs/view/demo-traveloka-react',
    },
    {
      id: 'job-demo-03',
      title: 'Fullstack Developer',
      company: 'Xendit',
      logoKey: 'xendit',
      location: 'Remote',
      workMode: 'remote',
      countryScope: 'indonesia',
      source: 'glints',
      configId: 'cfg-demo-fullstack',
      score: 89,
      selectionStatus: 'prioritized',
      deliveryStatus: 'needs_review',
      recruitmentStatus: 'none',
      actionKind: 'review_answer',
      cvApproved: 1,
      letterRequired: 0,
      letterApproved: 0,
      answerRequired: 1,
      answerApproved: 0,
      answerQuestion: 'Mengapa tertarik dengan posisi ini?',
      skills: ['React', 'JavaScript', 'Laravel'],
      applyUrl: 'https://glints.com/id/opportunities/jobs/demo-xendit-fs',
    },
    {
      id: 'job-demo-04',
      title: 'Frontend Engineer',
      company: 'Tokopedia',
      logoKey: 'tokopedia',
      location: 'Jakarta',
      workMode: 'hybrid',
      countryScope: 'indonesia',
      source: 'linkedin',
      configId: 'cfg-demo-frontend',
      score: 88,
      selectionStatus: 'prioritized',
      deliveryStatus: 'ready',
      recruitmentStatus: 'none',
      actionKind: 'ready_to_apply',
      cvApproved: 1,
      letterRequired: 0,
      letterApproved: 0,
      answerRequired: 0,
      answerApproved: 0,
      skills: ['React', 'JavaScript'],
      applyUrl: 'https://www.linkedin.com/jobs/view/demo-tokopedia-fe',
    },
    {
      id: 'job-demo-05',
      title: 'Web Developer',
      company: 'DANA',
      logoKey: 'dana',
      location: 'Jakarta',
      workMode: 'hybrid',
      countryScope: 'unknown',
      source: 'glints',
      configId: 'cfg-demo-frontend',
      score: 84,
      selectionStatus: 'needs_info',
      deliveryStatus: 'draft',
      recruitmentStatus: 'none',
      actionKind: 'complete_data',
      cvApproved: 0,
      letterRequired: 0,
      letterApproved: 0,
      answerRequired: 0,
      answerApproved: 0,
      missingFields: ['countryScope'],
      skills: ['React', 'JavaScript'],
      applyUrl: 'https://glints.com/id/opportunities/jobs/demo-dana-web',
    },
    {
      id: 'job-demo-06',
      title: 'Fullstack Engineer',
      company: 'Bukalapak',
      logoKey: 'bukalapak',
      location: 'Remote',
      workMode: 'remote',
      countryScope: 'indonesia',
      source: 'glints',
      configId: 'cfg-demo-fullstack',
      score: 81,
      selectionStatus: 'prioritized',
      deliveryStatus: 'needs_review',
      recruitmentStatus: 'none',
      actionKind: 'review_cv',
      cvApproved: 0,
      letterRequired: 0,
      letterApproved: 0,
      answerRequired: 0,
      answerApproved: 0,
      skills: ['React', 'JavaScript', 'Laravel'],
      applyUrl: 'https://glints.com/id/opportunities/jobs/demo-bukalapak-fs',
    },
    // 6 Baru
    {
      id: 'job-demo-07',
      title: 'Frontend Engineer',
      company: 'Linear',
      logoKey: 'linear',
      location: 'Remote',
      workMode: 'remote',
      countryScope: 'global',
      source: 'linkedin',
      configId: 'cfg-demo-frontend',
      score: 90,
      selectionStatus: 'new',
      deliveryStatus: 'draft',
      recruitmentStatus: 'none',
      actionKind: 'new',
      cvApproved: 0,
      letterRequired: 0,
      letterApproved: 0,
      answerRequired: 0,
      answerApproved: 0,
      skills: ['React', 'TypeScript'],
      applyUrl: 'https://www.linkedin.com/jobs/view/demo-linear-fe',
    },
    {
      id: 'job-demo-08',
      title: 'UI Engineer',
      company: 'Vercel',
      logoKey: 'vercel',
      location: 'Remote',
      workMode: 'remote',
      countryScope: 'global',
      source: 'linkedin',
      configId: 'cfg-demo-frontend',
      score: 88,
      selectionStatus: 'new',
      deliveryStatus: 'draft',
      recruitmentStatus: 'none',
      actionKind: 'new',
      cvApproved: 0,
      letterRequired: 0,
      letterApproved: 0,
      answerRequired: 0,
      answerApproved: 0,
      skills: ['React', 'JavaScript', 'CSS'],
      applyUrl: 'https://www.linkedin.com/jobs/view/demo-vercel-ui',
    },
    {
      id: 'job-demo-09',
      title: 'Junior React Developer',
      company: 'DANA',
      logoKey: 'dana',
      location: 'Jakarta',
      workMode: 'hybrid',
      countryScope: 'indonesia',
      source: 'glints',
      configId: 'cfg-demo-frontend',
      score: 83,
      selectionStatus: 'new',
      deliveryStatus: 'draft',
      recruitmentStatus: 'none',
      actionKind: 'new',
      cvApproved: 0,
      letterRequired: 0,
      letterApproved: 0,
      answerRequired: 0,
      answerApproved: 0,
      skills: ['React', 'JavaScript'],
      applyUrl: 'https://glints.com/id/opportunities/jobs/demo-dana-jr-react',
    },
    {
      id: 'job-demo-10',
      title: 'Web Engineer',
      company: 'Gojek',
      logoKey: 'gojek',
      location: 'Jakarta',
      workMode: 'hybrid',
      countryScope: 'indonesia',
      source: 'linkedin',
      configId: 'cfg-demo-fullstack',
      score: 79,
      selectionStatus: 'new',
      deliveryStatus: 'draft',
      recruitmentStatus: 'none',
      actionKind: 'new',
      cvApproved: 0,
      letterRequired: 0,
      letterApproved: 0,
      answerRequired: 0,
      answerApproved: 0,
      skills: ['JavaScript', 'React'],
      applyUrl: 'https://www.linkedin.com/jobs/view/demo-gojek-web',
    },
    {
      id: 'job-demo-11',
      title: 'Integration Engineer',
      company: 'Xendit',
      logoKey: 'xendit',
      location: 'Remote',
      workMode: 'remote',
      countryScope: 'indonesia',
      source: 'glints',
      configId: 'cfg-demo-fullstack',
      score: 76,
      selectionStatus: 'new',
      deliveryStatus: 'draft',
      recruitmentStatus: 'none',
      actionKind: 'new',
      cvApproved: 0,
      letterRequired: 0,
      letterApproved: 0,
      answerRequired: 0,
      answerApproved: 0,
      skills: ['JavaScript', 'REST API'],
      applyUrl: 'https://glints.com/id/opportunities/jobs/demo-xendit-int',
    },
    {
      id: 'job-demo-12',
      title: 'Product Engineer',
      company: 'Traveloka',
      logoKey: 'traveloka',
      location: 'Jakarta',
      workMode: 'hybrid',
      countryScope: 'indonesia',
      source: 'linkedin',
      configId: 'cfg-demo-fullstack',
      score: 72,
      selectionStatus: 'new',
      deliveryStatus: 'draft',
      recruitmentStatus: 'none',
      actionKind: 'new',
      cvApproved: 0,
      letterRequired: 0,
      letterApproved: 0,
      answerRequired: 0,
      answerApproved: 0,
      skills: ['React', 'JavaScript'],
      applyUrl: 'https://www.linkedin.com/jobs/view/demo-traveloka-pe',
    },
    // 4 Lamaran terkirim (3 LinkedIn, 1 Glints; 3 Frontend, 1 Fullstack; 2 Direspons: Tes teknis + Wawancara; 1 Wawancara)
    {
      id: 'job-demo-13',
      title: 'Frontend Developer',
      company: 'DANA',
      logoKey: 'dana',
      location: 'Jakarta',
      workMode: 'hybrid',
      countryScope: 'indonesia',
      source: 'linkedin',
      configId: 'cfg-demo-frontend',
      score: 95,
      selectionStatus: 'prioritized',
      deliveryStatus: 'sent',
      recruitmentStatus: 'received',
      actionKind: 'sent',
      cvApproved: 1,
      letterRequired: 0,
      letterApproved: 0,
      answerRequired: 0,
      answerApproved: 0,
      skills: ['React', 'JavaScript'],
      applyUrl: 'https://www.linkedin.com/jobs/view/demo-dana-fe',
    },
    {
      id: 'job-demo-14',
      title: 'React Engineer',
      company: 'Xendit',
      logoKey: 'xendit',
      location: 'Remote',
      workMode: 'remote',
      countryScope: 'indonesia',
      source: 'linkedin',
      configId: 'cfg-demo-frontend',
      score: 93,
      selectionStatus: 'prioritized',
      deliveryStatus: 'sent',
      recruitmentStatus: 'technical_test',
      actionKind: 'sent',
      cvApproved: 1,
      letterRequired: 0,
      letterApproved: 0,
      answerRequired: 0,
      answerApproved: 0,
      skills: ['React', 'TypeScript'],
      applyUrl: 'https://www.linkedin.com/jobs/view/demo-xendit-react',
    },
    {
      id: 'job-demo-15',
      title: 'Fullstack Developer',
      company: 'Vercel',
      logoKey: 'vercel',
      location: 'Remote',
      workMode: 'remote',
      countryScope: 'global',
      source: 'glints',
      configId: 'cfg-demo-fullstack',
      score: 89,
      selectionStatus: 'prioritized',
      deliveryStatus: 'sent',
      recruitmentStatus: 'received',
      actionKind: 'sent',
      cvApproved: 1,
      letterRequired: 0,
      letterApproved: 0,
      answerRequired: 0,
      answerApproved: 0,
      skills: ['React', 'JavaScript', 'Laravel'],
      applyUrl: 'https://glints.com/id/opportunities/jobs/demo-vercel-fs',
    },
    {
      id: 'job-demo-16',
      title: 'UI Developer',
      company: 'Linear',
      logoKey: 'linear',
      location: 'Remote',
      workMode: 'remote',
      countryScope: 'global',
      source: 'linkedin',
      configId: 'cfg-demo-frontend',
      score: 94,
      selectionStatus: 'prioritized',
      deliveryStatus: 'sent',
      recruitmentStatus: 'interview',
      actionKind: 'sent',
      cvApproved: 1,
      letterRequired: 0,
      letterApproved: 0,
      answerRequired: 0,
      answerApproved: 0,
      skills: ['React', 'JavaScript'],
      applyUrl: 'https://www.linkedin.com/jobs/view/demo-linear-ui',
    },
  ];

  for (const item of demoJobs) {
    const cvDraft = `${item.title}\n\n${DEMO_CV_SUMMARY}\n\nFokus pengembangan\n${item.skills.join(', ')}`;
    const letterDraft = `Yth. Tim Rekrutmen ${item.company},\n\nSaya tertarik melamar posisi ${item.title}. ${DEMO_CV_SUMMARY} Saya ingin membawa pengalaman ini untuk membantu tim mengembangkan produk yang mudah digunakan.\n\nSalam,\nKepin`;
    const answerDraft = `Saya tertarik dengan posisi ${item.title} karena ingin terlibat dalam pengembangan produk dari antarmuka sampai proses di baliknya. ${DEMO_CV_SUMMARY}`;

    await db.insert(schema.jobs).values({
      id: item.id,
      workspace: 'demo',
      title: item.title,
      company: item.company,
      companyKey: normalizeCompanyKey(item.company),
      location: item.location,
      workMode: item.workMode,
      countryScope: item.countryScope,
      level: 'junior',
      description: `Posisi ${item.title} di ${item.company} (${item.location}) mencari kandidat dengan kemampuan ${item.skills.join(', ')}.`,
      descriptionComplete: 1,
      requiredSkillsJson: JSON.stringify(item.skills),
      preferredSkillsJson: JSON.stringify(['TypeScript']),
      requiredExpMonths: null,
      preferredExpMonths: 6,
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: 'IDR',
      salaryPeriod: 'monthly',
      sourceJobId: `src-${item.id}`,
      companyJobId: null,
      applyUrl: item.applyUrl,
      channelCapability: 'simulation',
      primarySource: item.source,
      sourcesJson: JSON.stringify([item.source]),
      isClosed: 0,
      isReopened: 0,
      suspectedDuplicateOf: null,
      logoKey: item.logoKey,
      manualScoreOverride: item.score,
      createdAt: now,
      updatedAt: now,
    });

    const skillPts = Math.round((item.score / 100) * 35);
    const projPts = Math.round((item.score / 100) * 30);
    const levelPts = Math.min(20, Math.round((item.score / 100) * 20));
    const prefPts = Math.max(0, item.score - skillPts - projPts - levelPts);

    await db.insert(schema.jobPackages).values({
      id: `pkg-${item.id}`,
      workspace: 'demo',
      jobId: item.id,
      configId: item.configId,
      selectionStatus: item.selectionStatus,
      deliveryStatus: item.deliveryStatus,
      recruitmentStatus: item.recruitmentStatus,
      actionKind: item.actionKind,
      score: item.score,
      scoreMin: item.score,
      scoreMax: item.score,
      scoreBreakdownJson: JSON.stringify({
        score: item.score,
        scoreMin: item.score,
        scoreMax: item.score,
        insufficientData: false,
        crossesThreshold: false,
        components: [
          {
            key: 'skill',
            label: 'Skill utama',
            maxPoints: 35,
            earnedPoints: skillPts,
            unknownPoints: 0,
            applicable: true,
            evidence: item.skills.map((s) => `${s} terverifikasi di profil`),
          },
          {
            key: 'project',
            label: 'Proyek atau pengalaman',
            maxPoints: 30,
            earnedPoints: projPts,
            unknownPoints: 0,
            applicable: true,
            evidence: ['Aplikasi Manajemen Uang', 'Sistem Stok Obat'],
          },
          {
            key: 'level',
            label: 'Level',
            maxPoints: 20,
            earnedPoints: levelPts,
            unknownPoints: 0,
            applicable: true,
            evidence: ['Sesuai level junior / fresh graduate'],
          },
          {
            key: 'preference',
            label: 'Preferensi',
            maxPoints: 15,
            earnedPoints: prefPts,
            unknownPoints: 0,
            applicable: true,
            evidence: [`${item.location} · ${item.workMode}`],
          },
        ],
      }),
      reasonsJson: JSON.stringify(
        item.missingFields?.length
          ? ['Wilayah kerja yang diterima belum dipastikan untuk Indonesia.']
          : [`Cocok dengan kriteria ${item.skills.join(', ')} (${item.score}%).`]
      ),
      missingFieldsJson: JSON.stringify(item.missingFields ?? []),
      conflictConfigIdsJson: JSON.stringify([]),
      cvOriginText: DEMO_CV_SUMMARY,
      cvDraftText: cvDraft,
      cvApproved: item.cvApproved,
      cvVersionRef: 1,
      cvNeedsReReview: 0,
      letterRequired: item.letterRequired,
      letterDraftText: letterDraft,
      letterApproved: item.letterApproved,
      answerRequired: item.answerRequired,
      answerQuestion: item.answerQuestion ?? 'Mengapa tertarik dengan posisi ini?',
      answerContextJson: JSON.stringify({
        category: 'motivation',
        language: 'id',
        period: 'none',
      }),
      answerDraftText: answerDraft,
      answerApproved: item.answerApproved,
      answerSource: 'ai',
      claimsAuditJson: JSON.stringify([
        { claim: 'Aplikasi Manajemen Uang', factId: 'fact-proj-1', verified: true },
        { claim: 'Sistem Stok Obat', factId: 'fact-proj-2', verified: true },
      ]),
      updatedAt: now,
    });

    if (item.deliveryStatus === 'sent') {
      await db.insert(schema.applications).values({
        id: `app-${item.id}`,
        workspace: 'demo',
        jobId: item.id,
        configId: item.configId,
        packageSnapshotJson: JSON.stringify({
          cvVersion: 1,
          cvDraftText: cvDraft,
          letterDraftText: item.letterRequired ? letterDraft : null,
          answerDraftText: item.answerRequired ? answerDraft : null,
        }),
        channel: 'simulation',
        isSimulation: 1,
        deliveryStatus: 'sent',
        recruitmentStatus: item.recruitmentStatus,
        proofText: `Simulasi pengiriman tercatat pada 21 Desember 2026 tanpa menghubungi ${item.company}.`,
        proofType: 'simulation',
        quotaDate: todayKey,
        appliedAt: now,
        updatedAt: now,
      });
    }

    const notifLabelMap: Record<string, string> = {
      review_cv: 'Tinjau CV',
      review_letter: 'Tinjau surat',
      review_answer: 'Cek jawaban',
      ready_to_apply: 'Siap dilamar',
      complete_data: 'Lengkapi data',
    };

    if (notifLabelMap[item.actionKind]) {
      await db.insert(schema.notifications).values({
        id: `notif-${item.id}`,
        workspace: 'demo',
        jobId: item.id,
        actionLabel: notifLabelMap[item.actionKind],
        actionKind: item.actionKind,
        resolved: 0,
        createdAt: now,
        resolvedAt: null,
      });
    }
  }
}
