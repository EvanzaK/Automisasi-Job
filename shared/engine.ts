import type {
  ActionKind,
  AnswerBankItemDTO,
  AnswerCategory,
  ClaimAuditItem,
  CountryScope,
  DeliveryStatus,
  DiscoverySource,
  EmptySalaryPolicy,
  JobLevel,
  ProfileDTO,
  ScoreBreakdown,
  ScoreComponentDetail,
  SearchConfigDTO,
  SelectionStatus,
  VerifiedFact,
  WorkMode,
} from './types';

export interface EngineJobInput {
  id: string;
  title: string;
  company: string;
  companyKey: string;
  location: string;
  workMode: WorkMode;
  countryScope: CountryScope;
  level: JobLevel;
  description: string;
  descriptionComplete: boolean;
  requiredSkills: string[];
  preferredSkills: string[];
  requiredExpMonths: number | null;
  preferredExpMonths: number | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string;
  salaryPeriod: 'monthly' | 'yearly';
  sourceJobId?: string | null;
  companyJobId?: string | null;
  applyUrl?: string | null;
  primarySource: DiscoverySource;
  sources: DiscoverySource[];
  isClosed: boolean;
  isReopened: boolean;
  manualScoreOverride?: number | null;
}

export interface EngineHistoryContext {
  activeOrSentJobIds: Set<string>;
  unconfirmedJobIds: Set<string>;
  recentCompanyApplications: Array<{
    companyKey: string;
    appliedAt: string;
    jobId: string;
  }>;
  now?: Date;
}

export interface ConfigEvaluationResult {
  configId: string;
  configName: string;
  packageName: string;
  priorityOrder: number;
  selectionStatus: SelectionStatus;
  score: number;
  scoreMin: number;
  scoreMax: number;
  breakdown: ScoreBreakdown;
  reasons: string[];
  missingFields: string[];
  companyLimitBlocked: boolean;
  companyLimitDays: number;
  companyLimitCount: number;
}

export interface MultiConfigDecision {
  winningConfig: ConfigEvaluationResult | null;
  selectionStatus: SelectionStatus;
  score: number;
  scoreMin: number;
  scoreMax: number;
  breakdown: ScoreBreakdown;
  reasons: string[];
  missingFields: string[];
  conflictConfigIds: string[];
  companyLimitBlocked: boolean;
}

export function normalizeCompanyKey(company: string): string {
  return company
    .toLowerCase()
    .replace(/\b(pt|cv|tbk|inc|llc|ltd|co|indonesia|tech|teknologi|digital)\b\.?/g, ' ')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

export function normalizeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    parsed.hash = '';
    const keepParams = new URLSearchParams();
    for (const [k, v] of parsed.searchParams.entries()) {
      if (!/^utm_|ref|trk|tracking/i.test(k)) {
        keepParams.set(k, v);
      }
    }
    const qs = keepParams.toString();
    return `${parsed.origin.toLowerCase()}${parsed.pathname.replace(/\/+$/, '').toLowerCase()}${qs ? `?${qs}` : ''}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

export function titleSimilarity(a: string, b: string): number {
  const tokenize = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]+/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 1)
    );
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = new Set([...setA, ...setB]).size;
  return intersection / union;
}

export interface DuplicateCheckResult {
  kind: 'none' | 'exact' | 'suspected';
  matchedJobId: string | null;
  reason: string | null;
}

export function findDuplicateJob(
  incoming: {
    title: string;
    company: string;
    sourceJobId?: string | null;
    companyJobId?: string | null;
    applyUrl?: string | null;
    primarySource?: DiscoverySource;
  },
  existingJobs: Array<{
    id: string;
    title: string;
    company: string;
    companyKey: string;
    sourceJobId?: string | null;
    companyJobId?: string | null;
    applyUrl?: string | null;
    primarySource: DiscoverySource;
  }>
): DuplicateCheckResult {
  const incomingCompanyKey = normalizeCompanyKey(incoming.company);
  const incomingUrl = normalizeUrl(incoming.applyUrl);

  for (const job of existingJobs) {
    if (
      incoming.sourceJobId &&
      job.sourceJobId &&
      incoming.sourceJobId === job.sourceJobId &&
      incoming.primarySource === job.primarySource
    ) {
      return { kind: 'exact', matchedJobId: job.id, reason: 'ID lowongan sumber sama' };
    }
    if (
      incoming.companyJobId &&
      job.companyJobId &&
      incoming.companyJobId.toLowerCase() === job.companyJobId.toLowerCase() &&
      incomingCompanyKey === job.companyKey
    ) {
      return { kind: 'exact', matchedJobId: job.id, reason: 'Nomor posisi perusahaan sama' };
    }
    if (incomingUrl && job.applyUrl && incomingUrl === normalizeUrl(job.applyUrl)) {
      return { kind: 'exact', matchedJobId: job.id, reason: 'URL tujuan lamaran sama' };
    }
  }

  for (const job of existingJobs) {
    if (incomingCompanyKey && incomingCompanyKey === job.companyKey) {
      const sim = titleSimilarity(incoming.title, job.title);
      if (sim >= 0.75) {
        return {
          kind: 'suspected',
          matchedJobId: job.id,
          reason: `Dugaan duplikat judul mirip (${Math.round(sim * 100)}%) pada perusahaan yang sama`,
        };
      }
    }
  }

  return { kind: 'none', matchedJobId: null, reason: null };
}

export function validateThresholds(reviewThreshold: number, priorityThreshold: number): string | null {
  if (!Number.isInteger(reviewThreshold) || !Number.isInteger(priorityThreshold)) {
    return 'Ambang skor harus berupa bilangan bulat.';
  }
  if (reviewThreshold < 0 || priorityThreshold > 100 || reviewThreshold >= priorityThreshold) {
    return 'Ambang tinjau harus lebih kecil dari ambang prioritas dalam rentang 0 hingga 100.';
  }
  return null;
}

/**
 * FR-06: Only count verified professional work history when asked for professional experience.
 */
export function computeVerifiedWorkExpMonths(facts: VerifiedFact[]): number {
  return facts
    .filter((f) => f.verified && f.category === 'work')
    .reduce((acc, f) => acc + (f.durationMonths ?? 0), 0);
}

export function extractVerifiedSkills(profile: ProfileDTO): Set<string> {
  const skills = new Set<string>();
  for (const fact of profile.facts) {
    if (!fact.verified) continue;
    for (const s of fact.skills) {
      skills.add(s.trim().toLowerCase());
    }
  }
  // Also recognize verified skills mentioned directly in checked CV summary
  const summaryLower = profile.cvSummary.toLowerCase();
  const knownTokens = [
    'react',
    'javascript',
    'typescript',
    'laravel',
    'php',
    'node.js',
    'nodejs',
    'tailwind',
    'css',
    'html',
    'next.js',
    'nextjs',
    'vue',
    'sql',
    'postgresql',
    'mysql',
    'git',
    'rest api',
    'figma',
  ];
  for (const token of knownTokens) {
    if (summaryLower.includes(token)) {
      skills.add(token);
    }
  }
  return skills;
}

function normalizeSkill(s: string): string {
  return s.trim().toLowerCase();
}

export function getJakartaDateKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '12';
  const d = parts.find((p) => p.type === 'day')?.value ?? '21';
  return `${y}-${m}-${d}`;
}

export function isWithinActiveHours(
  startHHMM: string,
  endHHMM: string,
  date: Date = new Date()
): boolean {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const hh = Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
  const mm = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const currentMins = hh * 60 + mm;
  const [sh, sm] = startHHMM.split(':').map(Number);
  const [eh, em] = endHHMM.split(':').map(Number);
  const startMins = (sh || 0) * 60 + (sm || 0);
  const endMins = (eh || 23) * 60 + (em || 59);
  return currentMins >= startMins && currentMins <= endMins;
}

export function evaluateJobAgainstConfig(
  job: EngineJobInput,
  config: SearchConfigDTO,
  profile: ProfileDTO,
  history: EngineHistoryContext
): ConfigEvaluationResult {
  const reasons: string[] = [];
  const missingFields: string[] = [];
  const now = history.now ?? new Date();
  const verifiedSkills = extractVerifiedSkills(profile);
  const workExpMonths = computeVerifiedWorkExpMonths(profile.facts);

  let hardSkip = false;
  let hardHold = false;

  // Step 2: Check history
  if (history.unconfirmedJobIds.has(job.id)) {
    hardHold = true;
    reasons.push('Status pengiriman sebelumnya belum terkonfirmasi; pengiriman ulang dicegah.');
  } else if (history.activeOrSentJobIds.has(job.id) && !job.isReopened) {
    hardSkip = true;
    reasons.push('Lowongan sudah pernah dilamar atau sedang diproses.');
  } else if (history.activeOrSentJobIds.has(job.id) && job.isReopened) {
    hardHold = true;
    reasons.push('Lowongan dibuka ulang setelah lamaran sebelumnya; perlu diperiksa.');
  }

  // Step 3: Mandatory rules check
  if (job.isClosed) {
    hardSkip = true;
    reasons.push('Lowongan sudah ditutup.');
  }

  const excludedCompanies = config.excludedCompanies.map(normalizeCompanyKey);
  if (excludedCompanies.includes(job.companyKey)) {
    hardSkip = true;
    reasons.push(`Perusahaan ${job.company} masuk daftar pengecualian.`);
  }

  if (config.excludedLevels.includes(job.level)) {
    hardSkip = true;
    reasons.push(`Level posisi (${job.level}) melanggar syarat wajib konfigurasi ${config.name}.`);
  } else if (job.level === 'unknown') {
    hardHold = true;
    missingFields.push('level');
    reasons.push('Level posisi belum diketahui; perlu pemeriksaan.');
  } else if (config.acceptedLevels.length > 0 && !config.acceptedLevels.includes(job.level)) {
    hardSkip = true;
    reasons.push(`Level posisi (${job.level}) tidak termasuk target (${config.acceptedLevels.join(', ')}).`);
  }

  const jobAllSkills = [...job.requiredSkills, ...job.preferredSkills].map(normalizeSkill);
  for (const exSkill of config.excludedSkills.map(normalizeSkill)) {
    if (jobAllSkills.includes(exSkill)) {
      hardSkip = true;
      reasons.push(`Memuat skill yang dikecualikan: ${exSkill}.`);
    }
  }

  // Location / Remote Indonesia rule (PRD Bagian 2 Baris B & Bagian 5.3)
  if (job.countryScope === 'unknown') {
    hardHold = true;
    missingFields.push('countryScope');
    reasons.push('Remote atau lokasi belum memastikan kandidat dari Indonesia diterima.');
  } else if (job.countryScope === 'other') {
    hardSkip = true;
    reasons.push('Wilayah kerja tidak menerima kandidat dari Indonesia.');
  }

  // Incomplete description summary check (PRD Bagian 4 & FR-29)
  if (!job.descriptionComplete) {
    hardHold = true;
    missingFields.push('description');
    reasons.push('Email hanya berisi ringkasan; lengkapi persyaratan dari sumber sebelum keputusan akhir.');
  }

  // Salary rule (FR-20: empty salary is NEVER treated as 0)
  const salaryUnknown = job.salaryMin === null && job.salaryMax === null;
  if (salaryUnknown) {
    const policy: EmptySalaryPolicy = config.emptySalaryPolicy;
    if (policy === 'skip') {
      hardSkip = true;
      reasons.push('Gaji tidak dicantumkan dan aturan memilih lewati gaji kosong.');
    } else if (policy === 'review') {
      hardHold = true;
      missingFields.push('salary');
      reasons.push('Gaji belum dicantumkan; ditahan untuk tinjauan sesuai aturan.');
    } else if (policy === 'continue' && config.salaryMin !== null) {
      // PRD Bagian 5: Jika minimum mutlak wajib, pilihan lanjut hanya membawa ke tinjauan sampai nominal diketahui
      hardHold = true;
      missingFields.push('salary');
      reasons.push('Batas minimum gaji aktif, namun nominal gaji belum diketahui; perlu tinjauan.');
    }
  } else if (config.salaryMin !== null) {
    const offeredTop = job.salaryMax ?? job.salaryMin ?? 0;
    if (offeredTop < config.salaryMin) {
      hardSkip = true;
      reasons.push('Rentang gaji berada di bawah batas minimum yang ditentukan.');
    }
  }

  // Experience rule (FR-19: mandatory exp not bypassed by tolerance; preferred exp uses toleranceMonths)
  let preferredExpDeficitOutsideTolerance = false;
  if (job.requiredExpMonths !== null && workExpMonths < job.requiredExpMonths) {
    hardSkip = true;
    reasons.push(
      `Pengalaman wajib ${job.requiredExpMonths} bulan belum terpenuhi (terverifikasi: ${workExpMonths} bulan).`
    );
  }
  if (job.preferredExpMonths !== null && workExpMonths < job.preferredExpMonths) {
    const deficit = job.preferredExpMonths - workExpMonths;
    if (deficit <= config.experienceToleranceMonths) {
      reasons.push(
        `Selisih pengalaman diutamakan ${deficit} bulan masih dalam toleransi (${config.experienceToleranceMonths} bulan).`
      );
    } else {
      preferredExpDeficitOutsideTolerance = true;
      reasons.push(
        `Selisih pengalaman diutamakan ${deficit} bulan melebihi toleransi (${config.experienceToleranceMonths} bulan); prioritas diturunkan.`
      );
    }
  }

  // Rolling company limit check (FR-21)
  const windowMs = config.companyLimitDays * 24 * 60 * 60 * 1000;
  const recentSameCompany = history.recentCompanyApplications.filter((app) => {
    if (app.companyKey !== job.companyKey || app.jobId === job.id) return false;
    const diff = now.getTime() - new Date(app.appliedAt).getTime();
    return diff >= 0 && diff < windowMs;
  });
  const companyLimitBlocked = recentSameCompany.length >= config.companyLimitCount;
  if (companyLimitBlocked) {
    reasons.push(
      `Batas perusahaan tercapai (${recentSameCompany.length}/${config.companyLimitCount} posisi dalam ${config.companyLimitDays} hari untuk ${job.company}).`
    );
  }

  // Step 4: 4-component evidence score calculation (Skill 35, Project/Exp 30, Level 20, Preference 15)
  const components: ScoreComponentDetail[] = [];

  // 4.1 Skill utama (35)
  const skillsToEvaluate = Array.from(
    new Set([...job.requiredSkills, ...config.requiredSkills].map(normalizeSkill).filter(Boolean))
  );
  if (skillsToEvaluate.length > 0) {
    const perItem = 35 / skillsToEvaluate.length;
    let earned = 0;
    let unknown = 0;
    const evidence: string[] = [];
    for (const sk of skillsToEvaluate) {
      if (verifiedSkills.has(sk)) {
        earned += perItem;
        evidence.push(`Skill ${sk} didukung fakta profil terverifikasi`);
      } else if (!job.descriptionComplete) {
        unknown += perItem;
      }
    }
    components.push({
      key: 'skill',
      label: 'Skill utama',
      maxPoints: 35,
      earnedPoints: earned,
      unknownPoints: unknown,
      applicable: true,
      evidence,
    });
  } else {
    components.push({
      key: 'skill',
      label: 'Skill utama',
      maxPoints: 35,
      earnedPoints: 0,
      unknownPoints: 0,
      applicable: false,
      evidence: [],
    });
  }

  // 4.2 Proyek atau pengalaman (30)
  const verifiedProjectsOrWork = profile.facts.filter(
    (f) => f.verified && (f.category === 'work' || f.category === 'internship' || f.category === 'project')
  );
  if (verifiedProjectsOrWork.length > 0) {
    const relevantFacts = verifiedProjectsOrWork.filter((f) => {
      const factSkills = f.skills.map(normalizeSkill);
      const targetSkills = [...job.requiredSkills, ...job.preferredSkills, ...config.requiredSkills].map(
        normalizeSkill
      );
      return (
        targetSkills.length === 0 ||
        factSkills.some((fs) => targetSkills.includes(fs)) ||
        f.summary.toLowerCase().includes(job.title.toLowerCase().split(' ')[0])
      );
    });
    const ratio = relevantFacts.length > 0 ? Math.min(1, 0.65 + relevantFacts.length * 0.2) : 0.4;
    const earned = 30 * (preferredExpDeficitOutsideTolerance ? ratio * 0.7 : ratio);
    components.push({
      key: 'project',
      label: 'Proyek atau pengalaman',
      maxPoints: 30,
      earnedPoints: earned,
      unknownPoints: job.descriptionComplete ? 0 : 30 - earned,
      applicable: true,
      evidence: relevantFacts.map((f) => `${f.title}${f.organization ? ` (${f.organization})` : ''}`),
    });
  } else {
    components.push({
      key: 'project',
      label: 'Proyek atau pengalaman',
      maxPoints: 30,
      earnedPoints: 0,
      unknownPoints: 0,
      applicable: false,
      evidence: [],
    });
  }

  // 4.3 Level (20)
  if (job.level !== 'unknown') {
    const levelMatch = config.acceptedLevels.includes(job.level);
    const earned = levelMatch ? (preferredExpDeficitOutsideTolerance ? 14 : 20) : 0;
    components.push({
      key: 'level',
      label: 'Level',
      maxPoints: 20,
      earnedPoints: earned,
      unknownPoints: 0,
      applicable: true,
      evidence: levelMatch ? [`Level ${job.level} sesuai target`] : [],
    });
  } else {
    components.push({
      key: 'level',
      label: 'Level',
      maxPoints: 20,
      earnedPoints: 0,
      unknownPoints: 20,
      applicable: true,
      evidence: [],
    });
  }

  // 4.4 Preferensi (15): workMode, countryScope, location
  const prefItems = 3;
  const perPref = 15 / prefItems;
  let prefEarned = 0;
  let prefUnknown = 0;
  const prefEvidence: string[] = [];

  if (job.workMode === 'unknown') {
    prefUnknown += perPref;
  } else if (config.workModes.length === 0 || config.workModes.includes(job.workMode)) {
    prefEarned += perPref;
    prefEvidence.push(`Pola kerja ${job.workMode} sesuai`);
  }

  if (job.countryScope === 'unknown') {
    prefUnknown += perPref;
  } else if (job.countryScope === 'indonesia' || job.countryScope === 'global') {
    prefEarned += perPref;
    prefEvidence.push('Wilayah menerima kandidat Indonesia');
  }

  const locLower = job.location.toLowerCase();
  const cfgLocLower = config.location.toLowerCase();
  if (
    cfgLocLower.includes('indonesia') ||
    locLower.includes('remote') ||
    locLower.includes(cfgLocLower) ||
    cfgLocLower.includes(locLower)
  ) {
    prefEarned += perPref;
    prefEvidence.push(`Lokasi ${job.location} sesuai preferensi`);
  }

  components.push({
    key: 'preference',
    label: 'Preferensi',
    maxPoints: 15,
    earnedPoints: prefEarned,
    unknownPoints: prefUnknown,
    applicable: true,
    evidence: prefEvidence,
  });

  // Normalize applicable components to 100
  const applicableComponents = components.filter((c) => c.applicable);
  const totalApplicableMax = applicableComponents.reduce((s, c) => s + c.maxPoints, 0);

  let breakdown: ScoreBreakdown;
  if (totalApplicableMax === 0) {
    breakdown = {
      score: 0,
      scoreMin: 0,
      scoreMax: 0,
      insufficientData: true,
      crossesThreshold: false,
      components,
    };
  } else {
    const scale = 100 / totalApplicableMax;
    const rawEarned = applicableComponents.reduce((s, c) => s + c.earnedPoints, 0) * scale;
    const rawUnknown = applicableComponents.reduce((s, c) => s + c.unknownPoints, 0) * scale;
    const scoreMin = Math.min(100, Math.max(0, Math.round(rawEarned)));
    const scoreMax = Math.min(100, Math.max(scoreMin, Math.round(rawEarned + rawUnknown)));
    const score =
      job.manualScoreOverride !== undefined && job.manualScoreOverride !== null
        ? Math.min(100, Math.max(0, Math.round(job.manualScoreOverride)))
        : scoreMin;

    const crossesReview = scoreMin < config.reviewThreshold && scoreMax >= config.reviewThreshold;
    const crossesPriority =
      scoreMin < config.priorityThreshold && scoreMax >= config.priorityThreshold;
    const crossesThreshold = crossesReview || crossesPriority;

    breakdown = {
      score,
      scoreMin: job.manualScoreOverride != null ? score : scoreMin,
      scoreMax: job.manualScoreOverride != null ? score : scoreMax,
      insufficientData: false,
      crossesThreshold: job.manualScoreOverride != null ? false : crossesThreshold,
      components,
    };
  }

  if (breakdown.crossesThreshold) {
    hardHold = true;
    reasons.push(
      `Rentang skor ${breakdown.scoreMin}-${breakdown.scoreMax} melintasi ambang (${config.reviewThreshold}/${config.priorityThreshold}); perlu tinjauan.`
    );
  }

  let selectionStatus: SelectionStatus;
  if (hardSkip) {
    selectionStatus = 'skipped';
  } else if (hardHold || breakdown.insufficientData) {
    selectionStatus = 'needs_info';
  } else if (breakdown.score < config.reviewThreshold) {
    selectionStatus = 'skipped';
    reasons.push(`Skor ${breakdown.score}% di bawah ambang tinjau (${config.reviewThreshold}%).`);
  } else if (breakdown.score >= config.priorityThreshold) {
    selectionStatus = 'prioritized';
    reasons.push(`Skor ${breakdown.score}% mencapai batas prioritas (${config.priorityThreshold}%).`);
  } else {
    selectionStatus = 'new';
    reasons.push(
      `Skor ${breakdown.score}% masuk kategori tinjauan (${config.reviewThreshold}-${config.priorityThreshold - 1}%).`
    );
  }

  return {
    configId: config.id,
    configName: config.name,
    packageName: config.packageName,
    priorityOrder: config.priorityOrder,
    selectionStatus,
    score: breakdown.score,
    scoreMin: breakdown.scoreMin,
    scoreMax: breakdown.scoreMax,
    breakdown,
    reasons,
    missingFields: Array.from(new Set(missingFields)),
    companyLimitBlocked,
    companyLimitDays: config.companyLimitDays,
    companyLimitCount: config.companyLimitCount,
  };
}

export function selectWinningConfig(
  job: EngineJobInput,
  configs: SearchConfigDTO[],
  profile: ProfileDTO,
  history: EngineHistoryContext,
  preferredConfigId?: string | null
): MultiConfigDecision {
  const activeConfigs = configs.filter((c) => c.enabled);
  const pool = activeConfigs.length > 0 ? activeConfigs : configs;

  if (pool.length === 0) {
    return {
      winningConfig: null,
      selectionStatus: 'needs_info',
      score: 0,
      scoreMin: 0,
      scoreMax: 0,
      breakdown: {
        score: 0,
        scoreMin: 0,
        scoreMax: 0,
        insufficientData: true,
        crossesThreshold: false,
        components: [],
      },
      reasons: ['Belum ada konfigurasi pencarian aktif.'],
      missingFields: [],
      conflictConfigIds: [],
      companyLimitBlocked: false,
    };
  }

  const evals = pool.map((cfg) => evaluateJobAgainstConfig(job, cfg, profile, history));

  // Strictest company limit across all matching configs (PRD Bagian 5 Konflik)
  const strictestCompanyBlocked = evals.some((e) => e.companyLimitBlocked);

  // If user explicitly picked a config (or resolved conflict)
  if (preferredConfigId) {
    const picked = evals.find((e) => e.configId === preferredConfigId);
    if (picked) {
      return {
        winningConfig: picked,
        selectionStatus: picked.selectionStatus,
        score: picked.score,
        scoreMin: picked.scoreMin,
        scoreMax: picked.scoreMax,
        breakdown: picked.breakdown,
        reasons: picked.reasons,
        missingFields: picked.missingFields,
        conflictConfigIds: [],
        companyLimitBlocked: strictestCompanyBlocked,
      };
    }
  }

  // Consider non-skipped configs first
  const candidates = evals.filter((e) => e.selectionStatus !== 'skipped');
  if (candidates.length === 0) {
    // Pick highest score skipped so user sees best reason
    const bestSkipped = [...evals].sort((a, b) => b.score - a.score)[0];
    return {
      winningConfig: bestSkipped,
      selectionStatus: 'skipped',
      score: bestSkipped.score,
      scoreMin: bestSkipped.scoreMin,
      scoreMax: bestSkipped.scoreMax,
      breakdown: bestSkipped.breakdown,
      reasons: bestSkipped.reasons,
      missingFields: bestSkipped.missingFields,
      conflictConfigIds: [],
      companyLimitBlocked: strictestCompanyBlocked,
    };
  }

  // Sort by priorityOrder ASC, then score DESC
  candidates.sort((a, b) => {
    if (a.priorityOrder !== b.priorityOrder) return a.priorityOrder - b.priorityOrder;
    return b.score - a.score;
  });

  const top = candidates[0];
  // Check tie in priorityOrder with a different packageName (PRD Bagian 2 Baris F & Bagian 5.5)
  const tiedDifferentPackage = candidates.filter(
    (c) => c.priorityOrder === top.priorityOrder && c.packageName !== top.packageName
  );

  if (tiedDifferentPackage.length > 0) {
    const conflictIds = [top.configId, ...tiedDifferentPackage.map((c) => c.configId)];
    return {
      winningConfig: top,
      selectionStatus: 'needs_info',
      score: top.score,
      scoreMin: top.scoreMin,
      scoreMax: top.scoreMax,
      breakdown: top.breakdown,
      reasons: [
        ...top.reasons,
        `Cocok dengan ${conflictIds.length} aturan berprioritas sama dengan paket CV berbeda; pilih paket terlebih dahulu.`,
      ],
      missingFields: Array.from(new Set([...top.missingFields, 'packageConflict'])),
      conflictConfigIds: conflictIds,
      companyLimitBlocked: strictestCompanyBlocked,
    };
  }

  return {
    winningConfig: top,
    selectionStatus: top.selectionStatus,
    score: top.score,
    scoreMin: top.scoreMin,
    scoreMax: top.scoreMax,
    breakdown: top.breakdown,
    reasons: top.reasons,
    missingFields: top.missingFields,
    conflictConfigIds: [],
    companyLimitBlocked: strictestCompanyBlocked,
  };
}

/**
 * FR-06 & FR-23: Match verified answer bank strictly by category, language, currency, and period.
 * Never copies monthly salary into a yearly salary question; excludes revoked & once-only answers.
 */
export function matchAnswerBank(
  question: string,
  context: {
    category: AnswerCategory;
    language: 'id' | 'en';
    currency?: string;
    period?: 'monthly' | 'yearly' | 'none';
  },
  bank: AnswerBankItemDTO[]
): AnswerBankItemDTO | null {
  const qLower = question.toLowerCase();
  const eligible = bank.filter((item) => {
    if (item.revoked) return false;
    if (item.scope !== 'reusable') return false;
    if (item.language !== context.language) return false;
    if (item.category !== context.category) return false;
    if (context.category === 'salary') {
      if ((item.currency ?? 'IDR') !== (context.currency ?? 'IDR')) return false;
      if (item.period !== (context.period ?? 'monthly')) return false;
    }
    return true;
  });

  if (eligible.length === 0) return null;

  // Prefer keyword match with questionPattern
  const matched = eligible.find((item) => {
    const words = item.questionPattern
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 3);
    return words.some((w) => qLower.includes(w));
  });

  return matched ?? eligible[0];
}

/**
 * FR-14: Verify draft text does not introduce unverified numeric/experience/certification claims.
 */
export function auditDraftClaims(draftText: string, profile: ProfileDTO): ClaimAuditItem[] {
  const items: ClaimAuditItem[] = [];
  const lowerDraft = draftText.toLowerCase();
  const verifiedWorkYears = Math.floor(computeVerifiedWorkExpMonths(profile.facts) / 12);
  const summaryAndFactsText = [
    profile.cvSummary,
    ...profile.facts.filter((f) => f.verified).map((f) => `${f.title} ${f.summary} ${f.skills.join(' ')}`),
  ]
    .join(' ')
    .toLowerCase();

  // Check explicit years-of-experience claims (e.g. "5 tahun pengalaman", "3+ years")
  const expMatches = draftText.match(/\b(\d+)\+?\s*(tahun|years?)\b/gi) ?? [];
  for (const match of expMatches) {
    const num = Number(match.match(/\d+/)?.[0] ?? '0');
    const inOriginal = summaryAndFactsText.includes(match.toLowerCase());
    const supported = inOriginal || (num > 0 && num <= verifiedWorkYears);
    items.push({
      claim: match,
      factId: supported ? profile.facts.find((f) => f.verified && f.category === 'work')?.id ?? 'cv-main' : null,
      verified: supported,
    });
  }

  // Check certification claims not present in profile
  const certPatterns = ['aws certified', 'google cloud certified', 'cka ', 'pmp '];
  for (const cert of certPatterns) {
    if (lowerDraft.includes(cert) && !summaryAndFactsText.includes(cert)) {
      items.push({
        claim: `Klaim sertifikasi "${cert.trim()}" tidak ditemukan di profil`,
        factId: null,
        verified: false,
      });
    }
  }

  // Record verified skills referenced in draft
  for (const fact of profile.facts.filter((f) => f.verified)) {
    if (
      lowerDraft.includes(fact.title.toLowerCase()) ||
      fact.skills.some((s) => lowerDraft.includes(s.toLowerCase()))
    ) {
      items.push({
        claim: fact.title,
        factId: fact.id,
        verified: true,
      });
    }
  }

  return items;
}

/**
 * Derive next ActionKind, statusLabel, and ctaLabel for UI 1:1 with Temu.figcraft
 */
export function deriveJobActionState(params: {
  selectionStatus: SelectionStatus;
  deliveryStatus: DeliveryStatus;
  recruitmentStatus: string;
  missingFields: string[];
  conflictConfigIds: string[];
  cvApproved: boolean;
  cvNeedsReReview: boolean;
  letterRequired: boolean;
  letterApproved: boolean;
  answerRequired: boolean;
  answerApproved: boolean;
  hasUnverifiedClaim: boolean;
}): {
  actionKind: ActionKind;
  statusLabel: string;
  ctaLabel: string;
  needsAction: boolean;
} {
  if (params.deliveryStatus === 'unconfirmed') {
    return {
      actionKind: 'unconfirmed',
      statusLabel: 'Belum terkonfirmasi',
      ctaLabel: 'Periksa',
      needsAction: true,
    };
  }
  if (params.deliveryStatus === 'sent') {
    const recLabels: Record<string, string> = {
      none: 'Terkirim',
      received: 'Terkirim',
      technical_test: 'Tes teknis',
      interview: 'Wawancara',
      offer: 'Penawaran',
      rejected: 'Ditolak',
      withdrawn: 'Ditarik',
    };
    return {
      actionKind: 'sent',
      statusLabel: recLabels[params.recruitmentStatus] ?? 'Terkirim',
      ctaLabel: 'Buka',
      needsAction: false,
    };
  }
  if (params.selectionStatus === 'skipped') {
    return {
      actionKind: 'skipped',
      statusLabel: 'Dilewati',
      ctaLabel: 'Buka',
      needsAction: false,
    };
  }
  if (params.conflictConfigIds.length > 1) {
    return {
      actionKind: 'resolve_conflict',
      statusLabel: 'Pilih paket',
      ctaLabel: 'Pilih',
      needsAction: true,
    };
  }
  if (params.missingFields.length > 0 || params.selectionStatus === 'needs_info') {
    return {
      actionKind: 'complete_data',
      statusLabel: 'Lengkapi data',
      ctaLabel: 'Lengkapi',
      needsAction: true,
    };
  }
  if (params.selectionStatus === 'new' && params.deliveryStatus === 'draft') {
    return {
      actionKind: 'new',
      statusLabel: 'Baru',
      ctaLabel: 'Buka',
      needsAction: false,
    };
  }
  if (!params.cvApproved || params.cvNeedsReReview || params.hasUnverifiedClaim) {
    return {
      actionKind: 'review_cv',
      statusLabel: 'Tinjau CV',
      ctaLabel: 'Tinjau',
      needsAction: true,
    };
  }
  if (params.letterRequired && !params.letterApproved) {
    return {
      actionKind: 'review_letter',
      statusLabel: 'Tinjau surat',
      ctaLabel: 'Tinjau',
      needsAction: true,
    };
  }
  if (params.answerRequired && !params.answerApproved) {
    return {
      actionKind: 'review_answer',
      statusLabel: 'Cek jawaban',
      ctaLabel: 'Tinjau',
      needsAction: true,
    };
  }
  return {
    actionKind: 'ready_to_apply',
    statusLabel: 'Siap dilamar',
    ctaLabel: 'Buka',
    needsAction: true,
  };
}
