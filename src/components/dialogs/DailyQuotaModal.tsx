import React, { useEffect, useState } from 'react';
import type { QuotaSummaryDTO, SearchConfigDTO } from '@shared/types';
import { Modal } from '../Modal';

export function DailyQuotaModal({
  open,
  quota,
  configs,
  busy,
  onClose,
  onSave,
}: {
  open: boolean;
  quota: QuotaSummaryDTO;
  configs: SearchConfigDTO[];
  busy: boolean;
  onClose: () => void;
  onSave: (payload: {
    globalDailyQuota: number;
    configQuotas: Array<{ configId: string; dailyQuota: number }>;
  }) => Promise<void>;
}) {
  const [globalQuota, setGlobalQuota] = useState('10');
  const [perConfig, setPerConfig] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setGlobalQuota(String(quota.globalLimit));
    const map: Record<string, string> = {};
    for (const c of configs) {
      map[c.id] = String(c.dailyQuota);
    }
    setPerConfig(map);
  }, [quota, configs, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave({
      globalDailyQuota: Math.max(0, Number(globalQuota) || 0),
      configQuotas: configs.map((c) => ({
        configId: c.id,
        dailyQuota: Math.max(0, Number(perConfig[c.id] ?? c.dailyQuota) || 0),
      })),
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      title="Atur kuota harian"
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
            form="daily-quota-form"
            disabled={busy}
            className="min-h-[40px] rounded-xl bg-temu-primary px-5 text-[13.5px] font-medium text-white hover:bg-temu-primary-hover disabled:opacity-60"
          >
            {busy ? 'Menyimpan...' : 'Simpan'}
          </button>
        </>
      }
    >
      <form id="daily-quota-form" onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="quota-global" className="block text-[13.5px] font-medium text-temu-ink">
            Total semua pencarian
          </label>
          <input
            id="quota-global"
            type="number"
            min={0}
            max={200}
            value={globalQuota}
            onChange={(e) => setGlobalQuota(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-xl border border-temu-border px-3.5 text-[14px] text-temu-ink focus:border-temu-primary"
          />
        </div>

        {configs.map((cfg) => (
          <div key={cfg.id}>
            <label
              htmlFor={`quota-${cfg.id}`}
              className="block text-[13.5px] font-medium text-temu-ink"
            >
              {cfg.name}
            </label>
            <input
              id={`quota-${cfg.id}`}
              type="number"
              min={0}
              max={200}
              value={perConfig[cfg.id] ?? String(cfg.dailyQuota)}
              onChange={(e) =>
                setPerConfig((prev) => ({ ...prev, [cfg.id]: e.target.value }))
              }
              className="mt-1.5 h-11 w-full rounded-xl border border-temu-border px-3.5 text-[14px] text-temu-ink focus:border-temu-primary"
            />
          </div>
        ))}

        <p className="text-[13px] text-temu-muted">
          Kedua batas berlaku bersamaan. Kuota diperbarui setiap 00.00 WIB.
        </p>
      </form>
    </Modal>
  );
}
