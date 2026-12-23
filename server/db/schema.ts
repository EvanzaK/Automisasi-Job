import { sqliteTable, text, integer, uniqueIndex, index } from 'drizzle-orm/sqlite-core';

export const profiles = sqliteTable('profiles', {
  id: text('id').primaryKey(),
  workspace: text('workspace').notNull(),
  displayName: text('display_name').notNull(),
  initials: text('initials').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull().default(''),
  linkedinUrl: text('linkedin_url').notNull().default(''),
  githubUrl: text('github_url').notNull().default(''),
  portfolioUrl: text('portfolio_url').notNull().default(''),
  location: text('location').notNull(),
  cvSummary: text('cv_summary').notNull(),
  cvVersion: integer('cv_version').notNull().default(1),
  factsJson: text('facts_json').notNull().default('[]'),
  monitoringEnabled: integer('monitoring_enabled').notNull().default(1),
  globalDailyQuota: integer('global_daily_quota').notNull().default(10),
  activeHoursStart: text('active_hours_start').notNull().default('08:00'),
  activeHoursEnd: text('active_hours_end').notNull().default('17:00'),
  timezone: text('timezone').notNull().default('Asia/Jakarta'),
  syncIntervalMinutes: integer('sync_interval_minutes').notNull().default(15),
  lastSyncAt: text('last_sync_at').notNull(),
  sourcesJson: text('sources_json').notNull().default('[]'),
  updatedAt: text('updated_at').notNull(),
});

export const searchConfigs = sqliteTable(
  'search_configs',
  {
    id: text('id').primaryKey(),
    workspace: text('workspace').notNull(),
    name: text('name').notNull(),
    targetRolesJson: text('target_roles_json').notNull().default('[]'),
    synonymsJson: text('synonyms_json').notNull().default('[]'),
    acceptedLevelsJson: text('accepted_levels_json').notNull().default('["fresh_graduate","junior"]'),
    excludedLevelsJson: text('excluded_levels_json').notNull().default('["senior"]'),
    location: text('location').notNull(),
    workModesJson: text('work_modes_json').notNull().default('["remote","hybrid"]'),
    contractTypesJson: text('contract_types_json').notNull().default('["Penuh waktu","Kontrak"]'),
    requiredSkillsJson: text('required_skills_json').notNull().default('[]'),
    preferredSkillsJson: text('preferred_skills_json').notNull().default('[]'),
    excludedSkillsJson: text('excluded_skills_json').notNull().default('[]'),
    excludedCompaniesJson: text('excluded_companies_json').notNull().default('[]'),
    salaryMin: integer('salary_min'),
    salaryCurrency: text('salary_currency').notNull().default('IDR'),
    salaryPeriod: text('salary_period').notNull().default('monthly'),
    emptySalaryPolicy: text('empty_salary_policy').notNull().default('continue'),
    experienceToleranceMonths: integer('experience_tolerance_months').notNull().default(6),
    companyLimitCount: integer('company_limit_count').notNull().default(1),
    companyLimitDays: integer('company_limit_days').notNull().default(7),
    reviewThreshold: integer('review_threshold').notNull().default(65),
    priorityThreshold: integer('priority_threshold').notNull().default(85),
    dailyQuota: integer('daily_quota').notNull().default(6),
    priorityOrder: integer('priority_order').notNull().default(1),
    packageName: text('package_name').notNull().default('Paket Utama'),
    language: text('language').notNull().default('id'),
    mode: text('mode').notNull().default('simulation'),
    enabled: integer('enabled').notNull().default(1),
    sourcesJson: text('sources_json').notNull().default('["linkedin","glints"]'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => ({
    workspaceIdx: index('idx_search_configs_workspace').on(table.workspace),
  })
);

export const jobs = sqliteTable(
  'jobs',
  {
    id: text('id').primaryKey(),
    workspace: text('workspace').notNull(),
    title: text('title').notNull(),
    company: text('company').notNull(),
    companyKey: text('company_key').notNull(),
    location: text('location').notNull(),
    workMode: text('work_mode').notNull().default('unknown'),
    countryScope: text('country_scope').notNull().default('indonesia'),
    level: text('level').notNull().default('junior'),
    description: text('description').notNull().default(''),
    descriptionComplete: integer('description_complete').notNull().default(1),
    requiredSkillsJson: text('required_skills_json').notNull().default('[]'),
    preferredSkillsJson: text('preferred_skills_json').notNull().default('[]'),
    requiredExpMonths: integer('required_exp_months'),
    preferredExpMonths: integer('preferred_exp_months'),
    salaryMin: integer('salary_min'),
    salaryMax: integer('salary_max'),
    salaryCurrency: text('salary_currency').notNull().default('IDR'),
    salaryPeriod: text('salary_period').notNull().default('monthly'),
    sourceJobId: text('source_job_id'),
    companyJobId: text('company_job_id'),
    applyUrl: text('apply_url'),
    hrEmail: text('hr_email'),
    hrEmailSubject: text('hr_email_subject'),
    aiExtractedJson: text('ai_extracted_json'),
    channelCapability: text('channel_capability').notNull().default('manual'),
    primarySource: text('primary_source').notNull().default('linkedin'),
    sourcesJson: text('sources_json').notNull().default('["linkedin"]'),
    isClosed: integer('is_closed').notNull().default(0),
    isReopened: integer('is_reopened').notNull().default(0),
    suspectedDuplicateOf: text('suspected_duplicate_of'),
    logoKey: text('logo_key').notNull().default('default'),
    manualScoreOverride: integer('manual_score_override'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => ({
    workspaceIdx: index('idx_jobs_workspace').on(table.workspace),
    companyKeyIdx: index('idx_jobs_company_key').on(table.workspace, table.companyKey),
  })
);

export const jobPackages = sqliteTable(
  'job_packages',
  {
    id: text('id').primaryKey(),
    workspace: text('workspace').notNull(),
    jobId: text('job_id').notNull(),
    configId: text('config_id'),
    selectionStatus: text('selection_status').notNull().default('new'),
    deliveryStatus: text('delivery_status').notNull().default('draft'),
    recruitmentStatus: text('recruitment_status').notNull().default('none'),
    actionKind: text('action_kind').notNull().default('new'),
    score: integer('score').notNull().default(0),
    scoreMin: integer('score_min').notNull().default(0),
    scoreMax: integer('score_max').notNull().default(0),
    scoreBreakdownJson: text('score_breakdown_json').notNull().default('{}'),
    reasonsJson: text('reasons_json').notNull().default('[]'),
    missingFieldsJson: text('missing_fields_json').notNull().default('[]'),
    conflictConfigIdsJson: text('conflict_config_ids_json').notNull().default('[]'),
    cvOriginText: text('cv_origin_text').notNull().default(''),
    cvDraftText: text('cv_draft_text').notNull().default(''),
    cvApproved: integer('cv_approved').notNull().default(0),
    cvVersionRef: integer('cv_version_ref').notNull().default(1),
    cvNeedsReReview: integer('cv_needs_re_review').notNull().default(0),
    letterRequired: integer('letter_required').notNull().default(0),
    letterDraftText: text('letter_draft_text').notNull().default(''),
    letterApproved: integer('letter_approved').notNull().default(0),
    answerRequired: integer('answer_required').notNull().default(0),
    answerQuestion: text('answer_question').notNull().default(''),
    answerContextJson: text('answer_context_json'),
    answerDraftText: text('answer_draft_text').notNull().default(''),
    answerApproved: integer('answer_approved').notNull().default(0),
    answerSource: text('answer_source').notNull().default('ai'),
    claimsAuditJson: text('claims_audit_json').notNull().default('[]'),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => ({
    jobUnique: uniqueIndex('uq_job_packages_workspace_job').on(table.workspace, table.jobId),
  })
);

export const applications = sqliteTable(
  'applications',
  {
    id: text('id').primaryKey(),
    workspace: text('workspace').notNull(),
    jobId: text('job_id').notNull(),
    configId: text('config_id'),
    packageSnapshotJson: text('package_snapshot_json').notNull(),
    channel: text('channel').notNull().default('simulation'),
    isSimulation: integer('is_simulation').notNull().default(1),
    deliveryStatus: text('delivery_status').notNull().default('sent'),
    recruitmentStatus: text('recruitment_status').notNull().default('received'),
    proofText: text('proof_text').notNull().default(''),
    proofType: text('proof_type').notNull().default('simulation'),
    quotaDate: text('quota_date').notNull(),
    appliedAt: text('applied_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => ({
    workspaceJobIdx: index('idx_applications_workspace_job').on(table.workspace, table.jobId),
    quotaDateIdx: index('idx_applications_quota_date').on(table.workspace, table.quotaDate),
  })
);

export const answerBank = sqliteTable(
  'answer_bank',
  {
    id: text('id').primaryKey(),
    workspace: text('workspace').notNull(),
    questionPattern: text('question_pattern').notNull(),
    category: text('category').notNull().default('general'),
    language: text('language').notNull().default('id'),
    currency: text('currency'),
    period: text('period').notNull().default('none'),
    answerText: text('answer_text').notNull(),
    origin: text('origin').notNull().default('user'),
    scope: text('scope').notNull().default('reusable'),
    revoked: integer('revoked').notNull().default(0),
    version: integer('version').notNull().default(1),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => ({
    workspaceIdx: index('idx_answer_bank_workspace').on(table.workspace),
  })
);

export const notifications = sqliteTable(
  'notifications',
  {
    id: text('id').primaryKey(),
    workspace: text('workspace').notNull(),
    jobId: text('job_id').notNull(),
    actionLabel: text('action_label').notNull(),
    actionKind: text('action_kind').notNull(),
    resolved: integer('resolved').notNull().default(0),
    createdAt: text('created_at').notNull(),
    resolvedAt: text('resolved_at'),
  },
  (table) => ({
    workspaceIdx: index('idx_notifications_workspace').on(table.workspace, table.resolved),
  })
);

export const jobQueue = sqliteTable(
  'job_queue',
  {
    id: text('id').primaryKey(),
    workspace: text('workspace').notNull(),
    taskType: text('task_type').notNull(),
    payloadJson: text('payload_json').notNull(),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    lockedAt: text('locked_at'),
    lastError: text('last_error'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => ({
    statusIdx: index('idx_job_queue_status').on(table.status),
  })
);

export const importLogs = sqliteTable(
  'import_logs',
  {
    id: text('id').primaryKey(),
    workspace: text('workspace').notNull(),
    source: text('source').notNull(),
    messageId: text('message_id').notNull(),
    itemIndex: integer('item_index').notNull().default(0),
    status: text('status').notNull(),
    rawSnippet: text('raw_snippet').notNull().default(''),
    errorMessage: text('error_message'),
    createdAt: text('created_at').notNull(),
  },
  (table) => ({
    msgUnique: uniqueIndex('uq_import_logs_msg').on(
      table.workspace,
      table.source,
      table.messageId,
      table.itemIndex
    ),
  })
);

export const aiUsage = sqliteTable(
  'ai_usage',
  {
    id: text('id').primaryKey(),
    workspace: text('workspace').notNull(),
    dateKey: text('date_key').notNull(),
    neuronsUsed: integer('neurons_used').notNull().default(0),
    dailyLimit: integer('daily_limit').notNull().default(10000),
    requestsCount: integer('requests_count').notNull().default(0),
    lastError: text('last_error'),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => ({
    dateUnique: uniqueIndex('uq_ai_usage_date').on(table.workspace, table.dateKey),
  })
);

export const sessions = sqliteTable('sessions', {
  token: text('token').primaryKey(),
  createdAt: text('created_at').notNull(),
  expiresAt: text('expires_at').notNull(),
});

export const emailOutbox = sqliteTable(
  'email_outbox',
  {
    id: text('id').primaryKey(),
    workspace: text('workspace').notNull(),
    jobId: text('job_id').notNull(),
    applicationId: text('application_id').notNull(),
    toEmail: text('to_email').notNull(),
    subject: text('subject').notNull(),
    bodyText: text('body_text').notNull(),
    cvHtml: text('cv_html').notNull(),
    cvFilename: text('cv_filename').notNull(),
    status: text('status').notNull().default('queued'),
    gmailMessageId: text('gmail_message_id'),
    errorMessage: text('error_message'),
    attempts: integer('attempts').notNull().default(0),
    createdAt: text('created_at').notNull(),
    sentAt: text('sent_at'),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => ({
    statusIdx: index('idx_email_outbox_status').on(table.workspace, table.status),
    appUnique: uniqueIndex('uq_email_outbox_app').on(table.applicationId),
  })
);

export const discoverySources = sqliteTable(
  'discovery_sources',
  {
    id: text('id').primaryKey(),
    workspace: text('workspace').notNull(),
    provider: text('provider').notNull(),
    label: text('label').notNull(),
    target: text('target').notNull().default(''),
    enabled: integer('enabled').notNull().default(1),
    lastRunAt: text('last_run_at'),
    lastFoundCount: integer('last_found_count').notNull().default(0),
    lastImportedCount: integer('last_imported_count').notNull().default(0),
    lastError: text('last_error'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => ({
    workspaceIdx: index('idx_discovery_sources_workspace').on(table.workspace),
  })
);
