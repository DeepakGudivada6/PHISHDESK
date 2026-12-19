import React, { useMemo, useState } from 'react';
import { Flag, Search, ArrowRight, Database, ShieldCheck, AlertTriangle } from 'lucide-react';
import { type User } from 'firebase/auth';
import { AlertCategory, PageId, ScamAlert } from '../data/mockData';
import { AppShell } from '../components/AppShell';
import { soundEngine } from '../lib/sounds';

interface AlertBoardPageProps {
  onNavigate: (page: PageId, prefillUrl?: string) => void;
  alerts: ScamAlert[];
  pendingCount: number;
  alertsUsingDb: boolean;
  onSeedStarterData: () => Promise<void>;
  soundEnabled: boolean;
  onToggleSound: () => void;
  volume: number;
  onVolumeChange: (v: number) => void;
  user: User | null;
  isAdmin: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

const FILTERS: { id: 'all' | AlertCategory; label: string }[] = [
  { id: 'all', label: 'All Categories' },
  { id: 'tuition', label: 'Tuition' },
  { id: 'internship', label: 'Internships' },
  { id: 'phishing', label: 'SSO Phishing' },
  { id: 'scholarship', label: 'Scholarships' },
];

const SEVERITY_RANK: Record<string, number> = {
  critical: 3,
  high: 2,
  medium: 1,
  safe: 0,
};

export const AlertBoardPage: React.FC<AlertBoardPageProps> = ({
  onNavigate,
  alerts,
  pendingCount,
  alertsUsingDb,
  onSeedStarterData,
  soundEnabled,
  onToggleSound,
  volume,
  onVolumeChange,
  user,
  isAdmin,
  onSignIn,
  onSignOut,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | AlertCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'confirmed' | 'suspicious'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'reports' | 'severity'>('newest');
  const [seeding, setSeeding] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = alerts.filter((a) => {
      const matchesCat = filter === 'all' || a.category === filter;
      const isConfirmed = a.severity === 'critical' || a.severity === 'high';
      const matchesStatus =
        statusFilter === 'all' || (statusFilter === 'confirmed' ? isConfirmed : !isConfirmed);
      const matchesText =
        !q ||
        a.title.toLowerCase().includes(q) ||
        a.domain.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.categoryLabel.toLowerCase().includes(q);
      return matchesCat && matchesStatus && matchesText;
    });

    if (sortBy === 'reports') {
      return [...list].sort((a, b) => b.reports - a.reports);
    }
    if (sortBy === 'severity') {
      return [...list].sort(
        (a, b) => (SEVERITY_RANK[b.severity] ?? 0) - (SEVERITY_RANK[a.severity] ?? 0),
      );
    }
    return [...list].sort((a, b) => (b.confirmedAtMs ?? 0) - (a.confirmedAtMs ?? 0));
  }, [alerts, search, filter, statusFilter, sortBy]);

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedStarterData();
    } finally {
      setSeeding(false);
    }
  };

  return (
    <AppShell
      activePage="alerts"
      title="Scam Alert Board"
      onNavigate={onNavigate}
      pendingCount={pendingCount}
      soundEnabled={soundEnabled}
      onToggleSound={onToggleSound}
      volume={volume}
      onVolumeChange={onVolumeChange}
      user={user}
      isAdmin={isAdmin}
      onSignIn={onSignIn}
      onSignOut={onSignOut}
      sidebarNote={{
        label: alertsUsingDb ? 'Live Firestore Feed' : 'Sample Alert Feed',
        text: 'Only reviewer-confirmed scams carry the Verified Alert designation.',
      }}
      headerAction={
        <div className="flex items-center gap-2 shrink-0">
          {isAdmin && !alertsUsingDb && (
            <button
              type="button"
              onClick={handleSeed}
              disabled={seeding}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 min-h-9 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-primary hover:border-primary transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <Database className="w-3.5 h-3.5" />
              <span>{seeding ? 'Seeding...' : 'Seed Alerts DB'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              soundEngine.play('nav');
              onNavigate('reporting');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-9 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container hover:text-on-primary-container transition-colors whitespace-nowrap shrink-0"
          >
            <Flag className="w-3.5 h-3.5" />
            <span>Report New Alert</span>
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-6">
        {/* Search, Status Filter, Category Filter & Sort */}
        <section className="bg-surface-container border border-outline-variant rounded-md p-4 flex flex-col gap-3">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="relative flex-1 flex items-center">
              <Search className="w-4 h-4 text-outline absolute left-3 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search verified scam domains, keywords, or category..."
                className="w-full rounded bg-surface-container-lowest border border-outline-variant pl-9 pr-3 py-2 text-sm text-on-surface placeholder:text-outline focus:border-primary"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {([
                { id: 'all', label: 'All' },
                { id: 'confirmed', label: 'Verified Scams' },
                { id: 'suspicious', label: 'Suspicious' },
              ] as const).map((s) => {
                const active = statusFilter === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      soundEngine.play('click');
                      setStatusFilter(s.id);
                    }}
                    className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? s.id === 'confirmed'
                          ? 'bg-error-container text-error border border-error'
                          : s.id === 'suspicious'
                            ? 'bg-secondary-container text-on-secondary-container'
                            : 'bg-primary text-on-primary'
                        : 'bg-surface-container-lowest border border-outline-variant text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}

              <select
                value={sortBy}
                onChange={(e) => {
                  soundEngine.play('click');
                  setSortBy(e.target.value as 'newest' | 'reports' | 'severity');
                }}
                aria-label="Sort alerts"
                className="rounded bg-surface-container-lowest border border-outline-variant px-2.5 py-1.5 text-xs font-semibold text-on-surface focus:border-primary"
              >
                <option value="newest">Sort: Newest</option>
                <option value="reports">Sort: Most Reported</option>
                <option value="severity">Sort: Severity</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-outline-variant/60">
            {FILTERS.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    soundEngine.play('click');
                    setFilter(f.id);
                  }}
                  className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container-high border border-outline-variant text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Grid */}
        {filtered.length === 0 ? (
          <div className="bg-surface-container border border-outline-variant rounded-md p-10 text-center flex flex-col items-center gap-3">
            <p className="text-base font-semibold text-on-surface">No matching scam alerts</p>
            <p className="text-sm text-on-surface-variant">
              Try clearing your search or status filters, or report a suspicious message directly.
            </p>
            <button
              type="button"
              onClick={() => {
                soundEngine.play('click');
                setSearch('');
                setFilter('all');
                setStatusFilter('all');
              }}
              className="px-4 py-2 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-primary hover:border-primary"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
            {filtered.map((alert) => {
              const isConfirmed = alert.severity === 'critical' || alert.severity === 'high';
              return (
                <article
                  key={alert.id}
                  className="card-hover-lift bg-surface-container border border-outline-variant hover:border-primary/50 rounded-md p-6 flex flex-col justify-between gap-4"
                >
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs font-mono">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          isConfirmed ? 'text-error' : 'text-secondary'
                        }`}
                      >
                        {isConfirmed ? (
                          <ShieldCheck className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        {isConfirmed ? 'Verified Alert · Confirmed Scam' : 'Suspicious · Under Review'}
                      </span>
                      <span className="text-on-surface-variant tabular-nums">
                        {alert.reports} reports
                      </span>
                    </div>

                    <h2 className="text-lg font-semibold text-on-surface">{alert.title}</h2>
                    <p
                      className={`font-mono text-xs ${isConfirmed ? 'text-error' : 'text-secondary'}`}
                    >
                      {alert.domain}
                    </p>
                    <p className="text-sm text-on-surface-variant leading-relaxed">
                      {alert.description}
                    </p>

                    {alert.warningSigns && alert.warningSigns.length > 0 && (
                      <div className="pt-1 flex flex-wrap gap-1.5">
                        {alert.warningSigns.map((w) => (
                          <span
                            key={w}
                            className="px-2 py-0.5 rounded bg-surface-container-lowest border border-outline-variant text-[11px] font-medium text-on-surface"
                          >
                            {w}
                          </span>
                        ))}
                      </div>
                    )}

                    {alert.precautions && alert.precautions.length > 0 && (
                      <ul className="pt-1 flex flex-col gap-1 text-xs text-primary">
                        {alert.precautions.slice(0, 2).map((p) => (
                          <li key={p}>• {p}</li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <footer className="pt-3 border-t border-outline-variant flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-on-surface-variant">
                      {alert.categoryLabel} · {alert.detected}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.play('radarPing');
                        onNavigate('sandbox', `https://${alert.domain.replace(/\[\.\]/g, '.')}`);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline whitespace-nowrap shrink-0"
                    >
                      <span>Inspect in Sandbox</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </footer>
                </article>
              );
            })}
          </section>
        )}
      </div>
    </AppShell>
  );
};
