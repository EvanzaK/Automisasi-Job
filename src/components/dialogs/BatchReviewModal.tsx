import React, { useEffect, useState } from 'react';
import type { JobItemDTO } from '@shared/types';
import { CompanyLogo } from '../BrandIcons';
import { MatchRing } from '../MatchRing';
import { Modal } from '../Modal';

export function BatchReviewModal({
  open,
  jobs,
  isPrivateWorkspace,
  busy,
  onClose,
  onConfirmBatch,
}: {
  open: boolean;
  jobs: JobItemDTO[];
  isPrivateWorkspace: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirmBatch: (payload: { jobIds: string[]; queueHrEmails: boolean }) => Promise<void>;
}) {
  const reviewable = jobs.filter((j) =>
    ['review_cv', 'review_letter', 'review_answer'].includes(j.actionKind)
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [checkedConfirm, setCheckedConfirm] = useState(false);
  const [queueHrEmails, setQueueHrEmails] = useState(true);

  useEffect(() => {
    if (!open) return;
    setSelectedIds(reviewable.map((j) => j.id));
    setCheckedConfirm(false);
    setQueueHrEmails(isPrivateWorkspace);
  }, [open, jobs.length, isPrivateWorkspace]);

  const toggleId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <Modal
      open={open}
      title="Tinjau massal draf AI"
      size="lg"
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
            disabled={busy || selectedIds.length === 0 || !checkedConfirm}
            onClick={async () => {
              await onConfirmBatch({ jobIds: selectedIds, queueHrEmails });
              onClose();
            }}
            className="min-h-[40px] rounded-xl bg-temu-primary px-5 text-[13.5px] font-medium text-white hover:bg-temu-primary-hover disabled:bg-[#b5a7ee]"
          >
            {busy ? 'Menyimpan...' : `Setujui ${selectedIds.length} draf`}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-[13.5px] text-temu-muted">
          Periksa ringkasan draf AI untuk setiap posisi di bawah ini. Hanya item yang Anda centang yang akan disetujui.
        </p>

        {reviewable.length === 0 ? (
          <p className="rounded-xl bg-temu-panel p-6 text-center text-[13.5px] text-temu-muted">
            Tidak ada draf yang menunggu tinjauan saat ini.
          </p>
        ) : (
          <div className="space-y-3">
            {reviewable.map((job) => {
              const selected = selectedIds.includes(job.id);
              return (
                <div
                  key={job.id}
                  className={`rounded-2xl border p-4 transition-colors ${
                    selected ? 'border-temu-primary bg-temu-primary-soft/30' : 'border-temu-border bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <label className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleId(job.id)}
                        className="h-4 w-4 accent-temu-primary"
                      />
                      <CompanyLogo logoKey={job.logoKey} company={job.company} />
                      <div>
                        <p className="text-[14.5px] font-semibold text-temu-ink">{job.title}</p>
                        <p className="text-[12.5px] text-temu-muted">
                          {job.company} · {job.location}
                          {job.hrEmail ? ` · Email HR: ${job.hrEmail}` : ''}
                        </p>
                      </div>
                    </label>
                    <MatchRing score={job.score} />
                  </div>

                  <div className="mt-3 whitespace-pre-line rounded-xl bg-temu-panel p-3 text-[12.5px] leading-relaxed text-temu-ink-secondary">
                    {job.cvDraftText}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {isPrivateWorkspace && reviewable.some((j) => Boolean(j.hrEmail)) && (
          <label className="flex items-center gap-2.5 rounded-xl bg-temu-primary-soft px-4 py-3 text-[13px] text-[#423e61]">
            <input
              type="checkbox"
              checked={queueHrEmails}
              onChange={(e) => setQueueHrEmails(e.target.checked)}
              className="h-4 w-4 accent-temu-primary"
            />
            <span>
              Otomatis masukkan posisi yang memiliki alamat Email HR ke antrean kirim Gmail Outbox.
            </span>
          </label>
        )}

        <label className="inline-flex items-center gap-2.5 text-[13.5px] font-medium text-temu-ink">
          <input
            type="checkbox"
            checked={checkedConfirm}
            onChange={(e) => setCheckedConfirm(e.target.checked)}
            className="h-4 w-4 accent-temu-primary"
          />
          <span>Saya sudah membaca dan memverifikasi seluruh draf yang dicentang di atas.</span>
        </label>
      </div>
    </Modal>
  );
}
