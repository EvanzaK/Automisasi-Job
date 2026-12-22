import React from 'react';
import type { JobItemDTO, ProfileDTO } from '@shared/types';

export function PrintCvSheet({
  job,
  profile,
}: {
  job: JobItemDTO | null;
  profile: ProfileDTO;
}) {
  if (!job) return null;

  return (
    <div id="temu-print-sheet" className="hidden print:block">
      <div className="mx-auto max-w-3xl text-black">
        <h1 className="text-2xl font-bold">{profile.displayName}</h1>
        <p className="mt-1 text-sm text-gray-700">
          {[profile.location, profile.email].filter(Boolean).join(' | ')}
        </p>

        <hr className="my-4 border-gray-300" />

        <h2 className="text-base font-semibold uppercase tracking-wide">
          CV untuk Posisi: {job.title} ({job.company})
        </h2>
        <div className="mt-2 whitespace-pre-line text-sm leading-relaxed">{job.cvDraftText}</div>

        {profile.facts.filter((f) => f.verified).length > 0 && (
          <div className="mt-5">
            <h2 className="text-base font-semibold uppercase tracking-wide">
              Pengalaman, Proyek, dan Pendidikan Terverifikasi
            </h2>
            <ul className="mt-2 space-y-2 text-sm">
              {profile.facts
                .filter((f) => f.verified)
                .map((fact) => (
                  <li key={fact.id}>
                    <span className="font-semibold">{fact.title}</span>
                    {fact.organization ? ` - ${fact.organization}` : ''}
                    <p className="text-gray-800">{fact.summary}</p>
                    {fact.skills.length > 0 && (
                      <p className="text-xs text-gray-600">Skill: {fact.skills.join(', ')}</p>
                    )}
                  </li>
                ))}
            </ul>
          </div>
        )}

        {job.letterRequired && job.letterDraftText && (
          <div className="mt-6">
            <h2 className="text-base font-semibold uppercase tracking-wide">Surat Pengantar</h2>
            <div className="mt-2 whitespace-pre-line text-sm leading-relaxed">
              {job.letterDraftText}
            </div>
          </div>
        )}

        <p className="mt-8 text-xs text-gray-500">
          Versi CV utama v{job.cvVersionRef} | Disetujui pengguna sebelum ekspor
        </p>
      </div>
    </div>
  );
}
