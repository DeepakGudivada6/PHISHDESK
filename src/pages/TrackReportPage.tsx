import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  CheckCircle2,
  Clock,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Copy,
  Check,
  RefreshCw,
  LogIn,
  Flag,
  Layers,
  BellRing,
  Paperclip,
} from 'lucide-react';
import { type User } from 'firebase/auth';
import { PageId, ReviewTicket, ScamAlert, TicketVerdict } from '../data/mockData';
import { defangDomain, evaluateRules, normalizeDomain } from '../lib/ruleEngine';
import { AppShell } from '../components/AppShell';
import { ScanProgressBar } from '../components/ScanProgressBar';
import { soundEngine } from '../lib/sounds';

interface TrackReportPageProps {
  onNavigate: (page: PageId, prefillUrl?: string) => void;
  initialTrackingId?: string;
  tickets: ReviewTicket[];
  alerts: ScamAlert[];
  ticketsUsingDb: boolean;
  loading: boolean;
  onRefresh: () => Promise<void>;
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

const STATUS_FILTERS: { id: 'all' | TicketVerdict; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'Pending Review', label: 'Pending' },
  { id: 'Under Investigation', label: 'Investigating' },
  { id: 'Confirmed Scam', label: 'Scam' },
  { id: 'Suspicious', label: 'Suspicious' },
  { id: 'Safe', label: 'Safe' },
  { id: 'Resolved', label: 'Resolved' },
];

function getVerdictStyle(verdict: TicketVerdict) {
  switch (verdict) {
    case 'Safe':
      return {
        text: 'text-primary',
        border: 'border-primary/50',
        bg: 'bg-primary/10',
        Icon: ShieldCheck,
        stepLabel: 'Cleared — No Threat Found',
        percent: 100,
        accent: 'primary' as const,
      };
    case 'Resolved':
      return {
        text: 'text-primary',
        border: 'border-primary/50',
        bg: 'bg-primary/10',
        Icon: CheckCircle2,
        stepLabel: 'Resolved & Closed by Analyst',
        percent: 100,
        accent: 'primary' as const,
      };
    case 'Confirmed Scam':
      return {
        text: 'text-error',
        border: 'border-error/60',
        bg: 'bg-error-container/30',
        Icon: ShieldAlert,
        stepLabel: 'Confirmed Scam — Alert Published',
        percent: 95,
        accent: 'error' as const,
      };
    case 'Suspicious':
      return {
        text: 'text-secondary',
        border: 'border-secondary/60',
        bg: 'bg-secondary-container/20',
        Icon: AlertTriangle,
        stepLabel: 'Flagged Suspicious — Monitoring',
        percent: 80,
        accent: 'secondary' as const,
      };
    case 'Under Investigation':
      return {
        text: 'text-secondary',
        border: 'border-secondary/60',
        bg: 'bg-secondary-container/20',
        Icon: Clock,
        stepLabel: 'Under Active Investigation',
        percent: 60,
        accent: 'secondary' as const,
      };
    default:
      return {
        text: 'text-secondary',
        border: 'border-outline-variant',
        bg: 'bg-surface-container-low',
        Icon: Clock,
        stepLabel: 'Awaiting Analyst Verdict',
        percent: 25,
        accent: 'secondary' as const,
      };
  }
}

export const TrackReportPage: React.FC<TrackReportPageProps> = ({
  onNavigate,
  initialTrackingId,
  tickets,
  alerts,
  ticketsUsingDb,
  loading,
  onRefresh,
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
  const [query, setQuery] = useState(initialTrackingId || '');
  const [statusFilter, setStatusFilter] = useState<'all' | TicketVerdict>('all');
  const [selectedId, setSelectedId] = useState<string>(tickets[0]?.id || '');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshPercent, setRefreshPercent] = useState(0);

  useEffect(() => {
    if (initialTrackingId) {
      setQuery(initialTrackingId);
      const found = tickets.find(
        (t) =>
          (t.trackingCode || t.id).toUpperCase() === initialTrackingId.trim().toUpperCase(),
      );
      if (found) setSelectedId(found.id);
    }
  }, [initialTrackingId, tickets]);

  useEffect(() => {
    if (!tickets.some((t) => t.id === selectedId) && tickets[0]) {
      setSelectedId(tickets[0].id);
    }
  }, [tickets, selectedId]);

  const filteredTickets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tickets.filter((t) => {
      const matchesStatus = statusFilter === 'all' || t.verdict === statusFilter;
      if (!matchesStatus) return false;
      if (!q) return true;
      return (
        (t.trackingCode || t.id).toLowerCase().includes(q) ||
        t.domain.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [tickets, query, statusFilter]);

  const selected =
    tickets.find((t) => t.id === selectedId) ?? filteredTickets[0] ?? null;

  const groupedCount = useMemo(() => {
    if (!selected) return 1;
    const norm = normalizeDomain(selected.domain);
    if (!norm) return 1;
    return tickets.filter((t) => normalizeDomain(t.domain) === norm).length;
  }, [selected, tickets]);

  const matchingAlert = useMemo(() => {
    if (!selected) return null;
    const norm = normalizeDomain(selected.domain);
    if (!norm) return null;
    return alerts.find((a) => normalizeDomain(a.domain) === norm) ?? null;
  }, [selected, alerts]);

  const rulePreview = useMemo(() => {
    if (!selected) return null;
    return evaluateRules(selected.domain, selected.evidenceText);
  }, [selected]);

  const counts = useMemo(
    () => ({
      total: tickets.length,
      pending: tickets.filter((t) => t.verdict === 'Pending Review').length,
      confirmed: tickets.filter((t) => t.verdict === 'Confirmed Scam').length,
      suspicious: tickets.filter((t) => t.verdict === 'Suspicious').length,
      safe: tickets.filter((t) => t.verdict === 'Safe').length,
    }),
    [tickets],
  );

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = query.trim().toUpperCase();
    setLookupError(null);
    if (!cleaned) return;
    soundEngine.play('click');
    const exact = tickets.find(
      (t) =>
        (t.trackingCode || t.id).toUpperCase() === cleaned ||
        t.id.toUpperCase() === cleaned ||
        t.domain.toUpperCase().includes(cleaned),
    );
    if (exact) {
      setSelectedId(exact.id);
      setStatusFilter('all');
      soundEngine.play('safe');
    } else {
      setLookupError(`No report matching "${query.trim()}" was found in your accessible reports.`);
      soundEngine.play('suspicious');
    }
  };

  const handleCopyId = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(code);
      soundEngine.play('copy');
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    setRefreshPercent(20);
    soundEngine.play('radarPing');
    const t = window.setTimeout(() => {
      setRefreshPercent(68);
      soundEngine.play('scanTick');
    }, 180);
    try {
      await onRefresh();
      setRefreshPercent(100);
      soundEngine.play('complete');
    } finally {
      window.clearTimeout(t);
      setRefreshing(false);
      window.setTimeout(() => setRefreshPercent(0), 1200);
    }
  };

  const isResolved = selected
    ? selected.verdict !== 'Pending Review' && selected.verdict !== 'Under Investigation'
    : false;
  const verdictStyle = selected ? getVerdictStyle(selected.verdict) : getVerdictStyle('Pending Review');
  const VerdictIcon = verdictStyle.Icon;

  return (
    <AppShell
      activePage="tracking"
      title="Track Report Status"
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
        label: ticketsUsingDb ? 'Live Status Sync' : 'Sample Status View',
        text: user
          ? isAdmin
            ? 'Viewing all campus reports.'
            : 'Viewing your submitted reports.'
          : 'Sign in to track your saved reports.',
      }}
      headerAction={
        <div className="flex items-center gap-2 shrink-0">
          {user && (
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 min-h-9 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-on-surface hover:border-primary transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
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
            <span className="hidden sm:inline">Submit Report</span>
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-6">
        {/* Status Summary Strip */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-stretch">
          <div className="bg-surface-container border border-outline-variant rounded-md p-4 flex flex-col gap-1">
            <span className="text-xs font-semibold text-on-surface-variant">Total Tracked</span>
            <span className="font-headline text-2xl font-bold text-on-surface tabular-nums">
              {counts.total}
            </span>
          </div>
          <div className="bg-surface-container border border-outline-variant rounded-md p-4 flex flex-col gap-1">
            <span className="text-xs font-semibold text-on-surface-variant">Pending Review</span>
            <span className="font-headline text-2xl font-bold text-secondary tabular-nums">
              {counts.pending}
            </span>
          </div>
          <div className="bg-surface-container border border-outline-variant rounded-md p-4 flex flex-col gap-1">
            <span className="text-xs font-semibold text-on-surface-variant">Confirmed Scams</span>
            <span className="font-headline text-2xl font-bold text-error tabular-nums">
              {counts.confirmed}
            </span>
          </div>
          <div className="bg-surface-container border border-outline-variant rounded-md p-4 flex flex-col gap-1">
            <span className="text-xs font-semibold text-on-surface-variant">Cleared Safe</span>
            <span className="font-headline text-2xl font-bold text-primary tabular-nums">
              {counts.safe}
            </span>
          </div>
        </section>

        {/* Sign-in Prompt for Private Tracking */}
        {!user && (
          <div className="p-4 rounded-md bg-surface-container border border-secondary/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-on-surface">
                Previewing sample report tracking queue
              </p>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Sign in with Google to track your own submitted reports and see real-time analyst verdicts.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                soundEngine.play('click');
                onSignIn();
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign in with Google</span>
            </button>
          </div>
        )}

        {/* Tracking ID Lookup Bar */}
        <section className="bg-surface-container border border-outline-variant rounded-md p-5 flex flex-col gap-3">
          <form onSubmit={handleLookup} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1 flex items-center">
              <Search className="w-4 h-4 text-outline absolute left-3.5 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLookupError(null);
                }}
                placeholder="Enter Tracking ID (e.g. PD-2026-8492), domain, or category..."
                className="w-full rounded bg-surface-container-lowest border border-outline-variant pl-10 pr-4 py-2.5 font-mono text-xs text-on-surface placeholder:text-outline focus:border-primary"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container hover:text-on-primary-container transition-colors whitespace-nowrap shrink-0"
            >
              Track Report
            </button>
          </form>

          {lookupError && (
            <p className="text-xs text-error" role="alert">
              {lookupError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {STATUS_FILTERS.map((f) => {
                const active = statusFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      soundEngine.play('tap');
                      setStatusFilter(f.id);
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
            {query && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('click');
                  setQuery('');
                  setLookupError(null);
                }}
                className="text-xs font-semibold text-primary hover:underline"
              >
                Clear search
              </button>
            )}
          </div>
        </section>

        {/* Live Refresh Progress Bar */}
        {refreshPercent > 0 && (
          <div className="bg-surface-container border border-outline-variant rounded-md p-3.5">
            <ScanProgressBar
              percent={refreshPercent}
              label={refreshPercent < 100 ? 'Syncing latest report statuses...' : 'Report statuses up to date'}
              compact
            />
          </div>
        )}

        {/* Main Split View: Report List + Live Status Timeline */}
        {loading ? (
          <div className="bg-surface-container border border-outline-variant rounded-md p-10 flex flex-col items-center gap-3 text-sm text-on-surface-variant">
            <div className="w-full max-w-sm">
              <ScanProgressBar percent={65} label="Syncing report statuses from Firestore..." />
            </div>
          </div>
        ) : tickets.length === 0 ? (
          <div className="bg-surface-container border border-outline-variant rounded-md p-10 text-center flex flex-col items-center gap-3">
            <p className="text-base font-semibold text-on-surface">No submitted reports to track yet</p>
            <p className="text-sm text-on-surface-variant max-w-md">
              Submit a suspicious campus link or message to receive a Tracking ID and monitor its review status here.
            </p>
            <button
              type="button"
              onClick={() => {
                soundEngine.play('nav');
                onNavigate('reporting');
              }}
              className="px-4 py-2 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container"
            >
              Submit Your First Report
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left List */}
            <section className="lg:col-span-5 flex flex-col gap-2.5">
              <h2 className="text-sm font-semibold text-on-surface-variant">
                {filteredTickets.length} matching report{filteredTickets.length === 1 ? '' : 's'}
              </h2>
              {filteredTickets.length === 0 ? (
                <div className="p-6 rounded-md bg-surface-container border border-outline-variant text-sm text-on-surface-variant">
                  No reports match this search or status filter.
                </div>
              ) : (
                filteredTickets.map((t) => {
                  const code = t.trackingCode || t.id;
                  const active = selected?.id === t.id;
                  const st = getVerdictStyle(t.verdict);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        soundEngine.play('tap');
                        setSelectedId(t.id);
                      }}
                      className={`text-left rounded-md p-4 border transition-colors flex flex-col gap-2 ${
                        active
                          ? 'bg-surface-container-high border-primary'
                          : 'bg-surface-container border-outline-variant hover:border-primary/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-xs">
                        <span className={active ? 'text-primary font-semibold' : 'text-on-surface-variant'}>
                          {code}
                        </span>
                        <span className={`font-semibold ${st.text}`}>{t.verdict} · {st.percent}%</span>
                      </div>
                      <p className="text-sm font-semibold text-on-surface">{t.title}</p>
                      <ScanProgressBar
                        percent={st.percent}
                        label={st.stepLabel}
                        accent={st.accent}
                        compact
                        showPercentBadge={false}
                      />
                      <div className="flex items-center justify-between gap-2 font-mono text-xs text-on-surface-variant">
                        <span className="truncate">{t.domain}</span>
                        <span className="shrink-0">{t.timestamp}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </section>

            {/* Right Status Timeline & Details */}
            {selected && (
              <section className="lg:col-span-7 bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-6">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-outline-variant">
                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-primary font-semibold">
                        {selected.trackingCode || selected.id}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyId(selected.trackingCode || selected.id)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container-high border border-outline-variant text-[11px] font-semibold text-on-surface-variant hover:text-primary"
                      >
                        {copiedId === (selected.trackingCode || selected.id) ? (
                          <>
                            <Check className="w-3 h-3 text-primary" />
                            <span className="text-primary">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                    <h2 className="font-headline text-xl font-bold text-on-surface">
                      {selected.title}
                    </h2>
                    <p className="font-mono text-xs text-on-surface-variant break-all">
                      {defangDomain(selected.domain)} · {selected.category} · Submitted {selected.timestamp}
                    </p>
                  </div>

                  <div
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded border text-xs font-semibold shrink-0 ${verdictStyle.bg} ${verdictStyle.border} ${verdictStyle.text}`}
                  >
                    <VerdictIcon className="w-4 h-4" />
                    <span>{selected.verdict}</span>
                  </div>
                </div>

                {/* Live Report Status Completion Percentage */}
                <div className="p-4 rounded bg-surface-container-lowest border border-outline-variant flex flex-col gap-2">
                  <ScanProgressBar
                    percent={verdictStyle.percent}
                    label={`Tracking Status: ${verdictStyle.stepLabel}`}
                    accent={verdictStyle.accent}
                  />
                </div>

                {/* 3-Step Visual Progress Tracker */}
                <div className="flex flex-col gap-3">
                  <h3 className="text-xs font-semibold text-on-surface-variant">
                    Review Progress Timeline
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded bg-surface-container-lowest border border-primary/50 flex flex-col gap-1">
                      <div className="flex items-center gap-2 text-primary">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span className="font-mono text-[11px] font-semibold">Step 1 · Done</span>
                      </div>
                      <p className="text-xs font-semibold text-on-surface">Submitted &amp; Screened</p>
                      <p className="text-[11px] text-on-surface-variant">
                        Rule risk score: {selected.riskScore}/100
                      </p>
                    </div>

                    <div
                      className={`p-3.5 rounded bg-surface-container-lowest border flex flex-col gap-1 ${
                        isResolved ? 'border-primary/50' : 'border-secondary/60'
                      }`}
                    >
                      <div
                        className={`flex items-center gap-2 ${
                          isResolved ? 'text-primary' : 'text-secondary'
                        }`}
                      >
                        {isResolved ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                        ) : (
                          <Clock className="w-4 h-4 shrink-0" />
                        )}
                        <span className="font-mono text-[11px] font-semibold">
                          Step 2 · {isResolved ? 'Done' : 'Active'}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-on-surface">Analyst Review</p>
                      <p className="text-[11px] text-on-surface-variant">
                        {isResolved ? 'Completed by Campus SOC' : 'Queued for verification'}
                      </p>
                    </div>

                    <div
                      className={`p-3.5 rounded bg-surface-container-lowest border flex flex-col gap-1 ${
                        isResolved ? verdictStyle.border : 'border-outline-variant'
                      }`}
                    >
                      <div
                        className={`flex items-center gap-2 ${
                          isResolved ? verdictStyle.text : 'text-outline'
                        }`}
                      >
                        <VerdictIcon className="w-4 h-4 shrink-0" />
                        <span className="font-mono text-[11px] font-semibold">
                          Step 3 · {isResolved ? 'Final' : 'Pending'}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-on-surface">Final Verdict</p>
                      <p className="text-[11px] text-on-surface-variant">
                        {verdictStyle.stepLabel}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Linked Cluster & Alert Status */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded bg-surface-container-low border border-outline-variant flex items-start gap-2.5">
                    <Layers className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <div className="text-xs">
                      <p className="font-semibold text-on-surface">
                        Same-Link Report Group
                      </p>
                      <p className="text-on-surface-variant mt-0.5">
                        {groupedCount} active report{groupedCount === 1 ? '' : 's'} linked to this domain
                        {selected.priorReports > 0 ? ` (${selected.priorReports} prior logged)` : ''}.
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded bg-surface-container-low border border-outline-variant flex items-start gap-2.5">
                    <BellRing
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        matchingAlert ? 'text-error' : 'text-on-surface-variant'
                      }`}
                    />
                    <div className="text-xs">
                      <p className="font-semibold text-on-surface">Public Alert Board Status</p>
                      <p className="text-on-surface-variant mt-0.5">
                        {matchingAlert
                          ? `Listed as ${matchingAlert.severityLabel}.`
                          : 'Not currently published on the public Alert Board.'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Submitted Evidence & Notes */}
                <div className="flex flex-col gap-3">
                  <div className="p-4 rounded bg-surface-container-lowest border border-outline-variant flex flex-col gap-1.5">
                    <span className="text-xs font-semibold text-on-surface-variant">
                      Submitted Message / Link Evidence
                    </span>
                    <p className="font-mono text-xs text-on-surface leading-relaxed">
                      {selected.evidenceText}
                    </p>
                    {selected.attachmentName && (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-primary pt-1">
                        <Paperclip className="w-3 h-3" />
                        Attached evidence: {selected.attachmentName}
                      </span>
                    )}
                  </div>

                  {rulePreview && (
                    <div className="p-4 rounded bg-surface-container-lowest border border-outline-variant flex flex-col gap-2">
                      <span className="text-xs font-semibold text-on-surface-variant">
                        Triggered Rule-Based Warning Signs ({rulePreview.matches.length})
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {rulePreview.matches.map((m) => (
                          <span
                            key={m.id}
                            className={`px-2.5 py-1 rounded text-[11px] font-semibold border ${
                              m.severity === 'high'
                                ? 'border-error/60 text-error bg-error-container/20'
                                : m.severity === 'medium'
                                  ? 'border-secondary/60 text-secondary bg-secondary-container/20'
                                  : 'border-primary/50 text-primary bg-primary/10'
                            }`}
                          >
                            {m.title}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="p-4 rounded bg-surface-container-low border border-outline-variant flex flex-col gap-1">
                    <span className="text-xs font-semibold text-primary">
                      Reviewer Notes &amp; Next Steps
                    </span>
                    <p className="text-sm text-on-surface leading-relaxed">
                      {selected.reviewerNotes || 'No analyst notes added yet.'}
                    </p>
                    {(selected.reviewedByName || selected.reviewedAt) && (
                      <span className="font-mono text-[11px] text-on-surface-variant pt-1">
                        Reviewed by {selected.reviewedByName || 'Campus Analyst'}
                        {selected.reviewedAt ? ` · ${selected.reviewedAt}` : ''}
                      </span>
                    )}
                  </div>
                </div>

                {matchingAlert && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.play('nav');
                      onNavigate('alerts');
                    }}
                    className="self-start inline-flex items-center gap-1.5 px-4 py-2 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-primary hover:border-primary transition-colors"
                  >
                    <BellRing className="w-3.5 h-3.5" />
                    <span>View on Public Alert Board</span>
                  </button>
                )}
              </section>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
};
