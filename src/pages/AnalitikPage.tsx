import React from 'react';
import type { AnalyticsSummaryDTO } from '@shared/types';

export function AnalitikPage({ analytics }: { analytics: AnalyticsSummaryDTO }) {
  return (
    <div className="space-y-6">
      <h1 className="text-[24px] font-bold tracking-[-0.02em] text-temu-ink sm:text-[26px]">
        Analitik
      </h1>

      {/* 3 Primary Metric Cards matching 04 · Analitik 1:1 */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
        <div className="rounded-[20px] border border-temu-border bg-white p-6 shadow-card">
          <p className="text-[13.5px] text-temu-muted">Terkirim</p>
          <p className="mt-2 text-[32px] font-bold leading-none tabular-nums text-temu-ink">
            {analytics.sentCount}
          </p>
        </div>

        <div className="rounded-[20px] border border-temu-border bg-white p-6 shadow-card">
          <p className="text-[13.5px] text-temu-muted">Direspons</p>
          <p className="mt-2 text-[32px] font-bold leading-none tabular-nums text-temu-ink">
            {analytics.respondedCount}
          </p>
          <p className="mt-2 text-[12px] text-temu-muted">
            Tingkat respons: {analytics.responseRate.label}
          </p>
        </div>

        <div className="rounded-[20px] border border-temu-border bg-white p-6 shadow-card">
          <p className="text-[13.5px] text-temu-muted">Wawancara</p>
          <p className="mt-2 text-[32px] font-bold leading-none tabular-nums text-temu-ink">
            {analytics.interviewCount}
          </p>
          <p className="mt-2 text-[12px] text-temu-muted">
            Tingkat wawancara: {analytics.interviewRate.label}
          </p>
        </div>
      </div>

      {/* Sumber lamaran */}
      <section className="rounded-[20px] border border-temu-border bg-white p-6 shadow-card">
        <h2 className="text-[16px] font-semibold text-temu-ink">Sumber lamaran</h2>
        <div className="mt-5 space-y-5">
          {analytics.bySource.map((row) => {
            const pct = row.total > 0 ? Math.round((row.count / row.total) * 100) : 0;
            return (
              <div key={row.source}>
                <div className="flex items-center justify-between text-[14px]">
                  <span className="text-temu-ink">{row.label}</span>
                  <span className="font-semibold tabular-nums text-temu-ink">
                    {row.count} / {row.total}
                  </span>
                </div>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#efeff4]">
                  <div
                    className="h-full rounded-full bg-temu-primary-ring transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Lamaran per pencarian */}
      <section className="rounded-[20px] border border-temu-border bg-white p-6 shadow-card">
        <h2 className="text-[16px] font-semibold text-temu-ink">Lamaran per pencarian</h2>
        {analytics.byConfig.length === 0 ? (
          <p className="mt-4 text-[13.5px] text-temu-muted">Belum ada konfigurasi pencarian.</p>
        ) : (
          <div className="mt-5 space-y-5">
            {analytics.byConfig.map((row) => {
              const pct = row.total > 0 ? Math.round((row.count / row.total) * 100) : 0;
              return (
                <div key={row.configId}>
                  <div className="flex items-center justify-between text-[14px]">
                    <span className="text-temu-ink">{row.name}</span>
                    <span className="font-semibold tabular-nums text-temu-ink">
                      {row.count} / {row.total}
                    </span>
                  </div>
                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#efeff4]">
                    <div
                      className="h-full rounded-full bg-temu-primary-ring transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* AI recommendation banner (FR-27 & FR-28) */}
      <section className="rounded-2xl bg-temu-primary-soft px-5 py-4 text-[13.5px] text-[#423e61]">
        <p>{analytics.aiRecommendationNotice}</p>
        {analytics.aiRecommendationReady && analytics.aiRecommendations.length > 0 && (
          <ul className="mt-3 space-y-2 border-t border-[#dcd6f7] pt-3">
            {analytics.aiRecommendations.map((rec, idx) => (
              <li key={idx}>
                <span className="font-semibold text-temu-ink">{rec.title}:</span> {rec.detail}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
