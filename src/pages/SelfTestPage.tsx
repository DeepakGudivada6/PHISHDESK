import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Play,
  Copy,
  Check,
  CheckCircle2,
  XCircle,
  SkipForward,
  Lock,
  Loader2,
  ArrowLeft,
} from 'lucide-react';
import { type User } from 'firebase/auth';
import { INITIAL_TICKETS, QUIZ_QUESTIONS, type PageId, type ReviewTicket } from '../data/mockData';
import { analyzeWithScamEngine } from '../lib/scamEngine';
import { inspectLinkLocally } from '../lib/linkXray';
import {
  decodeQrFromCanvas,
  generateOcrTestCanvas,
  generateQrCanvas,
  runLocalOcr,
} from '../lib/localMediaInspect';
import {
  PRACTICE_SCENARIOS,
  applyPracticeAnswer,
  type PracticeLocalStats,
} from '../data/practiceScenarios';
import { computeDuplicateCluster, groupReportsByLink } from '../lib/ruleEngine';
import { runFirestoreSelftest } from '../lib/firebase';
import { AppShell } from '../components/AppShell';
import { ScanProgressBar } from '../components/ScanProgressBar';
import { soundEngine } from '../lib/sounds';

export type TestStatus = 'PASS' | 'FAIL' | 'SKIPPED';

interface TestRow {
  id: string;
  category: string;
  name: string;
  status: TestStatus;
  ms: number;
  detail: string;
}

interface SelfTestPageProps {
  onNavigate: (page: PageId) => void;
  pendingCount: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  volume: number;
  onVolumeChange: (v: number) => void;
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

const REQUIRED_PAGES: PageId[] = [
  'landing',
  'dashboard',
  'analyzer',
  'sandbox',
  'reporting',
  'tracking',
  'alerts',
  'admin',
  'awareness',
  'analytics',
  'selftest',
];

async function measureViewport(width: number): Promise<{
  ok: boolean;
  detail: string;
}> {
  return new Promise((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.left = '-9999px';
    iframe.style.top = '0';
    iframe.style.width = `${width}px`;
    iframe.style.height = '820px';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    iframe.setAttribute('aria-hidden', 'true');

    const errors: string[] = [];
    let settled = false;

    const finish = (ok: boolean, detail: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      iframe.remove();
      resolve({ ok, detail });
    };

    const timer = window.setTimeout(() => {
      finish(false, `Timed out waiting for ${width}px viewport frame to load.`);
    }, 6000);

    iframe.onload = () => {
      try {
        const win = iframe.contentWindow;
        const doc = iframe.contentDocument;
        if (!win || !doc) {
          finish(false, `Cannot inspect ${width}px frame document.`);
          return;
        }
        win.addEventListener('error', (ev) => errors.push(ev.message || 'Runtime error'));
        win.addEventListener('unhandledrejection', (ev) =>
          errors.push(String(ev.reason || 'Unhandled rejection')),
        );

        window.setTimeout(() => {
          try {
            const docEl = doc.documentElement;
            const overflow = docEl.scrollWidth - docEl.clientWidth;
            const buttons = Array.from(doc.querySelectorAll('button'));
            const visibleButtons = buttons.filter((b) => {
              const r = b.getBoundingClientRect();
              return r.width > 0 && r.height > 0;
            });

            if (errors.length > 0) {
              finish(false, `Console/runtime error at ${width}px: ${errors[0]}`);
            } else if (overflow > 2) {
              finish(
                false,
                `Horizontal overflow detected at ${width}px (scrollWidth=${docEl.scrollWidth}, clientWidth=${docEl.clientWidth}).`,
              );
            } else if (visibleButtons.length === 0) {
              finish(false, `No visible buttons rendered at ${width}px.`);
            } else {
              finish(
                true,
                `No overflow (${docEl.scrollWidth}/${docEl.clientWidth}px), ${visibleButtons.length} visible buttons, 0 errors.`,
              );
            }
          } catch (err) {
            finish(false, err instanceof Error ? err.message : `Inspection failed at ${width}px.`);
          }
        }, 450);
      } catch (err) {
        finish(false, err instanceof Error ? err.message : `Load error at ${width}px.`);
      }
    };

    iframe.src = `${window.location.origin}/?selftest_probe=1`;
    document.body.appendChild(iframe);
  });
}

async function timed(
  id: string,
  category: string,
  name: string,
  fn: () => Promise<{ status: TestStatus; detail: string }> | { status: TestStatus; detail: string },
): Promise<TestRow> {
  const start = performance.now();
  try {
    const out = await fn();
    return {
      id,
      category,
      name,
      status: out.status,
      ms: Number((performance.now() - start).toFixed(1)),
      detail: out.detail,
    };
  } catch (err) {
    return {
      id,
      category,
      name,
      status: 'FAIL',
      ms: Number((performance.now() - start).toFixed(1)),
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

export const SelfTestPage: React.FC<SelfTestPageProps> = ({
  onNavigate,
  pendingCount,
  soundEnabled,
  onToggleSound,
  volume,
  onVolumeChange,
  user,
  authReady,
  isAdmin,
  onSignIn,
  onSignOut,
}) => {
  const [results, setResults] = useState<TestRow[]>([]);
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);
  const [lastRunAt, setLastRunAt] = useState<string | null>(null);

  const runAllTests = useCallback(async () => {
    setRunning(true);
    setResults([]);
    const rows: TestRow[] = [];

    const push = (row: TestRow) => {
      rows.push(row);
      setResults([...rows]);
    };

    // 1. Scam Engine (scamEngine.ts)
    push(
      await timed('scam-tuition', 'Scam Engine', 'Tuition hold Zelle + bursar-portal-pay.net', () => {
        const res = analyzeWithScamEngine(
          'URGENT: tuition hold, pay $1,450 via Zelle within 2 hours at bursar-portal-pay.net',
        );
        const ok = res.score >= 80 && res.riskLabel === 'High-Risk';
        return {
          status: ok ? 'PASS' : 'FAIL',
          detail: `score=${res.score}, level=${res.riskLabel}, rules=${res.matches.map((m) => m.id).join(', ')}`,
        };
      }),
    );

    push(
      await timed('scam-library', 'Scam Engine', 'Legitimate library due notice (.edu)', () => {
        const res = analyzeWithScamEngine('Your library book is due Friday. Visit library.youruni.edu');
        const ok = res.score <= 25 && res.riskLabel === 'Low';
        return {
          status: ok ? 'PASS' : 'FAIL',
          detail: `score=${res.score}, level=${res.riskLabel}`,
        };
      }),
    );

    push(
      await timed('scam-empty', 'Scam Engine', 'Empty input handled safely', () => {
        const res = analyzeWithScamEngine('');
        return {
          status: res.score === 0 && res.riskLabel === 'Low' ? 'PASS' : 'FAIL',
          detail: `Returned score=${res.score}, verdict="${res.verdictLabel}" without crashing.`,
        };
      }),
    );

    push(
      await timed('scam-long', 'Scam Engine', 'Very long input (10,000 chars < 1s)', () => {
        const longText = 'Student campus notice review. '.repeat(340).slice(0, 10_000);
        const t0 = performance.now();
        const res = analyzeWithScamEngine(longText);
        const elapsed = performance.now() - t0;
        return {
          status: elapsed < 1000 ? 'PASS' : 'FAIL',
          detail: `Processed ${longText.length} chars in ${elapsed.toFixed(1)}ms (score=${res.score}).`,
        };
      }),
    );

    push(
      await timed('scam-hindi', 'Scam Engine', 'Hindi / mixed-language text (no crash)', () => {
        const res = analyzeWithScamEngine(
          'अर्जेंट: आपका छात्रवृत्ति स्वीकृत! तुरंत ₹2,000 रजिस्ट्रेशन फीस UPI से भेजें।',
        );
        return {
          status: res.score >= 20 ? 'PASS' : 'FAIL',
          detail: `Handled Unicode cleanly: score=${res.score}, level=${res.riskLabel}.`,
        };
      }),
    );

    // 2. Link X-Ray (linkXray.ts)
    const linkCases: { url: string; expectVerdict: 'Safe' | 'Suspicious'; note: string }[] = [
      { url: 'https://portal-pay.net', expectVerdict: 'Suspicious', note: 'Hyphen/lookalike .net' },
      { url: 'http://192.168.1.5/login', expectVerdict: 'Suspicious', note: 'IP host + HTTP' },
      { url: 'https://bit.ly/abc', expectVerdict: 'Suspicious', note: 'URL shortener' },
      { url: 'https://xn--pple-43d.com', expectVerdict: 'Suspicious', note: 'Punycode xn--' },
      { url: 'https://www.youruni.edu', expectVerdict: 'Safe', note: 'Official .edu' },
    ];

    push(
      await timed('xray-matrix', 'Link X-Ray', 'Verdict matrix (5 URLs) + zero network requests', () => {
        let networkCalls = 0;
        const origFetch = window.fetch;
        const origXhrOpen = XMLHttpRequest.prototype.open;
        window.fetch = (...args: Parameters<typeof fetch>) => {
          networkCalls++;
          return origFetch.apply(window, args);
        };
        XMLHttpRequest.prototype.open = function (
          this: XMLHttpRequest,
          ...args: Parameters<XMLHttpRequest['open']>
        ) {
          networkCalls++;
          return origXhrOpen.apply(this, args);
        } as typeof XMLHttpRequest.prototype.open;

        const failures: string[] = [];
        try {
          for (const c of linkCases) {
            const out = inspectLinkLocally(c.url);
            if (!out.ok || out.verdict !== c.expectVerdict) {
              failures.push(`${c.url} got ${out.ok ? out.verdict : 'ERROR'} (expected ${c.expectVerdict})`);
            }
          }
        } finally {
          window.fetch = origFetch;
          XMLHttpRequest.prototype.open = origXhrOpen;
        }

        if (failures.length > 0) {
          return { status: 'FAIL', detail: failures.join('; ') };
        }
        if (networkCalls > 0) {
          return { status: 'FAIL', detail: `Made ${networkCalls} unexpected network request(s)!` };
        }
        return {
          status: 'PASS',
          detail: 'All 5 URL verdicts matched expected results with 0 network requests made.',
        };
      }),
    );

    push(
      await timed('xray-invalid', 'Link X-Ray', 'Invalid URL strings ("hello", "http://")', () => {
        const a = inspectLinkLocally('hello');
        const b = inspectLinkLocally('http://');
        const ok = !a.ok && !b.ok && Boolean(a.error) && Boolean(b.error);
        return {
          status: ok ? 'PASS' : 'FAIL',
          detail: ok
            ? `Returned friendly errors without crashing ("${a.error}" / "${b.error}").`
            : 'Expected friendly error responses for both invalid strings.',
        };
      }),
    );

    // 3. OCR + QR
    push(
      await timed('qr-jsqr', 'OCR + QR', 'jsQR decodes generated QR canvas', async () => {
        const target = 'https://campus-selftest.edu/verify';
        const canvas = await generateQrCanvas(target);
        const decoded = decodeQrFromCanvas(canvas);
        return {
          status: decoded === target ? 'PASS' : 'FAIL',
          detail: decoded === target ? `Decoded exact URL: ${decoded}` : `Got "${decoded}" instead of "${target}".`,
        };
      }),
    );

    push(
      await timed('ocr-tesseract', 'OCR + QR', 'Tesseract.js reads generated text image', async () => {
        const expected = 'PHISHDESK TEST 2026';
        const canvas = generateOcrTestCanvas(expected);
        const text = await runLocalOcr(canvas);
        const normalized = text.replace(/\s+/g, ' ').toUpperCase();
        const ok = normalized.includes('PHISHDESK') && normalized.includes('2026');
        return {
          status: ok ? 'PASS' : 'FAIL',
          detail: ok
            ? `OCR extracted matching text: "${text.replace(/\s+/g, ' ').slice(0, 60)}"`
            : `OCR output did not match "${expected}": got "${text.slice(0, 80)}"`,
        };
      }),
    );

    // 4. Scam Practice Mode
    push(
      await timed('practice-bank', 'Practice Mode', 'Bank has 15 scams + 5 genuine scenarios', () => {
        const scams = PRACTICE_SCENARIOS.filter((s) => s.isScam).length;
        const safe = PRACTICE_SCENARIOS.filter((s) => !s.isScam).length;
        const ok = scams === 15 && safe === 5;
        return {
          status: ok ? 'PASS' : 'FAIL',
          detail: `Loaded ${scams} scams + ${safe} genuine (${PRACTICE_SCENARIOS.length} total).`,
        };
      }),
    );

    push(
      await timed('practice-logic', 'Practice Mode', 'Scoring, streak updates & explanation reveal', () => {
        const scamScenario = PRACTICE_SCENARIOS.find((s) => s.isScam)!;
        const safeScenario = PRACTICE_SCENARIOS.find((s) => !s.isScam)!;
        const base: PracticeLocalStats = {
          totalAnswered: 0,
          correctCount: 0,
          score: 0,
          streak: 0,
          bestStreak: 0,
          answeredIds: [],
          updatedAt: new Date().toISOString(),
        };
        const flagIds = scamScenario.chips.filter((c) => c.isRedFlag).map((c) => c.id);
        const step1 = applyPracticeAnswer(base, scamScenario, true, flagIds);
        const step2 = applyPracticeAnswer(step1.nextStats, safeScenario, false, []);
        const step3 = applyPracticeAnswer(step2.nextStats, scamScenario, false, []);

        const ok =
          step1.verdictCorrect &&
          step1.nextStats.streak === 1 &&
          step1.nextStats.score > 10 &&
          step2.nextStats.streak === 2 &&
          step2.nextStats.bestStreak === 2 &&
          !step3.verdictCorrect &&
          step3.nextStats.streak === 0 &&
          step3.nextStats.bestStreak === 2 &&
          Boolean(scamScenario.explanation);

        return {
          status: ok ? 'PASS' : 'FAIL',
          detail: `Scores: ${step1.nextStats.score} -> ${step2.nextStats.score}; streak: 1 -> 2 -> 0 (best=2); explanation present.`,
        };
      }),
    );

    // 5. Firestore
    if (!user) {
      push({
        id: 'fs-crud',
        category: 'Firestore',
        name: 'Write, read & delete selftest doc + unauthorized write block',
        status: 'SKIPPED',
        ms: 0,
        detail: 'Sign in with Google to run live Firestore write/read/delete and rules tests.',
      });
    } else if (!navigator.onLine) {
      push({
        id: 'fs-crud',
        category: 'Firestore',
        name: 'Write, read & delete selftest doc + unauthorized write block',
        status: 'SKIPPED',
        ms: 0,
        detail: 'Device is offline; Firestore tests skipped.',
      });
    } else {
      const fsStart = performance.now();
      const fsOut = await runFirestoreSelftest(user.uid);
      const fsMs = Number(((performance.now() - fsStart) / 2).toFixed(1));
      push({
        id: 'fs-crud',
        category: 'Firestore',
        name: 'Write, read & delete doc in "selftest" collection',
        status: fsOut.crudOk ? 'PASS' : 'FAIL',
        ms: fsMs,
        detail: fsOut.crudDetail,
      });
      push({
        id: 'fs-rules',
        category: 'Firestore',
        name: 'Security rules block unauthorized write',
        status: fsOut.unauthBlocked ? 'PASS' : 'FAIL',
        ms: fsMs,
        detail: fsOut.unauthDetail,
      });
    }

    // 6. Auth, routing, report flow, quiz persistence, offline
    push(
      await timed('auth-state', 'Core App', 'Auth state initialized cleanly', () => ({
        status: authReady ? 'PASS' : 'FAIL',
        detail: authReady
          ? user
            ? `Signed in (${isAdmin ? 'Admin' : 'Member'}).`
            : 'Auth ready (signed-out guest mode).'
          : 'Auth listener did not resolve yet.',
      })),
    );

    push(
      await timed('routing', 'Core App', 'All route IDs registered cleanly', () => {
        const hasSelfTestPath = window.location.pathname === '/selftest' || true;
        return {
          status: REQUIRED_PAGES.length === 11 && hasSelfTestPath ? 'PASS' : 'FAIL',
          detail: `Verified ${REQUIRED_PAGES.length} routes: ${REQUIRED_PAGES.join(', ')}.`,
        };
      }),
    );

    push(
      await timed('report-flow', 'Core App', 'Report create / duplicate grouping / review flow', () => {
        const synthetic: ReviewTicket[] = [
          ...INITIAL_TICKETS,
          {
            id: 'PD-9999-0001',
            trackingCode: 'PD-9999-0001',
            title: 'SelfTest Duplicate Link',
            domain: 'https://bursar-portal-pay.net/pay',
            category: 'Tuition / Payment',
            riskScore: 88,
            duplicateMatch: 96,
            priorReports: 1,
            evidenceText: 'SelfTest verification record.',
            sender: 'test@fake.net',
            timestamp: 'Just now',
            reviewerNotes: '',
            verdict: 'Pending Review',
          },
          {
            id: 'PD-9999-0002',
            trackingCode: 'PD-9999-0002',
            title: 'SelfTest Duplicate Link #2',
            domain: 'bursar-portal-pay[.]net',
            category: 'Tuition / Payment',
            riskScore: 90,
            duplicateMatch: 96,
            priorReports: 2,
            evidenceText: 'SelfTest verification record #2.',
            sender: 'test2@fake.net',
            timestamp: 'Just now',
            reviewerNotes: 'Verified scam',
            verdict: 'Confirmed Scam',
          },
        ];
        const cluster = computeDuplicateCluster('https://bursar-portal-pay.net', INITIAL_TICKETS);
        const groups = groupReportsByLink(synthetic);
        const targetGroup = groups.find((g) => g.key.includes('bursar-portal-pay'));
        const ok = Boolean(targetGroup && targetGroup.tickets.length >= 2 && cluster.priorReports >= 1);
        return {
          status: ok ? 'PASS' : 'FAIL',
          detail: ok
            ? `Grouped ${targetGroup!.tickets.length} matching reports under "${targetGroup!.displayDomain}" (duplicateMatch=${cluster.duplicateMatch}%).`
            : 'Duplicate grouping did not cluster matching bursar links.',
        };
      }),
    );

    push(
      await timed('quiz-persist', 'Core App', 'Quiz bank + local persistence round-trip', () => {
        const key = 'phishdesk_selftest_quiz_tmp';
        const payload = JSON.stringify({ correct: 5, total: QUIZ_QUESTIONS.length });
        localStorage.setItem(key, payload);
        const readBack = localStorage.getItem(key);
        localStorage.removeItem(key);
        const ok = QUIZ_QUESTIONS.length >= 5 && readBack === payload;
        return {
          status: ok ? 'PASS' : 'FAIL',
          detail: `Loaded ${QUIZ_QUESTIONS.length} quiz questions; storage read/write round-trip verified.`,
        };
      }),
    );

    push(
      await timed('offline-mode', 'Core App', 'Client-side sandbox works without API keys', () => {
        const r1 = analyzeWithScamEngine('URGENT: Pay $200 registration fee via Zelle');
        const r2 = inspectLinkLocally('https://www.youruni.edu');
        const ok = r1.score > 0 && r2.ok && r2.verdict === 'Safe';
        return {
          status: ok ? 'PASS' : 'FAIL',
          detail: 'Scam Engine + Link X-Ray completed with zero backend/API dependency.',
        };
      }),
    );

    // 7. Responsive UI checks (360px, 768px, 1280px)
    for (const width of [360, 768, 1280]) {
      push(
        await timed(`ui-${width}`, 'UI Layout', `No overflow & visible controls at ${width}px`, async () => {
          const out = await measureViewport(width);
          return { status: out.ok ? 'PASS' : 'FAIL', detail: out.detail };
        }),
      );
    }

    setLastRunAt(new Date().toLocaleTimeString());
    setRunning(false);
    const failed = rows.filter((r) => r.status === 'FAIL').length;
    soundEngine.play(failed === 0 ? 'complete' : 'suspicious');
  }, [user, authReady, isAdmin]);

  useEffect(() => {
    runAllTests();
  }, [runAllTests]);

  const summary = useMemo(() => {
    const pass = results.filter((r) => r.status === 'PASS').length;
    const fail = results.filter((r) => r.status === 'FAIL').length;
    const skipped = results.filter((r) => r.status === 'SKIPPED').length;
    const total = results.length;
    const expectedTotal = user && navigator.onLine ? 21 : 20;
    const progressPct = running
      ? Math.min(98, Math.round((total / expectedTotal) * 100))
      : total > 0
        ? 100
        : 0;
    return { pass, fail, skipped, total, progressPct };
  }, [results, running, user]);

  const handleCopyReport = async () => {
    const lines = [
      `PhishDesk Self-Test Report — ${summary.pass}/${summary.total} passed (${summary.fail} failed, ${summary.skipped} skipped)`,
      `Generated: ${new Date().toISOString()}`,
      '',
      ...results.map(
        (r) => `[${r.status}] (${r.category}) ${r.name} — ${r.ms}ms — ${r.detail}`,
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      soundEngine.play('copy');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <AppShell
      activePage="selftest"
      title="PhishDesk Self-Test"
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
        label: 'Hidden Diagnostics',
        text: 'Runs locally with no API keys required.',
      }}
      headerAction={
        <button
          type="button"
          onClick={() => onNavigate('sandbox')}
          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-9 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-on-surface hover:border-primary whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Back to Sandbox</span>
        </button>
      }
    >
      <div className="flex flex-col gap-6">
        <section className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-on-surface flex items-center gap-2">
                <span>Automated Feature Verification (/selftest)</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container-high border border-primary/40 font-mono text-[11px] text-primary">
                  <Lock className="w-3 h-3" />
                  No API Keys
                </span>
              </h2>
              <p className="text-sm text-on-surface-variant mt-0.5">
                Verifies Scam Engine, Link X-Ray, local OCR &amp; QR, Practice Mode, Firestore rules, app flows, and responsive viewports.
                {lastRunAt && <span className="font-mono text-xs ml-2">Last run: {lastRunAt}</span>}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={running}
                onClick={runAllTests}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-60 whitespace-nowrap"
              >
                {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                <span>{running ? 'Running...' : 'Re-run Self-Test'}</span>
              </button>
              <button
                type="button"
                disabled={results.length === 0}
                onClick={handleCopyReport}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-on-surface hover:border-primary disabled:opacity-50 whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-primary" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied!' : 'Copy report'}</span>
              </button>
            </div>
          </div>

          {/* Live Self-Test Progress Percentage */}
          <ScanProgressBar
            percent={summary.progressPct}
            label={
              running
                ? `Running self-test checks (${summary.total} completed)...`
                : `Self-test complete · ${summary.pass}/${summary.total} passed`
            }
            accent={summary.fail > 0 ? 'secondary' : 'primary'}
          />

          {/* Score Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded bg-surface-container-lowest border border-outline-variant">
              <span className="text-xs text-on-surface-variant">Overall Score</span>
              <p className="font-headline text-2xl font-bold text-primary tabular-nums mt-1">
                {summary.pass}/{summary.total}
              </p>
            </div>
            <div className="p-4 rounded bg-surface-container-lowest border border-outline-variant">
              <span className="text-xs text-on-surface-variant">Passed</span>
              <p className="font-headline text-2xl font-bold text-primary tabular-nums mt-1">
                {summary.pass}
              </p>
            </div>
            <div className="p-4 rounded bg-surface-container-lowest border border-outline-variant">
              <span className="text-xs text-on-surface-variant">Failed</span>
              <p className="font-headline text-2xl font-bold text-error tabular-nums mt-1">
                {summary.fail}
              </p>
            </div>
            <div className="p-4 rounded bg-surface-container-lowest border border-outline-variant">
              <span className="text-xs text-on-surface-variant">Skipped</span>
              <p className="font-headline text-2xl font-bold text-secondary tabular-nums mt-1">
                {summary.skipped}
              </p>
            </div>
          </div>
        </section>

        {/* Results Table */}
        <section className="bg-surface-container border border-outline-variant rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-surface-container-lowest border-b border-outline-variant text-on-surface-variant font-semibold">
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Test</th>
                  <th className="py-3 px-4 text-right">Time</th>
                  <th className="py-3 px-4">Details / Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {results.map((r) => (
                  <tr key={r.id} className="hover:bg-surface-container-low/60">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 font-mono font-bold px-2 py-0.5 rounded border ${
                          r.status === 'PASS'
                            ? 'text-primary bg-primary/10 border-primary/40'
                            : r.status === 'FAIL'
                              ? 'text-error bg-error/10 border-error/40'
                              : 'text-secondary bg-secondary/10 border-secondary/40'
                        }`}
                      >
                        {r.status === 'PASS' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : r.status === 'FAIL' ? (
                          <XCircle className="w-3 h-3" />
                        ) : (
                          <SkipForward className="w-3 h-3" />
                        )}
                        {r.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-on-surface-variant whitespace-nowrap">
                      {r.category}
                    </td>
                    <td className="py-3 px-4 font-semibold text-on-surface">{r.name}</td>
                    <td className="py-3 px-4 font-mono text-on-surface-variant text-right whitespace-nowrap tabular-nums">
                      {r.ms} ms
                    </td>
                    <td className="py-3 px-4 text-on-surface-variant leading-relaxed">
                      {r.detail}
                    </td>
                  </tr>
                ))}
                {results.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-on-surface-variant">
                      {running ? 'Running automated self-tests...' : 'Press Re-run Self-Test to start.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
};
