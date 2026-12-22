import React from 'react';

export function TemuLogo({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <img
      src="/temu-logo.svg"
      alt=""
      aria-hidden="true"
      width={36}
      height={36}
      className={className}
    />
  );
}

export function SourceBadgeIcon({ source }: { source: 'linkedin' | 'glints' | 'manual' }) {
  if (source === 'linkedin') {
    return (
      <span
        aria-hidden="true"
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#0a66c2] text-[13px] font-bold text-white"
      >
        in
      </span>
    );
  }
  if (source === 'glints') {
    return (
      <span
        aria-hidden="true"
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#e12d39] text-[13px] font-bold text-white"
      >
        G
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-temu-primary-soft text-[12px] font-bold text-temu-primary"
    >
      M
    </span>
  );
}

export function CompanyLogo({
  logoKey,
  company,
}: {
  logoKey: string;
  company: string;
}) {
  const key = logoKey.toLowerCase();

  const renderGlyph = () => {
    switch (key) {
      case 'gojek':
        return (
          <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden="true">
            <path
              d="M16 5a11 11 0 1 0 7.78 18.78l-2.83-2.83A7 7 0 1 1 23 16h-4a3 3 0 1 0-3 3v4a7 7 0 0 0 11-5.8V16A11 11 0 0 0 16 5Z"
              fill="#00aa59"
            />
            <circle cx="16" cy="16" r="3.4" fill="#00aa59" />
          </svg>
        );
      case 'traveloka':
        return (
          <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden="true">
            <path d="M16 4l3.5 9.2L29 14l-7.8 4.4L23 28l-7-6.2L9 28l1.8-9.6L3 14l9.5-.8L16 4Z" fill="#178ce8" />
          </svg>
        );
      case 'xendit':
        return (
          <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden="true">
            <path d="M6 9h5l5 7-5 7H6l5-7-5-7Z" fill="#1d4ed8" />
            <path d="M15 9h5l5 7-5 7h-5l5-7-5-7Z" fill="#3b82f6" />
          </svg>
        );
      case 'tokopedia':
        return (
          <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden="true">
            <rect x="6" y="10" width="20" height="16" rx="4" fill="#2ea44f" />
            <path d="M11 10a5 5 0 0 1 10 0" fill="none" stroke="#2ea44f" strokeWidth="2.5" />
            <circle cx="12.5" cy="17.5" r="2.6" fill="#ffffff" />
            <circle cx="19.5" cy="17.5" r="2.6" fill="#ffffff" />
            <circle cx="12.5" cy="17.5" r="1.1" fill="#1e1e33" />
            <circle cx="19.5" cy="17.5" r="1.1" fill="#1e1e33" />
          </svg>
        );
      case 'dana':
        return (
          <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden="true">
            <circle cx="16" cy="16" r="12" fill="#178ce8" />
            <path
              d="M9.5 14.5c2.2-1.8 4.5-1.8 6.5 0s4.3 1.8 6.5 0v3.5c-2.2 1.8-4.5 1.8-6.5 0s-4.3-1.8-6.5 0v-3.5Z"
              fill="#ffffff"
            />
          </svg>
        );
      case 'bukalapak':
        return (
          <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden="true">
            <path
              d="M10 6h5v7.5a6.5 6.5 0 1 1-5 6.5V6Zm5 10.5a3 3 0 1 0 3 3 3 3 0 0 0-3-3Z"
              fill="#e31e52"
            />
          </svg>
        );
      case 'linear':
        return (
          <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden="true">
            <circle cx="16" cy="16" r="11" fill="#5e6ad2" />
            <path d="M7.5 19.5L12.5 24.5M6.8 14.5L17.5 25.2M9.5 10.2L21.8 22.5" stroke="#ffffff" strokeWidth="1.8" />
          </svg>
        );
      case 'vercel':
        return (
          <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden="true">
            <path d="M16 7l10 17H6L16 7Z" fill="#1e1e33" />
          </svg>
        );
      default: {
        const initials = company
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() ?? '')
          .join('');
        return (
          <span className="text-xs font-semibold text-temu-primary">{initials || 'PT'}</span>
        );
      }
    }
  };

  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-temu-border bg-white shadow-[0_1px_2px_rgba(30,30,51,0.03)]">
      {renderGlyph()}
    </div>
  );
}
