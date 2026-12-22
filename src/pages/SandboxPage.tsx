import React, { useState, useMemo } from 'react';
import {
  Box,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Copy,
  Check,
  Flag,
  Radar,
  HardDriveDownload,
  HardDriveUpload,
  Lock,
  ScanSearch,
  GraduationCap,
  QrCode,
  FileImage,
} from 'lucide-react';
import { type User } from 'firebase/auth';
import { PageId, ReviewTicket, ScamAlert } from '../data/mockData';
import { inspectLinkLocally, type LinkXrayResult } from '../lib/linkXray';
import { analyzeWithScamEngine } from '../lib/scamEngine';
import { decodeQrFromFile, runLocalOcr } from '../lib/localMediaInspect';
import { looksLikeMessageText, validateUploadedImage } from '../lib/imageValidator';
import { ScamPracticePanel } from '../components/ScamPracticePanel';
import { AppShell } from '../components/AppShell';
import { ScanProgressBar } from '../components/ScanProgressBar';
import { soundEngine } from '../lib/sounds';

type SandboxTab = 'xray' | 'practice' | 'media';

interface SandboxPageProps {
  onNavigate: (page: PageId, prefillUrl?: string) => void;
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

const SAMPLE_SANDBOX_URLS = [
  { label: 'portal-pay.net', url: 'https://portal-pay.net' },
  { label: 'IP Login', url: 'http://192.168.1.5/login' },
  { label: 'Shortener', url: 'https://bit.ly/abc' },
  { label: 'Punycode', url: 'https://xn--pple-43d.com' },
  { label: 'Official .edu', url: 'https://www.youruni.edu' },
];

export const SandboxPage: React.FC<SandboxPageProps> = ({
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
  const [activeTab, setActiveTab] = useState<SandboxTab>('xray');
  const [urlInput, setUrlInput] = useState('https://portal-pay.net');
  const [xrayResult, setXrayResult] = useState<LinkXrayResult | null>(() => {
    const initial = inspectLinkLocally('https://portal-pay.net');
    return initial.ok ? initial : null;
  });
  const [xrayPercent, setXrayPercent] = useState<number>(100);
  const [xrayStage, setXrayStage] = useState<string>('Ready · 100% local');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Local OCR / QR state
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaPercent, setMediaPercent] = useState(0);
  const [mediaStage, setMediaStage] = useState('Choose an image or QR code to scan locally');
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [qrDecoded, setQrDecoded] = useState<string | null>(null);
  const [ocrText, setOcrText] = useState<string | null>(null);

  // Local disk backup state
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [importedSummary, setImportedSummary] = useState<{
    exportedAt: string;
    alertCount: number;
    reportCount: number;
  } | null>(null);

  const localRulePreview = useMemo(
    () => analyzeWithScamEngine(urlInput, urlInput),
    [urlInput],
  );

  const ocrAnalysis = useMemo(() => {
    if (!ocrText) return null;
    return analyzeWithScamEngine(ocrText);
  }, [ocrText]);

  const qrXray = useMemo(() => {
    if (!qrDecoded) return null;
    return inspectLinkLocally(qrDecoded);
  }, [qrDecoded]);

  const handleInspect = (targetUrl?: string) => {
    const raw = (targetUrl ?? urlInput).trim();
    setErrorMsg(null);
    setXrayPercent(20);
    setXrayStage('Parsing URL syntax locally...');
    soundEngine.play('radarPing');

    const res = inspectLinkLocally(raw);
    if (!res.ok) {
      setXrayResult(null);
      setXrayPercent(100);
      setXrayStage('Validation failed');
      setErrorMsg(res.error);
      soundEngine.play('error');
      return;
    }

    setXrayPercent(55);
    setXrayStage('Checking TLD, punycode, IP & shorteners...');
    soundEngine.play('scanTick');
    window.setTimeout(() => {
      setXrayPercent(85);
      setXrayStage('Scoring lookalike & spoofing signals...');
    }, 80);
    window.setTimeout(() => {
      setXrayResult(res);
      setXrayPercent(100);
      setXrayStage(`Link X-Ray complete · ${res.verdict}`);
      soundEngine.play('complete');
      if (res.riskScore >= 50) {
        soundEngine.play('alert');
      } else if (res.verdict === 'Suspicious') {
        soundEngine.play('suspicious');
      } else {
        soundEngine.play('safe');
      }
    }, 160);
  };

  const handleCopyDefanged = async () => {
    if (!xrayResult) return;
    try {
      await navigator.clipboard.writeText(xrayResult.defangedFull);
      setCopied(true);
      soundEngine.play('copy');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const handleMediaFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so re-picking the same file always triggers onChange
    e.target.value = '';
    if (!file) return;

    setMediaError(null);
    setQrDecoded(null);
    setOcrText(null);
    setMediaPercent(5);
    setMediaStage('Verifying image file format & header...');

    const validation = await validateUploadedImage(file);
    if (!validation.ok) {
      setMediaPercent(0);
      setMediaStage('File rejected');
      setMediaError(validation.error);
      soundEngine.play('error');
      return;
    }

    setMediaBusy(true);
    setMediaPercent(12);
    setMediaStage('Preparing local OCR & QR engines...');
    soundEngine.play('radarPing');
    try {
      let qrPct = 0;
      let ocrPct = 0;
      let lastTick = 0;
      const updateCombined = (stage: string) => {
        const avg = Math.min(99, Math.max(12, Math.round(qrPct * 0.2 + ocrPct * 0.8)));
        setMediaPercent(avg);
        setMediaStage(stage);
        if (avg >= lastTick + 25 && avg < 100) {
          lastTick = avg;
          soundEngine.play('scanTick');
        }
      };

      const [qrRes, textRes] = await Promise.allSettled([
        decodeQrFromFile(file, (pct, stage) => {
          qrPct = pct;
          updateCombined(stage);
        }),
        runLocalOcr(file, (pct, stage) => {
          ocrPct = pct;
          updateCombined(stage);
        }),
      ]);
      const qrValue = qrRes.status === 'fulfilled' && qrRes.value ? qrRes.value.trim() : '';
      const ocrValue = textRes.status === 'fulfilled' && textRes.value ? textRes.value.trim() : '';
      const hasMessageText = looksLikeMessageText(ocrValue);

      if (!qrValue && !hasMessageText) {
        setQrDecoded(null);
        setOcrText(null);
        setMediaPercent(100);
        setMediaStage('Image rejected — not a message screenshot or QR');
        setMediaError(
          'No readable message text or QR code found. Upload a clear screenshot of a suspicious message, email, payment prompt, or QR code (not a random photo).',
        );
        soundEngine.play('error');
        return;
      }

      if (qrValue) {
        setQrDecoded(qrValue);
      }
      if (hasMessageText) {
        setOcrText(ocrValue);
      }
      setMediaPercent(100);
      setMediaStage('Local OCR & QR scan complete');
      soundEngine.play('complete');
    } catch (err) {
      setMediaPercent(100);
      setMediaStage('Image scan failed');
      setMediaError(err instanceof Error ? err.message : 'Unable to inspect image locally.');
      soundEngine.play('error');
    } finally {
      setMediaBusy(false);
    }
  };

  const handleExportBackup = () => {
    soundEngine.play('shieldActivate');
    const payload = {
      platform: 'PhishDesk',
      exportedAt: new Date().toISOString(),
      alerts,
      reports: tickets,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `phishdesk-evidence-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setBackupNotice(`Saved ${alerts.length} alerts and ${tickets.length} reports as a local JSON archive.`);
  };

  const handleImportPreview = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    soundEngine.play('click');
    setBackupNotice(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const alertCount = Array.isArray(parsed.alerts) ? parsed.alerts.length : 0;
        const reportCount = Array.isArray(parsed.reports) ? parsed.reports.length : 0;
        setImportedSummary({
          exportedAt: String(parsed.exportedAt || 'Unknown date'),
          alertCount,
          reportCount,
        });
        setBackupNotice(`Loaded "${file.name}" safely in read-only mode.`);
        soundEngine.play('safe');
      } catch {
        setBackupNotice('Selected file is not a valid PhishDesk JSON backup.');
        soundEngine.play('suspicious');
      }
    };
    reader.readAsText(file);
  };

  return (
    <AppShell
      activePage="sandbox"
      title="Safe Sandbox"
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
        label: '100% Client-Side',
        text: 'Runs locally, nothing is opened. Zero APIs or keys required.',
      }}
      headerAction={
        <span className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container-high border border-primary/40 font-mono text-[11px] font-semibold text-primary whitespace-nowrap shrink-0">
          <Lock className="w-3.5 h-3.5" />
          <span>Runs locally, nothing is opened</span>
        </span>
      }
    >
      <div className="flex flex-col gap-6">
        {/* Local Guarantee Banner (mobile visible too) + Tabs */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Sandbox tools">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'xray'}
              onClick={() => {
                soundEngine.play('tap');
                setActiveTab('xray');
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded border text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'xray'
                  ? 'bg-primary text-on-primary border-primary'
                  : 'bg-surface-container border-outline-variant text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <ScanSearch className="w-3.5 h-3.5" />
              <span>Link X-Ray</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'practice'}
              onClick={() => {
                soundEngine.play('tap');
                setActiveTab('practice');
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded border text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'practice'
                  ? 'bg-primary text-on-primary border-primary'
                  : 'bg-surface-container border-outline-variant text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5" />
              <span>Scam Practice Mode</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'media'}
              onClick={() => {
                soundEngine.play('tap');
                setActiveTab('media');
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded border text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'media'
                  ? 'bg-primary text-on-primary border-primary'
                  : 'bg-surface-container border-outline-variant text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Local OCR &amp; QR</span>
            </button>
          </div>

          <span className="md:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container-high border border-primary/40 font-mono text-[11px] font-semibold text-primary w-fit">
            <Lock className="w-3.5 h-3.5" />
            <span>Runs locally, nothing is opened</span>
          </span>
        </section>

        {/* TAB 1: LINK X-RAY */}
        {activeTab === 'xray' && (
          <>
            <section className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold text-on-surface flex items-center gap-2">
                    <Box className="w-5 h-5 text-primary" />
                    <span>Link X-Ray (Static Client-Side Dissector)</span>
                  </h2>
                  <p className="text-sm text-on-surface-variant mt-0.5">
                    Parses any URL locally in your browser. Zero network requests, no redirects, and link text is never clickable.
                  </p>
                </div>
                <span className="font-mono text-xs text-primary">No API Keys Needed</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-on-surface-variant">Quick test:</span>
                {SAMPLE_SANDBOX_URLS.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => {
                      soundEngine.play('click');
                      setUrlInput(s.url);
                      handleInspect(s.url);
                    }}
                    className="px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-on-surface hover:border-primary transition-colors whitespace-nowrap"
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleInspect();
                  }}
                  placeholder="Paste URL (e.g. https://portal-pay.net or http://192.168.1.5/login)"
                  className="flex-1 rounded bg-surface-container-lowest border border-outline-variant px-3.5 py-2.5 font-mono text-xs text-on-surface placeholder:text-outline focus:border-primary"
                />
                <button
                  type="button"
                  onClick={() => handleInspect()}
                  className="px-5 py-2.5 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container transition-colors whitespace-nowrap shrink-0"
                >
                  X-Ray Link
                </button>
              </div>

              <ScanProgressBar
                percent={xrayPercent}
                label={xrayStage}
                accent={errorMsg ? 'error' : xrayResult?.verdict === 'Suspicious' ? 'secondary' : 'primary'}
                compact
              />

              {errorMsg && (
                <p className="text-xs text-error bg-error/10 border border-error/40 rounded px-3 py-2" role="alert">
                  {errorMsg}
                </p>
              )}
            </section>

            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold text-on-surface">Parsed Link Anatomy</h3>
                  {xrayResult && (
                    <span
                      className={`font-mono text-xs font-bold px-2.5 py-1 rounded border ${
                        xrayResult.verdict === 'Suspicious'
                          ? 'text-error bg-error/10 border-error/40'
                          : 'text-primary bg-primary/10 border-primary/40'
                      }`}
                    >
                      {xrayResult.verdict.toUpperCase()} · {xrayResult.riskScore}/100
                    </span>
                  )}
                </div>

                {xrayResult ? (
                  <>
                    {/* Non-clickable defanged display */}
                    <div className="p-4 rounded bg-surface-container-lowest border border-outline-variant flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <span className="text-[11px] font-semibold text-on-surface-variant">
                          Non-Clickable Defanged Link (safe to inspect or share)
                        </span>
                        <p className="font-mono text-xs text-primary break-all mt-1 select-all">
                          {xrayResult.defangedFull}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyDefanged}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-on-surface hover:border-primary shrink-0"
                      >
                        {copied ? <Check className="w-3.5 h-3.5 text-primary" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copied ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                      <div className="p-3 rounded bg-surface-container-low border border-outline-variant">
                        <span className="text-on-surface-variant">Domain (plain text)</span>
                        <p className="font-mono font-semibold text-on-surface mt-1 break-all">
                          {xrayResult.domain}
                        </p>
                      </div>
                      <div className="p-3 rounded bg-surface-container-low border border-outline-variant">
                        <span className="text-on-surface-variant">TLD</span>
                        <p className={`font-mono font-semibold mt-1 ${xrayResult.isEdu ? 'text-primary' : xrayResult.hasRiskyTld ? 'text-error' : 'text-on-surface'}`}>
                          {xrayResult.tld || '(none / IP)'}
                        </p>
                      </div>
                      <div className="p-3 rounded bg-surface-container-low border border-outline-variant">
                        <span className="text-on-surface-variant">Subdomain Count</span>
                        <p className={`font-mono font-semibold mt-1 tabular-nums ${xrayResult.subdomainCount >= 3 ? 'text-secondary' : 'text-on-surface'}`}>
                          {xrayResult.subdomainCount}
                          {xrayResult.subdomain ? ` (${xrayResult.subdomain})` : ''}
                        </p>
                      </div>
                      <div className="p-3 rounded bg-surface-container-low border border-outline-variant">
                        <span className="text-on-surface-variant">Protocol / Port</span>
                        <p className={`font-mono font-semibold mt-1 ${xrayResult.hasInsecureHttp ? 'text-error' : 'text-primary'}`}>
                          {xrayResult.protocol.toUpperCase()} :{xrayResult.port}
                        </p>
                      </div>
                      <div className="p-3 rounded bg-surface-container-low border border-outline-variant">
                        <span className="text-on-surface-variant">Path</span>
                        <p className="font-mono font-semibold text-on-surface mt-1 truncate">
                          {xrayResult.path}
                        </p>
                      </div>
                      <div className="p-3 rounded bg-surface-container-low border border-outline-variant">
                        <span className="text-on-surface-variant">Lookalike / Hyphen</span>
                        <p className={`font-mono font-semibold mt-1 ${xrayResult.hasHyphenPattern || xrayResult.hasLookalikeBrand ? 'text-error' : 'text-primary'}`}>
                          {xrayResult.hasHyphenPattern || xrayResult.hasLookalikeBrand ? 'Detected' : 'None'}
                        </p>
                      </div>
                    </div>

                    {/* Structural Flags Matrix */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
                      {[
                        { label: 'Punycode (xn--)', bad: xrayResult.hasPunycode },
                        { label: 'IP-Address Host', bad: xrayResult.hasIpHost },
                        { label: 'URL Shortener', bad: xrayResult.isShortener },
                        { label: 'Risky TLD', bad: xrayResult.hasRiskyTld },
                      ].map((flag) => (
                        <div
                          key={flag.label}
                          className={`px-3 py-2 rounded border ${
                            flag.bad
                              ? 'bg-error/10 border-error/40 text-error'
                              : 'bg-surface-container-lowest border-outline-variant text-on-surface-variant'
                          }`}
                        >
                          {flag.bad ? 'YES · ' : 'NO · '}
                          {flag.label}
                        </div>
                      ))}
                    </div>

                    {xrayResult.queryParams.length > 0 && (
                      <div className="p-4 rounded bg-surface-container-lowest border border-outline-variant flex flex-col gap-1.5">
                        <span className="text-xs font-semibold text-on-surface-variant">
                          Query Parameters
                        </span>
                        {xrayResult.queryParams.map((p, idx) => (
                          <div key={`${p.key}-${idx}`} className="font-mono text-xs flex gap-2 break-all">
                            <span className="text-secondary">{p.key}:</span>
                            <span className="text-on-surface">{p.value}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.play('nav');
                          onNavigate('reporting', urlInput);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-on-surface hover:border-primary"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span>Report This Link</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.play('radarPing');
                          onNavigate('analyzer', urlInput);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container"
                      >
                        <Radar className="w-3.5 h-3.5" />
                        <span>Optional AI Deep Scan</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="p-8 rounded bg-surface-container-lowest border border-dashed border-outline-variant text-center text-sm text-on-surface-variant">
                    Enter a valid link and press <span className="text-on-surface font-semibold">X-Ray Link</span> to inspect its structure without opening it.
                  </div>
                )}
              </div>

              {/* Plain-English Reasons */}
              <div className="lg:col-span-5 bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-3">
                <h3 className="text-lg font-semibold text-on-surface">Plain-English Reasons</h3>
                {(xrayResult?.reasons ?? localRulePreview.matches.map((m) => ({
                  severity: m.severity === 'high' ? 'high' : m.severity === 'medium' ? 'medium' : 'safe',
                  label: m.title,
                  detail: m.explanation,
                }))).map((sig, i) => (
                  <div
                    key={`${sig.label}-${i}`}
                    className="p-3.5 rounded bg-surface-container-low border border-outline-variant flex items-start gap-2.5"
                  >
                    {sig.severity === 'high' ? (
                      <ShieldAlert className="w-4 h-4 text-error shrink-0 mt-0.5" />
                    ) : sig.severity === 'medium' ? (
                      <AlertTriangle className="w-4 h-4 text-secondary shrink-0 mt-0.5" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    )}
                    <div className="text-xs">
                      <p className="font-semibold text-on-surface">{sig.label}</p>
                      <p className="text-on-surface-variant mt-0.5 leading-relaxed">{sig.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}

        {/* TAB 2: SCAM PRACTICE MODE */}
        {activeTab === 'practice' && <ScamPracticePanel user={user} onSignIn={onSignIn} />}

        {/* TAB 3: LOCAL OCR + QR */}
        {activeTab === 'media' && (
          <section className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-on-surface flex items-center gap-2">
                  <FileImage className="w-5 h-5 text-primary" />
                  <span>Local Screenshot OCR &amp; QR Reader</span>
                </h2>
                <p className="text-sm text-on-surface-variant mt-0.5">
                  Reads visible text (Tesseract.js) and QR code links (jsQR) directly inside your browser—nothing is uploaded to any server.
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container cursor-pointer whitespace-nowrap">
                <FileImage className="w-4 h-4" />
                <span>{mediaBusy ? 'Reading locally...' : 'Choose Image / QR'}</span>
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                  onChange={handleMediaFile}
                  disabled={mediaBusy}
                  className="hidden"
                />
              </label>
            </div>

            {(mediaBusy || mediaPercent > 0) && (
              <ScanProgressBar
                percent={mediaPercent}
                label={mediaStage}
                accent={mediaError ? 'secondary' : 'primary'}
              />
            )}

            {mediaError && <p className="text-xs text-error">{mediaError}</p>}

            {qrDecoded && (
              <div className="p-4 rounded bg-surface-container-lowest border border-outline-variant flex flex-col gap-2">
                <span className="text-xs font-semibold text-secondary">Decoded QR Payload (non-clickable)</span>
                <p className="font-mono text-xs text-on-surface break-all">{qrDecoded}</p>
                {qrXray && qrXray.ok && (
                  <p className="text-xs font-mono text-primary">
                    Link X-Ray Verdict: {qrXray.verdict} ({qrXray.riskScore}/100) · Domain: {qrXray.defangedDomain}
                  </p>
                )}
              </div>
            )}

            {ocrText && (
              <div className="p-4 rounded bg-surface-container-lowest border border-outline-variant flex flex-col gap-2">
                <span className="text-xs font-semibold text-primary">Extracted OCR Text</span>
                <p className="font-mono text-xs text-on-surface whitespace-pre-wrap break-words">
                  {ocrText}
                </p>
                {ocrAnalysis && (
                  <p className="text-xs font-mono text-secondary pt-1">
                    Local Scam Engine Score: {ocrAnalysis.score}/100 ({ocrAnalysis.riskLabel})
                  </p>
                )}
              </div>
            )}
          </section>
        )}

        {/* Local Disk / USB Evidence Archive (preserved) */}
        <section className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-on-surface">
                Offline Evidence Disk Backup
              </h2>
              <p className="text-sm text-on-surface-variant mt-0.5">
                Export your current alerts and report queue to a local drive or USB disk (e.g., SanDisk), or preview an archived JSON backup safely offline.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExportBackup}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container transition-colors whitespace-nowrap"
              >
                <HardDriveDownload className="w-4 h-4" />
                <span>Export Backup (.json)</span>
              </button>
              <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-on-surface hover:border-primary cursor-pointer whitespace-nowrap">
                <HardDriveUpload className="w-4 h-4" />
                <span>Inspect Backup File</span>
                <input type="file" accept="application/json,.json" onChange={handleImportPreview} className="hidden" />
              </label>
            </div>
          </div>

          {backupNotice && (
            <p className="text-xs font-mono text-primary">{backupNotice}</p>
          )}
          {importedSummary && (
            <div className="p-3.5 rounded bg-surface-container-lowest border border-outline-variant text-xs text-on-surface flex flex-wrap gap-4 font-mono">
              <span>Exported: {importedSummary.exportedAt}</span>
              <span className="text-primary">Alerts: {importedSummary.alertCount}</span>
              <span className="text-secondary">Reports: {importedSummary.reportCount}</span>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
};
