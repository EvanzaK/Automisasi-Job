import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export function Modal({
  open,
  title,
  onClose,
  size = 'md',
  children,
  footer,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  size?: 'sm' | 'md' | 'lg';
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const widthClass =
    size === 'lg'
      ? 'max-w-[830px]'
      : size === 'sm'
        ? 'max-w-[460px]'
        : 'max-w-[500px]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1e1e33]/35 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`flex max-h-[90vh] w-full ${widthClass} flex-col overflow-hidden rounded-[20px] border border-temu-border bg-white shadow-modal`}
      >
        <div className="flex items-center justify-between border-b border-temu-border px-6 py-4">
          <h2 className="text-[17px] font-semibold text-temu-ink">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-temu-muted transition-colors hover:bg-temu-panel hover:text-temu-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-5">{children}</div>

        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-temu-border px-6 py-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
