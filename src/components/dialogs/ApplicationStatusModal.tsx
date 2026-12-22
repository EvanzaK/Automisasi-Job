import React, { useEffect, useState } from 'react';
import type { JobItemDTO, RecruitmentStatus } from '@shared/types';
import { CompanyLogo } from '../BrandIcons';
import { MatchRing } from '../MatchRing';
import { Modal } from '../Modal';

function formatDateId(iso: string | null): string {
  if (!iso) return '21 Desember 2026';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return '21 Desember 2026';
  }
}

export function ApplicationStatusModal({
  open,
  job,
  busy,
  onClose,
  onSave,
}: {
  open: boolean;
  job: JobItemDTO | null;
  busy: boolean;
  onClose: () => void;
  onSave: (jobId: string, status: RecruitmentStatus) => Promise<void>;
}) {
  const [status, setStatus] = useState<RecruitmentStatus>('received');

  useEffect(() => {
    if (!job) return;
    setStatus(job.recruitmentStatus === 'none' ? 'received' : job.recruitmentStatus);
  }, [job, open]);

  if (!job) return null;

  const sourceLabel =
    job.primarySource === 'linkedin'
      ? 'LinkedIn'
      : job.primarySource === 'glints'
        ? 'Glints'
        : 'Manual';

  return (
    <Modal
      open={open}
      title="Detail lamaran"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-xl border border-temu-border bg-white px-4 text-[13.5px] font-medium text-temu-ink hover:bg-temu-panel"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              await onSave(job.id, status);
              onClose();
            }}
            className="min-h-[40px] rounded-xl bg-temu-primary px-5 text-[13.5px] font-medium text-white hover:bg-temu-primary-hover disabled:opacity-60"
          >
            {busy ? 'Menyimpan...' : 'Simpan'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <CompanyLogo logoKey={job.logoKey} company={job.company} />
            <div>
              <h3 className="text-[16px] font-semibold text-temu-ink">{job.title}</h3>
              <p className="text-[13.5px] text-temu-muted">
                {job.company} · {job.location}
              </p>
            </div>
          </div>
          <MatchRing score={job.score} />
        </div>

        <p className="text-[13px] text-temu-muted">
          {sourceLabel} · {job.configName || 'Frontend Developer'} ·{' '}
          {job.isSimulationMode ? 'Simulasi' : 'Mode pribadi'}
        </p>

        <div>
          <label htmlFor="rec-status" className="block text-[13.5px] font-medium text-temu-ink">
            Status rekrutmen
          </label>
          <select
            id="rec-status"
            value={status}
            onChange={(e) => setStatus(e.target.value as RecruitmentStatus)}
            className="mt-2 h-11 w-full rounded-xl border border-temu-border bg-white px-3.5 text-[14px] text-temu-ink focus:border-temu-primary"
          >
            <option value="received">Terkirim</option>
            <option value="technical_test">Tes teknis</option>
            <option value="interview">Wawancara</option>
            <option value="offer">Penawaran</option>
            <option value="rejected">Ditolak</option>
            <option value="withdrawn">Ditarik</option>
          </select>
        </div>

        <p className="text-[13px] text-temu-muted">
          Dicatat pada {formatDateId(job.appliedAt)}. Versi CV terkirim: v{job.cvVersionRef}.
        </p>

        {job.applicationProof && (
          <div className="rounded-xl bg-temu-panel px-4 py-3 text-[12.5px] text-temu-ink-secondary">
            Bukti: {job.applicationProof}
          </div>
        )}
      </div>
    </Modal>
  );
}
