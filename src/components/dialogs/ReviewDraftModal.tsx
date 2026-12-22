import React, { useEffect, useState } from 'react';
import type { JobItemDTO } from '@shared/types';
import { CompanyLogo } from '../BrandIcons';
import { MatchRing } from '../MatchRing';
import { Modal } from '../Modal';

export function ReviewDraftModal({
  open,
  job,
  itemType,
  busy,
  onClose,
  onSave,
}: {
  open: boolean;
  job: JobItemDTO | null;
  itemType: 'cv' | 'letter' | 'answer';
  busy: boolean;
  onClose: () => void;
  onSave: (
    jobId: string,
    payload: {
      itemType: 'cv' | 'letter' | 'answer';
      text: string;
      approve: boolean;
      saveToAnswerBank?: 'none' | 'once' | 'reusable';
    }
  ) => Promise<void>;
}) {
  const [draftText, setDraftText] = useState('');
  const [checked, setChecked] = useState(false);
  const [mobilePane, setMobilePane] = useState<'draft' | 'origin'>('draft');
  const [saveToBank, setSaveToBank] = useState<'none' | 'once' | 'reusable'>('none');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!job || !open) return;
    setError(null);
    setChecked(false);
    setSaveToBank('none');
    setMobilePane('draft');
    if (itemType === 'cv') setDraftText(job.cvDraftText);
    else if (itemType === 'letter') setDraftText(job.letterDraftText);
    else setDraftText(job.answerDraftText);
  }, [job, itemType, open]);

  if (!job) return null;

  const titleMap = {
    cv: 'Tinjau CV',
    letter: 'Tinjau surat',
    answer: 'Tinjau jawaban',
  };

  const handleAction = async (approve: boolean) => {
    if (!draftText.trim()) {
      setError('Isi draf tidak boleh kosong.');
      return;
    }
    setError(null);
    try {
      await onSave(job.id, {
        itemType,
        text: draftText,
        approve,
        saveToAnswerBank: itemType === 'answer' && approve ? saveToBank : 'none',
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan draf.');
    }
  };

  return (
    <Modal
      open={open}
      title={titleMap[itemType]}
      size="lg"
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
            disabled={busy}
            onClick={() => handleAction(false)}
            className="min-h-[40px] rounded-xl border border-temu-border bg-white px-4 text-[13.5px] font-medium text-temu-ink hover:bg-temu-panel disabled:opacity-50"
          >
            Simpan draf
          </button>
          <button
            type="button"
            disabled={busy || !checked}
            onClick={() => handleAction(true)}
            className="min-h-[40px] rounded-xl bg-temu-primary px-5 text-[13.5px] font-medium text-white hover:bg-temu-primary-hover disabled:bg-[#b5a7ee] disabled:text-white"
          >
            {busy ? 'Menyimpan...' : 'Setujui'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Header job summary */}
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

        {itemType === 'answer' && (
          <p className="text-[14.5px] font-semibold text-temu-ink">
            {job.answerQuestion || 'Mengapa tertarik dengan posisi ini?'}
          </p>
        )}

        {error && (
          <div className="rounded-xl bg-red-50 px-4 py-3 text-[13px] text-red-700">{error}</div>
        )}

        {/* Mobile pane switcher (PRD Bagian 7: tab versi asal & hasil pada ponsel) */}
        <div className="flex gap-2 md:hidden" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === 'draft'}
            onClick={() => setMobilePane('draft')}
            className={`flex-1 rounded-xl py-2 text-[13px] font-medium ${
              mobilePane === 'draft'
                ? 'bg-temu-primary-soft text-temu-primary'
                : 'bg-temu-panel text-temu-muted'
            }`}
          >
            Draf AI
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === 'origin'}
            onClick={() => setMobilePane('origin')}
            className={`flex-1 rounded-xl py-2 text-[13px] font-medium ${
              mobilePane === 'origin'
                ? 'bg-temu-primary-soft text-temu-primary'
                : 'bg-temu-panel text-temu-muted'
            }`}
          >
            CV utama (v{job.cvVersionRef})
          </button>
        </div>

        {/* Desktop side-by-side comparison matching 05/06/07 Temu.figcraft 1:1 */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className={mobilePane === 'origin' ? 'block' : 'hidden md:block'}>
            <p className="mb-2 text-[13.5px] font-medium text-temu-ink-secondary">CV utama</p>
            <div className="min-h-[240px] whitespace-pre-line rounded-2xl bg-temu-panel p-4 text-[14px] leading-relaxed text-temu-ink">
              {job.cvOriginText}
            </div>
          </div>

          <div className={mobilePane === 'draft' ? 'block' : 'hidden md:block'}>
            <label
              htmlFor="review-draft-editor"
              className="mb-2 block text-[13.5px] font-medium text-temu-ink-secondary"
            >
              Draf AI · {job.isSimulationMode ? 'Simulasi' : 'Mode pribadi'}
            </label>
            <textarea
              id="review-draft-editor"
              rows={10}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              className="min-h-[240px] w-full rounded-2xl border border-temu-border bg-white p-4 text-[14px] leading-relaxed text-temu-ink focus:border-temu-primary"
            />
          </div>
        </div>

        {/* FR-23: Separate option to save verified answer to Bank Jawaban */}
        {itemType === 'answer' && (
          <div className="rounded-xl bg-temu-panel px-4 py-3">
            <label
              htmlFor="save-answer-bank"
              className="block text-[13px] font-medium text-temu-ink"
            >
              Simpan ke bank jawaban setelah disetujui (tindakan terpisah)
            </label>
            <select
              id="save-answer-bank"
              value={saveToBank}
              onChange={(e) => setSaveToBank(e.target.value as 'none' | 'once' | 'reusable')}
              className="mt-1.5 h-10 w-full rounded-xl border border-temu-border bg-white px-3 text-[13px]"
            >
              <option value="none">Jangan simpan ke bank jawaban (pakai untuk lamaran ini saja)</option>
              <option value="once">Catat sebagai sekali pakai</option>
              <option value="reusable">Simpan untuk pertanyaan sejenis di lamaran lain</option>
            </select>
          </div>
        )}

        {/* Mandatory confirmation checkbox matching Temu.figcraft 1:1 */}
        <label className="inline-flex items-center gap-2.5 pt-1 text-[14px] text-temu-ink">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            className="h-4 w-4 rounded border-temu-border-strong text-temu-primary accent-temu-primary"
          />
          <span>Saya sudah memeriksa isi draf ini.</span>
        </label>
      </div>
    </Modal>
  );
}
