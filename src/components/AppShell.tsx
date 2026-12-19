import React, { useState } from 'react';
import {
  Shield,
  LayoutDashboard,
  Radar,
  Flag,
  BellRing,
  ClipboardCheck,
  GraduationCap,
  BarChart3,
  Menu,
  X,
  LogIn,
  LogOut,
  ShieldCheck,
  Home,
  SearchCheck,
  Box,
  Settings,
  FlaskConical,
} from 'lucide-react';
import { type User } from 'firebase/auth';
import { PageId } from '../data/mockData';
import { SoundControl } from './SoundControl';
import { soundEngine } from '../lib/sounds';

interface AppShellProps {
  activePage: PageId;
  title: string;
  onNavigate: (page: PageId) => void;
  headerAction?: React.ReactNode;
  sidebarNote?: { label: string; text: string; accent?: 'primary' | 'secondary' };
  soundEnabled: boolean;
  onToggleSound: () => void;
  volume: number;
  onVolumeChange: (v: number) => void;
  pendingCount: number;
  user: User | null;
  isAdmin: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: PageId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'landing', label: 'Home', icon: Home },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'analyzer', label: 'AI Scam Analyzer', icon: Radar },
  { id: 'sandbox', label: 'Safe Sandbox', icon: Box },
  { id: 'reporting', label: 'Scam Reporting', icon: Flag },
  { id: 'tracking', label: 'Track Report', icon: SearchCheck },
  { id: 'alerts', label: 'Scam Alert Board', icon: BellRing },
  { id: 'admin', label: 'Admin Review', icon: ClipboardCheck },
  { id: 'awareness', label: 'Awareness Center', icon: GraduationCap },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
];

export const AppShell: React.FC<AppShellProps> = ({
  activePage,
  title,
  onNavigate,
  headerAction,
  sidebarNote,
  soundEnabled,
  onToggleSound,
  volume,
  onVolumeChange,
  pendingCount,
  user,
  isAdmin,
  onSignIn,
  onSignOut,
  children,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const handleNav = (page: PageId) => {
    soundEngine.play('nav');
    setDrawerOpen(false);
    onNavigate(page);
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-surface text-on-surface">
      {/* Persistent Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 lg:sticky lg:top-0 lg:h-screen flex-col justify-between bg-surface-container-lowest border-r border-outline-variant p-4">
        <div className="flex flex-col gap-6">
          <button
            type="button"
            onClick={() => handleNav('landing')}
            className="flex items-center gap-2.5 px-2 py-1 text-left rounded hover:bg-surface-container transition-colors"
          >
            <span className="w-8 h-8 rounded bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" />
            </span>
            <span className="font-headline text-lg font-bold tracking-tight text-on-surface whitespace-nowrap">
              PhishDesk
            </span>
          </button>

          <nav className="flex flex-col gap-1" aria-label="Workspace Navigation">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const isActive = activePage === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleNav(id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-surface-container-high text-primary'
                      : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{label}</span>
                  </span>
                  {id === 'admin' && pendingCount > 0 && (
                    <span className="font-mono text-xs tabular-nums text-secondary">
                      {pendingCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col gap-3">
          {/* Account Card */}
          <div className="bg-surface-container border border-outline-variant rounded-md p-3.5 flex flex-col gap-2.5">
            {user ? (
              <>
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded bg-surface-container-high border border-outline-variant flex items-center justify-center text-primary shrink-0">
                    <ShieldCheck className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-on-surface truncate">
                      {user.displayName || user.email || 'Campus Member'}
                    </p>
                    <p className="font-mono text-[11px] text-primary">
                      {isAdmin ? 'Admin Analyst' : 'Campus Member'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('click');
                    onSignOut();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:border-primary transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Sign in to submit reports, save scan history, and sync progress.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('click');
                    onSignIn();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container hover:text-on-primary-container transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign in with Google</span>
                </button>
              </>
            )}
          </div>

          <div className="bg-surface-container border border-outline-variant rounded-md p-3.5 flex flex-col gap-1">
            <span
              className={`font-mono text-xs font-medium ${
                sidebarNote?.accent === 'secondary' ? 'text-secondary' : 'text-primary'
              }`}
            >
              {sidebarNote?.label ?? 'Northgate Security'}
            </span>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              {sidebarNote?.text ?? 'Campus Scam Intelligence Feed'}
            </p>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-surface-container-lowest border-b border-outline-variant px-4 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                soundEngine.play('click');
                setDrawerOpen((v) => !v);
              }}
              aria-label={drawerOpen ? 'Close navigation' : 'Open navigation'}
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded bg-surface-container-high text-on-surface border border-outline-variant shrink-0"
            >
              {drawerOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <h1 className="font-headline text-lg sm:text-2xl font-bold text-on-surface truncate">
              {title}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleNav('landing')}
              aria-label="Go to Home page"
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-9 rounded bg-surface-container-high text-on-surface border border-outline-variant text-xs font-semibold hover:border-primary hover:text-primary transition-colors whitespace-nowrap shrink-0"
            >
              <Home className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Home</span>
            </button>
            <SoundControl
              soundEnabled={soundEnabled}
              onToggleSound={onToggleSound}
              volume={volume}
              onVolumeChange={onVolumeChange}
            />
            <div className="relative">
              <button
                type="button"
                aria-label="Open Settings"
                onClick={() => {
                  soundEngine.play('click');
                  setSettingsOpen((v) => !v);
                }}
                className="inline-flex items-center justify-center w-9 h-9 rounded bg-surface-container-high text-on-surface border border-outline-variant hover:border-primary hover:text-primary transition-colors shrink-0"
              >
                <Settings className="w-4 h-4" />
              </button>
              {settingsOpen && (
                <div
                  role="dialog"
                  aria-label="Settings"
                  className="absolute right-0 mt-2 w-60 rounded-md bg-surface-container border border-outline-variant shadow-xl p-3.5 z-50 flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between border-b border-outline-variant pb-2">
                    <span className="text-xs font-semibold text-on-surface">Settings</span>
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(false)}
                      className="text-on-surface-variant hover:text-on-surface"
                      aria-label="Close Settings"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-xs text-on-surface-variant">
                    <span>Sound Effects</span>
                    <button
                      type="button"
                      onClick={onToggleSound}
                      className={`px-2 py-0.5 rounded font-mono text-[11px] font-semibold border ${
                        soundEnabled
                          ? 'text-primary border-primary/40 bg-primary/10'
                          : 'text-on-surface-variant border-outline-variant bg-surface-container-lowest'
                      }`}
                    >
                      {soundEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen(false);
                      handleNav('selftest');
                    }}
                    className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-on-surface hover:border-primary hover:text-primary transition-colors"
                  >
                    <FlaskConical className="w-3.5 h-3.5" />
                    <span>Run Self-Test</span>
                  </button>
                </div>
              )}
            </div>
            {headerAction}
          </div>
        </header>

        {drawerOpen && (
          <div className="lg:hidden bg-surface-container-low border-b border-outline-variant px-4 py-3 flex flex-col gap-3">
            <nav className="grid grid-cols-2 gap-1.5" aria-label="Mobile Navigation">
              {NAV_ITEMS.map(({ id, label }) => {
                const isActive = activePage === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleNav(id)}
                    className={`px-3 py-2 rounded text-left text-xs font-semibold transition-colors whitespace-nowrap truncate ${
                      isActive
                        ? 'bg-surface-container-high text-primary'
                        : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </nav>
            <div className="pt-2 border-t border-outline-variant flex items-center justify-between gap-2">
              {user ? (
                <>
                  <span className="text-xs font-semibold text-on-surface truncate">
                    {user.displayName || user.email}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.play('click');
                      onSignOut();
                    }}
                    className="px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-on-surface"
                  >
                    Sign Out
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('click');
                    onSignIn();
                  }}
                  className="w-full px-3 py-2 rounded bg-primary text-on-primary text-xs font-semibold"
                >
                  Sign in with Google
                </button>
              )}
            </div>
          </div>
        )}

        <main className="p-4 lg:p-8 flex-1 w-full max-w-7xl mx-auto animate-page-enter">
          {children}
        </main>
      </div>
    </div>
  );
};
