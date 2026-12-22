import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import type { JobItemDTO } from '@shared/types';
import { CompanyLogo } from '../components/BrandIcons';
import { MatchRing } from '../components/MatchRing';

type JobTab = 'all' | 'new' | 'action' | 'skipped';

export function LowonganPage({
  jobs,
  onOpenAddJob,
  onJobAction,
}: {
  jobs: JobItemDTO[];
  onOpenAddJob: () => void;
  onJobAction: (job: JobItemDTO) => void;
}) {
  const [tab, setTab] = useState<JobTab>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return jobs.filter((j) => {
      if (tab === 'new' && j.actionKind !== 'new') return false;
      if (
        tab === 'action' &&
        ![
          'review_cv',
          'review_letter',
          'review_answer',
          'ready_to_apply',
          'complete_data',
          'resolve_conflict',
          'unconfirmed',
        ].includes(j.actionKind)
      ) {
        return false;
      }
      if (tab === 'skipped' && j.actionKind !== 'skipped') return false;
      if (q && !`${j.title} ${j.company} ${j.location}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [jobs, tab, query]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[24px] font-bold tracking-[-0.02em] text-temu-ink sm:text-[26px]">
          Lowongan
        </h1>
        <button
          type="button"
          onClick={onOpenAddJob}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-temu-primary px-4 text-[13.5px] font-medium text-white shadow-sm transition-colors hover:bg-temu-primary-hover"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Tambah lowongan
        </button>
      </div>

      <section className="rounded-[20px] border border-temu-border bg-white p-5 shadow-card sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter status lowongan">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'new', label: 'Baru' },
                { id: 'action', label: 'Perlu tindakan' },
                { id: 'skipped', label: 'Dilewati' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`min-h-[36px] rounded-xl px-3.5 text-[13.5px] font-medium transition-colors ${
                  tab === item.id
                    ? 'bg-temu-primary-soft text-temu-primary'
                    : 'text-temu-muted hover:bg-temu-panel hover:text-temu-ink'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari posisi atau perusahaan"
            aria-label="Cari posisi atau perusahaan"
            className="h-10 w-full rounded-xl border border-temu-border bg-white px-3.5 text-[13.5px] text-temu-ink placeholder:text-temu-muted focus:border-temu-primary sm:w-64"
          />
        </div>

        {filtered.length === 0 ? (
          <div className="py-14 text-center">
            <p className="text-[15px] font-medium text-temu-ink">Belum ada lowongan pada daftar ini</p>
            <p className="mt-1 text-[13.5px] text-temu-muted">
              Tambahkan lowongan manual atau impor notifikasi email untuk mulai mengevaluasi kecocokan.
            </p>
          </div>
        ) : (
          <div className="mt-5">
            <div className="hidden grid-cols-[1fr_140px_160px_100px] items-center border-b border-temu-border pb-3 text-[12.5px] font-medium text-temu-muted sm:grid">
              <span>Posisi</span>
              <span>Kecocokan</span>
              <span>Status</span>
              <span className="sr-only">Aksi</span>
            </div>

            <ul className="divide-y divide-temu-border">
              {filtered.map((job) => (
                <li
                  key={job.id}
                  className="flex flex-col gap-3 py-4 sm:grid sm:grid-cols-[1fr_140px_160px_100px] sm:items-center sm:gap-2"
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

                    <button
                      type="button"
                      onClick={() => onJobAction(job)}
                      className="inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-xl bg-temu-primary-soft px-4 text-[13.5px] font-medium text-temu-primary hover:bg-temu-primary-soft-hover sm:hidden"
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
    </div>
  );
}
