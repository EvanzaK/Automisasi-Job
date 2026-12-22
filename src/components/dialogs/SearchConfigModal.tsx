import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { EmptySalaryPolicy, SearchConfigDTO, WorkMode } from '@shared/types';
import { Modal } from '../Modal';

type WorkModeOption = 'all' | 'remote_hybrid' | 'remote' | 'onsite';

function workModesToOption(modes: WorkMode[]): WorkModeOption {
  if (modes.includes('onsite') && modes.includes('remote')) return 'all';
  if (modes.includes('remote') && modes.includes('hybrid')) return 'remote_hybrid';
  if (modes.length === 1 && modes[0] === 'remote') return 'remote';
  if (modes.length === 1 && modes[0] === 'onsite') return 'onsite';
  return 'all';
}

function optionToWorkModes(opt: WorkModeOption): WorkMode[] {
  if (opt === 'remote_hybrid') return ['remote', 'hybrid'];
  if (opt === 'remote') return ['remote'];
  if (opt === 'onsite') return ['onsite'];
  return ['remote', 'hybrid', 'onsite'];
}

export function SearchConfigModal({
  open,
  editing,
  busy,
  onClose,
  onSave,
}: {
  open: boolean;
  editing: SearchConfigDTO | null;
  busy: boolean;
  onClose: () => void;
  onSave: (
    payload: {
      name: string;
      location: string;
      workModes: WorkMode[];
      requiredSkills: string[];
      reviewThreshold: number;
      priorityThreshold: number;
      dailyQuota: number;
      emptySalaryPolicy: EmptySalaryPolicy;
      experienceToleranceMonths: number;
      companyLimitCount: number;
      companyLimitDays: number;
      priorityOrder: number;
      excludedCompanies: string[];
      language: 'id' | 'en';
      mode: 'simulation' | 'hybrid';
    },
    editingId?: string
  ) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [location, setLocation] = useState('Indonesia');
  const [workModeOpt, setWorkModeOpt] = useState<WorkModeOption>('all');
  const [skillsText, setSkillsText] = useState('React, JavaScript');
  const [reviewThreshold, setReviewThreshold] = useState('65');
  const [priorityThreshold, setPriorityThreshold] = useState('85');
  const [dailyQuota, setDailyQuota] = useState('5');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [emptySalaryPolicy, setEmptySalaryPolicy] = useState<EmptySalaryPolicy>('continue');
  const [expTolerance, setExpTolerance] = useState('6');
  const [companyLimitCount, setCompanyLimitCount] = useState('1');
  const [companyLimitDays, setCompanyLimitDays] = useState('7');
  const [priorityOrder, setPriorityOrder] = useState('1');
  const [excludedCompanies, setExcludedCompanies] = useState('');
  const [language, setLanguage] = useState<'id' | 'en'>('id');
  const [mode, setMode] = useState<'simulation' | 'hybrid'>('simulation');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setShowAdvanced(false);
    if (editing) {
      setName(editing.name);
      setLocation(editing.location);
      setWorkModeOpt(workModesToOption(editing.workModes));
      setSkillsText(editing.requiredSkills.join(', '));
      setReviewThreshold(String(editing.reviewThreshold));
      setPriorityThreshold(String(editing.priorityThreshold));
      setDailyQuota(String(editing.dailyQuota));
      setEmptySalaryPolicy(editing.emptySalaryPolicy);
      setExpTolerance(String(editing.experienceToleranceMonths));
      setCompanyLimitCount(String(editing.companyLimitCount));
      setCompanyLimitDays(String(editing.companyLimitDays));
      setPriorityOrder(String(editing.priorityOrder));
      setExcludedCompanies(editing.excludedCompanies.join(', '));
      setLanguage(editing.language);
      setMode(editing.mode);
    } else {
      setName('');
      setLocation('Indonesia');
      setWorkModeOpt('all');
      setSkillsText('');
      setReviewThreshold('65');
      setPriorityThreshold('85');
      setDailyQuota('5');
      setEmptySalaryPolicy('continue');
      setExpTolerance('6');
      setCompanyLimitCount('1');
      setCompanyLimitDays('7');
      setPriorityOrder('1');
      setExcludedCompanies('');
      setLanguage('id');
      setMode('simulation');
    }
  }, [editing, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rev = Number(reviewThreshold);
    const prio = Number(priorityThreshold);
    const quota = Number(dailyQuota);

    if (!name.trim()) {
      setError('Nama posisi wajib diisi.');
      return;
    }
    if (!Number.isInteger(rev) || !Number.isInteger(prio) || rev < 0 || prio > 100 || rev >= prio) {
      setError('Skor tinjau harus lebih kecil dari skor prioritas dalam rentang 0 sampai 100.');
      return;
    }
    setError(null);

    try {
      await onSave(
        {
          name: name.trim(),
          location: location.trim() || 'Indonesia',
          workModes: optionToWorkModes(workModeOpt),
          requiredSkills: skillsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          reviewThreshold: rev,
          priorityThreshold: prio,
          dailyQuota: Number.isNaN(quota) ? 5 : quota,
          emptySalaryPolicy,
          experienceToleranceMonths: Number(expTolerance) || 6,
          companyLimitCount: Math.max(1, Number(companyLimitCount) || 1),
          companyLimitDays: Math.max(1, Number(companyLimitDays) || 7),
          priorityOrder: Math.max(1, Number(priorityOrder) || 1),
          excludedCompanies: excludedCompanies
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          language,
          mode,
        },
        editing?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan aturan pencarian.');
    }
  };

  return (
    <Modal
      open={open}
      title={editing ? 'Edit pencarian' : 'Pencarian baru'}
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
            form="search-config-form"
            disabled={busy}
            className="min-h-[40px] rounded-xl bg-temu-primary px-5 text-[13.5px] font-medium text-white hover:bg-temu-primary-hover disabled:opacity-60"
          >
            {busy ? 'Menyimpan...' : 'Simpan aturan'}
          </button>
        </>
      }
    >
      <form id="search-config-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">{error}</div>
        )}

        <div>
          <label htmlFor="cfg-name" className="block text-[13.5px] font-medium text-temu-ink">
            Nama posisi
          </label>
          <input
            id="cfg-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Mis. Frontend Developer"
            className="mt-1.5 h-11 w-full rounded-xl border border-temu-border px-3.5 text-[14px] text-temu-ink focus:border-temu-primary"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="cfg-loc" className="block text-[13.5px] font-medium text-temu-ink">
              Lokasi
            </label>
            <input
              id="cfg-loc"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-temu-border px-3.5 text-[14px] text-temu-ink focus:border-temu-primary"
            />
          </div>
          <div>
            <label htmlFor="cfg-workmode" className="block text-[13.5px] font-medium text-temu-ink">
              Pola kerja
            </label>
            <select
              id="cfg-workmode"
              value={workModeOpt}
              onChange={(e) => setWorkModeOpt(e.target.value as WorkModeOption)}
              className="mt-1.5 h-11 w-full rounded-xl border border-temu-border bg-white px-3.5 text-[14px] text-temu-ink focus:border-temu-primary"
            >
              <option value="all">Semua</option>
              <option value="remote_hybrid">Remote &amp; hybrid</option>
              <option value="remote">Remote saja</option>
              <option value="onsite">Onsite saja</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="cfg-skills" className="block text-[13.5px] font-medium text-temu-ink">
            Skill utama
          </label>
          <input
            id="cfg-skills"
            type="text"
            value={skillsText}
            onChange={(e) => setSkillsText(e.target.value)}
            placeholder="React, JavaScript"
            className="mt-1.5 h-11 w-full rounded-xl border border-temu-border px-3.5 text-[14px] text-temu-ink focus:border-temu-primary"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="cfg-rev" className="block text-[13.5px] font-medium text-temu-ink">
              Skor tinjau (%)
            </label>
            <input
              id="cfg-rev"
              type="number"
              min={0}
              max={99}
              value={reviewThreshold}
              onChange={(e) => setReviewThreshold(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-temu-border px-3.5 text-[14px] text-temu-ink focus:border-temu-primary"
            />
          </div>
          <div>
            <label htmlFor="cfg-prio" className="block text-[13.5px] font-medium text-temu-ink">
              Skor prioritas (%)
            </label>
            <input
              id="cfg-prio"
              type="number"
              min={1}
              max={100}
              value={priorityThreshold}
              onChange={(e) => setPriorityThreshold(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-temu-border px-3.5 text-[14px] text-temu-ink focus:border-temu-primary"
            />
          </div>
        </div>

        <div>
          <label htmlFor="cfg-quota" className="block text-[13.5px] font-medium text-temu-ink">
            Kuota harian
          </label>
          <input
            id="cfg-quota"
            type="number"
            min={0}
            max={100}
            value={dailyQuota}
            onChange={(e) => setDailyQuota(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-xl border border-temu-border px-3.5 text-[14px] text-temu-ink focus:border-temu-primary"
          />
        </div>

        {/* Collapsible PRD advanced rules */}
        <div className="border-t border-temu-border pt-3">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex w-full items-center justify-between text-[13px] font-medium text-temu-primary"
          >
            <span>Pengaturan lanjutan PRD (gaji, pengalaman, batas perusahaan)</span>
            {showAdvanced ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {showAdvanced && (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cfg-sal-pol" className="block text-[12.5px] font-medium text-temu-ink">
                    Jika gaji kosong
                  </label>
                  <select
                    id="cfg-sal-pol"
                    value={emptySalaryPolicy}
                    onChange={(e) => setEmptySalaryPolicy(e.target.value as EmptySalaryPolicy)}
                    className="mt-1 h-10 w-full rounded-xl border border-temu-border bg-white px-3 text-[13px]"
                  >
                    <option value="continue">Tetap pertimbangkan</option>
                    <option value="review">Tahan untuk tinjauan</option>
                    <option value="skip">Lewati lowongan</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="cfg-exp-tol" className="block text-[12.5px] font-medium text-temu-ink">
                    Toleransi pengalaman (bulan)
                  </label>
                  <input
                    id="cfg-exp-tol"
                    type="number"
                    min={0}
                    max={60}
                    value={expTolerance}
                    onChange={(e) => setExpTolerance(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-temu-border px-3 text-[13px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label htmlFor="cfg-co-cnt" className="block text-[12.5px] font-medium text-temu-ink">
                    Maks posisi/perusahaan
                  </label>
                  <input
                    id="cfg-co-cnt"
                    type="number"
                    min={1}
                    max={10}
                    value={companyLimitCount}
                    onChange={(e) => setCompanyLimitCount(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-temu-border px-3 text-[13px]"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-co-days" className="block text-[12.5px] font-medium text-temu-ink">
                    Rentang (hari)
                  </label>
                  <input
                    id="cfg-co-days"
                    type="number"
                    min={1}
                    max={90}
                    value={companyLimitDays}
                    onChange={(e) => setCompanyLimitDays(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-temu-border px-3 text-[13px]"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-order" className="block text-[12.5px] font-medium text-temu-ink">
                    Urutan prioritas
                  </label>
                  <input
                    id="cfg-order"
                    type="number"
                    min={1}
                    max={20}
                    value={priorityOrder}
                    onChange={(e) => setPriorityOrder(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-temu-border px-3 text-[13px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cfg-lang" className="block text-[12.5px] font-medium text-temu-ink">
                    Bahasa dokumen
                  </label>
                  <select
                    id="cfg-lang"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as 'id' | 'en')}
                    className="mt-1 h-10 w-full rounded-xl border border-temu-border bg-white px-3 text-[13px]"
                  >
                    <option value="id">Bahasa Indonesia</option>
                    <option value="en">Bahasa Inggris</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="cfg-mode" className="block text-[12.5px] font-medium text-temu-ink">
                    Mode pengiriman
                  </label>
                  <select
                    id="cfg-mode"
                    value={mode}
                    onChange={(e) => setMode(e.target.value as 'simulation' | 'hybrid')}
                    className="mt-1 h-10 w-full rounded-xl border border-temu-border bg-white px-3 text-[13px]"
                  >
                    <option value="simulation">Simulasi</option>
                    <option value="hybrid">Hybrid (manual nyata)</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="cfg-exco" className="block text-[12.5px] font-medium text-temu-ink">
                  Perusahaan dikecualikan (pisahkan koma)
                </label>
                <input
                  id="cfg-exco"
                  type="text"
                  value={excludedCompanies}
                  onChange={(e) => setExcludedCompanies(e.target.value)}
                  placeholder="Mis. PT Contoh A"
                  className="mt-1 h-10 w-full rounded-xl border border-temu-border px-3 text-[13px]"
                />
              </div>
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}
