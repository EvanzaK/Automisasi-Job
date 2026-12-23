import React, { useState } from 'react';
import { Check, Copy, Download, Printer } from 'lucide-react';
import type { JobItemDTO } from '@shared/types';
import { CompanyLogo } from '../BrandIcons';
import { Modal } from '../Modal';

export function PackagePreviewModal({
  open,
  job,
  onClose,
  onPrint,
}: {
  open: boolean;
  job: JobItemDTO | null;
  onClose: () => void;
  onPrint: (job: JobItemDTO) => void;
}) {
  const [copied, setCopied] = useState(false);

  if (!job) return null;

  const isFullyApproved =
    job.cvApproved &&
    !job.cvNeedsReReview &&
    !job.hasUnverifiedClaim &&
    (!job.letterRequired || job.letterApproved) &&
    (!job.answerRequired || job.answerApproved);

  const handleCopy = async () => {
    if (!isFullyApproved) return;
    const chunks = [job.cvDraftText];
    if (job.letterRequired && job.letterDraftText) chunks.push(`\n---\n${job.letterDraftText}`);
    if (job.answerRequired && job.answerDraftText) chunks.push(`\n---\n${job.answerDraftText}`);
    await navigator.clipboard.writeText(chunks.join('\n')).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Modal
      open={open}
      title="Paket lamaran"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-xl border border-temu-border bg-white px-4 text-[13.5px] font-medium text-temu-ink hover:bg-temu-panel"
          >
            Kembali
          </button>
          <button
            type="button"
            disabled={!isFullyApproved}
            onClick={handleCopy}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-temu-border bg-white px-4 text-[13.5px] font-medium text-temu-ink hover:bg-temu-panel disabled:opacity-50"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-temu-success" aria-hidden="true" />
                Tersalin
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" aria-hidden="true" />
                Salin
              </>
            )}
          </button>
          <button
            type="button"
            disabled={!isFullyApproved}
            onClick={() => onPrint(job)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-temu-border bg-white px-4 text-[13.5px] font-medium text-temu-ink hover:bg-temu-panel disabled:opacity-50"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            Cetak
          </button>
          {isFullyApproved && (
            <a
              href={`/api/w/${job.workspace}/jobs/${job.id}/cv.pdf`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-temu-primary px-5 text-[13.5px] font-medium text-white hover:bg-temu-primary-hover"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Unduh PDF
            </a>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3.5">
          <CompanyLogo logoKey={job.logoKey} company={job.company} />
          <div>
            <h3 className="text-[16px] font-semibold text-temu-ink">{job.title}</h3>
            <p className="text-[13.5px] text-temu-muted">
              {job.company} · {job.location}
            </p>
          </div>
        </div>

        {!isFullyApproved && (
          <div className="rounded-xl bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
            Ekspor PDF dan salin final diblokir sampai seluruh tulisan AI (CV, surat, jawaban) selesai ditinjau dan disetujui.
          </div>
        )}

        <div>
          <h4 className="text-[14px] font-semibold text-temu-ink">CV untuk posisi ini</h4>
          <div className="mt-2 whitespace-pre-line rounded-2xl bg-temu-panel p-4 text-[14px] leading-relaxed text-temu-ink">
            {job.cvDraftText}
          </div>
        </div>

        {job.letterRequired && job.letterDraftText && (
          <div>
            <h4 className="text-[14px] font-semibold text-temu-ink">Surat pengantar</h4>
            <div className="mt-2 whitespace-pre-line rounded-2xl bg-temu-panel p-4 text-[13.5px] leading-relaxed text-temu-ink">
              {job.letterDraftText}
            </div>
          </div>
        )}

        {job.answerRequired && job.answerDraftText && (
          <div>
            <h4 className="text-[14px] font-semibold text-temu-ink">
              Jawaban: {job.answerQuestion}
            </h4>
            <div className="mt-2 whitespace-pre-line rounded-2xl bg-temu-panel p-4 text-[13.5px] leading-relaxed text-temu-ink">
              {job.answerDraftText}
            </div>
          </div>
        )}

        <p className="text-[12px] text-temu-muted">
          Mengacu CV utama v{job.cvVersionRef} · Ekspor PDF menghasilkan teks ATS-friendly yang dapat diseleksi.
        </p>
      </div>
    </Modal>
  );
}
