import React, { useMemo } from 'react';
import {
  FileText,
  ShieldAlert,
  AlertTriangle,
  Clock,
  Radar,
  Flag,
  ClipboardCheck,
  GraduationCap,
  ChevronRight,
  SearchCheck,
} from 'lucide-react';
import { type User } from 'firebase/auth';
import { PageId, ReviewTicket, ScamAlert } from '../data/mockData';
import { groupReportsByLink } from '../lib/ruleEngine';
import { AppShell } from '../components/AppShell';
import { soundEngine } from '../lib/sounds';

interface DashboardPageProps {
  onNavigate: (page: PageId) => void;
  alerts: ScamAlert[];
  tickets: ReviewTicket[];
  alertsUsingDb: boolean;
  ticketsUsingDb: boolean;
  pendingCount: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  volume: number;
  onVolumeChange: (v: number) => void;
  user: User | null;
  isAdmin: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  onNavigate,
  alerts,
  tickets,
  alertsUsingDb,
  ticketsUsingDb,
  pendingCount,
  soundEnabled,
  onToggleSound,
  volume,
  onVolumeChange,
  user,
  isAdmin,
  onSignIn,
  onSignOut,
}) => {
  const stats = useMemo(() => {
    const groups = groupReportsByLink(tickets);
    const totalReports = tickets.length + alerts.reduce((s, a) => s + a.reports, 0);
    const confirmedScams =
      alerts.filter((a) => a.severity === 'critical' || a.severity === 'high').length;
    const suspiciousLinks =
      alerts.filter((a) => a.severity === 'medium').length +
      tickets.filter((t) => t.verdict === 'Suspicious').length;
    const pendingReports = tickets.filter(
      (t) => t.verdict === 'Pending Review' || t.verdict === 'Under Investigation',
    ).length;
    const resolvedTickets = tickets.filter(
      (t) =>
        t.verdict === 'Safe' ||
        t.verdict === 'Suspicious' ||
        t.verdict === 'Confirmed Scam' ||
        t.verdict === 'Resolved',
    ).length;
    const resolutionRate =
      tickets.length > 0 ? Math.round((resolvedTickets / tickets.length) * 100) : 0;

    // Live category bars derived from real loaded alerts & tickets
    const catTotals = [
      {
        label: 'Fake Internship',
        count:
          alerts.filter((a) => a.category === 'internship').reduce((s, a) => s + a.reports, 0) +
          tickets.filter((t) => t.category === 'Fake Internship').length,
        color: '#4EDEA3',
      },
      {
        label: 'Tuition / Payment',
        count:
          alerts.filter((a) => a.category === 'tuition').reduce((s, a) => s + a.reports, 0) +
          tickets.filter((t) => t.category === 'Tuition / Payment').length,
        color: '#FFB4AB',
      },
      {
        label: 'SSO Phishing',
        count:
          alerts.filter((a) => a.category === 'phishing').reduce((s, a) => s + a.reports, 0) +
          tickets.filter((t) => t.category === 'SSO Phishing').length,
        color: '#FFB95F',
      },
      {
        label: 'Scholarship',
        count:
          alerts.filter((a) => a.category === 'scholarship').reduce((s, a) => s + a.reports, 0) +
          tickets.filter((t) => t.category === 'Scholarship').length,
        color: '#BBCABF',
      },
    ];
    const maxCat = Math.max(1, ...catTotals.map((c) => c.count));

    return {
      totalReports,
      confirmedScams,
      suspiciousLinks,
      pendingReports,
      resolutionRate,
      linkGroups: groups.length,
      catTotals,
      maxCat,
    };
  }, [alerts, tickets]);

  const handleNav = (page: PageId) => {
    soundEngine.play('nav');
    onNavigate(page);
  };

  return (
    <AppShell
      activePage="dashboard"
      title="Dashboard"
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
        label: alertsUsingDb || ticketsUsingDb ? 'Live Firestore Data' : 'Sample Preview Data',
        text:
          alertsUsingDb || ticketsUsingDb
            ? 'All counts update live from stored alerts and reports.'
            : 'Sign in or seed data to populate live metrics.',
      }}
      headerAction={
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleNav('reporting')}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 min-h-9 rounded bg-surface-container-high text-on-surface border border-outline-variant text-xs font-semibold hover:bg-surface-bright transition-colors whitespace-nowrap shrink-0"
          >
            <Flag className="w-3.5 h-3.5" />
            <span>Report Scam</span>
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.play('radarPing');
              onNavigate('analyzer');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-9 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container hover:text-on-primary-container transition-colors whitespace-nowrap shrink-0"
          >
            <Radar className="w-3.5 h-3.5" />
            <span>Scan Link</span>
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-6">
        {/* Live KPI Summary Grid */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
          <article className="card-hover-lift bg-surface-container border border-outline-variant hover:border-primary/50 rounded-md p-6 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-sm font-semibold text-on-surface-variant">Total Reports</h2>
              <FileText className="w-5 h-5 text-primary shrink-0" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-headline text-3xl font-bold text-on-surface tabular-nums">
                {stats.totalReports.toLocaleString('en-US')}
              </p>
              <span className="font-mono text-xs text-primary tabular-nums">
                {stats.linkGroups} groups
              </span>
            </div>
          </article>

          <article className="card-hover-lift bg-surface-container border border-outline-variant hover:border-error/50 rounded-md p-6 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-sm font-semibold text-on-surface-variant">Confirmed Scams</h2>
              <ShieldAlert className="w-5 h-5 text-error shrink-0" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-headline text-3xl font-bold text-on-surface tabular-nums">
                {stats.confirmedScams.toLocaleString('en-US')}
              </p>
              <span className="font-mono text-xs text-error tabular-nums">Verified alerts</span>
            </div>
          </article>

          <article className="card-hover-lift bg-surface-container border border-outline-variant hover:border-secondary/50 rounded-md p-6 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-sm font-semibold text-on-surface-variant">Suspicious Links</h2>
              <AlertTriangle className="w-5 h-5 text-secondary shrink-0" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-headline text-3xl font-bold text-on-surface tabular-nums">
                {stats.suspiciousLinks.toLocaleString('en-US')}
              </p>
              <span className="font-mono text-xs text-secondary tabular-nums">Under watch</span>
            </div>
          </article>

          <article className="card-hover-lift bg-surface-container border border-outline-variant hover:border-primary/50 rounded-md p-6 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-sm font-semibold text-on-surface-variant">Pending Reports</h2>
              <Clock className="w-5 h-5 text-primary shrink-0" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-headline text-3xl font-bold text-on-surface tabular-nums">
                {stats.pendingReports.toLocaleString('en-US')}
              </p>
              <span className="font-mono text-xs text-primary tabular-nums">
                {stats.resolutionRate}% resolved
              </span>
            </div>
          </article>
        </section>

        {/* Live Category Activity Chart + Quick Actions */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8 bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-on-surface">
                  Stored Scam Activity by Category
                </h2>
                <p className="text-sm text-on-surface-variant">
                  Computed directly from current alerts ({alerts.length}) and triage queue ({tickets.length})
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleNav('analytics')}
                className="text-xs font-semibold text-primary hover:underline whitespace-nowrap shrink-0"
              >
                Full Trend Dashboard
              </button>
            </div>

            <div className="w-full bg-surface-container-lowest border border-outline-variant rounded p-5">
              <svg viewBox="0 0 640 210" className="w-full h-auto" role="img" aria-label="Live scam category distribution bar chart">
                <line x1="40" y1="30" x2="620" y2="30" stroke="#3C4A42" strokeDasharray="3 3" strokeWidth="1" />
                <line x1="40" y1="80" x2="620" y2="80" stroke="#3C4A42" strokeDasharray="3 3" strokeWidth="1" />
                <line x1="40" y1="130" x2="620" y2="130" stroke="#3C4A42" strokeDasharray="3 3" strokeWidth="1" />
                <line x1="40" y1="175" x2="620" y2="175" stroke="#3C4A42" strokeWidth="1" />
                {stats.catTotals.map((cat, idx) => {
                  const barHeight = Math.max(cat.count > 0 ? 12 : 2, Math.round((cat.count / stats.maxCat) * 135));
                  const x = 80 + idx * 140;
                  return (
                    <g key={cat.label}>
                      <rect
                        x={x}
                        y={175 - barHeight}
                        width="72"
                        height={barHeight}
                        rx="4"
                        fill={cat.color}
                        style={{ transition: 'y 320ms ease, height 320ms ease' }}
                      />
                      <text
                        x={x + 36}
                        y={168 - barHeight}
                        fill="#DFE2EB"
                        textAnchor="middle"
                        fontFamily="Source Code Pro, monospace"
                        fontSize="12"
                      >
                        {cat.count}
                      </text>
                      <text
                        x={x + 36}
                        y={196}
                        fill="#BBCABF"
                        textAnchor="middle"
                        fontFamily="Source Code Pro, monospace"
                        fontSize="11"
                      >
                        {cat.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-outline-variant mt-2 text-xs font-mono text-on-surface-variant">
                <span>Source: {alertsUsingDb || ticketsUsingDb ? 'Firestore Live Collections' : 'Starter Preview Dataset'}</span>
                <span>Resolution Rate: {stats.resolutionRate}%</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h2 className="text-lg font-semibold text-on-surface">Quick Actions</h2>
              <p className="text-sm text-on-surface-variant">
                Jump straight into threat inspection or community defense.
              </p>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => handleNav('analyzer')}
                className="flex items-center justify-between p-3.5 rounded bg-surface-container-high border border-outline-variant hover:border-primary transition-colors text-left"
              >
                <span className="flex items-center gap-2.5 text-sm font-semibold text-on-surface">
                  <Radar className="w-4 h-4 text-primary shrink-0" />
                  Analyze Link / Message
                </span>
                <ChevronRight className="w-4 h-4 text-on-surface-variant shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => handleNav('reporting')}
                className="flex items-center justify-between p-3.5 rounded bg-surface-container-high border border-outline-variant hover:border-primary transition-colors text-left"
              >
                <span className="flex items-center gap-2.5 text-sm font-semibold text-on-surface">
                  <Flag className="w-4 h-4 text-secondary shrink-0" />
                  Submit Incident Report
                </span>
                <ChevronRight className="w-4 h-4 text-on-surface-variant shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => handleNav('tracking')}
                className="flex items-center justify-between p-3.5 rounded bg-surface-container-high border border-outline-variant hover:border-primary transition-colors text-left"
              >
                <span className="flex items-center gap-2.5 text-sm font-semibold text-on-surface">
                  <SearchCheck className="w-4 h-4 text-primary shrink-0" />
                  Track Report Status
                </span>
                <ChevronRight className="w-4 h-4 text-on-surface-variant shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => handleNav('admin')}
                className="flex items-center justify-between p-3.5 rounded bg-surface-container-high border border-outline-variant hover:border-primary transition-colors text-left"
              >
                <span className="flex items-center gap-2.5 text-sm font-semibold text-on-surface">
                  <ClipboardCheck className="w-4 h-4 text-error shrink-0" />
                  Triage Pending Queue ({pendingCount})
                </span>
                <ChevronRight className="w-4 h-4 text-on-surface-variant shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => handleNav('awareness')}
                className="flex items-center justify-between p-3.5 rounded bg-surface-container-high border border-outline-variant hover:border-primary transition-colors text-left"
              >
                <span className="flex items-center gap-2.5 text-sm font-semibold text-on-surface">
                  <GraduationCap className="w-4 h-4 text-primary shrink-0" />
                  Take Awareness Quiz
                </span>
                <ChevronRight className="w-4 h-4 text-on-surface-variant shrink-0" />
              </button>
            </div>
          </div>
        </section>

        {/* Recent Alerts Table */}
        <section className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-on-surface">Recent Campus Scam Alerts</h2>
              <p className="text-sm text-on-surface-variant">
                Latest threats reviewed and published by campus analysts
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleNav('alerts')}
              className="text-sm font-semibold text-primary hover:underline whitespace-nowrap shrink-0"
            >
              View All Alerts
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-outline-variant text-xs font-semibold text-on-surface-variant">
                  <th className="py-2.5 pr-4">Alert Title</th>
                  <th className="py-2.5 pr-4">Category</th>
                  <th className="py-2.5 pr-4">Observed Domain</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Reports</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant text-sm">
                {alerts.slice(0, 6).map((alert) => (
                  <tr key={alert.id} className="hover:bg-surface-container-low/60 transition-colors">
                    <td className="py-3.5 pr-4 font-semibold text-on-surface whitespace-nowrap">
                      {alert.title}
                    </td>
                    <td className="py-3.5 pr-4 text-on-surface-variant whitespace-nowrap">
                      {alert.categoryLabel}
                    </td>
                    <td
                      className={`py-3.5 pr-4 font-mono text-xs whitespace-nowrap ${
                        alert.severity === 'medium' ? 'text-secondary' : 'text-error'
                      }`}
                    >
                      {alert.domain}
                    </td>
                    <td
                      className={`py-3.5 pr-4 font-semibold text-xs whitespace-nowrap ${
                        alert.severity === 'medium' ? 'text-secondary' : 'text-error'
                      }`}
                    >
                      {alert.severity === 'medium' ? 'Suspicious' : 'Verified Scam'}
                    </td>
                    <td className="py-3.5 font-mono text-xs text-primary tabular-nums text-right whitespace-nowrap">
                      {alert.reports}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
};
