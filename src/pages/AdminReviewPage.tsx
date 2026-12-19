import React, { useState, useEffect, useMemo } from 'react';
import {
  Copy,
  MessageSquareWarning,
  Database,
  LogIn,
  Layers,
  List,
  ShieldAlert,
  AlertTriangle,
  ShieldCheck,
  Paperclip,
} from 'lucide-react';
import { type User } from 'firebase/auth';
import { PageId, ReviewTicket, TicketVerdict } from '../data/mockData';
import { evaluateRules, groupReportsByLink, type ReportGroup } from '../lib/ruleEngine';
import { AppShell } from '../components/AppShell';
import { soundEngine } from '../lib/sounds';

interface AdminReviewPageProps {
  onNavigate: (page: PageId) => void;
  tickets: ReviewTicket[];
  ticketsUsingDb: boolean;
  loading: boolean;
  onAssignVerdict: (ticketId: string, verdict: TicketVerdict, notes: string) => Promise<void>;
  onAssignGroupVerdict: (
    groupKey: string,
    groupTickets: ReviewTicket[],
    verdict: TicketVerdict,
    notes: string,
  ) => Promise<void>;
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

function verdictTextClass(verdict: string) {
  if (verdict === 'Safe' || verdict === 'Resolved') return 'text-primary';
  if (verdict === 'Confirmed Scam') return 'text-error';
  if (verdict === 'Suspicious' || verdict === 'Under Investigation' || verdict === 'Mixed Verdicts')
    return 'text-secondary';
  return 'text-outline';
}

export const AdminReviewPage: React.FC<AdminReviewPageProps> = ({
  onNavigate,
  tickets,
  ticketsUsingDb,
  loading,
  onAssignVerdict,
  onAssignGroupVerdict,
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
  const [viewMode, setViewMode] = useState<'grouped' | 'list'>('grouped');
  const [selectedId, setSelectedId] = useState(tickets[0]?.id ?? '');
  const [selectedGroupKey, setSelectedGroupKey] = useState('');
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [updating, setUpdating] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const groups = useMemo(() => groupReportsByLink(tickets), [tickets]);

  useEffect(() => {
    if (!tickets.some((t) => t.id === selectedId) && tickets[0]) {
      setSelectedId(tickets[0].id);
    }
  }, [tickets, selectedId]);

  useEffect(() => {
    if (!groups.some((g) => g.key === selectedGroupKey) && groups[0]) {
      setSelectedGroupKey(groups[0].key);
    }
  }, [groups, selectedGroupKey]);

  const activeGroup: ReportGroup | undefined =
    groups.find((g) => g.key === selectedGroupKey) ?? groups[0];
  const selected =
    tickets.find((t) => t.id === selectedId) ??
    (viewMode === 'grouped' ? activeGroup?.tickets[0] : tickets[0]);

  const pendingCount = tickets.filter(
    (t) => t.verdict === 'Pending Review' || t.verdict === 'Under Investigation',
  ).length;
  const currentNotes = selected ? (notesDraft[selected.id] ?? selected.reviewerNotes) : '';
  const selectedRules = useMemo(
    () => (selected ? evaluateRules(selected.domain, selected.evidenceText) : null),
    [selected],
  );

  const handleVerdict = async (verdict: TicketVerdict) => {
    if (!selected) return;
    setFeedback(null);
    setUpdating(true);
    try {
      await onAssignVerdict(selected.id, verdict, currentNotes);
      setFeedback(`Updated ${selected.trackingCode || selected.id} to ${verdict}.`);
      soundEngine.play(
        verdict === 'Safe' ? 'safe' : verdict === 'Suspicious' ? 'suspicious' : 'alert',
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to update verdict.');
      soundEngine.play('suspicious');
    } finally {
      setUpdating(false);
    }
  };

  const handleGroupVerdict = async (verdict: TicketVerdict) => {
    if (!activeGroup) return;
    setFeedback(null);
    setUpdating(true);
    try {
      await onAssignGroupVerdict(
        activeGroup.key,
        activeGroup.tickets,
        verdict,
        currentNotes || `Group verdict (${verdict}) applied across ${activeGroup.tickets.length} matching reports.`,
      );
      setFeedback(
        `Applied "${verdict}" to all ${activeGroup.tickets.length} report(s) for ${activeGroup.displayDomain}.`,
      );
      soundEngine.play(
        verdict === 'Safe' ? 'safe' : verdict === 'Suspicious' ? 'suspicious' : 'alert',
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to update group verdict.');
      soundEngine.play('suspicious');
    } finally {
      setUpdating(false);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    setFeedback(null);
    try {
      await onSeedStarterData();
      setFeedback('Starter campus alerts and reports saved to Firestore.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to seed database.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <AppShell
      activePage="admin"
      title="Admin Review Dashboard"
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
        label: ticketsUsingDb ? 'Live Firestore Queue' : 'Analyst Queue',
        text: `${groups.length} link group${groups.length === 1 ? '' : 's'} · ${pendingCount} pending.`,
        accent: 'secondary',
      }}
      headerAction={
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden sm:flex items-center gap-1 p-1 bg-surface-container-low rounded-md border border-outline-variant">
            <button
              type="button"
              onClick={() => {
                soundEngine.play('click');
                setViewMode('grouped');
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'grouped'
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Grouped</span>
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.play('click');
                setViewMode('list');
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'list'
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>All</span>
            </button>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={handleSeed}
              disabled={seeding}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 min-h-9 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-primary hover:border-primary transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <Database className="w-3.5 h-3.5" />
              <span>{seeding ? 'Seeding...' : 'Seed Sample Queue'}</span>
            </button>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {!user && (
          <div className="p-4 rounded-md bg-surface-container border border-secondary/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-on-surface">
              Sign in with Google to view your submitted reports or manage the analyst triage queue.
            </p>
            <button
              type="button"
              onClick={() => {
                soundEngine.play('click');
                onSignIn();
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign in</span>
            </button>
          </div>
        )}

        {feedback && (
          <div className="p-3.5 rounded bg-surface-container border border-outline-variant text-sm text-primary">
            {feedback}
          </div>
        )}

        {loading ? (
          <div className="bg-surface-container border border-outline-variant rounded-md p-10 text-center text-sm text-on-surface-variant">
            Loading triage queue from Firestore...
          </div>
        ) : tickets.length === 0 ? (
          <div className="bg-surface-container border border-outline-variant rounded-md p-10 text-center flex flex-col items-center gap-3">
            <p className="text-base font-semibold text-on-surface">No reports in queue yet</p>
            <p className="text-sm text-on-surface-variant max-w-md">
              {isAdmin
                ? 'Load the starter campus reports into Firestore or wait for new student submissions.'
                : 'Reports you submit from the Scam Reporting page will appear here.'}
            </p>
            <div className="flex flex-wrap gap-2">
              {isAdmin && (
                <button
                  type="button"
                  onClick={handleSeed}
                  disabled={seeding}
                  className="px-4 py-2 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container"
                >
                  {seeding ? 'Seeding...' : 'Seed Sample Reports'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('nav');
                  onNavigate('reporting');
                }}
                className="px-4 py-2 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-on-surface hover:border-primary"
              >
                Submit a Report
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Grouped by Link OR Individual List */}
            <section className="lg:col-span-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-on-surface">
                  {viewMode === 'grouped'
                    ? `Grouped by Link (${groups.length})`
                    : isAdmin
                      ? `All Reports (${tickets.length})`
                      : `Your Reports (${tickets.length})`}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('click');
                    setViewMode((v) => (v === 'grouped' ? 'list' : 'grouped'));
                  }}
                  className="sm:hidden text-xs font-semibold text-primary"
                >
                  {viewMode === 'grouped' ? 'Show All' : 'Group by Link'}
                </button>
              </div>

              <div className="flex flex-col gap-2.5">
                {viewMode === 'grouped'
                  ? groups.map((group) => {
                      const active = activeGroup?.key === group.key;
                      const riskColor = group.highestRisk >= 60 ? 'text-error' : 'text-secondary';
                      return (
                        <button
                          key={group.key}
                          type="button"
                          onClick={() => {
                            soundEngine.play('click');
                            setSelectedGroupKey(group.key);
                            if (group.tickets[0]) setSelectedId(group.tickets[0].id);
                          }}
                          className={`text-left rounded-md p-4 border transition-colors flex flex-col gap-1.5 ${
                            active
                              ? 'bg-surface-container-high border-primary'
                              : 'bg-surface-container border-outline-variant hover:border-primary/60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 font-mono text-xs">
                            <span className="text-primary font-semibold">
                              {group.tickets.length} report{group.tickets.length === 1 ? '' : 's'}
                            </span>
                            <span className={`tabular-nums ${riskColor}`}>
                              Max Risk: {group.highestRisk}/100
                            </span>
                          </div>
                          <p className="font-mono text-sm font-semibold text-on-surface truncate">
                            {group.displayDomain}
                          </p>
                          <div className="flex items-center justify-between gap-2 text-xs text-on-surface-variant">
                            <span className="truncate">{group.categories.join(', ')}</span>
                            <span className={`font-semibold shrink-0 ${verdictTextClass(group.summaryVerdict)}`}>
                              {group.summaryVerdict}
                            </span>
                          </div>
                        </button>
                      );
                    })
                  : tickets.map((ticket) => {
                      const active = selected?.id === ticket.id;
                      const riskColor = ticket.riskScore >= 60 ? 'text-error' : 'text-secondary';
                      return (
                        <button
                          key={ticket.id}
                          type="button"
                          onClick={() => {
                            soundEngine.play('click');
                            setSelectedId(ticket.id);
                          }}
                          className={`text-left rounded-md p-4 border transition-colors flex flex-col gap-1.5 ${
                            active
                              ? 'bg-surface-container-high border-primary'
                              : 'bg-surface-container border-outline-variant hover:border-primary/60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 font-mono text-xs">
                            <span className={active ? 'text-primary' : 'text-on-surface-variant'}>
                              {ticket.trackingCode || ticket.id}
                            </span>
                            <span className={`tabular-nums ${riskColor}`}>
                              Risk: {ticket.riskScore}/100
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-on-surface">{ticket.title}</p>
                          <div className="flex items-center justify-between gap-2 font-mono text-xs text-on-surface-variant">
                            <span className="truncate">{ticket.domain}</span>
                            <span className={`shrink-0 font-semibold ${verdictTextClass(ticket.verdict)}`}>
                              {ticket.verdict}
                            </span>
                          </div>
                        </button>
                      );
                    })}
              </div>
            </section>

            {/* Right: Inspector */}
            {selected && (
              <section className="lg:col-span-7 bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-outline-variant">
                  <div>
                    <span className="font-mono text-xs text-primary">
                      Ticket {selected.trackingCode || selected.id}
                    </span>
                    <h2 className="text-lg font-semibold text-on-surface mt-0.5">
                      {selected.title}
                    </h2>
                  </div>
                  <span className={`text-xs font-semibold ${verdictTextClass(selected.verdict)}`}>
                    {selected.verdict}
                  </span>
                </div>

                {/* Reports Sharing This Same Link */}
                {viewMode === 'grouped' && activeGroup && activeGroup.tickets.length > 1 && (
                  <div className="p-4 rounded bg-surface-container-low border border-secondary/60 flex flex-col gap-2.5">
                    <div className="flex items-start gap-2.5">
                      <Copy className="w-4 h-4 text-secondary shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-semibold text-on-surface">
                          {activeGroup.tickets.length} Reports Grouped on{' '}
                          <span className="font-mono text-xs text-secondary">{activeGroup.displayDomain}</span>
                        </p>
                        <p className="text-xs text-on-surface-variant mt-0.5">
                          Select any report in this group to inspect evidence, or apply a verdict to the entire group below.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeGroup.tickets.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            soundEngine.play('click');
                            setSelectedId(t.id);
                          }}
                          className={`px-2.5 py-1 rounded font-mono text-[11px] border transition-colors ${
                            selected.id === t.id
                              ? 'bg-primary text-on-primary border-primary'
                              : 'bg-surface-container-lowest border-outline-variant text-on-surface-variant hover:text-on-surface'
                          }`}
                        >
                          {t.trackingCode || t.id}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {viewMode === 'list' && (selected.priorReports > 0 || selected.duplicateMatch > 0) && (
                  <div className="p-4 rounded bg-surface-container-low border border-secondary/60 flex items-start gap-3">
                    <Copy className="w-5 h-5 text-secondary shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-semibold text-on-surface">
                        Duplicate Cluster Detected ({selected.duplicateMatch}% Match)
                      </p>
                      <p className="text-sm text-on-surface-variant mt-0.5">
                        Matches {selected.priorReports} prior report{selected.priorReports === 1 ? '' : 's'} targeting{' '}
                        <span className="font-mono text-xs text-on-surface">{selected.domain}</span>.
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
                  <div className="sm:col-span-5 rounded-md overflow-hidden border border-outline-variant bg-surface-container-lowest">
                    <div className="p-4 flex flex-col justify-between gap-4 min-h-[220px] bg-gradient-to-b from-[#131820] to-[#0A0E14]">
                      <div className="flex items-center justify-between border-b border-outline-variant pb-2">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-on-surface-variant">
                          <MessageSquareWarning className="w-3.5 h-3.5 text-secondary" />
                          Submitted Evidence
                        </span>
                        <span className="font-mono text-[11px] text-outline">
                          {selected.timestamp}
                        </span>
                      </div>
                      <div className="flex flex-col gap-2">
                        <p className="font-mono text-[11px] text-on-surface-variant">
                          From: {selected.sender}
                        </p>
                        <div className="rounded-lg bg-surface-container-high border border-outline-variant p-3 text-xs text-on-surface leading-relaxed">
                          {selected.evidenceText}
                        </div>
                        {selected.attachmentName && (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-primary">
                            <Paperclip className="w-3 h-3" />
                            {selected.attachmentName}
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-[11px] text-error break-all">
                        Link: {selected.domain}
                      </p>
                    </div>
                  </div>

                  <div className="sm:col-span-7 flex flex-col gap-3">
                    {selectedRules && (
                      <div className="p-3.5 rounded bg-surface-container-lowest border border-outline-variant flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-on-surface-variant">
                            Rule-Based Warning Signs
                          </span>
                          <span
                            className={`font-mono text-xs font-semibold ${
                              selectedRules.level === 'high_risk'
                                ? 'text-error'
                                : selectedRules.level === 'suspicious'
                                  ? 'text-secondary'
                                  : 'text-primary'
                            }`}
                          >
                            {selectedRules.score}/100
                          </span>
                        </div>
                        <ul className="flex flex-col gap-1.5">
                          {selectedRules.matches.slice(0, 4).map((m) => (
                            <li key={m.id} className="flex items-start gap-2 text-xs">
                              {m.severity === 'high' ? (
                                <ShieldAlert className="w-3.5 h-3.5 text-error shrink-0 mt-0.5" />
                              ) : m.severity === 'medium' ? (
                                <AlertTriangle className="w-3.5 h-3.5 text-secondary shrink-0 mt-0.5" />
                              ) : (
                                <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                              )}
                              <span className="text-on-surface">{m.title}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <label className="flex flex-col gap-1.5">
                      <span className="text-xs font-semibold text-on-surface">Reviewer Notes</span>
                      <textarea
                        rows={4}
                        disabled={!isAdmin}
                        value={currentNotes}
                        onChange={(e) =>
                          setNotesDraft((prev) => ({ ...prev, [selected.id]: e.target.value }))
                        }
                        className="w-full rounded bg-surface-container-lowest border border-outline-variant px-3 py-2 text-sm text-on-surface focus:border-primary disabled:opacity-70"
                      />
                    </label>

                    {(selected.reviewedByName || selected.reviewedAt) && (
                      <p className="font-mono text-[11px] text-on-surface-variant">
                        Last decision by{' '}
                        <span className="text-primary">{selected.reviewedByName || 'Analyst'}</span>
                        {selected.reviewedAt ? ` · ${selected.reviewedAt}` : ''}
                      </p>
                    )}
                  </div>
                </div>

                {/* Verdict & Status Controls */}
                <div className="pt-4 border-t border-outline-variant flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-on-surface-variant">
                      {isAdmin
                        ? 'Assign verdict / status:'
                        : 'Authorized reviewers only'}
                    </span>
                    {isAdmin && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={updating}
                          onClick={() => handleVerdict('Under Investigation')}
                          className="px-3.5 py-2 rounded bg-surface-container-high border border-outline-variant text-on-surface text-xs font-semibold hover:border-secondary transition-colors whitespace-nowrap disabled:opacity-60"
                        >
                          Investigating
                        </button>
                        <button
                          type="button"
                          disabled={updating}
                          onClick={() => handleVerdict('Safe')}
                          className="px-3.5 py-2 rounded bg-primary-container text-on-primary-container text-xs font-semibold hover:bg-primary hover:text-on-primary transition-colors whitespace-nowrap disabled:opacity-60"
                        >
                          Mark Safe
                        </button>
                        <button
                          type="button"
                          disabled={updating}
                          onClick={() => handleVerdict('Suspicious')}
                          className="px-3.5 py-2 rounded bg-secondary-container text-on-secondary-container text-xs font-semibold hover:bg-secondary transition-colors whitespace-nowrap disabled:opacity-60"
                        >
                          Mark Suspicious
                        </button>
                        <button
                          type="button"
                          disabled={updating}
                          onClick={() => handleVerdict('Confirmed Scam')}
                          className="px-3.5 py-2 rounded bg-error-container text-on-error-container border border-error text-xs font-semibold hover:bg-error hover:text-on-error transition-colors whitespace-nowrap disabled:opacity-60"
                        >
                          Confirm Scam
                        </button>
                        <button
                          type="button"
                          disabled={updating}
                          onClick={() => handleVerdict('Resolved')}
                          className="px-3.5 py-2 rounded border border-primary text-primary text-xs font-semibold hover:bg-primary/10 transition-colors whitespace-nowrap disabled:opacity-60"
                        >
                          Resolve
                        </button>
                      </div>
                    )}
                  </div>

                  {isAdmin && viewMode === 'grouped' && activeGroup && activeGroup.tickets.length > 1 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-outline-variant/60">
                      <span className="text-xs font-semibold text-secondary">
                        Or apply to all {activeGroup.tickets.length} reports in this link group:
                      </span>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={updating}
                          onClick={() => handleGroupVerdict('Safe')}
                          className="px-3 py-1.5 rounded border border-primary text-primary text-xs font-semibold hover:bg-primary/10 disabled:opacity-60"
                        >
                          Group: Safe
                        </button>
                        <button
                          type="button"
                          disabled={updating}
                          onClick={() => handleGroupVerdict('Suspicious')}
                          className="px-3 py-1.5 rounded border border-secondary text-secondary text-xs font-semibold hover:bg-secondary/10 disabled:opacity-60"
                        >
                          Group: Suspicious
                        </button>
                        <button
                          type="button"
                          disabled={updating}
                          onClick={() => handleGroupVerdict('Confirmed Scam')}
                          className="px-3 py-1.5 rounded border border-error text-error text-xs font-semibold hover:bg-error/10 disabled:opacity-60"
                        >
                          Group: Confirm Scam
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
};
