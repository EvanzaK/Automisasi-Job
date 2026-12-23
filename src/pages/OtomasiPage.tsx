import React, { useState } from 'react';
import { Globe, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type {
  AiStatusDTO,
  DiscoveryProvider,
  DiscoverySourceDTO,
  ProfileDTO,
  QuotaSummaryDTO,
  SearchConfigDTO,
} from '@shared/types';
import { MonitoringCard, QuotaCard } from '../components/SidebarCards';

function formatWorkModes(modes: SearchConfigDTO['workModes']): string {
  if (modes.includes('onsite') && modes.includes('remote')) return 'Semua';
  if (modes.includes('remote') && modes.includes('hybrid')) return 'Remote & hybrid';
  return modes
    .map((m) => (m === 'remote' ? 'Remote' : m === 'hybrid' ? 'Hybrid' : 'Onsite'))
    .join(', ');
}

export function OtomasiPage({
  profile,
  configs,
  discoverySources,
  quota,
  aiStatus,
  busy,
  onOpenNewConfig,
  onEditConfig,
  onToggleConfig,
  onEditQuota,
  onToggleMonitoring,
  onOpenEmailTest,
  onRunDiscovery,
  onAddDiscoverySource,
  onToggleDiscoverySource,
  onDeleteDiscoverySource,
}: {
  profile: ProfileDTO;
  configs: SearchConfigDTO[];
  discoverySources: DiscoverySourceDTO[];
  quota: QuotaSummaryDTO;
  aiStatus: AiStatusDTO;
  busy: boolean;
  onOpenNewConfig: () => void;
  onEditConfig: (cfg: SearchConfigDTO) => void;
  onToggleConfig: (cfg: SearchConfigDTO, nextEnabled: boolean) => void;
  onEditQuota: () => void;
  onToggleMonitoring: (next: boolean) => void;
  onOpenEmailTest: () => void;
  onRunDiscovery: () => void;
  onAddDiscoverySource: (payload: {
    provider: DiscoveryProvider;
    label: string;
    target: string;
  }) => Promise<void>;
  onToggleDiscoverySource: (id: string, enabled: boolean) => void;
  onDeleteDiscoverySource: (id: string) => void;
}) {
  const [showAddSrc, setShowAddSrc] = useState(false);
  const [newProvider, setNewProvider] = useState<DiscoveryProvider>('greenhouse');
  const [newLabel, setNewLabel] = useState('');
  const [newTarget, setNewTarget] = useState('');
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[24px] font-bold tracking-[-0.02em] text-temu-ink sm:text-[26px]">
          Otomasi
        </h1>
        <button
          type="button"
          onClick={onOpenNewConfig}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-temu-primary px-4 text-[13.5px] font-medium text-white shadow-sm transition-colors hover:bg-temu-primary-hover"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Pencarian baru
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
        {/* Left: Search configuration cards matching 05 · Otomasi 1:1 */}
        <div className="space-y-4">
          {configs.length === 0 ? (
            <div className="rounded-[20px] border border-temu-border bg-white p-10 text-center shadow-card">
              <p className="text-[15px] font-medium text-temu-ink">Belum ada aturan pencarian</p>
              <p className="mt-1 text-[13.5px] text-temu-muted">
                Buat aturan pencarian pertama untuk mulai menyaring dan menilai lowongan otomatis.
              </p>
            </div>
          ) : (
            configs.map((cfg) => (
              <article
                key={cfg.id}
                className="rounded-[20px] border border-temu-border bg-white p-6 shadow-card"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-[17px] font-semibold text-temu-ink">{cfg.name}</h2>
                    <p className="mt-1.5 text-[13.5px] text-temu-muted">
                      {cfg.location} · {formatWorkModes(cfg.workModes)} · {cfg.usedToday}/
                      {cfg.dailyQuota} lamaran
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={cfg.enabled}
                    aria-label={`${cfg.enabled ? 'Jeda' : 'Aktifkan'} pencarian ${cfg.name}`}
                    onClick={() => onToggleConfig(cfg, !cfg.enabled)}
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                      cfg.enabled ? 'bg-temu-primary' : 'bg-[#d4d4e0]'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                        cfg.enabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-temu-border pt-4">
                  <p className="text-[13.5px] text-temu-muted">
                    Prioritas mulai {cfg.priorityThreshold}%
                    {!cfg.enabled ? ' · Dijeda' : ''}
                  </p>
                  <button
                    type="button"
                    onClick={() => onEditConfig(cfg)}
                    className="min-h-[38px] rounded-xl border border-temu-border bg-white px-4 text-[13.5px] font-medium text-temu-ink transition-colors hover:bg-temu-panel"
                  >
                    Edit aturan
                  </button>
                </div>
              </article>
            ))
          )}

          {/* Active Internet Job Discovery Panel */}
          <section className="rounded-[20px] border border-temu-border bg-white p-6 shadow-card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-temu-primary" aria-hidden="true" />
                  <h2 className="text-[16px] font-semibold text-temu-ink">
                    Pencarian aktif di internet
                  </h2>
                </div>
                <p className="mt-1 text-[13px] text-temu-muted">
                  Worker aktif menarik lowongan publik dan menyaringnya sesuai aturan Anda (otomatis tiap 2 jam di cloud).
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={onRunDiscovery}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-temu-primary px-4 text-[13px] font-medium text-white hover:bg-temu-primary-hover disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
                {busy ? 'Mencari...' : 'Cari sekarang'}
              </button>
            </div>

            <div className="mt-4 divide-y divide-temu-border border-t border-temu-border">
              {discoverySources.map((src) => (
                <div key={src.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-medium text-temu-ink">{src.label}</p>
                    <p className="text-[12px] text-temu-muted">
                      {src.provider.toUpperCase()}
                      {src.target ? ` · ${src.target}` : ''}
                      {src.lastRunAt ? ` · Cocok: ${src.lastFoundCount}, Masuk: ${src.lastImportedCount}` : ' · Belum dijalankan'}
                    </p>
                    {src.lastError && (
                      <p className="mt-0.5 text-[12px] text-red-600">{src.lastError}</p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={src.enabled}
                      aria-label={`Aktifkan sumber ${src.label}`}
                      onClick={() => onToggleDiscoverySource(src.id, !src.enabled)}
                      className={`relative inline-flex h-6 w-10 items-center rounded-full transition-colors ${
                        src.enabled ? 'bg-temu-primary' : 'bg-[#d4d4e0]'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                          src.enabled ? 'translate-x-5' : 'translate-x-1'
                        }`}
                      />
                    </button>

                    {['greenhouse', 'lever', 'ashby'].includes(src.provider) && (
                      <button
                        type="button"
                        onClick={() => onDeleteDiscoverySource(src.id)}
                        aria-label={`Hapus sumber ${src.label}`}
                        className="rounded-lg p-1.5 text-temu-muted hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-3 border-t border-temu-border pt-3">
              <button
                type="button"
                onClick={() => setShowAddSrc((v) => !v)}
                className="text-[13px] font-medium text-temu-primary hover:underline"
              >
                {showAddSrc ? 'Tutup form papan perusahaan' : '+ Tambah papan karier perusahaan (Greenhouse / Lever / Ashby)'}
              </button>

              {showAddSrc && (
                <form
                  className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newTarget.trim()) return;
                    await onAddDiscoverySource({
                      provider: newProvider,
                      label: newLabel.trim() || `${newTarget.trim()} (${newProvider})`,
                      target: newTarget.trim(),
                    });
                    setNewLabel('');
                    setNewTarget('');
                    setShowAddSrc(false);
                  }}
                >
                  <select
                    value={newProvider}
                    onChange={(e) => setNewProvider(e.target.value as DiscoveryProvider)}
                    aria-label="Platform ATS"
                    className="h-10 rounded-xl border border-temu-border bg-white px-3 text-[13px]"
                  >
                    <option value="greenhouse">Greenhouse</option>
                    <option value="lever">Lever</option>
                    <option value="ashby">Ashby</option>
                  </select>
                  <input
                    type="text"
                    value={newTarget}
                    onChange={(e) => setNewTarget(e.target.value)}
                    placeholder="Slug perusahaan (mis. stripe, vercel)"
                    aria-label="Slug perusahaan"
                    className="h-10 rounded-xl border border-temu-border px-3 text-[13px]"
                  />
                  <button
                    type="submit"
                    disabled={busy || !newTarget.trim()}
                    className="h-10 rounded-xl bg-temu-primary-soft px-4 text-[13px] font-medium text-temu-primary hover:bg-temu-primary-soft-hover disabled:opacity-50"
                  >
                    Tambahkan
                  </button>
                </form>
              )}
            </div>
          </section>
        </div>

        {/* Right: Kuota harian & Pemantauan */}
        <div className="space-y-5">
          <QuotaCard quota={quota} onEditQuota={onEditQuota} />
          <MonitoringCard
            profile={profile}
            aiStatus={aiStatus}
            showManageButton={false}
            onToggleMonitoring={onToggleMonitoring}
            onOpenEmailTest={onOpenEmailTest}
          />
        </div>
      </div>
    </div>
  );
}
