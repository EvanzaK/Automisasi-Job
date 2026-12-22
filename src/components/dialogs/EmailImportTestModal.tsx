import React, { useState } from 'react';
import type { DiscoverySource } from '@shared/types';
import { Modal } from '../Modal';

const SAMPLE_EMAIL_BODY = `Junior Frontend Developer - Bibit - Jakarta
https://www.linkedin.com/jobs/view/99100231
Mencari Junior Frontend Developer dengan pengalaman React, TypeScript, dan integrasi REST API untuk tim aplikasi web di Indonesia.

React Engineer - Ruangguru - Remote
https://www.linkedin.com/jobs/view/99100232
Posisi remote terbuka untuk kandidat Indonesia dengan fokus React dan JavaScript modern.`;

export function EmailImportTestModal({
  open,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    source: DiscoverySource;
    messageId: string;
    subject: string;
    bodyText: string;
  }) => Promise<{ importedCount: number; duplicateCount: number; needsCheck: boolean; errorMessage: string | null }>;
}) {
  const [source, setSource] = useState<DiscoverySource>('linkedin');
  const [subject, setSubject] = useState('Rekomendasi pekerjaan baru untuk Anda');
  const [bodyText, setBodyText] = useState(SAMPLE_EMAIL_BODY);
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await onSubmit({
      source,
      messageId: `manual-test-${Date.now()}`,
      subject,
      bodyText,
    });
    if (res.needsCheck) {
      setResultMsg(`Ditandai perlu pemeriksaan: ${res.errorMessage}`);
    } else {
      setResultMsg(
        `Berhasil: ${res.importedCount} lowongan baru masuk, ${res.duplicateCount} duplikat digabungkan.`
      );
    }
  };

  return (
    <Modal
      open={open}
      title="Uji impor notifikasi email"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-xl border border-temu-border bg-white px-4 text-[13.5px] font-medium text-temu-ink hover:bg-temu-panel"
          >
            Tutup
          </button>
          <button
            type="submit"
            form="email-import-form"
            disabled={busy}
            className="min-h-[40px] rounded-xl bg-temu-primary px-5 text-[13.5px] font-medium text-white hover:bg-temu-primary-hover disabled:opacity-60"
          >
            {busy ? 'Memproses...' : 'Jalankan impor'}
          </button>
        </>
      }
    >
      <form id="email-import-form" onSubmit={handleRun} className="space-y-4">
        <p className="text-[13px] text-temu-muted">
          Tempel contoh isi email notifikasi LinkedIn atau Glints untuk menguji parser multi-lowongan, deduplikasi, dan evaluasi otomatis.
        </p>

        {resultMsg && (
          <div className="rounded-xl bg-temu-primary-soft px-4 py-3 text-[13px] text-[#423e61]">
            {resultMsg}
          </div>
        )}

        <div>
          <label htmlFor="imp-src" className="block text-[13.5px] font-medium text-temu-ink">
            Sumber notifikasi
          </label>
          <select
            id="imp-src"
            value={source}
            onChange={(e) => setSource(e.target.value as DiscoverySource)}
            className="mt-1.5 h-11 w-full rounded-xl border border-temu-border bg-white px-3.5 text-[14px]"
          >
            <option value="linkedin">LinkedIn</option>
            <option value="glints">Glints</option>
          </select>
        </div>

        <div>
          <label htmlFor="imp-subj" className="block text-[13.5px] font-medium text-temu-ink">
            Subjek email
          </label>
          <input
            id="imp-subj"
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-xl border border-temu-border px-3.5 text-[14px]"
          />
        </div>

        <div>
          <label htmlFor="imp-body" className="block text-[13.5px] font-medium text-temu-ink">
            Isi email notifikasi
          </label>
          <textarea
            id="imp-body"
            rows={6}
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-temu-border p-3 text-[13px] leading-relaxed"
          />
        </div>
      </form>
    </Modal>
  );
}
