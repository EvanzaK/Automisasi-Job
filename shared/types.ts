export type WorkspaceMode = 'demo' | 'private';

export type WorkMode = 'remote' | 'hybrid' | 'onsite' | 'unknown';
export type CountryScope = 'indonesia' | 'global' | 'other' | 'unknown';
export type JobLevel = 'fresh_graduate' | 'junior' | 'mid' | 'senior' | 'unknown';
export type EmptySalaryPolicy = 'skip' | 'review' | 'continue';
export type ChannelCapability = 'manual' | 'simulation' | 'email_hr' | 'ats_api';
export type DiscoverySource = 'linkedin' | 'glints' | 'manual';

export type SelectionStatus = 'new' | 'prioritized' | 'needs_info' | 'skipped';
export type DeliveryStatus =
  | 'draft'
  | 'needs_review'
  | 'needs_manual'
  | 'ready'
  | 'sending'
  | 'sent'
  | 'failed'
  | 'unconfirmed';
export type RecruitmentStatus =
  | 'none'
  | 'received'
  | 'technical_test'
  | 'interview'
  | 'offer'
  | 'rejected'
  | 'withdrawn';

export type ActionKind =
  | 'review_cv'
  | 'review_letter'
  | 'review_answer'
  | 'complete_data'
  | 'resolve_conflict'
  | 'ready_to_apply'
  | 'queued'
  | 'skipped'
  | 'sent'
  | 'unconfirmed'
  | 'new';

export interface VerifiedFact {
  id: string;
  category: 'work' | 'internship' | 'project' | 'education' | 'skill';
  title: string;
  organization?: string;
  durationMonths?: number;
  startDate?: string;
  endDate?: string;
  summary: string;
  skills: string[];
  verified: boolean;
  needsCheck?: boolean;
}

export interface SourceHealth {
  id: 'linkedin' | 'glints';
  name: string;
  enabled: boolean;
  status: 'active' | 'paused' | 'error';
  lastSuccessAt: string | null;
  lastError: string | null;
}

export interface ProfileDTO {
  id: string;
  workspace: WorkspaceMode;
  displayName: string;
  initials: string;
  email: string;
  phone: string;
  linkedinUrl: string;
  githubUrl: string;
  portfolioUrl: string;
  location: string;
  cvSummary: string;
  cvVersion: number;
  facts: VerifiedFact[];
  monitoringEnabled: boolean;
  globalDailyQuota: number;
  activeHoursStart: string;
  activeHoursEnd: string;
  timezone: string;
  syncIntervalMinutes: number;
  lastSyncAt: string;
  sources: SourceHealth[];
  updatedAt: string;
}

export interface SearchConfigDTO {
  id: string;
  workspace: WorkspaceMode;
  name: string;
  targetRoles: string[];
  synonyms: string[];
  acceptedLevels: JobLevel[];
  excludedLevels: JobLevel[];
  location: string;
  workModes: WorkMode[];
  contractTypes: string[];
  requiredSkills: string[];
  preferredSkills: string[];
  excludedSkills: string[];
  excludedCompanies: string[];
  salaryMin: number | null;
  salaryCurrency: string;
  salaryPeriod: 'monthly' | 'yearly';
  emptySalaryPolicy: EmptySalaryPolicy;
  experienceToleranceMonths: number;
  companyLimitCount: number;
  companyLimitDays: number;
  reviewThreshold: number;
  priorityThreshold: number;
  dailyQuota: number;
  priorityOrder: number;
  packageName: string;
  language: 'id' | 'en';
  mode: 'simulation' | 'hybrid';
  enabled: boolean;
  sources: DiscoverySource[];
  usedToday: number;
  createdAt: string;
  updatedAt: string;
}

export interface ScoreComponentDetail {
  key: 'skill' | 'project' | 'level' | 'preference';
  label: string;
  maxPoints: number;
  earnedPoints: number;
  unknownPoints: number;
  applicable: boolean;
  evidence: string[];
}

export interface ScoreBreakdown {
  score: number;
  scoreMin: number;
  scoreMax: number;
  insufficientData: boolean;
  crossesThreshold: boolean;
  components: ScoreComponentDetail[];
}

export interface ClaimAuditItem {
  claim: string;
  factId: string | null;
  verified: boolean;
}

export interface JobItemDTO {
  id: string;
  workspace: WorkspaceMode;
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
  companyJobId: string | null;
  applyUrl: string | null;
  hrEmail: string | null;
  hrEmailSubject: string | null;
  channelCapability: ChannelCapability;
  primarySource: DiscoverySource;
  sources: DiscoverySource[];
  isClosed: boolean;
  isReopened: boolean;
  suspectedDuplicateOf: string | null;
  logoKey: string;
  // Evaluation & package summary
  configId: string | null;
  configName: string | null;
  selectionStatus: SelectionStatus;
  deliveryStatus: DeliveryStatus;
  recruitmentStatus: RecruitmentStatus;
  actionKind: ActionKind;
  statusLabel: string;
  ctaLabel: string;
  score: number;
  scoreMin: number;
  scoreMax: number;
  scoreBreakdown: ScoreBreakdown;
  reasons: string[];
  missingFields: string[];
  conflictConfigIds: string[];
  cvOriginText: string;
  cvDraftText: string;
  cvApproved: boolean;
  cvVersionRef: number;
  cvNeedsReReview: boolean;
  letterRequired: boolean;
  letterDraftText: string;
  letterApproved: boolean;
  answerRequired: boolean;
  answerQuestion: string;
  answerContext: {
    category: AnswerCategory;
    language: 'id' | 'en';
    currency?: string;
    period?: 'monthly' | 'yearly' | 'none';
  } | null;
  answerDraftText: string;
  answerApproved: boolean;
  answerSource: 'ai' | 'bank' | 'user';
  claimsAudit: ClaimAuditItem[];
  hasUnverifiedClaim: boolean;
  isSimulationMode: boolean;
  appliedAt: string | null;
  applicationId: string | null;
  applicationProof: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AnswerCategory =
  | 'motivation'
  | 'experience_years'
  | 'salary'
  | 'availability'
  | 'location'
  | 'general';

export interface AnswerBankItemDTO {
  id: string;
  workspace: WorkspaceMode;
  questionPattern: string;
  category: AnswerCategory;
  language: 'id' | 'en';
  currency: string | null;
  period: 'monthly' | 'yearly' | 'none';
  answerText: string;
  origin: 'user' | 'ai_verified';
  scope: 'reusable' | 'once';
  revoked: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItemDTO {
  id: string;
  workspace: WorkspaceMode;
  jobId: string;
  title: string;
  company: string;
  location: string;
  logoKey: string;
  actionLabel: string;
  actionKind: ActionKind;
  resolved: boolean;
  createdAt: string;
}

export interface AnalyticsSummaryDTO {
  sentCount: number;
  respondedCount: number;
  interviewCount: number;
  offerCount: number;
  uniqueJobsCount: number;
  readyPackagesCount: number;
  needsReviewCount: number;
  responseRate: { numerator: number; denominator: number; label: string };
  interviewRate: { numerator: number; denominator: number; label: string };
  bySource: Array<{ source: string; label: string; count: number; total: number }>;
  byConfig: Array<{ configId: string; name: string; count: number; total: number }>;
  missingSkills: Array<{ skill: string; count: number; isUnverified: boolean }>;
  aiRecommendationReady: boolean;
  aiRecommendationNotice: string;
  aiRecommendations: Array<{ title: string; detail: string; sampleSize: number }>;
  periodLabel: string;
  includesSimulationData: boolean;
}

export interface QuotaSummaryDTO {
  dateKey: string;
  timezone: string;
  globalUsed: number;
  globalLimit: number;
  globalRemaining: number;
  configs: Array<{
    configId: string;
    name: string;
    used: number;
    limit: number;
    effectiveRemaining: number;
  }>;
}

export interface AiStatusDTO {
  provider: 'workers-ai' | 'local-fallback';
  model: string;
  neuronsUsedToday: number;
  dailyLimit: number;
  available: boolean;
  deferredCount: number;
  notice: string | null;
}

export interface EmailOutboxItemDTO {
  id: string;
  workspace: WorkspaceMode;
  jobId: string;
  applicationId: string;
  toEmail: string;
  subject: string;
  bodyText: string;
  cvFilename: string;
  status: 'queued' | 'sending' | 'sent' | 'failed';
  gmailMessageId: string | null;
  errorMessage: string | null;
  createdAt: string;
  sentAt: string | null;
}

export type DiscoveryProvider =
  | 'remotive'
  | 'jobicy'
  | 'arbeitnow'
  | 'greenhouse'
  | 'lever'
  | 'ashby';

export interface DiscoverySourceDTO {
  id: string;
  workspace: WorkspaceMode;
  provider: DiscoveryProvider;
  label: string;
  target: string;
  enabled: boolean;
  lastRunAt: string | null;
  lastFoundCount: number;
  lastImportedCount: number;
  lastError: string | null;
}

export interface WorkspaceSnapshotDTO {
  workspace: WorkspaceMode;
  authenticated: boolean;
  profile: ProfileDTO;
  configs: SearchConfigDTO[];
  jobs: JobItemDTO[];
  notifications: NotificationItemDTO[];
  answerBank: AnswerBankItemDTO[];
  outbox: EmailOutboxItemDTO[];
  discoverySources: DiscoverySourceDTO[];
  quota: QuotaSummaryDTO;
  analytics: AnalyticsSummaryDTO;
  aiStatus: AiStatusDTO;
  importLogsCount: number;
  pendingQueueCount: number;
}
