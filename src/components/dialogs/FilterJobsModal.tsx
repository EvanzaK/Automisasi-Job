import React, { useEffect, useState } from 'react';
import { Modal } from '../Modal';

export type ActionFilterValue =
  | 'all'
  | 'review_cv'
  | 'review_letter'
  | 'review_answer'
  | 'ready_to_apply'
  | 'complete_data';

export function FilterJobsModal({
  open,
  value,
  onClose,
  onApply,
}: {
  open: boolean;
  value: ActionFilterValue;
  onClose: () => void;
  onApply: (next: ActionFilterValue) => void;
}) {
  const [selected, setSelected] = useState<ActionFilterValue>(value);

  useEffect(() => {
    setSelected(value);
  }, [value, open]);

  return (
    <Modal
      open={open}
      title="Filter lowongan"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={() => {
              onApply('all');
              onClose();
            }}
            className="min-h-[40px] rounded-xl border border-temu-border bg-white px-4 text-[13.5px] font-medium text-temu-ink hover:bg-temu-panel"
          >
            Hapus filter
          </button>
          <button
            type="button"
            onClick={() => {
              onApply(selected);
              onClose();
            }}
            className="min-h-[40px] rounded-xl bg-temu-primary px-5 text-[13.5px] font-medium text-white hover:bg-temu-primary-hover"
          >
            Terapkan
          </button>
        </>
      }
    >
      <div>
        <label htmlFor="filter-tampilkan" className="block text-[13.5px] font-medium text-temu-ink">
          Tampilkan
        </label>
        <select
          id="filter-tampilkan"
          value={selected}
          onChange={(e) => setSelected(e.target.value as ActionFilterValue)}
          className="mt-2 h-11 w-full rounded-xl border border-temu-border bg-white px-3.5 text-[14px] text-temu-ink focus:border-temu-primary"
        >
          <option value="all">Semua</option>
          <option value="review_cv">Tinjau CV</option>
          <option value="review_letter">Tinjau surat</option>
          <option value="review_answer">Cek jawaban</option>
          <option value="ready_to_apply">Siap dilamar</option>
          <option value="complete_data">Lengkapi data</option>
        </select>
      </div>
    </Modal>
  );
}
