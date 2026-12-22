import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { DiscoverySource, JobLevel, SearchConfigDTO } from '@shared/types';
import { Modal } from '../Modal';

export function AddJobModal({
  open,
  configs,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  configs: SearchConfigDTO[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    title: string;
    company: string;
    location: string;
    primarySource: DiscoverySource;
    configId: string | null;
    manualScoreOverride: number | null;
    requiredSkills: string[];
    description: string;
    applyUrl: string | null;
    level: JobLevel;
  }) => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [company, setCompany] = useState('');
  const [location, setLocation] = useState('Remote');
  const [source, setSource] = useState<DiscoverySource>('linkedin');
  const [configId, setConfigId] = useState<string>(configs[0]?.id ?? '');
  const [scoreMode, setScoreMode] = useState<'auto' | 'manual'>('auto');
  const [manualScore, setManualScore] = useState('85');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [skillsInput, setSkillsInput] = useState('React, JavaScript');
  const [level, setLevel] = useState<JobLevel>('junior');
  const [applyUrl, setApplyUrl] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !company.trim()) {
      setError('Posisi dan perusahaan wajib diisi.');
      return;
    }
    setError(null);
    const parsedScore = scoreMode === 'manual' ? Number(manualScore) : null;
    if (scoreMode === 'manual' && (Number.isNaN(parsedScore) || parsedScore! < 0 || parsedScore! > 100)) {
      setError('Skor simulasi harus antara 0 sampai 100.');
      return;
    }

    await onSubmit({
      title: title.trim(),
      company: company.trim(),
      location: location.trim() || 'Remote',
      primarySource: source,
      configId: configId || null,
      manualScoreOverride: parsedScore,
      requiredSkills: skillsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      description: description.trim(),
      applyUrl: applyUrl.trim() || null,
      level,
    });

    setTitle('');
    setCompany('');
    setLocation('Remote');
    setApplyUrl('');
    setDescription('');
    onClose();
  };

  return (
    <Modal
      open={open}
      title="Tambah lowongan"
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
            type="submit"
            form="add-job-form"
            disabled={busy}
            className="min-h-[40px] rounded-xl bg-temu-primary px-5 text-[13.5px] font-medium text-white hover:bg-temu-primary-hover disabled:opacity-60"
          >
            {busy ? 'Menyimpan...' : 'Tambah'}
          </button>
        </>
      }
    >
      <form id="add-job-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">{error}</div>
        )}

        <div>
          <label htmlFor="job-title" className="block text-[13.5px] font-medium text-temu-ink">
            Posisi
          </label>
          <input
            id="job-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Mis. Junior Frontend Developer"
            className="mt-1.5 h-11 w-full rounded-xl border border-temu-border px-3.5 text-[14px] text-temu-ink focus:border-temu-primary"
          />
        </div>

        <div>
          <label htmlFor="job-company" className="block text-[13.5px] font-medium text-temu-ink">
            Perusahaan
          </label>
          <input
            id="job-company"
            type="text"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            placeholder="Mis. Gojek"
            className="mt-1.5 h-11 w-full rounded-xl border border-temu-border px-3.5 text-[14px] text-temu-ink focus:border-temu-primary"
          />
        </div>

        <div>
          <label htmlFor="job-location" className="block text-[13.5px] font-medium text-temu-ink">
            Lokasi
          </label>
          <input
            id="job-location"
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-xl border border-temu-border px-3.5 text-[14px] text-temu-ink focus:border-temu-primary"
          />
        </div>

        <div>
          <label htmlFor="job-source" className="block text-[13.5px] font-medium text-temu-ink">
            Sumber
          </label>
          <select
            id="job-source"
            value={source}
            onChange={(e) => setSource(e.target.value as DiscoverySource)}
            className="mt-1.5 h-11 w-full rounded-xl border border-temu-border bg-white px-3.5 text-[14px] text-temu-ink focus:border-temu-primary"
          >
            <option value="linkedin">LinkedIn</option>
            <option value="glints">Glints</option>
            <option value="manual">Input manual</option>
          </select>
        </div>

        <div>
          <label htmlFor="job-config" className="block text-[13.5px] font-medium text-temu-ink">
            Aturan
          </label>
          <select
            id="job-config"
            value={configId}
            onChange={(e) => setConfigId(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-xl border border-temu-border bg-white px-3.5 text-[14px] text-temu-ink focus:border-temu-primary"
          >
            <option value="">Otomatis pilih aturan terbaik</option>
            {configs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="job-score" className="block text-[13.5px] font-medium text-temu-ink">
              Skor kecocokan (%)
            </label>
            <div className="inline-flex rounded-lg bg-temu-panel p-0.5 text-[12px]">
              <button
                type="button"
                onClick={() => setScoreMode('auto')}
                className={`rounded-md px-2.5 py-1 font-medium ${
                  scoreMode === 'auto' ? 'bg-white text-temu-primary shadow-sm' : 'text-temu-muted'
                }`}
              >
                Otomatis
              </button>
              <button
                type="button"
                onClick={() => setScoreMode('manual')}
                className={`rounded-md px-2.5 py-1 font-medium ${
                  scoreMode === 'manual' ? 'bg-white text-temu-primary shadow-sm' : 'text-temu-muted'
                }`}
              >
                Simulasi manual
              </button>
            </div>
          </div>
          {scoreMode === 'manual' ? (
            <input
              id="job-score"
              type="number"
              min={0}
              max={100}
              value={manualScore}
              onChange={(e) => setManualScore(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-temu-border px-3.5 text-[14px] text-temu-ink focus:border-temu-primary"
            />
          ) : (
            <p className="mt-1.5 rounded-xl bg-temu-panel px-3.5 py-2.5 text-[12.5px] text-temu-muted">
              Dihitung otomatis dari 4 komponen PRD: Skill utama (35), Proyek/Pengalaman (30), Level (20), dan Preferensi (15).
            </p>
          )}
        </div>

        {/* Collapsible PRD details to preserve Temu.figcraft minimalism */}
        <div className="border-t border-temu-border pt-3">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex w-full items-center justify-between text-[13px] font-medium text-temu-primary"
          >
            <span>Detail persyaratan & tautan resmi (opsional)</span>
            {showAdvanced ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {showAdvanced && (
            <div className="mt-3 space-y-3">
              <div>
                <label htmlFor="job-skills" className="block text-[13px] font-medium text-temu-ink">
                  Skill yang diminta (pisahkan koma)
                </label>
                <input
                  id="job-skills"
                  type="text"
                  value={skillsInput}
                  onChange={(e) => setSkillsInput(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-temu-border px-3 text-[13.5px]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="job-level" className="block text-[13px] font-medium text-temu-ink">
                    Level posisi
                  </label>
                  <select
                    id="job-level"
                    value={level}
                    onChange={(e) => setLevel(e.target.value as JobLevel)}
                    className="mt-1 h-10 w-full rounded-xl border border-temu-border bg-white px-3 text-[13.5px]"
                  >
                    <option value="fresh_graduate">Fresh Graduate</option>
                    <option value="junior">Junior</option>
                    <option value="mid">Mid</option>
                    <option value="senior">Senior</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="job-url" className="block text-[13px] font-medium text-temu-ink">
                    Tautan resmi lowongan
                  </label>
                  <input
                    id="job-url"
                    type="url"
                    value={applyUrl}
                    onChange={(e) => setApplyUrl(e.target.value)}
                    placeholder="https://..."
                    className="mt-1 h-10 w-full rounded-xl border border-temu-border px-3 text-[13.5px]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="job-desc" className="block text-[13px] font-medium text-temu-ink">
                  Ringkasan deskripsi lowongan
                </label>
                <textarea
                  id="job-desc"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Tempel persyaratan utama lowongan..."
                  className="mt-1 w-full rounded-xl border border-temu-border p-3 text-[13.5px]"
                />
              </div>
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}
