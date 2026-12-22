import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Radar,
  Flag,
  Upload,
  Check,
  ShieldCheck,
  AlertTriangle,
  Globe,
  Clock,
  CreditCard,
  Mail,
  Link2,
  X,
  Trash2,
  History,
  ListChecks,
} from 'lucide-react';
import { type User } from 'firebase/auth';
import { ANALYZER_SAMPLES, AnalysisFlag, AnalysisResult, PageId } from '../data/mockData';
import {
  deleteScanRecord,
  fetchUserScans,
  saveScanRecord,
  type ScanHistoryItem,
} from '../lib/firebase';
import { evaluateRules, type RuleAssessment } from '../lib/ruleEngine';
import { validateUploadedImage } from '../lib/imageValidator';
import { AppShell } from '../components/AppShell';
import { ScanProgressBar } from '../components/ScanProgressBar';
import { soundEngine } from '../lib/sounds';

function buildLocalRuleResult(assessment: RuleAssessment, hasScreenshot: boolean): AnalysisResult {
  return {
    score: assessment.score,
    riskScore: assessment.score,
    ruleScore: assessment.score,
    level: assessment.level,
    classification: assessment.classification,
    riskLevel: assessment.riskLevel,
    confidence: hasScreenshot ? 'LOW' : 'MEDIUM',
    verdictLabel: assessment.verdictLabel,
    title:
      assessment.level === 'high_risk'
        ? 'High-Risk Rule Match'
        : assessment.level === 'suspicious'
          ? 'Suspicious Patterns Found'
          : 'No Major Rule Flags',
    summary: hasScreenshot
      ? 'Evaluated text/URL locally using deterministic campus security rules. Screenshot vision inspection requires GEMINI_API_KEY.'
      : 'Evaluated locally using deterministic campus security rules. Add GEMINI_API_KEY for full AI language analysis.',
    flags: assessment.matches.map((m) => ({
      icon: m.icon,
      title: m.title,
      description: m.explanation,
    })),
    actions: assessment.recommendations,
    recommendations: assessment.recommendations,
    mode: 'rules_only',
    limitations:
      'Local rule-based assessment only. Automated scores are advisory and not legally verified facts; low-risk results do not guarantee safety.',
  };
}

interface AnalyzerPageProps {
  onNavigate: (page: PageId, prefillUrl?: string) => void;
  initialUrl?: string;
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

function FlagIcon({ icon, color }: { icon: AnalysisFlag['icon']; color: string }) {
  const cls = 'w-5 h-5 shrink-0';
  const style = { color };
  switch (icon) {
    case 'domain':
      return <Globe className={cls} style={style} />;
    case 'clock':
      return <Clock className={cls} style={style} />;
    case 'payments':
      return <CreditCard className={cls} style={style} />;
    case 'mail':
      return <Mail className={cls} style={style} />;
    case 'shield':
      return <ShieldCheck className={cls} style={style} />;
    case 'link':
      return <Link2 className={cls} style={style} />;
    default:
      return <AlertTriangle className={cls} style={style} />;
  }
}

export const AnalyzerPage: React.FC<AnalyzerPageProps> = ({
  onNavigate,
  initialUrl,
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
  const [url, setUrl] = useState(initialUrl || ANALYZER_SAMPLES.tuition.url);
  const [message, setMessage] = useState(initialUrl ? '' : ANALYZER_SAMPLES.tuition.message);
  const [screenshotName, setScreenshotName] = useState<string | null>(null);
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | null>(null);
  const [screenshotMime, setScreenshotMime] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [validatingFile, setValidatingFile] = useState(false);
  const [scanPercent, setScanPercent] = useState<number>(0);
  const [scanStage, setScanStage] = useState<string>('Ready to scan');
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<'none' | 'rejected' | 'ai_missing' | 'transient'>('none');
  const [aiUnavailable, setAiUnavailable] = useState(false);
  const [result, setResult] = useState<AnalysisResult>(ANALYZER_SAMPLES.tuition.result);
  const [displayScore, setDisplayScore] = useState(ANALYZER_SAMPLES.tuition.result.score);
  const [scanHistory, setScanHistory] = useState<ScanHistoryItem[]>([]);

  const ruleResult = useMemo(() => evaluateRules(url, message), [url, message]);

  useEffect(() => {
    if (initialUrl) setUrl(initialUrl);
  }, [initialUrl]);

  const loadHistory = useCallback(async () => {
    if (!user) {
      setScanHistory([]);
      return;
    }
    try {
      const rows = await fetchUserScans(user.uid);
      setScanHistory(rows);
    } catch {
      // ignore if index/permission pending
    }
  }, [user]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplayScore(result.score);
      return;
    }
    const startVal = displayScore;
    const target = result.score;
    if (startVal === target) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min((now - start) / 600, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplayScore(Math.round(startVal + (target - startVal) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [result.score]);

  useEffect(() => {
    return () => {
      soundEngine.stopScanLoop();
    };
  }, []);

  const handleLoadSample = (key: 'internship' | 'tuition' | 'safe') => {
    const sample = ANALYZER_SAMPLES[key];
    setUrl(sample.url);
    setMessage(sample.message);
    setErrorMsg(null);
    setResult(sample.result);
    if (key === 'safe') {
      soundEngine.play('safe');
    } else {
      soundEngine.play('alert');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so selecting the same or replacement file always triggers onChange
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setErrorKind('none');
    setAiUnavailable(false);
    setValidatingFile(true);
    setUploadProgress(10);

    try {
      const validation = await validateUploadedImage(file, (pct) => setUploadProgress(pct));
      if (!validation.ok) {
        setScreenshotName(null);
        setScreenshotDataUrl(null);
        setScreenshotMime(null);
        setUploadProgress(0);
        setScanPercent(0);
        setScanStage('Invalid file rejected');
        setErrorKind('rejected');
        setErrorMsg(validation.error);
        soundEngine.play('error');
        return;
      }

      soundEngine.play('click');
      setScreenshotName(file.name);
      setScreenshotMime(validation.mime);
      setScreenshotDataUrl(validation.dataUrl);
      setUploadProgress(100);
    } finally {
      setValidatingFile(false);
    }
  };

  const handleRunScan = async () => {
    setErrorMsg(null);
    setErrorKind('none');
    setAiUnavailable(false);
    if (!url.trim() && !message.trim() && !screenshotDataUrl) {
      setErrorKind('rejected');
      setErrorMsg('Enter a suspicious URL, paste a message, or attach a valid screenshot first.');
      soundEngine.play('error');
      return;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 22_000);
    const startedAt = Date.now();
    let keepTicking = true;

    setScanning(true);
    setScanPercent(12);
    setScanStage('Validating input & normalizing links...');
    soundEngine.startScanLoop();

    const t1 = window.setTimeout(() => {
      if (!keepTicking) return;
      setScanPercent(34);
      setScanStage('Running deterministic rule engine...');
      soundEngine.play('scanTick');
    }, 260);
    const t2 = window.setTimeout(() => {
      if (!keepTicking) return;
      setScanPercent(58);
      setScanStage(
        screenshotDataUrl
          ? 'Verifying screenshot & extracting cues...'
          : 'Sending payload to secure Gemini backend...',
      );
      soundEngine.play('scanTick');
    }, 640);
    const t3 = window.setTimeout(() => {
      if (!keepTicking) return;
      setScanPercent(80);
      setScanStage('Analyzing wording, domains & pressure tactics...');
    }, 1300);

    // Smoothly advance past 90% so progress never stalls visually at 91%
    const tickInterval = window.setInterval(() => {
      if (!keepTicking) return;
      const elapsedSec = Math.round((Date.now() - startedAt) / 1000);
      setScanPercent((prev) => {
        if (prev < 88) return prev;
        if (prev >= 99) return 99;
        return Math.min(99, prev + (prev < 94 ? 2 : 1));
      });
      if (elapsedSec >= 2) {
        setScanStage(`Finalizing analysis... (${elapsedSec}s)`);
      }
    }, 750);

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          url: url.trim(),
          message: message.trim(),
          imageBase64: screenshotDataUrl || undefined,
          imageMimeType: screenshotMime || undefined,
        }),
      });
      const data = await response.json().catch(() => ({}));
      keepTicking = false;

      if (!response.ok) {
        const code = typeof data?.code === 'string' ? data.code : '';
        const errText =
          typeof data?.error === 'string' && data.error.trim()
            ? data.error
            : 'Threat analysis failed. Please try again.';

        // Invalid file or non-message image: reject cleanly without scanning/scoring it
        if (response.status === 422 || response.status === 400 || code === 'INVALID_SCREENSHOT' || code === 'INVALID_IMAGE') {
          if (screenshotDataUrl) {
            setScreenshotName(null);
            setScreenshotDataUrl(null);
            setScreenshotMime(null);
            setUploadProgress(0);
          }
          soundEngine.stopScanLoop();
          setScanPercent(0);
          setScanStage('Invalid file or non-message image rejected');
          setErrorKind('rejected');
          setErrorMsg(errText);
          soundEngine.play('error');
          return;
        }

        // Gemini key missing: complete honestly using the live local rule engine result
        if (response.status === 503 || code === 'AI_KEY_MISSING') {
          const localAssessment = evaluateRules(url, message);
          const localResult = buildLocalRuleResult(localAssessment, Boolean(screenshotDataUrl));
          setResult(localResult);
          setAiUnavailable(true);
          setErrorKind('ai_missing');
          setErrorMsg(errText);
          setScanPercent(100);
          setScanStage('Scan complete · local rule engine');
          soundEngine.stopScanLoop();
          soundEngine.play('complete');
          if (localResult.level === 'safe') soundEngine.play('safe');
          else if (localResult.level === 'suspicious') soundEngine.play('suspicious');
          else soundEngine.play('alert');
          return;
        }

        throw new Error(errText);
      }

      const nextResult = data as AnalysisResult;
      setScanPercent(100);
      setScanStage('Scan complete');
      setResult(nextResult);
      soundEngine.stopScanLoop();
      soundEngine.play('complete');
      if (nextResult.level === 'safe') {
        soundEngine.play('safe');
      } else if (nextResult.level === 'suspicious') {
        soundEngine.play('suspicious');
      } else {
        soundEngine.play('alert');
      }

      if (user) {
        saveScanRecord(user.uid, url.trim() || screenshotName || 'Text message scan', nextResult)
          .then(() => loadHistory())
          .catch(() => {});
      }
    } catch (err) {
      keepTicking = false;
      soundEngine.stopScanLoop();
      const timedOut = err instanceof DOMException && err.name === 'AbortError';
      const localAssessment = evaluateRules(url, message);
      const localResult = buildLocalRuleResult(localAssessment, Boolean(screenshotDataUrl));
      setResult(localResult);
      setScanPercent(100);
      setScanStage(
        timedOut
          ? 'Scan timed out · local rule result shown'
          : 'Scan complete · local rule fallback',
      );
      setErrorKind('transient');
      setErrorMsg(
        timedOut
          ? 'Backend analysis timed out after 22s. Showing local rule-based evaluation instead.'
          : err instanceof Error
            ? err.message
            : 'Unable to reach analysis service. Showing local rule-based evaluation.',
      );
      soundEngine.play('error');
    } finally {
      keepTicking = false;
      window.clearTimeout(timeoutId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearInterval(tickInterval);
      setScanning(false);
    }
  };

  const handleDeleteScan = async (id: string) => {
    soundEngine.play('click');
    await deleteScanRecord(id);
    setScanHistory((prev) => prev.filter((item) => item.id !== id));
  };

  const scoreColor =
    result.level === 'safe' ? '#4EDEA3' : result.level === 'suspicious' ? '#FFB95F' : '#FFB4AB';
  const strokeDashoffset = 314 - Math.round((Math.min(100, Math.max(0, result.score)) / 100) * 314);

  return (
    <AppShell
      activePage="analyzer"
      title="AI Scam Analyzer"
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
        label: 'Multi-Layer Inspection',
        text: user ? 'Scan history synced to Firestore.' : 'NLP, Domain Patterns, and OCR',
      }}
      headerAction={
        <button
          type="button"
          onClick={() => {
            soundEngine.play('nav');
            onNavigate('reporting', url);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-9 rounded bg-surface-container-high text-on-surface border border-outline-variant text-xs font-semibold hover:bg-surface-bright transition-colors whitespace-nowrap shrink-0"
        >
          <Flag className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Escalate to Report</span>
        </button>
      }
    >
      <div className="flex flex-col gap-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Input Controls */}
          <section className="lg:col-span-6 flex flex-col gap-4">
            <div className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-5">
              <div>
                <h2 className="text-lg font-semibold text-on-surface">
                  Inspect Message, URL, or Screenshot
                </h2>
                <p className="text-sm text-on-surface-variant mt-1">
                  Test a suspicious campus email, payment link, or upload a screenshot for OCR threat extraction.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-on-surface-variant">Load sample:</span>
                <button
                  type="button"
                  onClick={() => handleLoadSample('internship')}
                  className="px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-on-surface hover:border-primary transition-colors whitespace-nowrap shrink-0"
                >
                  Fake Internship
                </button>
                <button
                  type="button"
                  onClick={() => handleLoadSample('tuition')}
                  className="px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-on-surface hover:border-primary transition-colors whitespace-nowrap shrink-0"
                >
                  Tuition Phish
                </button>
                <button
                  type="button"
                  onClick={() => handleLoadSample('safe')}
                  className="px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-on-surface hover:border-primary transition-colors whitespace-nowrap shrink-0"
                >
                  Legitimate Portal
                </button>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold text-on-surface">Suspicious URL</span>
                <input
                  type="text"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://example.com/verify"
                  className="w-full rounded bg-surface-container-lowest border border-outline-variant px-3.5 py-2.5 font-mono text-xs text-on-surface placeholder:text-outline focus:border-primary"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold text-on-surface">Email or SMS Body</span>
                <textarea
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Paste the full email or text message here..."
                  className="w-full rounded bg-surface-container-lowest border border-outline-variant px-3.5 py-2.5 text-sm text-on-surface placeholder:text-outline focus:border-primary"
                />
              </label>

              <label className="border border-dashed border-outline rounded-md bg-surface-container-lowest p-4 flex items-center justify-between gap-4 cursor-pointer hover:border-primary transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-10 h-10 rounded bg-surface-container-high flex items-center justify-center text-primary shrink-0">
                    <Upload className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-on-surface truncate">
                      {screenshotName ? `Attached: ${screenshotName}` : 'Upload Screenshot for OCR Scan'}
                    </p>
                    <p className="font-mono text-xs text-on-surface-variant">
                      PNG, JPG, WebP up to 10MB · Message screenshots &amp; QR only
                    </p>
                  </div>
                </div>
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  disabled={validatingFile || scanning}
                  className="hidden"
                />
                {screenshotName ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      soundEngine.play('click');
                      setScreenshotName(null);
                      setScreenshotDataUrl(null);
                      setScreenshotMime(null);
                      setUploadProgress(0);
                    }}
                    aria-label="Remove screenshot"
                    className="p-1.5 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant hover:text-error shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : (
                  <span className="px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-on-surface shrink-0">
                    {validatingFile ? 'Checking...' : 'Browse'}
                  </span>
                )}
              </label>

              {screenshotName && uploadProgress > 0 && (
                <ScanProgressBar
                  percent={uploadProgress}
                  label={uploadProgress < 100 ? `Verifying ${screenshotName}...` : `Screenshot verified (${screenshotName})`}
                  compact
                />
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded border border-error/60 bg-error-container/30 px-4 py-3 text-sm text-error flex flex-col gap-2"
                >
                  <span>{errorMsg}</span>
                  {aiUnavailable ? (
                    <span className="text-xs text-on-surface-variant">
                      Rule-based detection below is still active and evaluated your input locally. Add <span className="font-mono text-primary">GEMINI_API_KEY</span> in Settings &gt; Secrets to enable Gemini AI deep analysis &amp; screenshot relevance checks.
                    </span>
                  ) : errorKind === 'transient' ? (
                    <button
                      type="button"
                      onClick={handleRunScan}
                      className="self-start px-3 py-1 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-on-surface hover:border-primary"
                    >
                      Retry Scan
                    </button>
                  ) : null}
                </div>
              )}

              {(scanning || scanPercent > 0) && (
                <ScanProgressBar
                  percent={scanPercent}
                  label={scanStage}
                  accent={errorKind === 'rejected' ? 'error' : errorMsg ? 'secondary' : 'primary'}
                />
              )}

              <button
                type="button"
                onClick={handleRunScan}
                disabled={scanning || validatingFile}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-11 rounded bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container hover:text-on-primary-container transition-colors disabled:opacity-60"
              >
                <Radar className={`w-4 h-4 ${scanning ? 'animate-radar-fast' : ''}`} />
                <span>
                  {validatingFile
                    ? 'Verifying image...'
                    : scanning
                      ? `Scanning... ${scanPercent}%`
                      : 'Run Deep AI Threat Scan'}
                </span>
              </button>
            </div>
          </section>

          {/* Right: Results */}
          <section className="lg:col-span-6 flex flex-col gap-4">
            <div className="relative overflow-hidden bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-6">
              {scanning && (
                <div className="absolute inset-0 z-10 bg-surface-container-lowest/92 flex flex-col items-center justify-center gap-4 p-6">
                  <div className="animate-scan-beam pointer-events-none absolute inset-x-0 top-0 h-1 bg-primary" />
                  <Radar className="w-10 h-10 text-primary animate-radar-fast" />
                  <p className="font-headline text-2xl font-bold text-primary tabular-nums">
                    {scanPercent}%
                  </p>
                  <p className="font-headline text-lg font-bold text-on-surface text-center">
                    {scanStage}
                  </p>
                  <div className="w-full max-w-xs">
                    <ScanProgressBar percent={scanPercent} label="Live Scan Progress" />
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-center gap-6 pb-5 border-b border-outline-variant">
                <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
                  <svg className="w-32 h-32 -rotate-90" viewBox="0 0 120 120" aria-hidden="true">
                    <circle cx="60" cy="60" r="50" fill="none" stroke="#262A31" strokeWidth="10" />
                    <circle
                      cx="60"
                      cy="60"
                      r="50"
                      fill="none"
                      stroke={scoreColor}
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray="314"
                      strokeDashoffset={strokeDashoffset}
                      style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.22, 1, 0.36, 1), stroke 300ms ease' }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span
                      className="font-headline text-3xl font-bold tabular-nums"
                      style={{ color: scoreColor }}
                    >
                      {displayScore}
                    </span>
                    <span className="font-mono text-[11px] text-on-surface-variant">/ 100 risk</span>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 text-center sm:text-left min-w-0">
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 font-mono text-xs">
                    <span className="font-semibold" style={{ color: scoreColor }}>
                      {result.classification || result.verdictLabel}
                    </span>
                    {result.riskLevel && (
                      <span className="text-on-surface-variant">· Risk: {result.riskLevel}</span>
                    )}
                    {result.confidence && (
                      <span className="text-on-surface-variant">· Confidence: {result.confidence}</span>
                    )}
                  </div>
                  <h3 className="text-lg font-semibold text-on-surface">{result.title}</h3>
                  <p className="text-sm text-on-surface-variant leading-relaxed">{result.summary}</p>
                </div>
              </div>

              {result.extractedText && (
                <div className="p-3.5 rounded bg-surface-container-lowest border border-outline-variant">
                  <p className="text-xs font-semibold text-on-surface-variant mb-1">
                    Extracted from screenshot
                  </p>
                  <p className="font-mono text-xs text-on-surface">{result.extractedText}</p>
                </div>
              )}

              {result.suspiciousPhrases && result.suspiciousPhrases.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <h4 className="text-xs font-semibold text-on-surface-variant">
                    Suspicious phrases identified
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {result.suspiciousPhrases.map((phrase, idx) => (
                      <span
                        key={`${phrase}-${idx}`}
                        className="px-2.5 py-1 rounded bg-error-container/20 border border-error/50 font-mono text-[11px] text-error"
                      >
                        &ldquo;{phrase}&rdquo;
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {result.domainObservations && result.domainObservations.length > 0 && (
                <div className="p-3.5 rounded bg-surface-container-lowest border border-outline-variant flex flex-col gap-1">
                  <h4 className="text-xs font-semibold text-on-surface-variant">
                    Domain observations
                  </h4>
                  <ul className="flex flex-col gap-1 text-xs text-on-surface">
                    {result.domainObservations.map((obs, idx) => (
                      <li key={idx}>• {obs}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-col gap-2.5">
                <h4 className="text-xs font-semibold text-on-surface-variant">
                  Detected warning signs
                </h4>
                {result.flags.map((flag, i) => (
                  <div
                    key={`${flag.title}-${i}`}
                    className="p-4 rounded bg-surface-container-low border border-outline-variant flex items-start gap-3"
                  >
                    <FlagIcon icon={flag.icon} color={scoreColor} />
                    <div>
                      <p className="text-sm font-semibold text-on-surface">{flag.title}</p>
                      <p className="text-sm text-on-surface-variant mt-0.5">{flag.description}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="bg-surface-container-low border border-outline-variant rounded-md p-4 flex flex-col gap-2">
                <h4 className="text-xs font-semibold text-primary">Recommended safety actions</h4>
                <ul className="flex flex-col gap-2 text-sm text-on-surface">
                  {result.actions.map((action, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span>{action}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <p className="text-[11px] text-on-surface-variant leading-relaxed border-t border-outline-variant pt-3">
                {result.limitations ||
                  'Advisory notice: Automated AI and rule-based assessments are not legally verified verdicts, and a low-risk score does not guarantee safety.'}
              </p>
            </div>
          </section>
        </div>

        {/* Instant Deterministic Rule-Based Engine Breakdown */}
        <section className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ListChecks className="w-4 h-4 text-primary" />
              <h2 className="text-lg font-semibold text-on-surface">
                Rule-Based Warning Signs ({ruleResult.matches.length})
              </h2>
            </div>
            <span
              className={`font-mono text-xs font-semibold tabular-nums ${
                ruleResult.level === 'safe'
                  ? 'text-primary'
                  : ruleResult.level === 'suspicious'
                    ? 'text-secondary'
                    : 'text-error'
              }`}
            >
              Rule Score: {ruleResult.score}/100 · {ruleResult.verdictLabel}
            </span>
          </div>
          <p className="text-sm text-on-surface-variant">
            Deterministic campus security rules evaluated instantly on every edit, explaining why specific links or phrases trigger risk warnings.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {ruleResult.matches.map((rule) => {
              const color =
                rule.severity === 'high'
                  ? '#FFB4AB'
                  : rule.severity === 'medium'
                    ? '#FFB95F'
                    : '#4EDEA3';
              return (
                <div
                  key={rule.id}
                  className="p-4 rounded bg-surface-container-low border border-outline-variant flex items-start gap-3"
                >
                  <FlagIcon icon={rule.icon} color={color} />
                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-on-surface">{rule.title}</p>
                      <span
                        className="font-mono text-[11px] font-semibold uppercase"
                        style={{ color }}
                      >
                        {rule.severity === 'safe' ? 'Trust Signal' : `${rule.weight > 0 ? `+${rule.weight}` : rule.weight} pts`}
                      </span>
                    </div>
                    <p className="text-xs text-on-surface-variant leading-relaxed">
                      {rule.explanation}
                    </p>
                    {rule.evidence && (
                      <span className="font-mono text-[11px] text-outline truncate">
                        Matched: {rule.evidence}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Personal Saved Scan History (Firestore) */}
        {user && scanHistory.length > 0 && (
          <section className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-primary" />
              <h2 className="text-lg font-semibold text-on-surface">Your Saved Scan History</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant text-xs font-semibold text-on-surface-variant">
                    <th className="py-2 pr-4">Finding</th>
                    <th className="py-2 pr-4">Target</th>
                    <th className="py-2 pr-4">Score</th>
                    <th className="py-2 pr-4">Scanned</th>
                    <th className="py-2 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant text-sm">
                  {scanHistory.map((item) => (
                    <tr key={item.id}>
                      <td className="py-3 pr-4 font-semibold text-on-surface whitespace-nowrap">
                        {item.title}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-on-surface-variant max-w-xs truncate">
                        {item.targetUrl}
                      </td>
                      <td
                        className={`py-3 pr-4 font-mono text-xs tabular-nums whitespace-nowrap ${
                          item.level === 'safe'
                            ? 'text-primary'
                            : item.level === 'suspicious'
                              ? 'text-secondary'
                              : 'text-error'
                        }`}
                      >
                        {item.score}/100
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-on-surface-variant whitespace-nowrap">
                        {item.createdAtLabel}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteScan(item.id)}
                          aria-label={`Delete scan ${item.title}`}
                          className="p-1.5 rounded hover:bg-surface-container-high text-on-surface-variant hover:text-error transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
};
