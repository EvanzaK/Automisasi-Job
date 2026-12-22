-- Temu Asisten Pencarian & Pelamaran Kerja - D1 Initial Schema
CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  workspace TEXT NOT NULL,
  display_name TEXT NOT NULL,
  initials TEXT NOT NULL,
  email TEXT NOT NULL,
  location TEXT NOT NULL,
  cv_summary TEXT NOT NULL,
  cv_version INTEGER NOT NULL DEFAULT 1,
  facts_json TEXT NOT NULL DEFAULT '[]',
  monitoring_enabled INTEGER NOT NULL DEFAULT 1,
  global_daily_quota INTEGER NOT NULL DEFAULT 10,
  active_hours_start TEXT NOT NULL DEFAULT '08:00',
  active_hours_end TEXT NOT NULL DEFAULT '17:00',
  timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
  sync_interval_minutes INTEGER NOT NULL DEFAULT 15,
  last_sync_at TEXT NOT NULL,
  sources_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS search_configs (
  id TEXT PRIMARY KEY,
  workspace TEXT NOT NULL,
  name TEXT NOT NULL,
  target_roles_json TEXT NOT NULL DEFAULT '[]',
  synonyms_json TEXT NOT NULL DEFAULT '[]',
  accepted_levels_json TEXT NOT NULL DEFAULT '["fresh_graduate","junior"]',
  excluded_levels_json TEXT NOT NULL DEFAULT '["senior"]',
  location TEXT NOT NULL,
  work_modes_json TEXT NOT NULL DEFAULT '["remote","hybrid"]',
  contract_types_json TEXT NOT NULL DEFAULT '["Penuh waktu","Kontrak"]',
  required_skills_json TEXT NOT NULL DEFAULT '[]',
  preferred_skills_json TEXT NOT NULL DEFAULT '[]',
  excluded_skills_json TEXT NOT NULL DEFAULT '[]',
  excluded_companies_json TEXT NOT NULL DEFAULT '[]',
  salary_min INTEGER,
  salary_currency TEXT NOT NULL DEFAULT 'IDR',
  salary_period TEXT NOT NULL DEFAULT 'monthly',
  empty_salary_policy TEXT NOT NULL DEFAULT 'continue',
  experience_tolerance_months INTEGER NOT NULL DEFAULT 6,
  company_limit_count INTEGER NOT NULL DEFAULT 1,
  company_limit_days INTEGER NOT NULL DEFAULT 7,
  review_threshold INTEGER NOT NULL DEFAULT 65,
  priority_threshold INTEGER NOT NULL DEFAULT 85,
  daily_quota INTEGER NOT NULL DEFAULT 6,
  priority_order INTEGER NOT NULL DEFAULT 1,
  package_name TEXT NOT NULL DEFAULT 'Paket Utama',
  language TEXT NOT NULL DEFAULT 'id',
  mode TEXT NOT NULL DEFAULT 'simulation',
  enabled INTEGER NOT NULL DEFAULT 1,
  sources_json TEXT NOT NULL DEFAULT '["linkedin","glints"]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_search_configs_workspace ON search_configs(workspace);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  workspace TEXT NOT NULL,
  title TEXT NOT NULL,
  company TEXT NOT NULL,
  company_key TEXT NOT NULL,
  location TEXT NOT NULL,
  work_mode TEXT NOT NULL DEFAULT 'unknown',
  country_scope TEXT NOT NULL DEFAULT 'indonesia',
  level TEXT NOT NULL DEFAULT 'junior',
  description TEXT NOT NULL DEFAULT '',
  description_complete INTEGER NOT NULL DEFAULT 1,
  required_skills_json TEXT NOT NULL DEFAULT '[]',
  preferred_skills_json TEXT NOT NULL DEFAULT '[]',
  required_exp_months INTEGER,
  preferred_exp_months INTEGER,
  salary_min INTEGER,
  salary_max INTEGER,
  salary_currency TEXT NOT NULL DEFAULT 'IDR',
  salary_period TEXT NOT NULL DEFAULT 'monthly',
  source_job_id TEXT,
  company_job_id TEXT,
  apply_url TEXT,
  channel_capability TEXT NOT NULL DEFAULT 'manual',
  primary_source TEXT NOT NULL DEFAULT 'linkedin',
  sources_json TEXT NOT NULL DEFAULT '["linkedin"]',
  is_closed INTEGER NOT NULL DEFAULT 0,
  is_reopened INTEGER NOT NULL DEFAULT 0,
  suspected_duplicate_of TEXT,
  logo_key TEXT NOT NULL DEFAULT 'default',
  manual_score_override INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_workspace ON jobs(workspace);
CREATE INDEX IF NOT EXISTS idx_jobs_company_key ON jobs(workspace, company_key);

CREATE TABLE IF NOT EXISTS job_packages (
  id TEXT PRIMARY KEY,
  workspace TEXT NOT NULL,
  job_id TEXT NOT NULL,
  config_id TEXT,
  selection_status TEXT NOT NULL DEFAULT 'new',
  delivery_status TEXT NOT NULL DEFAULT 'draft',
  recruitment_status TEXT NOT NULL DEFAULT 'none',
  action_kind TEXT NOT NULL DEFAULT 'new',
  score INTEGER NOT NULL DEFAULT 0,
  score_min INTEGER NOT NULL DEFAULT 0,
  score_max INTEGER NOT NULL DEFAULT 0,
  score_breakdown_json TEXT NOT NULL DEFAULT '{}',
  reasons_json TEXT NOT NULL DEFAULT '[]',
  missing_fields_json TEXT NOT NULL DEFAULT '[]',
  conflict_config_ids_json TEXT NOT NULL DEFAULT '[]',
  cv_origin_text TEXT NOT NULL DEFAULT '',
  cv_draft_text TEXT NOT NULL DEFAULT '',
  cv_approved INTEGER NOT NULL DEFAULT 0,
  cv_version_ref INTEGER NOT NULL DEFAULT 1,
  cv_needs_re_review INTEGER NOT NULL DEFAULT 0,
  letter_required INTEGER NOT NULL DEFAULT 0,
  letter_draft_text TEXT NOT NULL DEFAULT '',
  letter_approved INTEGER NOT NULL DEFAULT 0,
  answer_required INTEGER NOT NULL DEFAULT 0,
  answer_question TEXT NOT NULL DEFAULT '',
  answer_context_json TEXT,
  answer_draft_text TEXT NOT NULL DEFAULT '',
  answer_approved INTEGER NOT NULL DEFAULT 0,
  answer_source TEXT NOT NULL DEFAULT 'ai',
  claims_audit_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_job_packages_workspace_job ON job_packages(workspace, job_id);

CREATE TABLE IF NOT EXISTS applications (
  id TEXT PRIMARY KEY,
  workspace TEXT NOT NULL,
  job_id TEXT NOT NULL,
  config_id TEXT,
  package_snapshot_json TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'simulation',
  is_simulation INTEGER NOT NULL DEFAULT 1,
  delivery_status TEXT NOT NULL DEFAULT 'sent',
  recruitment_status TEXT NOT NULL DEFAULT 'received',
  proof_text TEXT NOT NULL DEFAULT '',
  proof_type TEXT NOT NULL DEFAULT 'simulation',
  quota_date TEXT NOT NULL,
  applied_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_applications_workspace_job ON applications(workspace, job_id);
CREATE INDEX IF NOT EXISTS idx_applications_quota_date ON applications(workspace, quota_date);

CREATE TABLE IF NOT EXISTS answer_bank (
  id TEXT PRIMARY KEY,
  workspace TEXT NOT NULL,
  question_pattern TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  language TEXT NOT NULL DEFAULT 'id',
  currency TEXT,
  period TEXT NOT NULL DEFAULT 'none',
  answer_text TEXT NOT NULL,
  origin TEXT NOT NULL DEFAULT 'user',
  scope TEXT NOT NULL DEFAULT 'reusable',
  revoked INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_answer_bank_workspace ON answer_bank(workspace);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  workspace TEXT NOT NULL,
  job_id TEXT NOT NULL,
  action_label TEXT NOT NULL,
  action_kind TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_notifications_workspace ON notifications(workspace, resolved);

CREATE TABLE IF NOT EXISTS job_queue (
  id TEXT PRIMARY KEY,
  workspace TEXT NOT NULL,
  task_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  locked_at TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_job_queue_status ON job_queue(status);

CREATE TABLE IF NOT EXISTS import_logs (
  id TEXT PRIMARY KEY,
  workspace TEXT NOT NULL,
  source TEXT NOT NULL,
  message_id TEXT NOT NULL,
  item_index INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  raw_snippet TEXT NOT NULL DEFAULT '',
  error_message TEXT,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_import_logs_msg ON import_logs(workspace, source, message_id, item_index);

CREATE TABLE IF NOT EXISTS ai_usage (
  id TEXT PRIMARY KEY,
  workspace TEXT NOT NULL,
  date_key TEXT NOT NULL,
  neurons_used INTEGER NOT NULL DEFAULT 0,
  daily_limit INTEGER NOT NULL DEFAULT 10000,
  requests_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_ai_usage_date ON ai_usage(workspace, date_key);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
