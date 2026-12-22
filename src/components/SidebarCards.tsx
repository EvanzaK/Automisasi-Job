import React from 'react';
import { Pencil } from 'lucide-react';
import type { AiStatusDTO, ProfileDTO, QuotaSummaryDTO } from '@shared/types';
import { SourceBadgeIcon } from './BrandIcons';

function formatSyncTimeWib(iso: string): string {
  try {
    const d = new Date(iso);
    const parts = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(d);
    const h = parts.find((p) => p.type === 'hour')?.value ?? '12';
    const m = parts.find((p) => p.type === 'minute')?.value ?? '45';
    return `${h}.${m} WIB`;
  } catch {
    return '12.45 WIB';
  }
}

export function QuotaCard({
  quota,
  onEditQuota,
}: {
  quota: QuotaSummaryDTO;
  onEditQuota: () => void;
}) {
  const segmentCount = Math.min(12, Math.max(1, quota.globalLimit));
  const filledSegments =
    quota.globalLimit > 0
      ? Math.min(segmentCount, Math.round((quota.globalUsed / quota.globalLimit) * segmentCount))
      : 0;

  return (
    <section
      aria-label="Kuota harian"
      className="rounded-[20px] border border-temu-border bg-white p-6 shadow-card"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-[16px] font-semibold text-temu-ink">Kuota harian</h2>
        <button
          type="button"
          onClick={onEditQuota}
          aria-label="Atur kuota harian"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-temu-muted transition-colors hover:bg-temu-panel hover:text-temu-ink"
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-4 flex items-baseline gap-1.5">
        <span className="text-[34px] font-bold leading-none tabular-nums text-temu-ink">
          {quota.globalUsed}
        </span>
        <span className="text-[14px] text-temu-muted">/ {quota.globalLimit} lamaran</span>
      </div>

      {/* Segmented pill bar matching Temu.figcraft 1:1 */}
      <div
        className="mt-4 flex items-center gap-1.5"
        role="progressbar"
        aria-valuenow={quota.globalUsed}
        aria-valuemin={0}
        aria-valuemax={quota.globalLimit}
        aria-label="Penggunaan kuota harian"
      >
        {Array.from({ length: segmentCount }).map((_, idx) => (
          <span
            key={idx}
            className={`h-2 flex-1 rounded-full transition-colors ${
              idx < filledSegments ? 'bg-temu-primary-ring' : 'bg-[#efeff4]'
            }`}
          />
        ))}
      </div>

      <p className="mt-3 text-[13px] text-temu-muted">
        {quota.globalRemaining > 0
          ? `${quota.globalRemaining} lamaran tersisa hari ini`
          : 'Kuota harian gabungan sudah penuh hari ini'}
      </p>
    </section>
  );
}

export function MonitoringCard({
  profile,
  aiStatus,
  showManageButton = true,
  onToggleMonitoring,
  onManageSearch,
  onOpenEmailTest,
}: {
  profile: ProfileDTO;
  aiStatus: AiStatusDTO;
  showManageButton?: boolean;
  onToggleMonitoring: (next: boolean) => void;
  onManageSearch?: () => void;
  onOpenEmailTest?: () => void;
}) {
  return (
    <section
      aria-label="Pemantauan"
      className="rounded-[20px] border border-temu-border bg-white p-6 shadow-card"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-temu-ink">Pemantauan</h2>
          <p className="mt-1 text-[13px] text-temu-muted">
            Sinkronisasi terakhir {formatSyncTimeWib(profile.lastSyncAt)}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={profile.monitoringEnabled}
          aria-label={profile.monitoringEnabled ? 'Jeda pemantauan' : 'Aktifkan pemantauan'}
          onClick={() => onToggleMonitoring(!profile.monitoringEnabled)}
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
            profile.monitoringEnabled ? 'bg-temu-primary' : 'bg-[#d4d4e0]'
          }`}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
              profile.monitoringEnabled ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      <div className="mt-5 space-y-3.5">
        {profile.sources.map((src) => {
          const isError = src.status === 'error';
          const isPaused = !profile.monitoringEnabled || !src.enabled;
          return (
            <div key={src.id} className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <SourceBadgeIcon source={src.id} />
                <div>
                  <span className="text-[14px] font-medium text-temu-ink">{src.name}</span>
                  {isError && src.lastError && (
                    <p className="text-[11.5px] text-red-600">{src.lastError}</p>
                  )}
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 text-[13px] font-medium ${
                  isError
                    ? 'text-red-600'
                    : isPaused
                      ? 'text-temu-muted'
                      : 'text-temu-success'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    isError
                      ? 'bg-red-600'
                      : isPaused
                        ? 'bg-temu-muted'
                        : 'bg-temu-success'
                  }`}
                />
                {isError ? 'Bermasalah' : isPaused ? 'Dijeda' : 'Aktif'}
              </span>
            </div>
          );
        })}
      </div>

      {aiStatus.notice && (
        <div className="mt-4 rounded-xl bg-amber-50 px-3.5 py-2.5 text-[12.5px] text-amber-900">
          {aiStatus.notice}
        </div>
      )}

      {showManageButton && onManageSearch && (
        <button
          type="button"
          onClick={onManageSearch}
          className="mt-5 flex min-h-[44px] w-full items-center justify-center rounded-xl border border-temu-border bg-white px-4 text-[13.5px] font-medium text-temu-ink transition-colors hover:bg-temu-panel"
        >
          Atur pencarian
        </button>
      )}

      {!showManageButton && onOpenEmailTest && (
        <button
          type="button"
          onClick={onOpenEmailTest}
          className="mt-5 flex min-h-[44px] w-full items-center justify-center rounded-xl border border-temu-border bg-white px-4 text-[13.5px] font-medium text-temu-ink transition-colors hover:bg-temu-panel"
        >
          Uji impor email Gmail
        </button>
      )}
    </section>
  );
}
