import React, { useState, useEffect } from 'react';
import {
  Shield,
  Radar,
  Flag,
  Link2,
  ScanSearch,
  BarChart2,
  Megaphone,
  ArrowRight,
  Play,
  PlayCircle,
  Menu,
  X,
  CheckCircle2,
  GraduationCap,
} from 'lucide-react';
import { BRIEFING_CARDS, HERO_ASSETS, PageId } from '../data/mockData';
import { SafeImage } from '../components/SafeImage';
import { SoundControl } from '../components/SoundControl';
import { soundEngine } from '../lib/sounds';

import { type User } from 'firebase/auth';

interface LandingPageProps {
  onNavigate: (page: PageId, prefillUrl?: string) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  volume: number;
  onVolumeChange: (v: number) => void;
  user: User | null;
  isAdmin: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  authError?: string | null;
}

const BLOCKED_FEED = [
  'Blocked: bursar-verify-tuition[.]net · 12s ago',
  'Blocked: careers-vertexlab[.]org · 28s ago',
  'Blocked: login-sso-northgate[.]co · 45s ago',
  'Blocked: awards-campus-grant[.]info · 1m ago',
];

function useCountUp(target: number, duration = 1000) {
  const [val, setVal] = useState(target);
  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setVal(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setVal(Math.round(target * eased));
      if (progress < 1) raf = requestAnimationFrame(tick);
    };
    setVal(0);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return val;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onNavigate,
  soundEnabled,
  onToggleSound,
  volume,
  onVolumeChange,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickUrl, setQuickUrl] = useState('');
  const [tickerIdx, setTickerIdx] = useState(0);
  const [tickerVisible, setTickerVisible] = useState(true);
  const [activeBriefing, setActiveBriefing] = useState<(typeof BRIEFING_CARDS)[number] | null>(null);

  const interceptedCount = useCountUp(14820);
  const studentsCount = useCountUp(62400);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => {
      setTickerVisible(false);
      window.setTimeout(() => {
        setTickerIdx((i) => (i + 1) % BLOCKED_FEED.length);
        setTickerVisible(true);
      }, 260);
    }, 4000);
    return () => window.clearInterval(id);
  }, []);

  const handleNav = (page: PageId, url?: string) => {
    soundEngine.play('nav');
    setMobileMenuOpen(false);
    onNavigate(page, url);
  };

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    soundEngine.play('radarPing');
    onNavigate('analyzer', quickUrl.trim());
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      {/* Top Bar Contract: Brand — Concise Nav — Primary Action */}
      <header className="sticky top-0 z-40 bg-surface-container-lowest border-b border-outline-variant">
        <div className="max-w-7xl mx-auto px-4 lg:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => handleNav('landing')}
            className="flex items-center gap-2 text-on-surface whitespace-nowrap shrink-0"
          >
            <span className="w-8 h-8 rounded bg-primary-container text-on-primary-container flex items-center justify-center">
              <Shield className="w-5 h-5" />
            </span>
            <span className="font-headline text-lg font-bold tracking-tight">PhishDesk</span>
          </button>

          <nav className="hidden lg:flex items-center gap-6" aria-label="Primary Navigation">
            <button
              type="button"
              onClick={() => handleNav('dashboard')}
              className="text-sm font-semibold text-on-surface-variant hover:text-primary transition-colors whitespace-nowrap shrink-0"
            >
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => handleNav('analyzer')}
              className="text-sm font-semibold text-on-surface-variant hover:text-primary transition-colors whitespace-nowrap shrink-0"
            >
              AI Analyzer
            </button>
            <button
              type="button"
              onClick={() => handleNav('alerts')}
              className="text-sm font-semibold text-on-surface-variant hover:text-primary transition-colors whitespace-nowrap shrink-0"
            >
              Alert Board
            </button>
            <button
              type="button"
              onClick={() => handleNav('tracking')}
              className="text-sm font-semibold text-on-surface-variant hover:text-primary transition-colors whitespace-nowrap shrink-0"
            >
              Track Report
            </button>
            <button
              type="button"
              onClick={() => handleNav('awareness')}
              className="text-sm font-semibold text-on-surface-variant hover:text-primary transition-colors whitespace-nowrap shrink-0"
            >
              Awareness
            </button>
            <button
              type="button"
              onClick={() => handleNav('analytics')}
              className="text-sm font-semibold text-on-surface-variant hover:text-primary transition-colors whitespace-nowrap shrink-0"
            >
              Analytics
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <SoundControl
              soundEnabled={soundEnabled}
              onToggleSound={onToggleSound}
              volume={volume}
              onVolumeChange={onVolumeChange}
            />
            <button
              type="button"
              onClick={() => {
                soundEngine.play('radarPing');
                onNavigate('analyzer');
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-9 rounded bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container hover:text-on-primary-container transition-colors whitespace-nowrap shrink-0"
            >
              <Radar className="w-4 h-4" />
              <span>Scan Now</span>
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.play('click');
                setMobileMenuOpen((v) => !v);
              }}
              aria-label="Open navigation menu"
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded bg-surface-container-high text-on-surface border border-outline-variant shrink-0"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="lg:hidden bg-surface-container-low border-t border-outline-variant px-4 py-3">
            <nav className="flex flex-col gap-1" aria-label="Mobile Navigation">
              {(
                [
                  ['dashboard', 'Dashboard'],
                  ['analyzer', 'AI Scam Analyzer'],
                  ['sandbox', 'Safe Sandbox'],
                  ['reporting', 'Scam Reporting'],
                  ['tracking', 'Track Report Status'],
                  ['alerts', 'Scam Alert Board'],
                  ['awareness', 'Scam Awareness Center'],
                  ['analytics', 'Analytics'],
                  ['admin', 'Admin Review'],
                ] as [PageId, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleNav(id)}
                  className="text-left px-3 py-2 rounded text-sm font-semibold text-on-surface hover:bg-surface-container-high"
                >
                  {label}
                </button>
              ))}
            </nav>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* Cinematic Split Hero */}
        <section className="border-b border-outline-variant bg-surface-container-lowest">
          <div className="max-w-7xl mx-auto px-4 lg:px-8 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6 flex flex-col gap-6">
              <div className="flex items-center gap-2 font-mono text-xs text-primary">
                <span>Campus Threat Feed</span>
                <span aria-hidden="true" className="text-outline">·</span>
                <span className="text-on-surface-variant">Northgate University Network</span>
              </div>

              <h1 className="font-headline text-3xl sm:text-5xl lg:text-[52px] font-bold leading-[1.1] tracking-tight text-on-surface text-balance">
                Think Before You Click. Stay Ahead of Scams.
              </h1>

              <p className="text-base text-on-surface-variant leading-relaxed max-w-prose">
                PhishDesk protects students, faculty, and university networks with real-time AI link inspection, crowd-verified campus scam alerts, and interactive fraud defense.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.play('radarPing');
                    onNavigate('analyzer');
                  }}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-11 rounded bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container hover:text-on-primary-container transition-colors whitespace-nowrap shrink-0"
                >
                  <Radar className="w-4 h-4" />
                  <span>Scan Now</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleNav('reporting')}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-11 rounded bg-surface-container-high text-on-surface border border-outline-variant text-sm font-semibold hover:bg-surface-bright transition-colors whitespace-nowrap shrink-0"
                >
                  <Flag className="w-4 h-4" />
                  <span>Report a Scam</span>
                </button>
              </div>

              {/* Live Quick-Check Bar */}
              <form
                onSubmit={handleQuickSubmit}
                className="bg-surface-container border border-outline-variant rounded-md p-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
              >
                <div className="relative flex-1 flex items-center">
                  <Link2 className="w-4 h-4 text-outline absolute left-3 pointer-events-none" />
                  <input
                    type="text"
                    value={quickUrl}
                    onChange={(e) => setQuickUrl(e.target.value)}
                    placeholder="Paste suspicious campus URL or SMS snippet..."
                    className="w-full rounded bg-surface-container-lowest border border-outline-variant pl-9 pr-3 py-2 font-mono text-xs text-on-surface placeholder:text-outline focus:border-primary"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded bg-surface-container-high text-primary border border-outline-variant text-xs font-semibold hover:bg-surface-bright transition-colors whitespace-nowrap shrink-0"
                >
                  Quick Inspect
                </button>
              </form>
            </div>

            {/* Animated Shield Visual Frame */}
            <div className="lg:col-span-6">
              <div className="relative rounded-lg bg-surface-container border border-outline-variant overflow-hidden">
                <button
                  type="button"
                  onClick={() => soundEngine.play('shieldActivate')}
                  title="Activate campus shield sound"
                  className="relative overflow-hidden block w-full text-left cursor-pointer group"
                >
                  <SafeImage
                    src={HERO_ASSETS.shield}
                    alt="Translucent emerald cybersecurity shield above university campus network map"
                    className="w-full aspect-video object-cover transition-transform duration-300 group-hover:scale-[1.015]"
                  />
                  <div
                    className="animate-hero-scan pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-transparent via-primary/20 to-transparent border-b border-primary/40"
                    aria-hidden="true"
                  />
                </button>
                <div className="p-4 bg-surface-container-low border-t border-outline-variant flex items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => soundEngine.play('radarPing')}
                    className="flex items-center gap-3 text-left group"
                    title="Play radar ping"
                  >
                    <svg className="w-11 h-11 shrink-0" viewBox="0 0 64 64" fill="none" aria-hidden="true">
                      <circle cx="32" cy="32" r="28" stroke="#3C4A42" strokeWidth="1.5" />
                      <circle
                        cx="32"
                        cy="32"
                        r="19"
                        stroke="#3C4A42"
                        strokeWidth="1"
                        strokeDasharray="3 3"
                        className="animate-ring"
                      />
                      <path
                        d="M32 32 L32 4 A28 28 0 0 1 56 18 Z"
                        fill="#4EDEA3"
                        fillOpacity="0.24"
                        className="animate-radar"
                      />
                      <circle cx="32" cy="32" r="4" fill="#4EDEA3" />
                    </svg>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-on-surface group-hover:text-primary transition-colors">
                        Active Campus Shield · 99.4% Precision
                      </p>
                      <p
                        className={`font-mono text-xs text-on-surface-variant tabular-nums transition-opacity duration-300 truncate ${
                          tickerVisible ? 'opacity-100' : 'opacity-0'
                        }`}
                      >
                        {BLOCKED_FEED[tickerIdx]}
                      </p>
                    </div>
                  </button>
                  <span className="text-xs font-semibold text-primary shrink-0 whitespace-nowrap">
                    Protected
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Animated Statistics Strip */}
        <section className="border-b border-outline-variant bg-surface-container-low">
          <div className="max-w-7xl mx-auto px-4 lg:px-8 py-8 grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-variant">Scams intercepted</span>
              <span className="font-headline text-2xl sm:text-4xl font-bold text-primary tabular-nums">
                {interceptedCount.toLocaleString('en-US')}
              </span>
              <span className="font-mono text-xs text-on-surface-variant">+18.4% this semester</span>
            </div>
            <div className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-variant">Students protected</span>
              <span className="font-headline text-2xl sm:text-4xl font-bold text-on-surface tabular-nums">
                {studentsCount.toLocaleString('en-US')}
              </span>
              <span className="font-mono text-xs text-on-surface-variant">Across 14 campuses</span>
            </div>
            <div className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-variant">Avg AI scan speed</span>
              <span className="font-headline text-2xl sm:text-4xl font-bold text-secondary tabular-nums">
                1.4s
              </span>
              <span className="font-mono text-xs text-on-surface-variant">URL · OCR · Domain</span>
            </div>
            <div className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-variant">Triage resolution</span>
              <span className="font-headline text-2xl sm:text-4xl font-bold text-on-surface tabular-nums">
                94.8%
              </span>
              <span className="font-mono text-xs text-on-surface-variant">Under 15 min SLA</span>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section className="max-w-7xl mx-auto px-4 lg:px-8 py-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="font-headline text-2xl sm:text-4xl font-bold text-on-surface">
                How PhishDesk Works
              </h2>
              <p className="text-sm text-on-surface-variant mt-2 max-w-prose">
                Three automated layers that turn a suspicious campus message into verified campus-wide immunity.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleNav('dashboard')}
              className="text-sm font-semibold text-primary hover:underline inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <span>Open Intelligence Dashboard</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
            <article className="card-hover-lift bg-surface-container border border-outline-variant hover:border-primary/60 rounded-md overflow-hidden flex flex-col h-full">
              <SafeImage
                src={HERO_ASSETS.scanner}
                alt="Optical AI scanner inspecting suspicious URLs and QR codes"
                className="w-full aspect-video object-cover border-b border-outline-variant"
              />
              <div className="p-6 flex flex-col gap-2 flex-1">
                <div className="flex items-center gap-2">
                  <ScanSearch className="w-5 h-5 text-primary shrink-0" />
                  <h3 className="text-lg font-semibold text-on-surface">Inspect Link or Screenshot</h3>
                </div>
                <p className="text-sm text-on-surface-variant leading-relaxed">
                  Paste any suspicious email, SMS, QR code, or job offer URL. Gemini AI checks lookalike domains, payment traps, and urgency cues.
                </p>
              </div>
            </article>

            <article className="card-hover-lift bg-surface-container border border-outline-variant hover:border-secondary/60 rounded-md overflow-hidden flex flex-col h-full">
              <SafeImage
                src={HERO_ASSETS.riskNodes}
                alt="Risk score gauge and geometric threat analysis nodes"
                className="w-full aspect-video object-cover border-b border-outline-variant"
              />
              <div className="p-6 flex flex-col gap-2 flex-1">
                <div className="flex items-center gap-2">
                  <BarChart2 className="w-5 h-5 text-secondary shrink-0" />
                  <h3 className="text-lg font-semibold text-on-surface">Instant Threat Score &amp; Flags</h3>
                </div>
                <p className="text-sm text-on-surface-variant leading-relaxed">
                  Receive a 0–100 risk score with highlighted red flags—such as spoofed .edu headers or upfront payment traps—in plain language.
                </p>
              </div>
            </article>

            <article className="card-hover-lift bg-surface-container border border-outline-variant hover:border-primary/60 rounded-md overflow-hidden flex flex-col h-full">
              <SafeImage
                src={HERO_ASSETS.alertTower}
                alt="Campus network tower broadcasting protective alert pulses"
                className="w-full aspect-video object-cover border-b border-outline-variant"
              />
              <div className="p-6 flex flex-col gap-2 flex-1">
                <div className="flex items-center gap-2">
                  <Megaphone className="w-5 h-5 text-primary shrink-0" />
                  <h3 className="text-lg font-semibold text-on-surface">Broadcast Campus Alert</h3>
                </div>
                <p className="text-sm text-on-surface-variant leading-relaxed">
                  Confirmed threats are reviewed by campus security analysts and published to the live Alert Board before other students click.
                </p>
              </div>
            </article>
          </div>
        </section>

        {/* Scam Awareness Video Previews */}
        <section className="border-t border-outline-variant bg-surface-container-low">
          <div className="max-w-7xl mx-auto px-4 lg:px-8 py-12">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
              <div>
                <h2 className="font-headline text-2xl sm:text-4xl font-bold text-on-surface">
                  Scam Awareness Briefings
                </h2>
                <p className="text-sm text-on-surface-variant mt-2 max-w-prose">
                  Short visual walkthroughs of the top fraud tactics hitting university campuses right now.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleNav('awareness')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded bg-surface-container-high border border-outline-variant text-sm font-semibold text-on-surface hover:border-primary transition-colors whitespace-nowrap shrink-0"
              >
                <span>Explore Awareness Center</span>
                <PlayCircle className="w-4 h-4 text-primary" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
              {BRIEFING_CARDS.map((card) => (
                <article
                  key={card.id}
                  className="card-hover-lift group bg-surface-container border border-outline-variant hover:border-primary/60 rounded-md overflow-hidden flex flex-col h-full"
                >
                  <div className="relative aspect-video bg-surface-container-lowest">
                    {card.image ? (
                      <SafeImage src={card.image} alt={card.alt} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#181C22] via-[#10141A] to-[#0E241C] border-b border-outline-variant">
                        <GraduationCap className="w-12 h-12 text-primary/70" />
                        <span className="font-mono text-xs text-on-surface-variant">
                          Grant Verification Guide
                        </span>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.play('click');
                        setActiveBriefing(card);
                      }}
                      aria-label={`Preview ${card.title} briefing`}
                      className="absolute inset-0 flex items-center justify-center bg-surface-dim/40 hover:bg-surface-dim/20 transition-colors"
                    >
                      <span className="w-12 h-12 rounded-full bg-primary text-on-primary flex items-center justify-center transition-transform duration-200 group-hover:scale-110">
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      </span>
                    </button>
                    <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-surface-container-lowest/90 font-mono text-xs text-on-surface tabular-nums">
                      {card.duration}
                    </span>
                  </div>
                  <div className="p-6 flex flex-col gap-1.5 flex-1">
                    <h3 className="text-lg font-semibold text-on-surface">{card.title}</h3>
                    <p className="text-sm text-on-surface-variant leading-relaxed">{card.description}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Briefing Modal */}
      {activeBriefing && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={activeBriefing.title}
          onClick={() => setActiveBriefing(null)}
        >
          <div
            className="w-full max-w-lg rounded-lg bg-surface-container border border-outline-variant p-6 flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-xs text-primary mb-1">
                  Briefing · {activeBriefing.duration}
                </p>
                <h3 className="font-headline text-xl font-bold text-on-surface">
                  {activeBriefing.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  soundEngine.play('click');
                  setActiveBriefing(null);
                }}
                aria-label="Close briefing"
                className="w-8 h-8 rounded bg-surface-container-high border border-outline-variant flex items-center justify-center text-on-surface-variant hover:text-on-surface"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-on-surface-variant">{activeBriefing.description}</p>
            <ul className="flex flex-col gap-2 bg-surface-container-lowest border border-outline-variant rounded-md p-4">
              {activeBriefing.keyPoints.map((pt) => (
                <li key={pt} className="flex items-start gap-2 text-sm text-on-surface">
                  <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveBriefing(null);
                  handleNav('awareness');
                }}
                className="px-4 py-2 rounded bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container hover:text-on-primary-container transition-colors"
              >
                Open Awareness Center
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="border-t border-outline-variant bg-surface-container-lowest">
        <div className="max-w-7xl mx-auto px-4 lg:px-8 py-10 grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="md:col-span-2 flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded bg-primary-container text-on-primary-container flex items-center justify-center">
                <Shield className="w-4 h-4" />
              </span>
              <span className="font-headline text-lg font-bold text-on-surface">PhishDesk</span>
            </div>
            <p className="text-sm text-on-surface-variant max-w-prose">
              Campus Scam Intelligence Platform protecting university communities through AI threat analysis and verified alert sharing.
            </p>
          </div>

          <div className="flex flex-col gap-2 items-start">
            <h4 className="text-xs font-semibold text-on-surface mb-1">Platform</h4>
            <button type="button" onClick={() => handleNav('dashboard')} className="text-sm text-on-surface-variant hover:text-primary">
              Threat Dashboard
            </button>
            <button type="button" onClick={() => handleNav('analyzer')} className="text-sm text-on-surface-variant hover:text-primary">
              AI Scam Analyzer
            </button>
            <button type="button" onClick={() => handleNav('reporting')} className="text-sm text-on-surface-variant hover:text-primary">
              Report a Scam
            </button>
            <button type="button" onClick={() => handleNav('alerts')} className="text-sm text-on-surface-variant hover:text-primary">
              Scam Alert Board
            </button>
          </div>

          <div className="flex flex-col gap-2 items-start">
            <h4 className="text-xs font-semibold text-on-surface mb-1">Security Ops</h4>
            <button type="button" onClick={() => handleNav('admin')} className="text-sm text-on-surface-variant hover:text-primary">
              Admin Review Queue
            </button>
            <button type="button" onClick={() => handleNav('awareness')} className="text-sm text-on-surface-variant hover:text-primary">
              Awareness Center
            </button>
            <button type="button" onClick={() => handleNav('analytics')} className="text-sm text-on-surface-variant hover:text-primary">
              Campus Analytics
            </button>
          </div>
        </div>
        <div className="border-t border-outline-variant py-4 px-4 lg:px-8 max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <p className="font-mono text-xs text-on-surface-variant">
            © 2026 PhishDesk Campus Security Intelligence. All rights reserved.
          </p>
          <p className="font-mono text-xs text-primary">Northgate University</p>
        </div>
      </footer>
    </div>
  );
};
