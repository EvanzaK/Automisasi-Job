import React, { useEffect, useRef, useState } from 'react';
import { Bell, ChevronDown, Lock, LogOut, ShieldCheck, User } from 'lucide-react';
import type { ProfileDTO, WorkspaceMode } from '@shared/types';
import { TemuLogo } from './BrandIcons';

export type NavTab = 'ringkasan' | 'lowongan' | 'lamaran' | 'analitik' | 'otomasi';

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'ringkasan', label: 'Ringkasan' },
  { id: 'lowongan', label: 'Lowongan' },
  { id: 'lamaran', label: 'Lamaran' },
  { id: 'analitik', label: 'Analitik' },
  { id: 'otomasi', label: 'Otomasi' },
];

export function Header({
  activeTab,
  onSelectTab,
  profile,
  unreadCount,
  workspace,
  authenticated,
  onOpenNotifications,
  onOpenProfile,
  onSwitchWorkspace,
  onLogout,
}: {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  profile: ProfileDTO;
  unreadCount: number;
  workspace: WorkspaceMode;
  authenticated: boolean;
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
  onSwitchWorkspace: (target: WorkspaceMode) => void;
  onLogout: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  return (
    <header className="sticky top-0 z-30 border-b border-temu-border bg-white">
      <div className="mx-auto max-w-[1180px] px-4 sm:px-6">
        <div className="flex h-[72px] items-center justify-between gap-4">
          {/* Brand */}
          <button
            type="button"
            onClick={() => onSelectTab('ringkasan')}
            className="inline-flex items-center gap-2.5 rounded-lg py-1 text-left"
          >
            <TemuLogo className="h-8 w-8 sm:h-9 sm:w-9" />
            <span className="text-[22px] font-bold tracking-[-0.03em] text-temu-ink sm:text-[24px]">
              Temu
            </span>
          </button>

          {/* Desktop Navigation */}
          <nav aria-label="Navigasi utama" className="hidden h-full items-center gap-7 md:flex">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectTab(item.id)}
                  className={`relative flex h-full items-center px-1 text-[14.5px] font-medium transition-colors ${
                    active ? 'text-temu-primary' : 'text-temu-muted hover:text-temu-ink'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-t bg-temu-primary" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Actions */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label={`Notifikasi (${unreadCount} perlu tindakan)`}
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-full text-temu-ink transition-colors hover:bg-temu-panel"
            >
              <Bell className="h-[19px] w-[19px]" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-temu-primary ring-2 ring-white" />
              )}
            </button>

            <span className="hidden h-5 w-px bg-temu-border sm:inline-block" aria-hidden="true" />

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="inline-flex min-h-[44px] items-center gap-2.5 rounded-full py-1 pl-1 pr-2 transition-colors hover:bg-temu-panel"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-temu-primary-tint text-[13px] font-semibold text-temu-primary">
                  {profile.initials}
                </span>
                <span className="hidden text-[14px] font-medium text-temu-ink sm:inline">
                  {profile.displayName}
                </span>
                <ChevronDown
                  className="hidden h-4 w-4 text-temu-muted sm:inline"
                  aria-hidden="true"
                />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-60 overflow-hidden rounded-2xl border border-temu-border bg-white py-1.5 shadow-modal"
                >
                  <div className="border-b border-temu-border px-4 py-2.5">
                    <p className="text-[13.5px] font-semibold text-temu-ink">
                      {profile.displayName}
                    </p>
                    <p className="text-[12px] text-temu-muted">
                      {workspace === 'demo' ? 'Mode simulasi (Demo)' : 'Mode pribadi (Pemilik)'}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenProfile();
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13.5px] text-temu-ink hover:bg-temu-panel"
                  >
                    <User className="h-4 w-4 text-temu-muted" aria-hidden="true" />
                    Profil dan CV utama
                  </button>

                  {workspace === 'demo' ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onSwitchWorkspace('private');
                      }}
                      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13.5px] text-temu-ink hover:bg-temu-panel"
                    >
                      <Lock className="h-4 w-4 text-temu-primary" aria-hidden="true" />
                      Buka mode pribadi
                    </button>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onSwitchWorkspace('demo');
                      }}
                      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13.5px] text-temu-ink hover:bg-temu-panel"
                    >
                      <ShieldCheck className="h-4 w-4 text-temu-primary" aria-hidden="true" />
                      Kembali ke mode simulasi
                    </button>
                  )}

                  {authenticated && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onLogout();
                      }}
                      className="flex w-full items-center gap-2.5 border-t border-temu-border px-4 py-2.5 text-left text-[13.5px] text-red-600 hover:bg-red-50"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      Keluar sesi pemilik
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Navigation Tabs (matching Mobile/01 · Ringkasan 1:1) */}
        <nav
          aria-label="Navigasi seluler"
          className="-mx-4 flex items-center justify-between overflow-x-auto border-t border-temu-border px-4 md:hidden"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectTab(item.id)}
                className={`relative shrink-0 px-2 py-3 text-[13.5px] font-medium transition-colors ${
                  active ? 'text-temu-primary' : 'text-temu-muted'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-1 bottom-0 h-[2.5px] rounded-t bg-temu-primary" />
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
