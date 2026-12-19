import React, { useState, useEffect, useCallback } from 'react';
import { Radar, CheckCircle2, Play, X, GraduationCap, History } from 'lucide-react';
import { type User } from 'firebase/auth';
import {
  AWARENESS_TOPICS,
  BRIEFING_CARDS,
  PageId,
  QUIZ_QUESTIONS,
} from '../data/mockData';
import {
  fetchUserQuizAttempts,
  saveQuizAttempt,
  type QuizAttemptItem,
} from '../lib/firebase';
import { AppShell } from '../components/AppShell';
import { SafeImage } from '../components/SafeImage';
import { soundEngine } from '../lib/sounds';

interface AwarenessPageProps {
  onNavigate: (page: PageId) => void;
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

export const AwarenessPage: React.FC<AwarenessPageProps> = ({
  onNavigate,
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
  const [topicId, setTopicId] = useState(AWARENESS_TOPICS[0].id);
  const [quizIdx, setQuizIdx] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [attemptHistory, setAttemptHistory] = useState<QuizAttemptItem[]>([]);
  const [activeBriefing, setActiveBriefing] = useState<(typeof BRIEFING_CARDS)[number] | null>(null);

  const loadQuizHistory = useCallback(async () => {
    if (!user) {
      setAttemptHistory([]);
      return;
    }
    try {
      const rows = await fetchUserQuizAttempts(user.uid);
      setAttemptHistory(rows);
    } catch {
      // ignore if pending permissions
    }
  }, [user]);

  useEffect(() => {
    loadQuizHistory();
  }, [loadQuizHistory]);

  const topic = AWARENESS_TOPICS.find((t) => t.id === topicId) ?? AWARENESS_TOPICS[0];
  const question = QUIZ_QUESTIONS[quizIdx];

  const handleAnswer = (idx: number, isCorrect: boolean) => {
    setSelectedOpt(idx);
    if (isCorrect) {
      soundEngine.play('quizCorrect');
      if (selectedOpt === null) {
        setCorrectCount((c) => c + 1);
      }
    } else {
      soundEngine.play('quizWrong');
    }
  };

  const handleNextQuestion = async () => {
    soundEngine.play('click');
    if (quizIdx + 1 < QUIZ_QUESTIONS.length) {
      setQuizIdx((i) => i + 1);
      setSelectedOpt(null);
    } else {
      setQuizFinished(true);
      soundEngine.play('shieldActivate');
      if (user) {
        saveQuizAttempt(user.uid, correctCount, QUIZ_QUESTIONS.length)
          .then(() => {
            setSavedNotice(true);
            loadQuizHistory();
            window.setTimeout(() => setSavedNotice(false), 4000);
          })
          .catch(() => {});
      }
    }
  };

  const handleRestartQuiz = () => {
    soundEngine.play('click');
    setQuizIdx(0);
    setSelectedOpt(null);
    setCorrectCount(0);
    setQuizFinished(false);
  };

  return (
    <AppShell
      activePage="awareness"
      title="Scam Awareness Center"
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
        label: 'Campus Training',
        text: user ? 'Quiz scores saved to your profile.' : 'Interactive Fraud Defense Curriculum',
      }}
      headerAction={
        <button
          type="button"
          onClick={() => {
            soundEngine.play('radarPing');
            onNavigate('analyzer');
          }}
          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-9 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container hover:text-on-primary-container transition-colors whitespace-nowrap shrink-0"
        >
          <Radar className="w-3.5 h-3.5" />
          <span>Test a Link</span>
        </button>
      }
    >
      <div className="flex flex-col gap-10">
        {/* Interactive Scam Breakdowns */}
        <section className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-on-surface">Interactive Scam Breakdowns</h2>
              <p className="text-sm text-on-surface-variant mt-1">
                Select a common campus fraud category to inspect its red flags and prevention checklist.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {AWARENESS_TOPICS.map((t) => {
                const active = topicId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      soundEngine.play('click');
                      setTopicId(t.id);
                    }}
                    className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface-container-high border border-outline-variant text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 bg-surface-container-lowest border border-outline-variant rounded-md p-6">
            <div className="lg:col-span-7 flex flex-col gap-3">
              <span className="font-mono text-xs text-secondary">Deconstructed message example</span>
              <div className="p-4 rounded bg-surface-container border border-outline-variant font-mono text-xs text-on-surface leading-relaxed">
                {topic.quote}
              </div>
              <p className="text-sm text-on-surface-variant leading-relaxed">{topic.explain}</p>
            </div>
            <div className="lg:col-span-5 flex flex-col gap-3 border-t lg:border-t-0 lg:border-l border-outline-variant pt-4 lg:pt-0 lg:pl-6">
              <span className="text-xs font-semibold text-primary">Prevention tips</span>
              <ul className="flex flex-col gap-2.5 text-sm text-on-surface">
                {topic.tips.map((tip) => (
                  <li key={tip} className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Video Gallery */}
        <section className="flex flex-col gap-4">
          <div>
            <h2 className="font-headline text-2xl font-bold text-on-surface">
              Educational Video Gallery
            </h2>
            <p className="text-sm text-on-surface-variant mt-1">
              Click any briefing to review its key red flags and defense checklist.
            </p>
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
                      soundEngine.play('whoosh');
                      setActiveBriefing(card);
                    }}
                    aria-label={`Open ${card.shortTitle} briefing`}
                    className="absolute inset-0 flex items-center justify-center bg-surface-dim/35 hover:bg-surface-dim/20 transition-colors"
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
                  <h3 className="text-lg font-semibold text-on-surface">{card.shortTitle}</h3>
                  <p className="text-sm text-on-surface-variant leading-relaxed">
                    {card.description}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Interactive Quiz */}
        <section className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-on-surface">
                Interactive Scam Defense Quiz
              </h2>
              <p className="text-sm text-on-surface-variant mt-0.5">
                Test your instincts on real-world campus scenarios.
              </p>
            </div>
            <span className="font-mono text-xs text-primary tabular-nums">
              Question {quizIdx + 1} of {QUIZ_QUESTIONS.length} · Score {correctCount}/
              {QUIZ_QUESTIONS.length}
            </span>
          </div>

          {savedNotice && (
            <div className="p-3 rounded bg-primary/10 border border-primary/40 text-xs text-primary">
              Quiz attempt saved to your Firestore profile.
            </div>
          )}

          {quizFinished ? (
            <div className="flex flex-col gap-4">
              <div className="p-6 rounded-md bg-surface-container-lowest border border-primary/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex flex-col gap-1">
                  <p className="font-mono text-xs text-primary">Quiz Complete</p>
                  <p className="font-headline text-2xl font-bold text-on-surface tabular-nums">
                    {correctCount} / {QUIZ_QUESTIONS.length} ({Math.round((correctCount / QUIZ_QUESTIONS.length) * 100)}%)
                  </p>
                  <p className="text-sm text-on-surface-variant">
                    {correctCount === QUIZ_QUESTIONS.length
                      ? 'Perfect score — strong eye for both scam tactics and legitimate campus notices.'
                      : correctCount >= Math.ceil(QUIZ_QUESTIONS.length * 0.6)
                        ? 'Good instincts! Review the correct answers below to stay sharp.'
                        : 'Review the correct answers and breakdowns below, then retake the quiz.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRestartQuiz}
                  className="px-5 py-2.5 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container whitespace-nowrap shrink-0"
                >
                  Retake Quiz
                </button>
              </div>

              {/* Correct Answer Review */}
              <div className="flex flex-col gap-2.5">
                <h3 className="text-xs font-semibold text-on-surface-variant">
                  Correct Answer Review
                </h3>
                {QUIZ_QUESTIONS.map((q, idx) => {
                  const rightOpt = q.options.find((o) => o.correct);
                  return (
                    <div
                      key={q.highlight}
                      className="p-4 rounded bg-surface-container-low border border-outline-variant text-xs flex flex-col gap-1"
                    >
                      <p className="font-semibold text-on-surface">
                        {idx + 1}. {q.highlight}
                      </p>
                      <p className="text-primary">✓ {rightOpt?.label}</p>
                      <p className="text-on-surface-variant">{q.correctFeedback}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <>
              <p className="text-base text-on-surface leading-relaxed">
                {question.prompt}{' '}
                <span className="font-mono text-sm text-secondary">{question.highlight}</span>. What
                should you do?
              </p>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {question.options.map((opt, idx) => {
                  const isSelected = selectedOpt === idx;
                  const borderClass = isSelected
                    ? opt.correct
                      ? 'border-primary bg-primary/10'
                      : 'border-error bg-error/10'
                    : 'border-outline-variant hover:border-primary';
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => handleAnswer(idx, opt.correct)}
                      className={`text-left p-4 rounded bg-surface-container-low border text-sm text-on-surface transition-colors ${borderClass}`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {selectedOpt !== null && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded bg-surface-container-lowest border border-outline-variant">
                  <p
                    className={`text-sm ${
                      question.options[selectedOpt].correct ? 'text-primary' : 'text-error'
                    }`}
                  >
                    {question.options[selectedOpt].correct
                      ? question.correctFeedback
                      : question.wrongFeedback}
                  </p>
                  <button
                    type="button"
                    onClick={handleNextQuestion}
                    className="px-4 py-2 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container hover:text-on-primary-container whitespace-nowrap shrink-0"
                  >
                    {quizIdx + 1 < QUIZ_QUESTIONS.length ? 'Next Question' : 'Finish & Save Score'}
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        {/* Saved Quiz Attempt History */}
        {user && attemptHistory.length > 0 && (
          <section className="bg-surface-container border border-outline-variant rounded-md p-6 flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-primary" />
              <h2 className="text-lg font-semibold text-on-surface">Your Quiz Progress</h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {attemptHistory.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded bg-surface-container-lowest border border-outline-variant flex flex-col gap-0.5"
                >
                  <span className="font-headline text-xl font-bold text-primary tabular-nums">
                    {item.correctCount}/{item.totalQuestions}
                  </span>
                  <span className="font-mono text-[11px] text-on-surface-variant">
                    {Math.round((item.correctCount / item.totalQuestions) * 100)}% · {item.createdAtLabel}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {activeBriefing && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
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
                  {activeBriefing.shortTitle}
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
            <ul className="flex flex-col gap-2 bg-surface-container-lowest border border-outline-variant rounded-md p-4">
              {activeBriefing.keyPoints.map((pt) => (
                <li key={pt} className="flex items-start gap-2 text-sm text-on-surface">
                  <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </AppShell>
  );
};
