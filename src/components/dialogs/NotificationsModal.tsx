import React from 'react';
import type { NotificationItemDTO } from '@shared/types';
import { CompanyLogo } from '../BrandIcons';
import { Modal } from '../Modal';

export function NotificationsModal({
  open,
  notifications,
  onClose,
  onSelectNotification,
}: {
  open: boolean;
  notifications: NotificationItemDTO[];
  onClose: () => void;
  onSelectNotification: (jobId: string) => void;
}) {
  return (
    <Modal open={open} title="Notifikasi" onClose={onClose}>
      {notifications.length === 0 ? (
        <div className="py-10 text-center">
          <p className="text-[14.5px] font-medium text-temu-ink">Semua tindakan sudah selesai</p>
          <p className="mt-1 text-[13px] text-temu-muted">
            Tidak ada lamaran tertahan atau draf yang menunggu tinjauan.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-temu-border">
          {notifications.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSelectNotification(n.jobId);
                }}
                className="flex w-full items-center justify-between gap-3 py-3.5 text-left transition-colors hover:bg-temu-bg"
              >
                <div className="flex items-center gap-3.5">
                  <CompanyLogo logoKey={n.logoKey} company={n.company} />
                  <div>
                    <p className="text-[14.5px] font-semibold text-temu-ink">{n.title}</p>
                    <p className="text-[13px] text-temu-muted">
                      {n.company} · {n.location}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 text-[13px] font-medium text-temu-muted">
                  {n.actionLabel}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
