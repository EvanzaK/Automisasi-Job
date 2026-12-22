-- Modul 1, 2, 3: HR Email extraction, Profile links for Autofill, and Gmail Outbox Queue
ALTER TABLE profiles ADD COLUMN phone TEXT NOT NULL DEFAULT '';
ALTER TABLE profiles ADD COLUMN linkedin_url TEXT NOT NULL DEFAULT '';
ALTER TABLE profiles ADD COLUMN github_url TEXT NOT NULL DEFAULT '';
ALTER TABLE profiles ADD COLUMN portfolio_url TEXT NOT NULL DEFAULT '';

ALTER TABLE jobs ADD COLUMN hr_email TEXT;
ALTER TABLE jobs ADD COLUMN hr_email_subject TEXT;
ALTER TABLE jobs ADD COLUMN ai_extracted_json TEXT;

CREATE TABLE IF NOT EXISTS email_outbox (
  id TEXT PRIMARY KEY,
  workspace TEXT NOT NULL,
  job_id TEXT NOT NULL,
  application_id TEXT NOT NULL,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_text TEXT NOT NULL,
  cv_html TEXT NOT NULL,
  cv_filename TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  gmail_message_id TEXT,
  error_message TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  sent_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_email_outbox_status ON email_outbox(workspace, status);
CREATE UNIQUE INDEX IF NOT EXISTS uq_email_outbox_app ON email_outbox(application_id);
