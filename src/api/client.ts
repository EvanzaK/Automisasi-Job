import type {
  AnswerCategory,
  CountryScope,
  DiscoveryProvider,
  DiscoverySource,
  EmptySalaryPolicy,
  JobLevel,
  RecruitmentStatus,
  VerifiedFact,
  WorkMode,
  WorkspaceMode,
  WorkspaceSnapshotDTO,
} from '@shared/types';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      (data as { error?: string }).error || `Permintaan gagal (${res.status})`,
      res.status
    );
  }
  return data as T;
}

export const api = {
  getSession(): Promise<{ authenticated: boolean }> {
    return requestJson('/api/auth/session');
  },

  login(password: string): Promise<{ ok: boolean; authenticated: boolean; token: string }> {
    return requestJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },

  logout(): Promise<{ ok: boolean; authenticated: boolean }> {
    return requestJson('/api/auth/logout', { method: 'POST' });
  },

  getSnapshot(workspace: WorkspaceMode): Promise<WorkspaceSnapshotDTO> {
    return requestJson(`/api/w/${workspace}/snapshot`);
  },

  resetDemo(): Promise<WorkspaceSnapshotDTO> {
    return requestJson('/api/w/demo/reset-demo', { method: 'POST' });
  },

  updateProfile(
    workspace: WorkspaceMode,
    payload: {
      displayName: string;
      cvSummary: string;
      email?: string;
      phone?: string;
      linkedinUrl?: string;
      githubUrl?: string;
      portfolioUrl?: string;
      location?: string;
      facts?: VerifiedFact[];
    }
  ): Promise<WorkspaceSnapshotDTO> {
    return requestJson(`/api/w/${workspace}/profile`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  updateMonitoring(
    workspace: WorkspaceMode,
    payload: {
      monitoringEnabled?: boolean;
      activeHoursStart?: string;
      activeHoursEnd?: string;
      syncIntervalMinutes?: number;
      simulateSourceError?: { sourceId: 'linkedin' | 'glints'; error: string | null };
    }
  ): Promise<WorkspaceSnapshotDTO> {
    return requestJson(`/api/w/${workspace}/monitoring`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  updateQuota(
    workspace: WorkspaceMode,
    payload: {
      globalDailyQuota: number;
      configQuotas: Array<{ configId: string; dailyQuota: number }>;
    }
  ): Promise<WorkspaceSnapshotDTO> {
    return requestJson(`/api/w/${workspace}/quota`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  createConfig(
    workspace: WorkspaceMode,
    payload: {
      name: string;
      location: string;
      workModes: WorkMode[];
      requiredSkills: string[];
      preferredSkills?: string[];
      excludedCompanies?: string[];
      acceptedLevels?: JobLevel[];
      excludedLevels?: JobLevel[];
      salaryMin?: number | null;
      emptySalaryPolicy?: EmptySalaryPolicy;
      experienceToleranceMonths?: number;
      companyLimitCount?: number;
      companyLimitDays?: number;
      reviewThreshold: number;
      priorityThreshold: number;
      dailyQuota: number;
      priorityOrder?: number;
      packageName?: string;
      language?: 'id' | 'en';
      mode?: 'simulation' | 'hybrid';
      enabled?: boolean;
    }
  ): Promise<WorkspaceSnapshotDTO> {
    return requestJson(`/api/w/${workspace}/configs`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateConfig(
    workspace: WorkspaceMode,
    configId: string,
    payload: Partial<{
      name: string;
      location: string;
      workModes: WorkMode[];
      requiredSkills: string[];
      preferredSkills: string[];
      excludedCompanies: string[];
      acceptedLevels: JobLevel[];
      excludedLevels: JobLevel[];
      salaryMin: number | null;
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
    }>
  ): Promise<WorkspaceSnapshotDTO> {
    return requestJson(`/api/w/${workspace}/configs/${configId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  addJob(
    workspace: WorkspaceMode,
    payload: {
      title: string;
      company: string;
      location: string;
      workMode?: WorkMode;
      countryScope?: CountryScope;
      level?: JobLevel;
      primarySource: DiscoverySource;
      configId?: string | null;
      manualScoreOverride?: number | null;
      requiredSkills?: string[];
      description?: string;
      applyUrl?: string | null;
      companyJobId?: string | null;
    }
  ): Promise<WorkspaceSnapshotDTO & { deduplicated?: boolean; duplicateReason?: string }> {
    return requestJson(`/api/w/${workspace}/jobs`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  completeJobData(
    workspace: WorkspaceMode,
    jobId: string,
    payload: {
      countryScope?: 'indonesia' | 'global' | 'other';
      description?: string;
      salaryMin?: number | null;
      level?: 'fresh_graduate' | 'junior' | 'mid' | 'senior';
      selectedConfigId?: string;
    }
  ): Promise<WorkspaceSnapshotDTO> {
    return requestJson(`/api/w/${workspace}/jobs/${jobId}/complete-data`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  skipJob(workspace: WorkspaceMode, jobId: string): Promise<WorkspaceSnapshotDTO> {
    return requestJson(`/api/w/${workspace}/jobs/${jobId}/skip`, { method: 'POST' });
  },

  reviewDraft(
    workspace: WorkspaceMode,
    jobId: string,
    payload: {
      itemType: 'cv' | 'letter' | 'answer';
      text: string;
      approve: boolean;
      saveToAnswerBank?: 'none' | 'once' | 'reusable';
    }
  ): Promise<WorkspaceSnapshotDTO> {
    return requestJson(`/api/w/${workspace}/jobs/${jobId}/review`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  applyJob(
    workspace: WorkspaceMode,
    jobId: string,
    payload: {
      mode: 'simulation' | 'manual_start' | 'manual_confirm' | 'manual_cancel' | 'simulate_disconnect';
      proofNote?: string;
    }
  ): Promise<WorkspaceSnapshotDTO> {
    return requestJson(`/api/w/${workspace}/jobs/${jobId}/apply`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  queueHrEmail(
    workspace: WorkspaceMode,
    jobId: string,
    payload: { toEmail?: string; subject?: string; bodyText?: string }
  ): Promise<WorkspaceSnapshotDTO & { outboxId?: string }> {
    return requestJson(`/api/w/${workspace}/jobs/${jobId}/queue-email`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  batchApprove(
    workspace: WorkspaceMode,
    payload: { jobIds: string[]; confirmedReviewed: true; queueHrEmails: boolean }
  ): Promise<WorkspaceSnapshotDTO & { approvedIds: string[]; queuedOutboxIds: string[] }> {
    return requestJson(`/api/w/${workspace}/jobs/batch-approve`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateRecruitmentStatus(
    workspace: WorkspaceMode,
    jobId: string,
    payload: { recruitmentStatus: RecruitmentStatus; proofNote?: string }
  ): Promise<WorkspaceSnapshotDTO> {
    return requestJson(`/api/w/${workspace}/jobs/${jobId}/recruitment-status`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  addAnswerBank(
    workspace: WorkspaceMode,
    payload: {
      questionPattern: string;
      category: AnswerCategory;
      language: 'id' | 'en';
      currency?: string | null;
      period: 'monthly' | 'yearly' | 'none';
      answerText: string;
      scope: 'reusable' | 'once';
    }
  ): Promise<WorkspaceSnapshotDTO> {
    return requestJson(`/api/w/${workspace}/answer-bank`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  revokeAnswerBank(workspace: WorkspaceMode, id: string): Promise<WorkspaceSnapshotDTO> {
    return requestJson(`/api/w/${workspace}/answer-bank/${id}/revoke`, { method: 'POST' });
  },

  testEmailImport(
    workspace: WorkspaceMode,
    payload: {
      source: DiscoverySource;
      messageId: string;
      subject: string;
      bodyText: string;
    }
  ): Promise<{
    importedCount: number;
    duplicateCount: number;
    needsCheck: boolean;
    errorMessage: string | null;
  }> {
    return requestJson('/api/import/email', {
      method: 'POST',
      headers: {
        'X-Temu-Import-Token': 'temu-dev-import-secret',
      },
      body: JSON.stringify({ workspace, ...payload }),
    });
  },

  runDiscovery(workspace: WorkspaceMode): Promise<
    WorkspaceSnapshotDTO & {
      discoverySummary: {
        sourcesChecked: number;
        totalFetched: number;
        totalMatchedFilter: number;
        totalImported: number;
        totalDuplicates: number;
      };
    }
  > {
    return requestJson(`/api/w/${workspace}/discovery/run`, { method: 'POST' });
  },

  addDiscoverySource(
    workspace: WorkspaceMode,
    payload: { provider: DiscoveryProvider; label: string; target: string }
  ): Promise<WorkspaceSnapshotDTO> {
    return requestJson(`/api/w/${workspace}/discovery/sources`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  toggleDiscoverySource(
    workspace: WorkspaceMode,
    sourceId: string,
    enabled: boolean
  ): Promise<WorkspaceSnapshotDTO> {
    return requestJson(`/api/w/${workspace}/discovery/sources/${sourceId}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    });
  },

  deleteDiscoverySource(
    workspace: WorkspaceMode,
    sourceId: string
  ): Promise<WorkspaceSnapshotDTO> {
    return requestJson(`/api/w/${workspace}/discovery/sources/${sourceId}`, {
      method: 'DELETE',
    });
  },
};
