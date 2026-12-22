import React, { useState, useEffect, useMemo } from 'react';
import {
  BellRing,
  ImagePlus,
  Send,
  CheckCircle2,
  LogIn,
  Search,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Copy,
  Radar,
  X,
  Clock,
} from 'lucide-react';
import { type User } from 'firebase/auth';
import { PageId, ReviewTicket, ScamAlert } from '../data/mockData';
import {
  computeDuplicateCluster,
  defangDomain,
  evaluateRules,
  normalizeDomain,
} from '../lib/ruleEngine';
import { validateUploadedImage } from '../lib/imageValidator';
import { AppShell } from '../components/AppShell';
import { ScanProgressBar } from '../components/ScanProgressBar';
import { soundEngine } from '../lib/sounds';

interface ReportingPageProps {
  onNavigate: (page: PageId, prefillUrl?: string) => void;
  initialUrl?: string;
  tickets: ReviewTicket[];
  alerts: ScamAlert[];
  onSubmitReport: (ticket: ReviewTicket) => Promise<void>;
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

const CATEGORIES = ['Fake Internship', 'Tuition / Payment', 'Scholarship', 'SSO Phishing'];

function verdictBadgeClass(verdict: ReviewTicket['verdict']) {
  if (verdict === 'Safe') return 'text-primary';
  if (verdict === 'Confirmed Scam') return 'text-error';
  if (verdict === 'Suspicious') return 'text-secondary';
  return 'text-on-surface-variant';
}

export const ReportingPage: React.FC<ReportingPageProps> = ({
  onNavigate,
  initialUrl,
  tickets,
  alerts,
  onSubmitReport,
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
  const [selectedCat, setSelectedCat] = useState('Fake Internship');
  const [reportUrl, setReportUrl] = useState(initialUrl || '');
  const [reportMsg, setReportMsg] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileSize, setFileSize] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [trackId, setTrackId] = useState(tickets[0]?.trackingCode || tickets[0]?.id || 'PD-2026-8492');
  const [lookupInput, setLookupInput] = useState('');
  const [trackedTicket, setTrackedTicket] = useState<ReviewTicket | null>(null);
  const [lookupMiss, setLookupMiss] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitPercent, setSubmitPercent] = useState(0);
  const [submitStage, setSubmitStage] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialUrl) setReportUrl(initialUrl);
  }, [initialUrl]);

  // Clean up object URL for screenshot preview
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // Live deterministic rule evaluation
  const liveRules = useMemo(() => {
    if (!reportUrl.trim() && !reportMsg.trim()) return null;
    return evaluateRules(reportUrl, reportMsg);
  }, [reportUrl, reportMsg]);

  // Real duplicate cluster matching against existing reports + published alerts
  const duplicateCheck = useMemo(() => {
    if (!reportUrl.trim()) return null;
    const cluster = computeDuplicateCluster(reportUrl, tickets);
    const normDomain = normalizeDomain(reportUrl);
    const matchingAlert = alerts.find((a) => normalizeDomain(a.domain) === normDomain);
    if (cluster.priorReports === 0 && !matchingAlert) return null;
    return {
      ...cluster,
      matchingAlert,
    };
  }, [reportUrl, tickets, alerts]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so re-picking the same file always triggers onChange
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);

    const validation = await validateUploadedImage(file);
    if (!validation.ok) {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setFileName(null);
      setFileSize(null);
      setPreviewUrl(null);
      setErrorMsg(validation.error);
      soundEngine.play('error');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    soundEngine.play('click');
    setFileName(file.name);
    setFileSize(`${Math.max(1, Math.round(file.size / 1024))} KB`);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const clearScreenshot = () => {
    soundEngine.play('click');
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFileName(null);
    setFileSize(null);
    setPreviewUrl(null);
  };

  const handleTrackLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const q = lookupInput.trim().toUpperCase();
    if (!q) return;
    soundEngine.play('click');
    const found = tickets.find(
      (t) =>
        (t.trackingCode || t.id).toUpperCase() === q ||
        t.id.toUpperCase() === q,
    );
    if (found) {
      setTrackedTicket(found);
      setTrackId(found.trackingCode || found.id);
      setLookupMiss(false);
    } else {
      setTrackedTicket(null);
      setLookupMiss(true);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!user) {
      setErrorMsg('Please sign in with Google to save your report to the PhishDesk database.');
      soundEngine.play('suspicious');
      return;
    }

    const trimmedUrl = reportUrl.trim();
    const trimmedMsg = reportMsg.trim();
    if (!trimmedUrl && trimmedMsg.length < 5) {
      setErrorMsg('Enter a suspicious URL/email or at least 5 characters of message text.');
      return;
    }

    const assessment = evaluateRules(trimmedUrl, trimmedMsg);
    const cluster = computeDuplicateCluster(trimmedUrl, tickets);

    const newId = `PD-2026-${Math.floor(1000 + Math.random() * 9000)}`;
    const cleanDomain = trimmedUrl
      ? defangDomain(trimmedUrl)
      : 'text-only-submission';
    const evidence =
      trimmedMsg.length >= 5
        ? trimmedMsg
        : `Submitted suspicious link without additional message text: ${trimmedUrl}`;

    const newTicket: ReviewTicket = {
      id: newId,
      trackingCode: newId,
      title: `${selectedCat} Report`,
      domain: cleanDomain,
      category: selectedCat,
      riskScore: assessment.score,
      duplicateMatch: cluster.duplicateMatch,
      priorReports: cluster.priorReports,
      sender: trimmedUrl.includes('@') ? trimmedUrl : 'Unknown sender',
      timestamp: 'Just now',
      evidenceText: evidence,
      reviewerNotes: `Auto-screened via ${assessment.matches.length} rule check(s). Awaiting analyst verification.`,
      verdict: 'Pending Review',
      attachmentName: fileName || undefined,
    };

    setSubmitting(true);
    setSubmitPercent(25);
    setSubmitStage('Screening warning signs with rule engine...');
    soundEngine.play('scanTick');
    const t1 = window.setTimeout(() => {
      setSubmitPercent(62);
      setSubmitStage('Grouping duplicate links & saving report...');
      soundEngine.play('scanTick');
    }, 180);
    try {
      await onSubmitReport(newTicket);
      setSubmitPercent(100);
      setSubmitStage('Report saved & tracking ID issued');
      setTrackId(newId);
      setTrackedTicket(newTicket);
      setLookupMiss(false);
      setSubmitted(true);
      setReportUrl('');
      setReportMsg('');
      clearScreenshot();
      soundEngine.play('complete');
      soundEngine.play('submit');
    } catch (err) {
      setSubmitPercent(0);
      setSubmitStage('');
      setErrorMsg(err instanceof Error ? err.message : 'Could not save report.');
      soundEngine.play('error');
    } finally {
      window.clearTimeout(t1);
      setSubmitting(false);
    }
  };

  const activeTracked =
    trackedTicket ??
    tickets.find((t) => (t.trackingCode || t.id) === trackId) ??
    tickets[0] ??
    null;

  const isVerdictAssigned = activeTracked && activeTracked.verdict !== 'Pending Review';

  return (
    <AppShell
      activePage="reporting"
      title="Scam Reporting"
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
        label: 'Anonymous Option',
        text: 'Reports store no email PII in public alert feeds.',
      }}
      headerAction={
        <button
          type="button"
          onClick={() => {
            soundEngine.play('nav');
            onNavigate('alerts');
          }}
          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-9 rounded bg-surface-container-high text-on-surface border border-outline-variant text-xs font-semibold hover:bg-surface-bright transition-colors whitespace-nowrap shrink-0"
        >
          <BellRing className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">View Alert Board</span>
        </button>
      }
    >
      <div className="max-w-6xl mx-auto flex flex-col gap-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Submission Form */}
          <section className="lg:col-span-7 bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-5">
            <div>
              <h2 className="text-lg font-semibold text-on-surface">Submit a Campus Scam Report</h2>
              <p className="text-sm text-on-surface-variant mt-1">
                Submit a suspicious link, message, or both. Rule-based checks run live before saving.
              </p>
            </div>

            {!user && (
              <div className="p-4 rounded bg-surface-container-low border border-secondary/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-sm text-on-surface">
                  Sign in with Google to save reports and track analyst verdicts.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('click');
                    onSignIn();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container hover:text-on-primary-container whitespace-nowrap shrink-0"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign in</span>
                </button>
              </div>
            )}

            <form onSubmit={handleSubmit} className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <span className="text-sm font-semibold text-on-surface">Scam Category</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {CATEGORIES.map((cat) => {
                    const active = selectedCat === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          soundEngine.play('click');
                          setSelectedCat(cat);
                        }}
                        className={`px-3 py-2.5 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-primary text-on-primary'
                            : 'bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold text-on-surface">
                  Suspicious URL or Sender Email
                </span>
                <input
                  type="text"
                  value={reportUrl}
                  onChange={(e) => setReportUrl(e.target.value)}
                  placeholder="https://careers-vertexlab.org or hr@vertexlab-hire.com"
                  className="w-full rounded bg-surface-container-lowest border border-outline-variant px-3.5 py-2.5 font-mono text-xs text-on-surface placeholder:text-outline focus:border-primary"
                />
              </label>

              {duplicateCheck && (
                <div className="p-3.5 rounded bg-surface-container-low border border-secondary/60 flex items-start gap-2.5">
                  <Copy className="w-4 h-4 text-secondary shrink-0 mt-0.5" />
                  <div className="text-xs leading-relaxed">
                    <p className="font-semibold text-secondary">
                      Matching Link Group Detected ({duplicateCheck.matchedDomain})
                    </p>
                    <p className="text-on-surface-variant mt-0.5">
                      {duplicateCheck.priorReports > 0
                        ? `Already reported ${duplicateCheck.priorReports} time${duplicateCheck.priorReports === 1 ? '' : 's'} — your report will be grouped automatically for faster review.`
                        : 'Matches an existing campus security alert on the Alert Board.'}
                      {duplicateCheck.matchingAlert && (
                        <>
                          {' '}
                          Status: <span className="text-error font-semibold">{duplicateCheck.matchingAlert.severityLabel}</span>.
                        </>
                      )}
                    </p>
                  </div>
                </div>
              )}

              <label className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold text-on-surface">
                  Message Content &amp; Context
                </span>
                <textarea
                  rows={4}
                  value={reportMsg}
                  onChange={(e) => setReportMsg(e.target.value)}
                  placeholder="Paste the full email, SMS, or DM text here (optional if submitting a link)..."
                  className="w-full rounded bg-surface-container-lowest border border-outline-variant px-3.5 py-2.5 text-sm text-on-surface placeholder:text-outline focus:border-primary"
                />
              </label>

              {/* Live Rule-Based Warning Signs Preview */}
              {liveRules && (
                <div className="rounded-md bg-surface-container-lowest border border-outline-variant p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-on-surface">
                      Live Rule-Based Warning Signs
                    </span>
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        liveRules.level === 'high_risk'
                          ? 'text-error'
                          : liveRules.level === 'suspicious'
                            ? 'text-secondary'
                            : 'text-primary'
                      }`}
                    >
                      Rule Score: {liveRules.score}/100 ({liveRules.verdictLabel})
                    </span>
                  </div>
                  <ul className="flex flex-col gap-2">
                    {liveRules.matches.map((m) => (
                      <li key={m.id} className="flex items-start gap-2 text-xs">
                        {m.severity === 'high' ? (
                          <ShieldAlert className="w-4 h-4 text-error shrink-0 mt-0.5" />
                        ) : m.severity === 'medium' ? (
                          <AlertTriangle className="w-4 h-4 text-secondary shrink-0 mt-0.5" />
                        ) : (
                          <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                        )}
                        <div>
                          <span className="font-semibold text-on-surface">{m.title}: </span>
                          <span className="text-on-surface-variant">{m.explanation}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {liveRules.suggestedCategory !== selectedCat && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.play('click');
                        setSelectedCat(liveRules.suggestedCategory);
                      }}
                      className="self-start text-xs font-semibold text-primary hover:underline"
                    >
                      Switch category to suggested: {liveRules.suggestedCategory}
                    </button>
                  )}
                </div>
              )}

              {/* Screenshot Upload with Live Thumbnail Preview */}
              <div className="flex flex-col gap-2">
                <label className="border border-dashed border-outline rounded-md bg-surface-container-lowest p-4 flex items-center justify-between gap-4 cursor-pointer hover:border-primary transition-colors">
                  <div className="flex items-center gap-3 min-w-0">
                    <ImagePlus className="w-6 h-6 text-primary shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-on-surface truncate">
                        {fileName ? `${fileName} (${fileSize})` : 'Upload Screenshot Evidence'}
                      </p>
                      <p className="font-mono text-xs text-on-surface-variant">
                        Optional · PNG, JPG, WebP · Filename logged with report
                      </p>
                    </div>
                  </div>
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <span className="px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-on-surface shrink-0">
                    {fileName ? 'Replace' : 'Select File'}
                  </span>
                </label>

                {previewUrl && (
                  <div className="flex items-center justify-between gap-3 p-3 rounded bg-surface-container-low border border-outline-variant">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={previewUrl}
                        alt="Uploaded scam screenshot preview"
                        className="w-16 h-12 object-cover rounded border border-outline-variant shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-on-surface truncate">{fileName}</p>
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.play('radarPing');
                            onNavigate('analyzer', reportUrl);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline mt-0.5"
                        >
                          <Radar className="w-3 h-3" />
                          <span>Run OCR in AI Analyzer</span>
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={clearScreenshot}
                      aria-label="Remove screenshot"
                      className="p-1.5 rounded hover:bg-surface-container-high text-on-surface-variant hover:text-error shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded border border-error/60 bg-error-container/30 px-4 py-3 text-sm text-error"
                >
                  {errorMsg}
                </div>
              )}

              {(submitting || submitPercent > 0) && (
                <ScanProgressBar
                  percent={submitPercent}
                  label={submitStage}
                  accent={errorMsg ? 'error' : 'primary'}
                  compact
                />
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-11 rounded bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container hover:text-on-primary-container transition-colors disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                <span>{submitting ? `Saving... ${submitPercent}%` : 'Submit Scam Report'}</span>
              </button>
            </form>
          </section>

          {/* Tracking Card + Lookup */}
          <section className="lg:col-span-5 flex flex-col gap-4">
            <div className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-on-surface">Report Status Tracker</h2>
                <span
                  className={`text-xs font-semibold ${
                    activeTracked ? verdictBadgeClass(activeTracked.verdict) : 'text-secondary'
                  }`}
                >
                  {activeTracked ? activeTracked.verdict : 'Ready'}
                </span>
              </div>

              <form onSubmit={handleTrackLookup} className="flex items-center gap-2">
                <div className="relative flex-1 flex items-center">
                  <Search className="w-3.5 h-3.5 text-outline absolute left-3 pointer-events-none" />
                  <input
                    type="text"
                    value={lookupInput}
                    onChange={(e) => setLookupInput(e.target.value)}
                    placeholder="Lookup Tracking ID (e.g. PD-2026-8492)"
                    className="w-full rounded bg-surface-container-lowest border border-outline-variant pl-8 pr-3 py-2 font-mono text-xs text-on-surface placeholder:text-outline focus:border-primary"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-on-surface hover:border-primary shrink-0"
                >
                  Track
                </button>
              </form>

              {lookupMiss && (
                <p className="text-xs text-error">
                  No report found matching &ldquo;{lookupInput.trim()}&rdquo; in your accessible queue.
                </p>
              )}

              {submitted && (
                <div className="flex items-start gap-2.5 p-3.5 rounded bg-primary/10 border border-primary/40 text-sm text-primary">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Saved to Firestore with Tracking ID{' '}
                    <span className="font-mono font-semibold">{trackId}</span>.
                  </span>
                </div>
              )}

              <div className="bg-surface-container-lowest border border-outline-variant rounded p-4 flex flex-col gap-2">
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-on-surface-variant">Tracking ID</span>
                  <span className="font-mono text-xl font-semibold text-primary tabular-nums">
                    {activeTracked ? activeTracked.trackingCode || activeTracked.id : trackId}
                  </span>
                  {activeTracked && (
                    <>
                      <span className="text-sm text-on-surface-variant">
                        Category: {activeTracked.category}
                      </span>
                      <span className="font-mono text-xs text-outline truncate">
                        {activeTracked.domain}
                      </span>
                    </>
                  )}
                </div>
                {activeTracked && (
                  <ScanProgressBar
                    percent={
                      activeTracked.verdict === 'Safe' || activeTracked.verdict === 'Resolved'
                        ? 100
                        : activeTracked.verdict === 'Confirmed Scam'
                          ? 95
                          : activeTracked.verdict === 'Suspicious'
                            ? 80
                            : activeTracked.verdict === 'Under Investigation'
                              ? 60
                              : 25
                    }
                    label={`Status: ${activeTracked.verdict}`}
                    accent={
                      activeTracked.verdict === 'Confirmed Scam'
                        ? 'error'
                        : activeTracked.verdict === 'Safe' || activeTracked.verdict === 'Resolved'
                          ? 'primary'
                          : 'secondary'
                    }
                    compact
                  />
                )}
              </div>

              <div className="flex flex-col gap-3 pt-1">
                <div className="flex items-center gap-3">
                  <span className="w-6 h-6 rounded-full bg-primary text-on-primary flex items-center justify-center font-mono text-xs font-semibold shrink-0">
                    1
                  </span>
                  <span className="text-sm text-on-surface">
                    Submitted &amp; Rule-Based Pre-Screen Complete
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center font-mono text-xs font-semibold shrink-0 ${
                      isVerdictAssigned
                        ? 'bg-primary text-on-primary'
                        : 'bg-secondary-container text-on-secondary-container'
                    }`}
                  >
                    2
                  </span>
                  <span className="text-sm text-on-surface">
                    {isVerdictAssigned
                      ? 'Analyst Review Complete'
                      : 'Campus SOC Analyst Review (In Queue)'}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center font-mono text-xs font-semibold shrink-0 ${
                      isVerdictAssigned
                        ? activeTracked?.verdict === 'Safe'
                          ? 'bg-primary text-on-primary'
                          : activeTracked?.verdict === 'Confirmed Scam'
                            ? 'bg-error-container text-error border border-error'
                            : 'bg-secondary-container text-on-secondary-container'
                        : 'bg-surface-container-high border border-outline-variant text-on-surface-variant'
                    }`}
                  >
                    3
                  </span>
                  <span
                    className={`text-sm ${
                      isVerdictAssigned ? 'text-on-surface font-semibold' : 'text-on-surface-variant'
                    }`}
                  >
                    {isVerdictAssigned
                      ? `Final Verdict: ${activeTracked?.verdict}`
                      : 'Verdict Assigned & Alert Published (if scam)'}
                  </span>
                </div>
              </div>

              {activeTracked?.reviewerNotes && (
                <div className="p-3.5 rounded bg-surface-container-low border border-outline-variant text-xs">
                  <p className="font-semibold text-on-surface-variant mb-1">Latest Reviewer Note</p>
                  <p className="text-on-surface leading-relaxed">{activeTracked.reviewerNotes}</p>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('nav');
                    onNavigate('tracking', activeTracked ? activeTracked.trackingCode || activeTracked.id : trackId);
                  }}
                  className="flex-1 px-4 py-2.5 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container transition-colors"
                >
                  Open Full Tracker
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('nav');
                    onNavigate('admin');
                  }}
                  className="flex-1 px-4 py-2.5 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-on-surface hover:border-primary transition-colors"
                >
                  Review Queue
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* Live Report History Table for Status Tracking */}
        {tickets.length > 0 && (
          <section className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-primary" />
              <h2 className="text-lg font-semibold text-on-surface">
                {isAdmin ? 'Recent Submitted Reports' : user ? 'Your Report Status History' : 'Sample Triage Status Queue'}
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant text-xs font-semibold text-on-surface-variant">
                    <th className="py-2 pr-4">Tracking ID</th>
                    <th className="py-2 pr-4">Category</th>
                    <th className="py-2 pr-4">Target Link</th>
                    <th className="py-2 pr-4">Rule Score</th>
                    <th className="py-2 pr-4">Status / Verdict</th>
                    <th className="py-2 text-right">Submitted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant text-sm">
                  {tickets.slice(0, 12).map((t) => {
                    const code = t.trackingCode || t.id;
                    const isSelected = activeTracked?.id === t.id;
                    return (
                      <tr
                        key={t.id}
                        onClick={() => {
                          soundEngine.play('click');
                          setTrackedTicket(t);
                          setTrackId(code);
                          setLookupMiss(false);
                        }}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-surface-container-high' : 'hover:bg-surface-container-low/60'
                        }`}
                      >
                        <td className="py-3 pr-4 font-mono text-xs text-primary whitespace-nowrap">
                          {code}
                        </td>
                        <td className="py-3 pr-4 text-on-surface whitespace-nowrap">{t.category}</td>
                        <td className="py-3 pr-4 font-mono text-xs text-on-surface-variant max-w-xs truncate">
                          {t.domain}
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs tabular-nums whitespace-nowrap text-on-surface">
                          {t.riskScore}/100
                        </td>
                        <td className={`py-3 pr-4 text-xs font-semibold whitespace-nowrap ${verdictBadgeClass(t.verdict)}`}>
                          {t.verdict}
                        </td>
                        <td className="py-3 font-mono text-xs text-on-surface-variant text-right whitespace-nowrap">
                          {t.timestamp}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
};
