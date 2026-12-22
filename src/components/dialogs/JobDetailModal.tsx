import React, { useState } from 'react';
import { ExternalLink, ChevronDown, ChevronUp } from 'lucide-react';
import type { JobItemDTO, QuotaSummaryDTO, SearchConfigDTO } from '@shared/types';
import { CompanyLogo } from '../BrandIcons';
import { MatchRing } from '../MatchRing';
import { Modal } from '../Modal';

export function JobDetailModal({
  open,
  job,
  config,
  quota,
  busy,
  onClose,
  onSkip,
  onOpenReview,
  onOpenPackage,
  onOpenCompleteData,
  onApply,
  onQueueHrEmail,
}: {
  open: boolean;
  job: JobItemDTO | null;
  config: SearchConfigDTO | null;
  quota: QuotaSummaryDTO;
  busy: boolean;
  onClose: () => void;
  onSkip: (jobId: string) => Promise<void>;
  onOpenReview: (job: JobItemDTO, kind: 'cv' | 'letter' | 'answer') => void;
  onOpenPackage: (job: JobItemDTO) => void;
  onOpenCompleteData: (job: JobItemDTO) => void;
  onApply: (
    jobId: string,
    mode: 'simulation' | 'manual_start' | 'manual_confirm' | 'manual_cancel'
  ) => Promise<void>;
  onQueueHrEmail?: (
    jobId: string,
    payload: { toEmail: string; subject: string }
  ) => Promise<void>;
}) {
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [hrEmailInput, setHrEmailInput] = useState(job?.hrEmail ?? '');
  const [hrSubjectInput, setHrSubjectInput] = useState(
    job?.hrEmailSubject ?? (job ? `Lamaran ${job.title}` : '')
  );

  React.useEffect(() => {
    if (!job) return;
    setHrEmailInput(job.hrEmail ?? '');
    setHrSubjectInput(job.hrEmailSubject ?? `Lamaran ${job.title}`);
  }, [job?.id, job?.hrEmail, job?.hrEmailSubject, job?.title]);

  if (!job) return null;

  const isReady = job.actionKind === 'ready_to_apply';
  const isManualReserved = job.deliveryStatus === 'needs_manual';
  const cfgQuota = quota.configs.find((c) => c.configId === job.configId);
  const remainingSlots = cfgQuota ? cfgQuota.effectiveRemaining : quota.globalRemaining;

  const sourceText = job.sources
    .map((s) => (s === 'linkedin' ? 'LinkedIn' : s === 'glints' ? 'Glints' : 'Manual'))
    .join(', ');

  const workModeSummary =
    config && config.workModes.length > 0
      ? config.workModes
          .map((m) => (m === 'remote' ? 'Remote' : m === 'hybrid' ? 'hybrid' : 'onsite'))
          .join(' & ')
      : job.workMode;

  const nextReviewKind: 'cv' | 'letter' | 'answer' =
    !job.cvApproved || job.cvNeedsReReview
      ? 'cv'
      : job.letterRequired && !job.letterApproved
        ? 'letter'
        : 'answer';

  return (
    <Modal
      open={open}
      title="Detail lowongan"
      onClose={onClose}
      footer={
        isReady ? (
          <>
            <button
              type="button"
              onClick={() => onOpenPackage(job)}
              className="min-h-[40px] rounded-xl border border-temu-border bg-white px-4 text-[13.5px] font-medium text-temu-ink hover:bg-temu-panel"
            >
              Lihat paket
            </button>

            {job.isSimulationMode ? (
              <button
                type="button"
                disabled={busy || remainingSlots <= 0}
                onClick={() => onApply(job.id, 'simulation')}
                className="min-h-[40px] rounded-xl bg-temu-primary px-5 text-[13.5px] font-medium text-white hover:bg-temu-primary-hover disabled:opacity-50"
              >
                {busy ? 'Memproses...' : 'Mulai simulasi'}
              </button>
            ) : isManualReserved ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onApply(job.id, 'manual_cancel')}
                  className="min-h-[40px] rounded-xl border border-temu-border bg-white px-4 text-[13.5px] font-medium text-temu-ink hover:bg-temu-panel"
                >
                  Batalkan
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onApply(job.id, 'manual_confirm')}
                  className="min-h-[40px] rounded-xl bg-temu-primary px-5 text-[13.5px] font-medium text-white hover:bg-temu-primary-hover disabled:opacity-50"
                >
                  Tandai sudah terkirim
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={busy || remainingSlots <= 0}
                onClick={() => onApply(job.id, 'manual_start')}
                className="min-h-[40px] rounded-xl bg-temu-primary px-5 text-[13.5px] font-medium text-white hover:bg-temu-primary-hover disabled:opacity-50"
              >
                Mulai melamar
              </button>
            )}
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => onSkip(job.id)}
              className="min-h-[40px] rounded-xl border border-temu-border bg-white px-4 text-[13.5px] font-medium text-temu-ink hover:bg-temu-panel disabled:opacity-50"
            >
              Lewati
            </button>
            {job.actionKind === 'complete_data' || job.actionKind === 'resolve_conflict' ? (
              <button
                type="button"
                onClick={() => onOpenCompleteData(job)}
                className="min-h-[40px] rounded-xl bg-temu-primary px-5 text-[13.5px] font-medium text-white hover:bg-temu-primary-hover"
              >
                Lengkapi data
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenReview(job, nextReviewKind)}
                className="min-h-[40px] rounded-xl bg-temu-primary px-5 text-[13.5px] font-medium text-white hover:bg-temu-primary-hover"
              >
                Tinjau draf
              </button>
            )}
          </>
        )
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
          <MatchRing score={job.score} scoreMin={job.scoreMin} scoreMax={job.scoreMax} />
        </div>

        <p className="text-[13px] text-temu-muted">
          {sourceText} · {job.configName || 'Tanpa aturan'} ·{' '}
          {job.isSimulationMode ? 'Simulasi' : 'Mode pribadi'}
        </p>

        {/* Criteria summary card matching Temu.figcraft */}
        <div className="rounded-2xl bg-temu-primary-soft px-4 py-3.5 text-[13.5px] leading-relaxed text-[#423e61]">
          <p>
            Kriteria pencarian ·{' '}
            {job.requiredSkills.length > 0 ? job.requiredSkills.join(', ') : 'React, JavaScript'}
          </p>
          <p className="mt-0.5">
            {config?.location || 'Indonesia'} · {workModeSummary}
          </p>
        </div>

        {/* Package items review checklist */}
        <div>
          <h4 className="text-[14px] font-semibold text-temu-ink">Paket lamaran</h4>
          <div className="mt-2 divide-y divide-temu-border border-b border-temu-border">
            <div className="flex items-center justify-between py-3 text-[13.5px]">
              <span className="text-temu-ink">CV untuk posisi ini (v{job.cvVersionRef})</span>
              <button
                type="button"
                onClick={() => onOpenReview(job, 'cv')}
                className="font-medium text-temu-muted hover:text-temu-primary"
              >
                {job.cvApproved && !job.cvNeedsReReview ? 'Disetujui' : 'Perlu tinjauan'}
              </button>
            </div>

            {job.letterRequired && (
              <div className="flex items-center justify-between py-3 text-[13.5px]">
                <span className="text-temu-ink">Surat pengantar</span>
                <button
                  type="button"
                  onClick={() => onOpenReview(job, 'letter')}
                  className="font-medium text-temu-muted hover:text-temu-primary"
                >
                  {job.letterApproved ? 'Disetujui' : 'Perlu tinjauan'}
                </button>
              </div>
            )}

            {job.answerRequired && (
              <div className="flex items-center justify-between py-3 text-[13.5px]">
                <span className="text-temu-ink">Jawaban pertanyaan rekrutmen</span>
                <button
                  type="button"
                  onClick={() => onOpenReview(job, 'answer')}
                  className="font-medium text-temu-muted hover:text-temu-primary"
                >
                  {job.answerApproved ? 'Disetujui' : 'Perlu tinjauan'}
                </button>
              </div>
            )}
          </div>
        </div>

        {job.applyUrl && (
          <a
            href={job.applyUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-temu-primary hover:underline"
          >
            Buka tautan lowongan resmi
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        )}

        {/* Expandable 4-component score breakdown & decision reasons */}
        <div>
          <button
            type="button"
            onClick={() => setShowBreakdown((v) => !v)}
            className="inline-flex items-center gap-1 text-[13px] font-medium text-temu-muted hover:text-temu-ink"
          >
            <span>Lihat rincian skor & alasan keputusan</span>
            {showBreakdown ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {showBreakdown && (
            <div className="mt-2.5 space-y-2 rounded-xl bg-temu-panel p-3.5 text-[12.5px]">
              {job.scoreBreakdown.components.map((comp) => (
                <div key={comp.key} className="flex items-center justify-between">
                  <span className="text-temu-ink-secondary">{comp.label}</span>
                  <span className="font-medium tabular-nums text-temu-ink">
                    {Math.round(comp.earnedPoints)} / {comp.maxPoints}
                  </span>
                </div>
              ))}
              {job.reasons.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 border-t border-temu-border pt-2 pl-4 text-temu-muted">
                  {job.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {isReady && !job.isSimulationMode && onQueueHrEmail && (
          <div className="space-y-2.5 rounded-2xl border border-temu-border bg-temu-bg p-4">
            <p className="text-[13.5px] font-semibold text-temu-ink">
              Kirim otomatis lewat Gmail HR (dengan lampiran PDF CV)
            </p>
            <input
              type="email"
              value={hrEmailInput}
              onChange={(e) => setHrEmailInput(e.target.value)}
              placeholder="Alamat email HR (mis. hr@perusahaan.com)"
              aria-label="Alamat email HR"
              className="h-10 w-full rounded-xl border border-temu-border bg-white px-3 text-[13px]"
            />
            <input
              type="text"
              value={hrSubjectInput}
              onChange={(e) => setHrSubjectInput(e.target.value)}
              placeholder="Subjek email lamaran"
              aria-label="Subjek email lamaran"
              className="h-10 w-full rounded-xl border border-temu-border bg-white px-3 text-[13px]"
            />
            <button
              type="button"
              disabled={busy || !hrEmailInput.trim() || remainingSlots <= 0}
              onClick={() =>
                onQueueHrEmail(job.id, {
                  toEmail: hrEmailInput.trim(),
                  subject: hrSubjectInput.trim(),
                })
              }
              className="min-h-[38px] w-full rounded-xl bg-temu-primary px-4 text-[13px] font-medium text-white hover:bg-temu-primary-hover disabled:opacity-50"
            >
              Masukkan ke antrean kirim Gmail Outbox
            </button>
          </div>
        )}

        {isReady && (
          <p className="text-[13px] text-temu-muted">
            Tersisa {remainingSlots} slot.{' '}
            {job.isSimulationMode
              ? 'Simulasi ini tidak mengirim data ke perusahaan.'
              : 'Membuka tautan tidak mencatat terkirim; konfirmasi setelah selesai melamar di situs resmi atau kirim lewat Gmail Outbox di atas.'}
          </p>
        )}
      </div>
    </Modal>
  );
}
