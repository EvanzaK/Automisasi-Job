import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { AnswerBankItemDTO, AnswerCategory, ProfileDTO, VerifiedFact } from '@shared/types';
import { Modal } from '../Modal';

export function ProfileCvModal({
  open,
  profile,
  answerBank,
  busy,
  onClose,
  onSaveProfile,
  onAddAnswer,
  onRevokeAnswer,
}: {
  open: boolean;
  profile: ProfileDTO;
  answerBank: AnswerBankItemDTO[];
  busy: boolean;
  onClose: () => void;
  onSaveProfile: (payload: {
    displayName: string;
    cvSummary: string;
    email?: string;
    phone?: string;
    linkedinUrl?: string;
    githubUrl?: string;
    portfolioUrl?: string;
    location?: string;
    facts: VerifiedFact[];
  }) => Promise<void>;
  onAddAnswer: (payload: {
    questionPattern: string;
    category: AnswerCategory;
    language: 'id' | 'en';
    currency?: string | null;
    period: 'monthly' | 'yearly' | 'none';
    answerText: string;
    scope: 'reusable' | 'once';
  }) => Promise<void>;
  onRevokeAnswer: (id: string) => Promise<void>;
}) {
  const [tab, setTab] = useState<'profile' | 'facts' | 'bank'>('profile');
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [cvSummary, setCvSummary] = useState(profile.cvSummary);
  const [email, setEmail] = useState(profile.email);
  const [phone, setPhone] = useState(profile.phone);
  const [location, setLocation] = useState(profile.location);
  const [linkedinUrl, setLinkedinUrl] = useState(profile.linkedinUrl);
  const [githubUrl, setGithubUrl] = useState(profile.githubUrl);
  const [portfolioUrl, setPortfolioUrl] = useState(profile.portfolioUrl);
  const [facts, setFacts] = useState<VerifiedFact[]>(profile.facts);

  // Add new answer bank item fields
  const [newQ, setNewQ] = useState('');
  const [newCat, setNewCat] = useState<AnswerCategory>('general');
  const [newAns, setNewAns] = useState('');

  useEffect(() => {
    if (!open) return;
    setTab('profile');
    setDisplayName(profile.displayName);
    setCvSummary(profile.cvSummary);
    setEmail(profile.email);
    setPhone(profile.phone);
    setLocation(profile.location);
    setLinkedinUrl(profile.linkedinUrl);
    setGithubUrl(profile.githubUrl);
    setPortfolioUrl(profile.portfolioUrl);
    setFacts(profile.facts);
  }, [profile, open]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveProfile({
      displayName: displayName.trim() || profile.displayName,
      cvSummary: cvSummary.trim() || profile.cvSummary,
      email: email.trim(),
      phone: phone.trim(),
      location: location.trim() || profile.location,
      linkedinUrl: linkedinUrl.trim(),
      githubUrl: githubUrl.trim(),
      portfolioUrl: portfolioUrl.trim(),
      facts,
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      title="Profil dan CV utama"
      onClose={onClose}
      footer={
        tab !== 'bank' ? (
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
              form="profile-cv-form"
              disabled={busy}
              className="min-h-[40px] rounded-xl bg-temu-primary px-5 text-[13.5px] font-medium text-white hover:bg-temu-primary-hover disabled:opacity-60"
            >
              {busy ? 'Menyimpan...' : 'Simpan'}
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-xl border border-temu-border bg-white px-4 text-[13.5px] font-medium text-temu-ink hover:bg-temu-panel"
          >
            Tutup
          </button>
        )
      }
    >
      {/* Subtle sub-tabs to access PRD Facts & Answer Bank without cluttering default CV view */}
      <div className="mb-4 flex gap-1.5 rounded-xl bg-temu-panel p-1" role="tablist">
        {[
          { id: 'profile', label: `CV utama (v${profile.cvVersion})` },
          { id: 'facts', label: `Fakta (${facts.length})` },
          { id: 'bank', label: `Bank jawaban (${answerBank.filter((a) => !a.revoked).length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id as 'profile' | 'facts' | 'bank')}
            className={`flex-1 rounded-lg py-1.5 text-[12.5px] font-medium transition-colors ${
              tab === t.id ? 'bg-white text-temu-primary shadow-sm' : 'text-temu-muted hover:text-temu-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <form id="profile-cv-form" onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="prof-name" className="block text-[13.5px] font-medium text-temu-ink">
              Nama panggilan
            </label>
            <input
              id="prof-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-temu-border px-3.5 text-[14px] text-temu-ink focus:border-temu-primary"
            />
          </div>

          <div>
            <label htmlFor="prof-cv" className="block text-[13.5px] font-medium text-temu-ink">
              Ringkasan CV utama
            </label>
            <textarea
              id="prof-cv"
              rows={5}
              value={cvSummary}
              onChange={(e) => setCvSummary(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-temu-border p-3.5 text-[14px] leading-relaxed text-temu-ink focus:border-temu-primary"
            />
          </div>

          <details className="rounded-xl border border-temu-border bg-temu-bg/60 p-3.5">
            <summary className="text-[13px] font-medium text-temu-primary">
              Kontak &amp; tautan portofolio (untuk Autofill Chrome Extension &amp; PDF CV)
            </summary>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email pelamaran"
                aria-label="Email pelamaran"
                className="h-10 rounded-xl border border-temu-border bg-white px-3 text-[13px]"
              />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Nomor HP / WhatsApp"
                aria-label="Nomor HP atau WhatsApp"
                className="h-10 rounded-xl border border-temu-border bg-white px-3 text-[13px]"
              />
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Kota / Domisili"
                aria-label="Kota atau Domisili"
                className="h-10 rounded-xl border border-temu-border bg-white px-3 text-[13px]"
              />
              <input
                type="url"
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
                placeholder="URL profil LinkedIn"
                aria-label="URL profil LinkedIn"
                className="h-10 rounded-xl border border-temu-border bg-white px-3 text-[13px]"
              />
              <input
                type="url"
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
                placeholder="URL GitHub"
                aria-label="URL GitHub"
                className="h-10 rounded-xl border border-temu-border bg-white px-3 text-[13px]"
              />
              <input
                type="url"
                value={portfolioUrl}
                onChange={(e) => setPortfolioUrl(e.target.value)}
                placeholder="URL Portofolio"
                aria-label="URL Portofolio"
                className="h-10 rounded-xl border border-temu-border bg-white px-3 text-[13px]"
              />
            </div>
          </details>

          <p className="text-[13px] text-temu-muted">
            {profile.workspace === 'demo'
              ? 'Data contoh tersimpan di ruang simulasi terisolasi. Perubahan CV akan membuka kembali tinjauan untuk draf aktif.'
              : 'CV utama disimpan berversi di database tanpa menimpa riwayat terkirim. Perubahan CV akan membuka kembali tinjauan untuk draf aktif.'}
          </p>
        </form>
      )}

      {tab === 'facts' && (
        <form id="profile-cv-form" onSubmit={handleSave} className="space-y-3">
          <p className="text-[12.5px] text-temu-muted">
            Hanya fakta bertanda terverifikasi yang boleh dipakai AI untuk menyusun CV dan menjawab pertanyaan pengalaman.
          </p>
          {facts.map((fact) => (
            <div
              key={fact.id}
              className="rounded-xl border border-temu-border bg-white p-3.5 text-[13px]"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-block rounded-md bg-temu-primary-soft px-2 py-0.5 text-[11px] font-medium uppercase text-temu-primary">
                    {fact.category}
                  </span>
                  <p className="mt-1 font-semibold text-temu-ink">{fact.title}</p>
                  <p className="mt-0.5 text-temu-muted">{fact.summary}</p>
                </div>
                <label className="inline-flex shrink-0 items-center gap-1.5 text-[12px] text-temu-ink">
                  <input
                    type="checkbox"
                    checked={fact.verified}
                    onChange={(e) =>
                      setFacts((prev) =>
                        prev.map((f) =>
                          f.id === fact.id ? { ...f, verified: e.target.checked } : f
                        )
                      )
                    }
                    className="accent-temu-primary"
                  />
                  Terverifikasi
                </label>
              </div>
            </div>
          ))}
        </form>
      )}

      {tab === 'bank' && (
        <div className="space-y-4">
          <div className="space-y-2">
            {answerBank.filter((a) => !a.revoked).length === 0 ? (
              <p className="rounded-xl bg-temu-panel p-4 text-center text-[13px] text-temu-muted">
                Belum ada jawaban aktif di bank jawaban.
              </p>
            ) : (
              answerBank
                .filter((a) => !a.revoked)
                .map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-temu-border p-3 text-[13px]"
                  >
                    <div>
                      <p className="font-medium text-temu-ink">{item.questionPattern}</p>
                      <p className="mt-0.5 text-temu-muted">{item.answerText}</p>
                      <p className="mt-1 text-[11.5px] text-temu-muted">
                        {item.category} · {item.language.toUpperCase()} ·{' '}
                        {item.scope === 'reusable' ? 'Bisa dipakai ulang' : 'Sekali pakai'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRevokeAnswer(item.id)}
                      aria-label={`Cabut jawaban ${item.questionPattern}`}
                      className="rounded-lg p-1.5 text-temu-muted hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))
            )}
          </div>

          <div className="space-y-2.5 border-t border-temu-border pt-3">
            <p className="text-[13px] font-semibold text-temu-ink">Tambah jawaban terverifikasi</p>
            <input
              type="text"
              value={newQ}
              onChange={(e) => setNewQ(e.target.value)}
              placeholder="Pola pertanyaan (mis. Kapan bisa mulai?)"
              className="h-10 w-full rounded-xl border border-temu-border px-3 text-[13px]"
            />
            <select
              value={newCat}
              onChange={(e) => setNewCat(e.target.value as AnswerCategory)}
              className="h-10 w-full rounded-xl border border-temu-border bg-white px-3 text-[13px]"
            >
              <option value="general">Umum</option>
              <option value="motivation">Motivasi</option>
              <option value="availability">Ketersediaan mulai</option>
              <option value="salary">Gaji bulanan (IDR)</option>
              <option value="experience_years">Pengalaman kerja</option>
            </select>
            <textarea
              rows={2}
              value={newAns}
              onChange={(e) => setNewAns(e.target.value)}
              placeholder="Isi jawaban terverifikasi..."
              className="w-full rounded-xl border border-temu-border p-3 text-[13px]"
            />
            <button
              type="button"
              disabled={busy || !newQ.trim() || !newAns.trim()}
              onClick={async () => {
                await onAddAnswer({
                  questionPattern: newQ.trim(),
                  category: newCat,
                  language: 'id',
                  currency: newCat === 'salary' ? 'IDR' : null,
                  period: newCat === 'salary' ? 'monthly' : 'none',
                  answerText: newAns.trim(),
                  scope: 'reusable',
                });
                setNewQ('');
                setNewAns('');
              }}
              className="min-h-[38px] rounded-xl bg-temu-primary px-4 text-[13px] font-medium text-white hover:bg-temu-primary-hover disabled:opacity-50"
            >
              Simpan ke bank jawaban
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
