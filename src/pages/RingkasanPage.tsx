import React from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type {
  AiStatusDTO,
  JobItemDTO,
  ProfileDTO,
  QuotaSummaryDTO,
} from '@shared/types';
import { CompanyLogo } from '../components/BrandIcons';
import { MatchRing } from '../components/MatchRing';
import { MonitoringCard, QuotaCard } from '../components/SidebarCards';
import type { ActionFilterValue } from '../components/dialogs/FilterJobsModal';

function getIndonesianGreetingAndDate(): { dateText: string; greeting: string } {
  const now = new Date();
  const dateText = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);

  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      hour12: false,
    }).format(now)
  );

  const greeting =
    hour < 11 ? 'Selamat pagi' : hour < 15 ? 'Selamat siang' : hour < 19 ? 'Selamat sore' : 'Selamat malam';

  return { dateText, greeting };
}

export function RingkasanPage({
  profile,
  jobs,
  quota,
  aiStatus,
  actionFilter,
  onOpenFilter,
  onOpenBatchReview,
  onJobAction,
  onEditQuota,
  onToggleMonitoring,
  onManageSearch,
}: {
  profile: ProfileDTO;
  jobs: JobItemDTO[];
  quota: QuotaSummaryDTO;
  aiStatus: AiStatusDTO;
  actionFilter: ActionFilterValue;
  onOpenFilter: () => void;
  onOpenBatchReview?: () => void;
  onJobAction: (job: JobItemDTO) => void;
  onEditQuota: () => void;
  onToggleMonitoring: (next: boolean) => void;
  onManageSearch: () => void;
}) {
  const { dateText, greeting } = getIndonesianGreetingAndDate();

  const needsActionJobs = jobs.filter((j) =>
    [
      'review_cv',
      'review_letter',
      'review_answer',
      'ready_to_apply',
      'complete_data',
      'resolve_conflict',
      'unconfirmed',
    ].includes(j.actionKind)
  );

  const filteredActionJobs =
    actionFilter === 'all'
      ? needsActionJobs
      : needsActionJobs.filter((j) => j.actionKind === actionFilter);

  const sentCount = jobs.filter((j) => j.deliveryStatus === 'sent').length;

  return (
    <div className="space-y-6">
      {/* Hero Banner matching 01 · Ringkasan Desktop & Mobile 1:1 */}
      <section className="relative overflow-hidden rounded-[20px] border border-[#e8e5f8] bg-[#f3f0ff] shadow-card">
        <img
          src="/hero-desktop.png"
          alt=""
          aria-hidden="true"
          width={2352}
          height={428}
          fetchPriority="high"
          className="pointer-events-none hidden h-full w-full select-none object-cover object-right sm:absolute sm:inset-0 sm:block"
        />
        <img
          src="/hero-mobile.png"
          alt=""
          aria-hidden="true"
          width={716}
          height={372}
          fetchPriority="high"
          className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-right sm:hidden"
        />

        <div className="relative z-10 px-6 py-6 sm:px-8 sm:py-7">
          <p className="text-[13px] font-medium text-temu-ink-secondary">{dateText}</p>
          <h1 className="mt-1.5 text-[24px] font-bold tracking-[-0.02em] text-temu-ink sm:text-[30px]">
            {greeting}, {profile.displayName}
          </h1>

          <div className="mt-6 grid grid-cols-3 gap-4 sm:mt-7 sm:flex sm:items-center sm:gap-0">
            <div className="sm:pr-10">
              <p className="text-[24px] font-bold leading-none tabular-nums text-temu-ink sm:text-[26px]">
                {jobs.length}
              </p>
              <p className="mt-1.5 text-[12.5px] text-temu-ink-secondary sm:text-[13px]">
                Lowongan masuk
              </p>
            </div>

            <div className="sm:border-l sm:border-[#d9d5ef] sm:px-10">
              <p className="text-[24px] font-bold leading-none tabular-nums text-temu-ink sm:text-[26px]">
                {needsActionJobs.length}
              </p>
              <p className="mt-1.5 text-[12.5px] text-temu-ink-secondary sm:text-[13px]">
                Perlu tindakan
              </p>
            </div>

            <div className="sm:border-l sm:border-[#d9d5ef] sm:pl-10">
              <p className="text-[24px] font-bold leading-none tabular-nums text-temu-ink sm:text-[26px]">
                {sentCount}
              </p>
              <p className="mt-1.5 text-[12.5px] text-temu-ink-secondary sm:text-[13px]">
                Lamaran terkirim
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Main 2-column content */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
        {/* Left: Perlu tindakan */}
        <section
          aria-label="Daftar perlu tindakan"
          className="rounded-[20px] border border-temu-border bg-white p-5 shadow-card sm:p-6"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h2 className="text-[17px] font-semibold text-temu-ink">Perlu tindakan</h2>
              <span className="inline-flex h-6 min-w-[26px] items-center justify-center rounded-full bg-temu-primary-soft px-2 text-[12.5px] font-semibold tabular-nums text-temu-primary">
                {filteredActionJobs.length}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {onOpenBatchReview &&
                needsActionJobs.filter((j) =>
                  ['review_cv', 'review_letter', 'review_answer'].includes(j.actionKind)
                ).length >= 2 && (
                  <button
                    type="button"
                    onClick={onOpenBatchReview}
                    className="inline-flex min-h-[38px] items-center rounded-xl bg-temu-primary-soft px-3.5 text-[13px] font-medium text-temu-primary transition-colors hover:bg-temu-primary-soft-hover"
                  >
                    Tinjau massal
                  </button>
                )}

              <button
                type="button"
                onClick={onOpenFilter}
                className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl border px-3.5 text-[13.5px] font-medium transition-colors ${
                  actionFilter !== 'all'
                    ? 'border-temu-primary bg-temu-primary-soft text-temu-primary'
                    : 'border-temu-border bg-white text-temu-ink hover:bg-temu-panel'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                Filter
              </button>
            </div>
          </div>

          {filteredActionJobs.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-[15px] font-medium text-temu-ink">
                Tidak ada item yang menunggu tindakan
              </p>
              <p className="mt-1 text-[13.5px] text-temu-muted">
                {actionFilter !== 'all'
                  ? 'Coba hapus filter untuk melihat tindakan lainnya.'
                  : 'Semua draf dan lamaran Anda sudah ditinjau.'}
              </p>
            </div>
          ) : (
            <div className="mt-4">
              {/* Desktop table header */}
              <div className="hidden grid-cols-[1fr_110px_135px_96px] items-center border-b border-temu-border pb-3 text-[12.5px] font-medium text-temu-muted sm:grid">
                <span>Posisi</span>
                <span>Kecocokan</span>
                <span>Status</span>
                <span className="sr-only">Aksi</span>
              </div>

              <ul className="divide-y divide-temu-border">
                {filteredActionJobs.map((job) => (
                  <li
                    key={job.id}
                    className="flex flex-col gap-3 py-4 sm:grid sm:grid-cols-[1fr_110px_135px_96px] sm:items-center sm:gap-2"
                  >
                    <div className="flex items-center justify-between gap-3 sm:justify-start">
                      <div className="flex min-w-0 items-center gap-3.5">
                        <CompanyLogo logoKey={job.logoKey} company={job.company} />
                        <div className="min-w-0">
                          <p className="truncate text-[14.5px] font-semibold text-temu-ink">
                            {job.title}
                          </p>
                          <p className="truncate text-[13px] text-temu-muted">
                            {job.company} · {job.location}
                          </p>
                          {/* Mobile inline score + status */}
                          <div className="mt-1.5 flex items-center gap-3 sm:hidden">
                            <MatchRing
                              score={job.score}
                              scoreMin={job.scoreMin}
                              scoreMax={job.scoreMax}
                            />
                            <span className="text-[13px] text-temu-muted">{job.statusLabel}</span>
                          </div>
                        </div>
                      </div>

                      {/* Mobile CTA button */}
                      <button
                        type="button"
                        onClick={() => onJobAction(job)}
                        className="inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-xl bg-temu-primary-soft px-4 text-[13.5px] font-medium text-temu-primary transition-colors hover:bg-temu-primary-soft-hover sm:hidden"
                      >
                        {job.ctaLabel}
                      </button>
                    </div>

                    <div className="hidden sm:block">
                      <MatchRing
                        score={job.score}
                        scoreMin={job.scoreMin}
                        scoreMax={job.scoreMax}
                      />
                    </div>

                    <div className="hidden text-[13.5px] text-temu-muted sm:block">
                      {job.statusLabel}
                    </div>

                    <div className="hidden justify-end sm:flex">
                      <button
                        type="button"
                        onClick={() => onJobAction(job)}
                        className="inline-flex min-h-[36px] min-w-[82px] items-center justify-center rounded-xl bg-temu-primary-soft px-4 text-[13.5px] font-medium text-temu-primary transition-colors hover:bg-temu-primary-soft-hover"
                      >
                        {job.ctaLabel}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Right: Kuota harian & Pemantauan */}
        <div className="space-y-5">
          <QuotaCard quota={quota} onEditQuota={onEditQuota} />
          <MonitoringCard
            profile={profile}
            aiStatus={aiStatus}
            showManageButton={true}
            onToggleMonitoring={onToggleMonitoring}
            onManageSearch={onManageSearch}
          />
        </div>
      </div>
    </div>
  );
}
