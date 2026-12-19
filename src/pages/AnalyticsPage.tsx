import React, { useMemo, useState } from 'react';
import { type User } from 'firebase/auth';
import { PageId, ReviewTicket, ScamAlert } from '../data/mockData';
import { groupReportsByLink } from '../lib/ruleEngine';
import { AppShell } from '../components/AppShell';
import { soundEngine } from '../lib/sounds';

interface AnalyticsPageProps {
  onNavigate: (page: PageId) => void;
  alerts: ScamAlert[];
  tickets: ReviewTicket[];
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

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function buildTimeSeries(
  period: 'weekly' | 'monthly',
  alerts: ScamAlert[],
  tickets: ReviewTicket[]
) {
  const now = new Date();
  const buckets: { label: string; count: number; start: number; end: number }[] = [];

  if (period === 'weekly') {
    for (let i = 6; i >= 0; i--) {
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i * 7, 23, 59, 59, 999);
      const start = new Date(end.getTime() - 7 * 24 * 60 * 60 * 1000 + 1);
      buckets.push({
        label: `W-${i === 0 ? '0' : i}`,
        count: 0,
        start: start.getTime(),
        end: end.getTime(),
      });
    }
  } else {
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
      buckets.push({
        label: MONTH_NAMES[d.getMonth()],
        count: 0,
        start: d.getTime(),
        end: end.getTime(),
      });
    }
  }

  let undatedTotal = 0;
  for (const t of tickets) {
    if (t.createdAtMs) {
      const b = buckets.find((x) => t.createdAtMs! >= x.start && t.createdAtMs! <= x.end);
      if (b) b.count += 1;
    } else {
      undatedTotal += 1;
    }
  }
  for (const a of alerts) {
    if (a.confirmedAtMs) {
      const b = buckets.find((x) => a.confirmedAtMs! >= x.start && a.confirmedAtMs! <= x.end);
      if (b) b.count += a.reports;
    } else {
      undatedTotal += a.reports;
    }
  }

  if (buckets.every((b) => b.count === 0) && undatedTotal > 0) {
    buckets[buckets.length - 1].count = undatedTotal;
  }

  const maxCount = Math.max(1, ...buckets.map((b) => b.count));
  return {
    title: period === 'weekly' ? 'Weekly Scam Report Volume' : 'Monthly Scam Report Volume',
    maxCount,
    hasTimestampedData: buckets.some((b) => b.count > 0) && undatedTotal === 0,
    points: buckets.map((b) => {
      const ratio = b.count / maxCount;
      const h = b.count === 0 ? 4 : Math.max(16, Math.round(ratio * 136));
      const color = ratio >= 0.75 ? '#FFB4AB' : ratio >= 0.4 ? '#FFB95F' : '#4EDEA3';
      return { label: b.label, count: b.count, h, color };
    }),
  };
}

export const AnalyticsPage: React.FC<AnalyticsPageProps> = ({
  onNavigate,
  alerts,
  tickets,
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
  const [period, setPeriod] = useState<'weekly' | 'monthly'>('weekly');
  const current = useMemo(() => buildTimeSeries(period, alerts, tickets), [period, alerts, tickets]);

  const liveStats = useMemo(() => {
    const groups = groupReportsByLink(tickets);
    const totalAlertsReports = alerts.reduce((sum, a) => sum + a.reports, 0);
    const confirmedAlerts = alerts.filter((a) => a.severity === 'critical' || a.severity === 'high').length;
    const suspiciousAlerts = alerts.filter((a) => a.severity === 'medium').length;

    const counts: Record<string, number> = {
      'Fake Internship': 0,
      'Tuition / Payment': 0,
      'SSO Phishing': 0,
      Scholarship: 0,
    };

    for (const a of alerts) {
      if (a.category === 'internship') counts['Fake Internship'] += a.reports;
      else if (a.category === 'tuition') counts['Tuition / Payment'] += a.reports;
      else if (a.category === 'scholarship') counts.Scholarship += a.reports;
      else counts['SSO Phishing'] += a.reports;
    }
    for (const t of tickets) {
      if (t.category in counts) counts[t.category] += 1;
      else counts['SSO Phishing'] += 1;
    }

    const totalCat = Math.max(1, Object.values(counts).reduce((a, b) => a + b, 0));
    const categories = [
      {
        label: 'Fake Internships & Jobs',
        pct: Math.round((counts['Fake Internship'] / totalCat) * 100),
        count: counts['Fake Internship'],
        color: 'bg-primary',
        text: 'text-primary',
      },
      {
        label: 'Tuition & Housing Payment',
        pct: Math.round((counts['Tuition / Payment'] / totalCat) * 100),
        count: counts['Tuition / Payment'],
        color: 'bg-error',
        text: 'text-error',
      },
      {
        label: 'Campus SSO Phishing',
        pct: Math.round((counts['SSO Phishing'] / totalCat) * 100),
        count: counts['SSO Phishing'],
        color: 'bg-secondary',
        text: 'text-secondary',
      },
      {
        label: 'Scholarship Fee Traps',
        pct: Math.round((counts.Scholarship / totalCat) * 100),
        count: counts.Scholarship,
        color: 'bg-outline',
        text: 'text-on-surface-variant',
      },
    ];

    const verdictCounts = {
      pending: tickets.filter((t) => t.verdict === 'Pending Review').length,
      investigating: tickets.filter((t) => t.verdict === 'Under Investigation').length,
      safe: tickets.filter((t) => t.verdict === 'Safe').length,
      suspicious: tickets.filter((t) => t.verdict === 'Suspicious').length,
      scam: tickets.filter((t) => t.verdict === 'Confirmed Scam').length,
      resolved: tickets.filter((t) => t.verdict === 'Resolved').length,
    };

    const resolvedTotal =
      verdictCounts.safe + verdictCounts.suspicious + verdictCounts.scam + verdictCounts.resolved;
    const resolutionRate =
      tickets.length > 0 ? `${Math.round((resolvedTotal / tickets.length) * 100)}%` : '0%';

    const topDomains = [...alerts]
      .sort((a, b) => b.reports - a.reports)
      .slice(0, 5);

    const duplicateRate =
      tickets.length > 0
        ? `${Math.round(((tickets.length - groups.length) / tickets.length) * 100)}%`
        : '0%';

    return {
      totalAlertsReports,
      confirmedAlerts,
      suspiciousAlerts,
      categories,
      verdictCounts,
      resolvedTotal,
      resolutionRate,
      topDomains,
      linkGroups: groups.length,
      duplicateRate,
    };
  }, [alerts, tickets]);

  return (
    <AppShell
      activePage="analytics"
      title="Trend Dashboard & Analytics"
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
        label: 'Live Trend Telemetry',
        text: `${alerts.length} alerts · ${tickets.length} reports tracked`,
      }}
      headerAction={
        <div className="flex items-center gap-1 p-1 bg-surface-container-low rounded-md border border-outline-variant shrink-0">
          {(['weekly', 'monthly'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                soundEngine.play('click');
                setPeriod(p);
              }}
              className={`px-3 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                period === p
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {p === 'weekly' ? 'Weekly' : 'Monthly'}
            </button>
          ))}
        </div>
      }
    >
      <div className="flex flex-col gap-6">
        <section className="grid grid-cols-1 md:grid-cols-4 gap-4 items-stretch">
          <article className="bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-1">
            <span className="text-xs font-semibold text-on-surface-variant">
              Reported incidents
            </span>
            <span className="font-headline text-3xl font-bold text-primary tabular-nums">
              {liveStats.totalAlertsReports + tickets.length}
            </span>
            <span className="font-mono text-xs text-on-surface-variant">
              Across {liveStats.linkGroups} grouped links
            </span>
          </article>
          <article className="bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-1">
            <span className="text-xs font-semibold text-on-surface-variant">
              Confirmed scam alerts
            </span>
            <span className="font-headline text-3xl font-bold text-error tabular-nums">
              {liveStats.confirmedAlerts}
            </span>
            <span className="font-mono text-xs text-on-surface-variant">
              {liveStats.suspiciousAlerts} suspicious alert{liveStats.suspiciousAlerts === 1 ? '' : 's'}
            </span>
          </article>
          <article className="bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-1">
            <span className="text-xs font-semibold text-on-surface-variant">
              Duplicate cluster rate
            </span>
            <span className="font-headline text-3xl font-bold text-secondary tabular-nums">
              {liveStats.duplicateRate}
            </span>
            <span className="font-mono text-xs text-on-surface-variant">
              Same-link queue grouping
            </span>
          </article>
          <article className="bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-1">
            <span className="text-xs font-semibold text-on-surface-variant">
              Queue resolution rate
            </span>
            <span className="font-headline text-3xl font-bold text-on-surface tabular-nums">
              {liveStats.resolutionRate}
            </span>
            <span className="font-mono text-xs text-primary">
              {liveStats.resolvedTotal} of {tickets.length} reports reviewed
            </span>
          </article>
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-4">
            <div>
              <h2 className="text-lg font-semibold text-on-surface">{current.title}</h2>
              <p className="text-sm text-on-surface-variant mt-0.5">
                Computed from stored report and alert timestamps (undated records grouped in current bucket)
              </p>
            </div>
            <div className="bg-surface-container-lowest border border-outline-variant rounded p-4">
              <svg viewBox="0 0 560 205" className="w-full h-auto" role="img" aria-label={current.title}>
                <line x1="30" y1="170" x2="540" y2="170" stroke="#3C4A42" strokeWidth="1" />
                {current.points.map((b, i) => (
                  <g key={b.label}>
                    <rect
                      x={48 + i * 72}
                      y={170 - b.h}
                      width="38"
                      height={b.h}
                      rx="3"
                      fill={b.color}
                      style={{ transition: 'y 280ms ease, height 280ms ease' }}
                    />
                    <text
                      x={67 + i * 72}
                      y={164 - b.h}
                      textAnchor="middle"
                      fill="#DFE2EB"
                      fontFamily="Source Code Pro, monospace"
                      fontSize="10"
                    >
                      {b.count}
                    </text>
                  </g>
                ))}
                <g fill="#BBCABF" fontFamily="Source Code Pro, monospace" fontSize="11">
                  {current.points.map((b, i) => (
                    <text key={b.label} x={67 + i * 72} y={190} textAnchor="middle">
                      {b.label}
                    </text>
                  ))}
                </g>
              </svg>
            </div>
          </div>

          <div className="lg:col-span-5 bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-4">
            <div>
              <h2 className="text-lg font-semibold text-on-surface">Live Category Breakdown</h2>
              <p className="text-sm text-on-surface-variant mt-0.5">
                Calculated from current alerts and report queue
              </p>
            </div>

            <div className="flex flex-col gap-4 mt-1">
              {liveStats.categories.map((cat) => (
                <div key={cat.label} className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-sm">
                    <span className="text-on-surface">{cat.label}</span>
                    <span className={`font-mono tabular-nums ${cat.text}`}>
                      {cat.pct}% ({cat.count})
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-surface-container-lowest overflow-hidden">
                    <div
                      className={`h-full rounded-full ${cat.color} transition-all duration-300`}
                      style={{ width: `${Math.max(cat.count > 0 ? 4 : 0, cat.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Verdict Distribution & Top Targeted Domains */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-4">
            <h2 className="text-lg font-semibold text-on-surface">Queue Verdict Breakdown</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="p-4 rounded bg-surface-container-lowest border border-outline-variant">
                <p className="text-xs text-on-surface-variant">Pending Review</p>
                <p className="font-headline text-2xl font-bold text-secondary tabular-nums mt-1">
                  {liveStats.verdictCounts.pending}
                </p>
              </div>
              <div className="p-4 rounded bg-surface-container-lowest border border-outline-variant">
                <p className="text-xs text-on-surface-variant">Under Investigation</p>
                <p className="font-headline text-2xl font-bold text-secondary tabular-nums mt-1">
                  {liveStats.verdictCounts.investigating}
                </p>
              </div>
              <div className="p-4 rounded bg-surface-container-lowest border border-outline-variant">
                <p className="text-xs text-on-surface-variant">Confirmed Scam</p>
                <p className="font-headline text-2xl font-bold text-error tabular-nums mt-1">
                  {liveStats.verdictCounts.scam}
                </p>
              </div>
              <div className="p-4 rounded bg-surface-container-lowest border border-outline-variant">
                <p className="text-xs text-on-surface-variant">Suspicious</p>
                <p className="font-headline text-2xl font-bold text-secondary tabular-nums mt-1">
                  {liveStats.verdictCounts.suspicious}
                </p>
              </div>
              <div className="p-4 rounded bg-surface-container-lowest border border-outline-variant">
                <p className="text-xs text-on-surface-variant">Marked Safe</p>
                <p className="font-headline text-2xl font-bold text-primary tabular-nums mt-1">
                  {liveStats.verdictCounts.safe}
                </p>
              </div>
              <div className="p-4 rounded bg-surface-container-lowest border border-outline-variant">
                <p className="text-xs text-on-surface-variant">Resolved</p>
                <p className="font-headline text-2xl font-bold text-primary tabular-nums mt-1">
                  {liveStats.verdictCounts.resolved}
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-4">
            <h2 className="text-lg font-semibold text-on-surface">Top Reported Scam Domains</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant text-xs font-semibold text-on-surface-variant">
                    <th className="py-2 pr-4">Domain</th>
                    <th className="py-2 pr-4">Category</th>
                    <th className="py-2 pr-4">Severity</th>
                    <th className="py-2 text-right">Reports</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant text-sm">
                  {liveStats.topDomains.map((d) => (
                    <tr key={d.id}>
                      <td className="py-2.5 pr-4 font-mono text-xs text-error whitespace-nowrap">
                        {d.domain}
                      </td>
                      <td className="py-2.5 pr-4 text-on-surface-variant whitespace-nowrap">
                        {d.categoryLabel}
                      </td>
                      <td className="py-2.5 pr-4 text-xs font-semibold whitespace-nowrap">
                        <span className={d.severity === 'medium' ? 'text-secondary' : 'text-error'}>
                          {d.severity === 'medium' ? 'Suspicious' : 'Confirmed Scam'}
                        </span>
                      </td>
                      <td className="py-2.5 font-mono text-xs text-primary tabular-nums text-right whitespace-nowrap">
                        {d.reports}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
};
