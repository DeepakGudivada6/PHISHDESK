import React, { useEffect, useState } from 'react';
import {
  Flame,
  Trophy,
  CheckCircle2,
  XCircle,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ArrowRight,
  CloudUpload,
  HardDrive,
} from 'lucide-react';
import { type User } from 'firebase/auth';
import {
  PRACTICE_SCENARIOS,
  applyPracticeAnswer,
  loadLocalPracticeStats,
  saveLocalPracticeStats,
  type PracticeLocalStats,
} from '../data/practiceScenarios';
import {
  fetchPracticeLeaderboard,
  savePracticeProgress,
  type PracticeLeaderboardEntry,
} from '../lib/firebase';
import { soundEngine } from '../lib/sounds';

interface ScamPracticePanelProps {
  user: User | null;
  onSignIn: () => void;
}

export const ScamPracticePanel: React.FC<ScamPracticePanelProps> = ({ user, onSignIn }) => {
  const [stats, setStats] = useState<PracticeLocalStats>(() => loadLocalPracticeStats());
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedChips, setSelectedChips] = useState<string[]>([]);
  const [lastResult, setLastResult] = useState<{
    guessedScam: boolean;
    verdictCorrect: boolean;
    redFlagsMatched: number;
    redFlagsTotal: number;
    pointsEarned: number;
  } | null>(null);
  const [syncLabel, setSyncLabel] = useState<string>(user ? 'Cloud sync ready' : 'Saved locally (offline)');
  const [leaderboard, setLeaderboard] = useState<PracticeLeaderboardEntry[]>([]);

  const scenario = PRACTICE_SCENARIOS[currentIndex];
  const accuracyPct =
    stats.totalAnswered > 0 ? Math.round((stats.correctCount / stats.totalAnswered) * 100) : 0;

  useEffect(() => {
    let active = true;
    fetchPracticeLeaderboard().then((rows) => {
      if (active) setLeaderboard(rows);
    });
    return () => {
      active = false;
    };
  }, [user]);

  const toggleChip = (chipId: string) => {
    if (lastResult) return;
    soundEngine.play('tap');
    setSelectedChips((prev) =>
      prev.includes(chipId) ? prev.filter((id) => id !== chipId) : [...prev, chipId],
    );
  };

  const handleGuess = async (guessedScam: boolean) => {
    if (lastResult) return;
    const outcome = applyPracticeAnswer(stats, scenario, guessedScam, selectedChips);
    setStats(outcome.nextStats);
    saveLocalPracticeStats(outcome.nextStats);
    setLastResult({
      guessedScam,
      verdictCorrect: outcome.verdictCorrect,
      redFlagsMatched: outcome.redFlagsMatched,
      redFlagsTotal: outcome.redFlagsTotal,
      pointsEarned: outcome.pointsEarned,
    });

    if (outcome.verdictCorrect) {
      soundEngine.play(outcome.nextStats.streak >= 2 ? 'streak' : 'quizCorrect');
    } else {
      soundEngine.play('quizWrong');
    }

    if (user && navigator.onLine) {
      try {
        await savePracticeProgress(user, {
          score: outcome.nextStats.score,
          bestStreak: outcome.nextStats.bestStreak,
          totalAnswered: outcome.nextStats.totalAnswered,
          correctCount: outcome.nextStats.correctCount,
        });
        setSyncLabel('Synced to Firestore leaderboard');
        const fresh = await fetchPracticeLeaderboard();
        setLeaderboard(fresh);
      } catch {
        setSyncLabel('Saved locally (sync unavailable)');
      }
    } else {
      setSyncLabel('Saved locally (localStorage)');
    }
  };

  const handleNext = () => {
    soundEngine.play('nav');
    setSelectedChips([]);
    setLastResult(null);
    setCurrentIndex((prev) => (prev + 1) % PRACTICE_SCENARIOS.length);
  };

  const handleReset = () => {
    soundEngine.play('reset');
    const fresh: PracticeLocalStats = {
      totalAnswered: 0,
      correctCount: 0,
      score: 0,
      streak: 0,
      bestStreak: stats.bestStreak,
      answeredIds: [],
      updatedAt: new Date().toISOString(),
    };
    setStats(fresh);
    saveLocalPracticeStats(fresh);
    setSelectedChips([]);
    setLastResult(null);
    setCurrentIndex(0);
    setSyncLabel('Practice session reset locally');
  };

  const scamCount = PRACTICE_SCENARIOS.filter((s) => s.isScam).length;
  const safeCount = PRACTICE_SCENARIOS.length - scamCount;

  return (
    <div className="flex flex-col gap-6">
      {/* Stats Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-surface-container border border-outline-variant rounded-md p-4">
          <span className="text-xs font-semibold text-on-surface-variant">Practice Score</span>
          <p className="font-headline text-2xl font-bold text-primary tabular-nums mt-1">
            {stats.score}
          </p>
        </div>
        <div className="bg-surface-container border border-outline-variant rounded-md p-4">
          <span className="text-xs font-semibold text-on-surface-variant flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-secondary" />
            Current Streak
          </span>
          <p className="font-headline text-2xl font-bold text-secondary tabular-nums mt-1">
            {stats.streak}
            <span className="text-xs font-mono text-on-surface-variant ml-2">
              best {stats.bestStreak}
            </span>
          </p>
        </div>
        <div className="bg-surface-container border border-outline-variant rounded-md p-4">
          <span className="text-xs font-semibold text-on-surface-variant">Accuracy</span>
          <p className="font-headline text-2xl font-bold text-on-surface tabular-nums mt-1">
            {accuracyPct}%
          </p>
        </div>
        <div className="bg-surface-container border border-outline-variant rounded-md p-4">
          <span className="text-xs font-semibold text-on-surface-variant">Completed</span>
          <p className="font-headline text-2xl font-bold text-on-surface tabular-nums mt-1">
            {stats.answeredIds.length}/{PRACTICE_SCENARIOS.length}
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Main Scenario Card */}
        <section className="lg:col-span-8 bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-mono text-xs text-primary">
                Scenario {currentIndex + 1} of {PRACTICE_SCENARIOS.length} · {scenario.channel} · {scenario.category}
              </span>
              <h3 className="text-lg font-semibold text-on-surface mt-0.5">
                Scam Practice Mode ({scamCount} scams, {safeCount} genuine)
              </h3>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:border-primary"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>

          {/* Non-clickable message card */}
          <div className="p-4 rounded bg-surface-container-lowest border border-outline-variant flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-on-surface-variant border-b border-outline-variant pb-2">
              <span className="break-all">From: {scenario.sender}</span>
              <span>Channel: {scenario.channel}</span>
            </div>
            {scenario.subject && (
              <p className="text-sm font-semibold text-on-surface">
                Subject: {scenario.subject}
              </p>
            )}
            <p className="text-sm text-on-surface leading-relaxed select-text">
              {scenario.message}
            </p>
          </div>

          {/* Highlight red flags */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-on-surface-variant">
              Step 1: Highlight any red flags you spot (optional bonus points)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {scenario.chips.map((chip) => {
                const isSelected = selectedChips.includes(chip.id);
                let style = 'bg-surface-container-low border-outline-variant text-on-surface hover:border-primary';
                if (lastResult) {
                  if (chip.isRedFlag && isSelected) {
                    style = 'bg-primary/15 border-primary text-primary';
                  } else if (chip.isRedFlag && !isSelected) {
                    style = 'bg-secondary/15 border-secondary text-secondary';
                  } else if (!chip.isRedFlag && isSelected) {
                    style = 'bg-error/15 border-error text-error';
                  }
                } else if (isSelected) {
                  style = 'bg-secondary/15 border-secondary text-secondary';
                }

                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => toggleChip(chip.id)}
                    className={`px-3 py-2.5 rounded border text-left text-xs font-semibold transition-colors flex items-center justify-between gap-2 ${style}`}
                  >
                    <span>{chip.label}</span>
                    {lastResult && chip.isRedFlag && (
                      <span className="font-mono text-[10px] shrink-0">RED FLAG</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Guess Scam or Safe */}
          {!lastResult ? (
            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <button
                type="button"
                onClick={() => handleGuess(true)}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded bg-error-container text-on-error-container border border-error/40 text-sm font-semibold hover:opacity-90 transition-opacity"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>Scam</span>
              </button>
              <button
                type="button"
                onClick={() => handleGuess(false)}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded bg-primary-container text-on-primary-container text-sm font-semibold hover:opacity-90 transition-opacity"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Safe</span>
              </button>
            </div>
          ) : (
            <div
              className={`p-4 rounded border flex flex-col gap-3 ${
                lastResult.verdictCorrect
                  ? 'bg-primary/10 border-primary/50'
                  : 'bg-error/10 border-error/50'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {lastResult.verdictCorrect ? (
                    <CheckCircle2 className="w-5 h-5 text-primary shrink-0" />
                  ) : (
                    <XCircle className="w-5 h-5 text-error shrink-0" />
                  )}
                  <span className="text-sm font-bold text-on-surface">
                    {lastResult.verdictCorrect ? 'Correct call!' : 'Not quite!'} Actual verdict:{' '}
                    <span className={scenario.isScam ? 'text-error' : 'text-primary'}>
                      {scenario.isScam ? 'SCAM' : 'SAFE'}
                    </span>
                  </span>
                </div>
                <span className="font-mono text-xs font-semibold text-primary">
                  +{lastResult.pointsEarned} pts
                  {scenario.isScam && ` · ${lastResult.redFlagsMatched}/${lastResult.redFlagsTotal} red flags`}
                </span>
              </div>

              <p className="text-sm text-on-surface-variant leading-relaxed">
                {scenario.explanation}
              </p>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-on-surface-variant">
                  {user && navigator.onLine ? (
                    <CloudUpload className="w-3.5 h-3.5 text-primary" />
                  ) : (
                    <HardDrive className="w-3.5 h-3.5 text-secondary" />
                  )}
                  {syncLabel}
                </span>
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container"
                >
                  <span>Next Scenario</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Leaderboard */}
        <aside className="lg:col-span-4 bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-on-surface flex items-center gap-2">
              <Trophy className="w-4 h-4 text-secondary" />
              <span>Practice Leaderboard</span>
            </h3>
          </div>

          {!user && (
            <div className="p-3 rounded bg-surface-container-low border border-outline-variant text-xs text-on-surface-variant flex flex-col gap-2">
              <p>Progress is saved offline on this device. Sign in to appear on the campus leaderboard.</p>
              <button
                type="button"
                onClick={onSignIn}
                className="px-3 py-1.5 rounded bg-primary text-on-primary text-xs font-semibold w-fit"
              >
                Sign in with Google
              </button>
            </div>
          )}

          {leaderboard.length === 0 ? (
            <p className="text-xs text-on-surface-variant leading-relaxed">
              No leaderboard entries yet. Complete a practice scenario while signed in to claim the #1 spot.
            </p>
          ) : (
            <ol className="flex flex-col gap-2">
              {leaderboard.map((row, idx) => {
                const isMe = user && row.uid === user.uid;
                const acc =
                  row.totalAnswered > 0
                    ? Math.round((row.correctCount / row.totalAnswered) * 100)
                    : 0;
                return (
                  <li
                    key={row.uid}
                    className={`p-3 rounded border flex items-center justify-between gap-2 text-xs ${
                      isMe
                        ? 'bg-primary/10 border-primary/50'
                        : 'bg-surface-container-low border-outline-variant'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="font-mono font-bold text-secondary w-5 shrink-0">
                        #{idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold text-on-surface truncate">
                          {row.displayName}
                        </p>
                        <p className="font-mono text-[10px] text-on-surface-variant">
                          {acc}% acc · best streak {row.bestStreak}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono font-bold text-primary tabular-nums shrink-0">
                      {row.score}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </aside>
      </div>
    </div>
  );
};
