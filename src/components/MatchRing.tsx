import React from 'react';

export function MatchRing({
  score,
  scoreMin,
  scoreMax,
}: {
  score: number;
  scoreMin?: number;
  scoreMax?: number;
}) {
  const clamped = Math.max(0, Math.min(100, score));
  const r = 7;
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (clamped / 100) * circumference;
  const hasRange = scoreMin !== undefined && scoreMax !== undefined && scoreMin !== scoreMax;

  return (
    <div className="inline-flex items-center gap-2">
      <svg
        width="18"
        height="18"
        viewBox="0 0 20 20"
        className="-rotate-90 shrink-0"
        aria-hidden="true"
      >
        <circle
          cx="10"
          cy="10"
          r={r}
          fill="none"
          stroke="#ececf5"
          strokeWidth="2.4"
        />
        <circle
          cx="10"
          cy="10"
          r={r}
          fill="none"
          stroke="#674bdd"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <span className="text-[13.5px] font-medium tabular-nums text-temu-ink">
        {hasRange ? `${scoreMin}-${scoreMax}%` : `${clamped}%`}
      </span>
    </div>
  );
}
