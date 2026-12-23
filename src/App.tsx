import React, { useCallback, useEffect, useState } from 'react';
import type { JobItemDTO, SearchConfigDTO, WorkspaceMode, WorkspaceSnapshotDTO } from '@shared/types';
import { api, ApiError } from './api/client';
import { Header, type NavTab } from './components/Header';
import { PrintCvSheet } from './components/PrintCvSheet';
import { AddJobModal } from './components/dialogs/AddJobModal';
import { ApplicationStatusModal } from './components/dialogs/ApplicationStatusModal';
import { AuthModal } from './components/dialogs/AuthModal';
import { BatchReviewModal } from './components/dialogs/BatchReviewModal';
import { CompleteDataModal } from './components/dialogs/CompleteDataModal';
import { DailyQuotaModal } from './components/dialogs/DailyQuotaModal';
import { EmailImportTestModal } from './components/dialogs/EmailImportTestModal';
import { FilterJobsModal, type ActionFilterValue } from './components/dialogs/FilterJobsModal';
import { JobDetailModal } from './components/dialogs/JobDetailModal';
import { NotificationsModal } from './components/dialogs/NotificationsModal';
import { PackagePreviewModal } from './components/dialogs/PackagePreviewModal';
import { ProfileCvModal } from './components/dialogs/ProfileCvModal';
import { ReviewDraftModal } from './components/dialogs/ReviewDraftModal';
import { SearchConfigModal } from './components/dialogs/SearchConfigModal';
import { AnalitikPage } from './pages/AnalitikPage';
import { LamaranPage } from './pages/LamaranPage';
import { LowonganPage } from './pages/LowonganPage';
import { OtomasiPage } from './pages/OtomasiPage';
import { RingkasanPage } from './pages/RingkasanPage';

export function App() {
  const [workspace, setWorkspace] = useState<WorkspaceMode>('demo');
  const [activeTab, setActiveTab] = useState<NavTab>('ringkasan');
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshotDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Dialog states (all 15 Temu.figcraft dialogs + Auth & Email Import Test)
  const [actionFilter, setActionFilter] = useState<ActionFilterValue>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [addJobOpen, setAddJobOpen] = useState(false);
  const [detailJobId, setDetailJobId] = useState<string | null>(null);
  const [completeJobId, setCompleteJobId] = useState<string | null>(null);
  const [reviewState, setReviewState] = useState<{
    jobId: string;
    itemType: 'cv' | 'letter' | 'answer';
  } | null>(null);
  const [packageJobId, setPackageJobId] = useState<string | null>(null);
  const [appStatusJobId, setAppStatusJobId] = useState<string | null>(null);
  const [configModalState, setConfigModalState] = useState<{
    open: boolean;
    editing: SearchConfigDTO | null;
  }>({ open: false, editing: null });
  const [quotaOpen, setQuotaOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [batchReviewOpen, setBatchReviewOpen] = useState(false);
  const [emailTestOpen, setEmailTestOpen] = useState(false);
  const [printJob, setPrintJob] = useState<JobItemDTO | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3400);
  }, []);

  const fetchSnapshot = useCallback(async (ws: WorkspaceMode) => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await api.getSnapshot(ws);
      setSnapshot(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401 && ws === 'private') {
        setAuthOpen(true);
        setWorkspace('demo');
        const demoData = await api.getSnapshot('demo');
        setSnapshot(demoData);
      } else {
        setLoadError(err instanceof Error ? err.message : 'Gagal memuat data dari server.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchSnapshot(workspace);
  }, [workspace, fetchSnapshot]);

  const runMutation = async <T extends WorkspaceSnapshotDTO>(
    fn: () => Promise<T>,
    successMsg?: string
  ): Promise<T | null> => {
    setBusy(true);
    try {
      const next = await fn();
      setSnapshot(next);
      if (successMsg) showToast(successMsg);
      return next;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Terjadi kesalahan saat memproses permintaan.');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleJobAction = (job: JobItemDTO) => {
    if (job.deliveryStatus === 'sent' || job.deliveryStatus === 'unconfirmed') {
      setAppStatusJobId(job.id);
      return;
    }
    if (job.actionKind === 'review_cv') {
      setReviewState({ jobId: job.id, itemType: 'cv' });
      return;
    }
    if (job.actionKind === 'review_letter') {
      setReviewState({ jobId: job.id, itemType: 'letter' });
      return;
    }
    if (job.actionKind === 'review_answer') {
      setReviewState({ jobId: job.id, itemType: 'answer' });
      return;
    }
    if (job.actionKind === 'complete_data' || job.actionKind === 'resolve_conflict') {
      setCompleteJobId(job.id);
      return;
    }
    setDetailJobId(job.id);
  };

  const handleSwitchWorkspace = async (target: WorkspaceMode) => {
    if (target === 'demo') {
      setWorkspace('demo');
      showToast('Beralih ke Mode Simulasi (Demo).');
      return;
    }
    const sess = await api.getSession().catch(() => ({ authenticated: false }));
    if (sess.authenticated) {
      setWorkspace('private');
      showToast('Beralih ke Mode Pribadi.');
    } else {
      setAuthOpen(true);
    }
  };

  const handlePrint = (job: JobItemDTO) => {
    setPrintJob(job);
    setTimeout(() => {
      window.print();
    }, 120);
  };

  if (loading && !snapshot) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-temu-bg px-4">
        <div className="rounded-2xl border border-temu-border bg-white px-6 py-5 text-center shadow-card">
          <p className="text-[14.5px] font-medium text-temu-ink">Memuat dashboard Temu...</p>
        </div>
      </div>
    );
  }

  if (loadError && !snapshot) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-temu-bg px-4">
        <div className="max-w-md rounded-2xl border border-temu-border bg-white p-6 text-center shadow-card">
          <p className="text-[16px] font-semibold text-temu-ink">Gagal terhubung ke layanan</p>
          <p className="mt-1.5 text-[13.5px] text-temu-muted">{loadError}</p>
          <button
            type="button"
            onClick={() => void fetchSnapshot(workspace)}
            className="mt-4 min-h-[40px] rounded-xl bg-temu-primary px-5 text-[13.5px] font-medium text-white hover:bg-temu-primary-hover"
          >
            Coba lagi
          </button>
        </div>
      </div>
    );
  }

  if (!snapshot) return null;

  const findJob = (id: string | null) =>
    id ? snapshot.jobs.find((j) => j.id === id) ?? null : null;

  const detailJob = findJob(detailJobId);
  const completeJob = findJob(completeJobId);
  const reviewJob = findJob(reviewState?.jobId ?? null);
  const packageJob = findJob(packageJobId);
  const appStatusJob = findJob(appStatusJobId);
  const detailConfig = detailJob?.configId
    ? snapshot.configs.find((c) => c.id === detailJob.configId) ?? null
    : null;

  return (
    <div className="flex min-h-screen flex-col bg-temu-bg">
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        profile={snapshot.profile}
        unreadCount={snapshot.notifications.length}
        workspace={workspace}
        authenticated={snapshot.authenticated}
        onOpenNotifications={() => setNotificationsOpen(true)}
        onOpenProfile={() => setProfileOpen(true)}
        onSwitchWorkspace={handleSwitchWorkspace}
        onLogout={async () => {
          await api.logout();
          setWorkspace('demo');
          showToast('Sesi pemilik ditutup. Kembali ke Mode Simulasi.');
        }}
      />

      <main className="mx-auto w-full max-w-[1180px] flex-1 px-4 py-6 sm:px-6 sm:py-7">
        {activeTab === 'ringkasan' && (
          <RingkasanPage
            profile={snapshot.profile}
            jobs={snapshot.jobs}
            quota={snapshot.quota}
            aiStatus={snapshot.aiStatus}
            actionFilter={actionFilter}
            onOpenFilter={() => setFilterOpen(true)}
            onOpenBatchReview={() => setBatchReviewOpen(true)}
            onJobAction={handleJobAction}
            onEditQuota={() => setQuotaOpen(true)}
            onToggleMonitoring={(next) => {
              void runMutation(
                () => api.updateMonitoring(workspace, { monitoringEnabled: next }),
                next ? 'Pemantauan diaktifkan.' : 'Semua pemantauan dijeda.'
              );
            }}
            onManageSearch={() => setActiveTab('otomasi')}
          />
        )}

        {activeTab === 'lowongan' && (
          <LowonganPage
            jobs={snapshot.jobs}
            onOpenAddJob={() => setAddJobOpen(true)}
            onJobAction={handleJobAction}
          />
        )}

        {activeTab === 'lamaran' && (
          <LamaranPage
            jobs={snapshot.jobs}
            onOpenApplication={(job) => setAppStatusJobId(job.id)}
          />
        )}

        {activeTab === 'analitik' && <AnalitikPage analytics={snapshot.analytics} />}

        {activeTab === 'otomasi' && (
          <OtomasiPage
            profile={snapshot.profile}
            configs={snapshot.configs}
            discoverySources={snapshot.discoverySources}
            quota={snapshot.quota}
            aiStatus={snapshot.aiStatus}
            busy={busy}
            onOpenNewConfig={() => setConfigModalState({ open: true, editing: null })}
            onEditConfig={(cfg) => setConfigModalState({ open: true, editing: cfg })}
            onToggleConfig={(cfg, nextEnabled) => {
              void runMutation(
                () => api.updateConfig(workspace, cfg.id, { enabled: nextEnabled }),
                nextEnabled
                  ? `Pencarian "${cfg.name}" diaktifkan.`
                  : `Pencarian "${cfg.name}" dijeda.`
              );
            }}
            onEditQuota={() => setQuotaOpen(true)}
            onToggleMonitoring={(next) => {
              void runMutation(
                () => api.updateMonitoring(workspace, { monitoringEnabled: next }),
                next ? 'Pemantauan diaktifkan.' : 'Semua pemantauan dijeda.'
              );
            }}
            onOpenEmailTest={() => setEmailTestOpen(true)}
            onRunDiscovery={() => {
              void runMutation(async () => {
                const res = await api.runDiscovery(workspace);
                const s = res.discoverySummary;
                showToast(
                  `Selesai: ${s.totalFetched} lowongan dipindai, ${s.totalMatchedFilter} cocok filter, ${s.totalImported} baru masuk.`
                );
                return res;
              });
            }}
            onAddDiscoverySource={async (payload) => {
              await runMutation(
                () => api.addDiscoverySource(workspace, payload),
                `Sumber "${payload.label}" ditambahkan.`
              );
            }}
            onToggleDiscoverySource={(id, enabled) => {
              void runMutation(
                () => api.toggleDiscoverySource(workspace, id, enabled),
                enabled ? 'Sumber pencarian diaktifkan.' : 'Sumber pencarian dijeda.'
              );
            }}
            onDeleteDiscoverySource={(id) => {
              void runMutation(
                () => api.deleteDiscoverySource(workspace, id),
                'Sumber pencarian dihapus.'
              );
            }}
          />
        )}
      </main>

      {/* Footer matching Temu.figcraft 1:1 */}
      <footer className="mx-auto flex w-full max-w-[1180px] items-center justify-between px-4 py-6 text-[13px] text-temu-muted sm:px-6">
        <span>Temu · {workspace === 'demo' ? 'Mode simulasi' : 'Mode pribadi'}</span>
        {workspace === 'demo' ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              void runMutation(() => api.resetDemo(), 'Data simulasi dikembalikan ke awal.');
            }}
            className="text-temu-muted transition-colors hover:text-temu-ink"
          >
            Atur ulang demo
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setEmailTestOpen(true)}
            className="text-temu-muted transition-colors hover:text-temu-ink"
          >
            Impor email Gmail
          </button>
        )}
      </footer>

      {/* Toast notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-2xl bg-temu-ink px-4 py-3 text-[13.5px] font-medium text-white shadow-modal"
        >
          {toast}
        </div>
      )}

      {/* All 15 Dialogs from Temu.figcraft + Auth & Email Import */}
      <FilterJobsModal
        open={filterOpen}
        value={actionFilter}
        onClose={() => setFilterOpen(false)}
        onApply={setActionFilter}
      />

      <AddJobModal
        open={addJobOpen}
        configs={snapshot.configs}
        busy={busy}
        onClose={() => setAddJobOpen(false)}
        onSubmit={async (payload) => {
          const res = await runMutation(() => api.addJob(workspace, payload));
          if (res?.deduplicated) {
            showToast(`Duplikat terdeteksi (${res.duplicateReason}); sumber digabungkan.`);
          } else if (res) {
            showToast('Lowongan ditambahkan dan dievaluasi.');
          }
        }}
      />

      <JobDetailModal
        open={detailJob !== null}
        job={detailJob}
        config={detailConfig}
        quota={snapshot.quota}
        busy={busy}
        onClose={() => setDetailJobId(null)}
        onSkip={async (jobId) => {
          const ok = await runMutation(() => api.skipJob(workspace, jobId), 'Lowongan dilewati.');
          if (ok) setDetailJobId(null);
        }}
        onOpenReview={(job, kind) => {
          setDetailJobId(null);
          setReviewState({ jobId: job.id, itemType: kind });
        }}
        onOpenPackage={(job) => {
          setDetailJobId(null);
          setPackageJobId(job.id);
        }}
        onOpenCompleteData={(job) => {
          setDetailJobId(null);
          setCompleteJobId(job.id);
        }}
        onApply={async (jobId, mode) => {
          const ok = await runMutation(
            () => api.applyJob(workspace, jobId, { mode }),
            mode === 'simulation'
              ? 'Pengiriman simulasi tercatat tanpa menghubungi perusahaan.'
              : mode === 'manual_start'
                ? 'Slot kuota direservasi. Buka situs resmi lalu konfirmasi jika sudah terkirim.'
                : mode === 'manual_confirm'
                  ? 'Lamaran manual tercatat terkirim.'
                  : 'Reservasi kuota dibatalkan.'
          );
          if (ok && (mode === 'simulation' || mode === 'manual_confirm')) {
            setDetailJobId(null);
          }
        }}
        onQueueHrEmail={async (jobId, payload) => {
          const ok = await runMutation(
            () => api.queueHrEmail(workspace, jobId, payload),
            `Lamaran masuk antrean Gmail Outbox menuju ${payload.toEmail}.`
          );
          if (ok) setDetailJobId(null);
        }}
      />

      <BatchReviewModal
        open={batchReviewOpen}
        jobs={snapshot.jobs}
        isPrivateWorkspace={workspace === 'private'}
        busy={busy}
        onClose={() => setBatchReviewOpen(false)}
        onConfirmBatch={async ({ jobIds, queueHrEmails }) => {
          const res = await runMutation(() =>
            api.batchApprove(workspace, {
              jobIds,
              confirmedReviewed: true,
              queueHrEmails,
            })
          );
          if (res) {
            showToast(
              res.queuedOutboxIds.length > 0
                ? `${res.approvedIds.length} draf disetujui, ${res.queuedOutboxIds.length} masuk antrean Gmail Outbox.`
                : `${res.approvedIds.length} draf disetujui dan siap dilamar.`
            );
          }
        }}
      />

      <CompleteDataModal
        open={completeJob !== null}
        job={completeJob}
        configs={snapshot.configs}
        busy={busy}
        onClose={() => setCompleteJobId(null)}
        onConfirm={async (jobId, payload) => {
          const ok = await runMutation(
            () => api.completeJobData(workspace, jobId, payload),
            'Data dilengkapi dan aturan dievaluasi ulang.'
          );
          if (ok) setCompleteJobId(null);
        }}
      />

      <ReviewDraftModal
        open={reviewState !== null && reviewJob !== null}
        job={reviewJob}
        itemType={reviewState?.itemType ?? 'cv'}
        busy={busy}
        onClose={() => setReviewState(null)}
        onSave={async (jobId, payload) => {
          const next = await api.reviewDraft(workspace, jobId, payload);
          setSnapshot(next);
          showToast(
            payload.approve
              ? 'Draf disetujui.'
              : 'Draf disimpan; tetap menunggu persetujuan.'
          );
        }}
      />

      <PackagePreviewModal
        open={packageJob !== null}
        job={packageJob}
        onClose={() => setPackageJobId(null)}
        onPrint={handlePrint}
      />

      <ApplicationStatusModal
        open={appStatusJob !== null}
        job={appStatusJob}
        busy={busy}
        onClose={() => setAppStatusJobId(null)}
        onSave={async (jobId, recruitmentStatus) => {
          await runMutation(
            () => api.updateRecruitmentStatus(workspace, jobId, { recruitmentStatus }),
            'Status rekrutmen diperbarui.'
          );
        }}
      />

      <SearchConfigModal
        open={configModalState.open}
        editing={configModalState.editing}
        busy={busy}
        onClose={() => setConfigModalState({ open: false, editing: null })}
        onSave={async (payload, editingId) => {
          if (editingId) {
            await runMutation(
              () => api.updateConfig(workspace, editingId, payload),
              'Aturan pencarian diperbarui.'
            );
          } else {
            await runMutation(
              () => api.createConfig(workspace, payload),
              'Aturan pencarian baru disimpan.'
            );
          }
        }}
      />

      <DailyQuotaModal
        open={quotaOpen}
        quota={snapshot.quota}
        configs={snapshot.configs}
        busy={busy}
        onClose={() => setQuotaOpen(false)}
        onSave={async (payload) => {
          await runMutation(
            () => api.updateQuota(workspace, payload),
            'Kuota harian diperbarui.'
          );
        }}
      />

      <ProfileCvModal
        open={profileOpen}
        profile={snapshot.profile}
        answerBank={snapshot.answerBank}
        busy={busy}
        onClose={() => setProfileOpen(false)}
        onSaveProfile={async (payload) => {
          await runMutation(
            () => api.updateProfile(workspace, payload),
            'Profil dan CV utama diperbarui.'
          );
        }}
        onAddAnswer={async (payload) => {
          await runMutation(
            () => api.addAnswerBank(workspace, payload),
            'Jawaban ditambahkan ke bank jawaban.'
          );
        }}
        onRevokeAnswer={async (id) => {
          await runMutation(
            () => api.revokeAnswerBank(workspace, id),
            'Jawaban dicabut dari pemakaian berikutnya.'
          );
        }}
      />

      <NotificationsModal
        open={notificationsOpen}
        notifications={snapshot.notifications}
        onClose={() => setNotificationsOpen(false)}
        onSelectNotification={(jobId) => {
          const target = findJob(jobId);
          if (target) handleJobAction(target);
        }}
      />

      <AuthModal
        open={authOpen}
        busy={busy}
        onClose={() => setAuthOpen(false)}
        onLogin={async (password) => {
          setBusy(true);
          try {
            await api.login(password);
            setWorkspace('private');
            showToast('Berhasil masuk ke Mode Pribadi.');
          } finally {
            setBusy(false);
          }
        }}
      />

      <EmailImportTestModal
        open={emailTestOpen}
        busy={busy}
        onClose={() => setEmailTestOpen(false)}
        onSubmit={async (payload) => {
          setBusy(true);
          try {
            const res = await api.testEmailImport(workspace, payload);
            const next = await api.getSnapshot(workspace);
            setSnapshot(next);
            return res;
          } finally {
            setBusy(false);
          }
        }}
      />

      {/* Hidden ATS-friendly print sheet for Cetak / PDF */}
      <PrintCvSheet job={printJob} profile={snapshot.profile} />
    </div>
  );
}
