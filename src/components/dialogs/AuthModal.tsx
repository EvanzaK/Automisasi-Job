import React, { useState } from 'react';
import { Modal } from '../Modal';

export function AuthModal({
  open,
  busy,
  onClose,
  onLogin,
}: {
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onLogin: (password: string) => Promise<void>;
}) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setError('Masukkan kata sandi pemilik.');
      return;
    }
    setError(null);
    try {
      await onLogin(password);
      setPassword('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk.');
    }
  };

  return (
    <Modal
      open={open}
      title="Masuk ke Mode Pribadi"
      size="sm"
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
            form="owner-login-form"
            disabled={busy}
            className="min-h-[40px] rounded-xl bg-temu-primary px-5 text-[13.5px] font-medium text-white hover:bg-temu-primary-hover disabled:opacity-60"
          >
            {busy ? 'Memeriksa...' : 'Masuk'}
          </button>
        </>
      }
    >
      <form id="owner-login-form" onSubmit={handleSubmit} className="space-y-4">
        <p className="text-[13.5px] text-temu-muted">
          Data profil, CV, dan riwayat lamaran pribadi terpisah dari demo portofolio dan hanya dapat diakses pemilik.
        </p>

        {error && (
          <div className="rounded-xl bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">{error}</div>
        )}

        <div>
          <label htmlFor="owner-pass" className="block text-[13.5px] font-medium text-temu-ink">
            Kata sandi pemilik
          </label>
          <input
            id="owner-pass"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Masukkan kata sandi"
            autoFocus
            className="mt-1.5 h-11 w-full rounded-xl border border-temu-border px-3.5 text-[14px] focus:border-temu-primary"
          />
          <p className="mt-1.5 text-[12px] text-temu-muted">
            Sandi bawaan pengembangan lokal: <code className="rounded bg-temu-panel px-1.5 py-0.5">temu2026</code>
          </p>
        </div>
      </form>
    </Modal>
  );
}
