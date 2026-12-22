import React from 'react';
import { Plus } from 'lucide-react';
import type {
  AiStatusDTO,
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
  quota,
  aiStatus,
  onOpenNewConfig,
  onEditConfig,
  onToggleConfig,
  onEditQuota,
  onToggleMonitoring,
  onOpenEmailTest,
}: {
  profile: ProfileDTO;
  configs: SearchConfigDTO[];
  quota: QuotaSummaryDTO;
  aiStatus: AiStatusDTO;
  onOpenNewConfig: () => void;
  onEditConfig: (cfg: SearchConfigDTO) => void;
  onToggleConfig: (cfg: SearchConfigDTO, nextEnabled: boolean) => void;
  onEditQuota: () => void;
  onToggleMonitoring: (next: boolean) => void;
  onOpenEmailTest: () => void;
}) {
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
