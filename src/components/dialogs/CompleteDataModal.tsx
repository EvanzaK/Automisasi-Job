import React, { useEffect, useState } from 'react';
import type { JobItemDTO, SearchConfigDTO } from '@shared/types';
import { CompanyLogo } from '../BrandIcons';
import { MatchRing } from '../MatchRing';
import { Modal } from '../Modal';

export function CompleteDataModal({
  open,
  job,
  configs,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  job: JobItemDTO | null;
  configs: SearchConfigDTO[];
  busy: boolean;
  onClose: () => void;
  onConfirm: (
    jobId: string,
    payload: {
      countryScope?: 'indonesia' | 'global' | 'other';
      description?: string;
      selectedConfigId?: string;
    }
  ) => Promise<void>;
}) {
  const [countryScope, setCountryScope] = useState<'indonesia' | 'global' | 'other'>('indonesia');
  const [description, setDescription] = useState('');
  const [selectedConfigId, setSelectedConfigId] = useState('');

  useEffect(() => {
    if (!job) return;
    setCountryScope(
      job.countryScope === 'global' || job.countryScope === 'other' ? job.countryScope : 'indonesia'
    );
    setDescription(job.description || '');
    setSelectedConfigId(job.conflictConfigIds[0] || job.configId || configs[0]?.id || '');
  }, [job, configs, open]);

  if (!job) return null;

  const isConflict = job.conflictConfigIds.length > 1;
  const needsDesc = job.missingFields.includes('description') || !job.descriptionComplete;
  const sourceLabel =
    job.primarySource === 'linkedin'
      ? 'LinkedIn'
      : job.primarySource === 'glints'
        ? 'Glints'
        : 'Manual';

  return (
    <Modal
      open={open}
      title={isConflict ? 'Pilih paket lamaran' : 'Lengkapi data'}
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
            onClick={() =>
              onConfirm(job.id, {
                countryScope,
                description: needsDesc ? description : undefined,
                selectedConfigId: isConflict ? selectedConfigId : undefined,
              })
            }
            className="min-h-[40px] rounded-xl bg-temu-primary px-5 text-[13.5px] font-medium text-white hover:bg-temu-primary-hover disabled:opacity-60"
          >
            {busy ? 'Mengevaluasi...' : 'Konfirmasi'}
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

        {isConflict ? (
          <div>
            <label htmlFor="conflict-cfg" className="block text-[13.5px] font-medium text-temu-ink">
              Pilih aturan & paket CV yang digunakan
            </label>
            <select
              id="conflict-cfg"
              value={selectedConfigId}
              onChange={(e) => setSelectedConfigId(e.target.value)}
              className="mt-2 h-11 w-full rounded-xl border border-temu-border bg-white px-3.5 text-[14px]"
            >
              {configs
                .filter((c) => job.conflictConfigIds.includes(c.id))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.packageName})
                  </option>
                ))}
            </select>
          </div>
        ) : (
          <div>
            <label htmlFor="country-scope" className="block text-[13.5px] font-medium text-temu-ink">
              Wilayah kerja yang diterima
            </label>
            <select
              id="country-scope"
              value={countryScope}
              onChange={(e) =>
                setCountryScope(e.target.value as 'indonesia' | 'global' | 'other')
              }
              className="mt-2 h-11 w-full rounded-xl border border-temu-border bg-white px-3.5 text-[14px] text-temu-ink focus:border-temu-primary"
            >
              <option value="indonesia">Indonesia</option>
              <option value="global">Global (termasuk Indonesia)</option>
              <option value="other">Di luar Indonesia (lewati)</option>
            </select>
          </div>
        )}

        {needsDesc && (
          <div>
            <label htmlFor="complete-desc" className="block text-[13.5px] font-medium text-temu-ink">
              Lengkapi deskripsi persyaratan dari tautan resmi
            </label>
            <textarea
              id="complete-desc"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Tempel persyaratan lowongan lengkap..."
              className="mt-1.5 w-full rounded-xl border border-temu-border p-3 text-[13.5px]"
            />
          </div>
        )}

        <div className="rounded-2xl bg-temu-primary-soft px-4 py-3 text-[13.5px] text-[#423e61]">
          Pastikan wilayah kerja sesuai dengan ketentuan perusahaan. Setelah dikonfirmasi, aturan akan dievaluasi ulang secara otomatis.
        </div>
      </div>
    </Modal>
  );
}
