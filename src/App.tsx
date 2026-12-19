import { useState, useEffect, useCallback } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertCategory,
  INITIAL_ALERTS,
  INITIAL_TICKETS,
  PageId,
  ReviewTicket,
  ScamAlert,
  TicketVerdict,
} from './data/mockData';
import {
  auth,
  checkIsAdmin,
  createReport,
  fetchAlerts,
  fetchReports,
  publishAlert,
  seedStarterData,
  signInWithGoogle,
  signOutUser,
  testConnection,
  updateReportVerdict,
  upsertUserProfile,
} from './lib/firebase';
import { soundEngine } from './lib/sounds';
import { LandingPage } from './pages/LandingPage';
import { DashboardPage } from './pages/DashboardPage';
import { AnalyzerPage } from './pages/AnalyzerPage';
import { SandboxPage } from './pages/SandboxPage';
import { ReportingPage } from './pages/ReportingPage';
import { TrackReportPage } from './pages/TrackReportPage';
import { AlertBoardPage } from './pages/AlertBoardPage';
import { AdminReviewPage } from './pages/AdminReviewPage';
import { AwarenessPage } from './pages/AwarenessPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SelfTestPage } from './pages/SelfTestPage';

function mapCategory(label: string): AlertCategory {
  const lower = label.toLowerCase();
  if (lower.includes('tuition') || lower.includes('payment') || lower.includes('housing')) return 'tuition';
  if (lower.includes('intern') || lower.includes('job')) return 'internship';
  if (lower.includes('scholar') || lower.includes('grant')) return 'scholarship';
  return 'phishing';
}

export default function App() {
  const [page, setPage] = useState<PageId>(() =>
    typeof window !== 'undefined' && window.location.pathname === '/selftest'
      ? 'selftest'
      : 'landing',
  );
  const [prefillUrl, setPrefillUrl] = useState<string | undefined>(undefined);
  const [soundEnabled, setSoundEnabled] = useState(() => soundEngine.isEnabled());
  const [volume, setVolume] = useState(() => soundEngine.getVolume());

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [alerts, setAlerts] = useState<ScamAlert[]>(INITIAL_ALERTS);
  const [tickets, setTickets] = useState<ReviewTicket[]>(INITIAL_TICKETS);
  const [alertsUsingDb, setAlertsUsingDb] = useState(false);
  const [ticketsUsingDb, setTicketsUsingDb] = useState(false);
  const [dbLoading, setDbLoading] = useState(false);

  // Startup connection validation
  useEffect(() => {
    testConnection().catch(() => {});
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        const admin = await checkIsAdmin(nextUser);
        setIsAdmin(admin);
        upsertUserProfile(nextUser).catch(() => {});
      } else {
        setIsAdmin(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Load public verified alerts from Firestore
  const loadAlerts = useCallback(async () => {
    try {
      const liveAlerts = await fetchAlerts();
      if (liveAlerts.length > 0) {
        setAlerts(liveAlerts);
        setAlertsUsingDb(true);
      } else {
        setAlerts(INITIAL_ALERTS);
        setAlertsUsingDb(false);
      }
    } catch {
      setAlerts(INITIAL_ALERTS);
      setAlertsUsingDb(false);
    }
  }, []);

  // Load scoped reports from Firestore once authenticated
  const loadReports = useCallback(async () => {
    if (!authReady || !user) {
      setTickets(INITIAL_TICKETS);
      setTicketsUsingDb(false);
      return;
    }
    setDbLoading(true);
    try {
      const liveReports = await fetchReports(user.uid, isAdmin);
      if (liveReports.length > 0) {
        setTickets(liveReports);
        setTicketsUsingDb(true);
      } else {
        setTickets([]);
        setTicketsUsingDb(true);
      }
    } catch {
      setTickets(INITIAL_TICKETS);
      setTicketsUsingDb(false);
    } finally {
      setDbLoading(false);
    }
  }, [authReady, user, isAdmin]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  useEffect(() => {
    const onPop = () => {
      setPage(window.location.pathname === '/selftest' ? 'selftest' : 'landing');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const handleNavigate = (nextPage: PageId, url?: string) => {
    setPrefillUrl(url);
    setPage(nextPage);
    if (typeof window !== 'undefined') {
      const targetPath = nextPage === 'selftest' ? '/selftest' : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    soundEngine.setEnabled(next);
  };

  const handleVolumeChange = (next: number) => {
    setVolume(next);
    soundEngine.setVolume(next);
  };

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      const signedInUser = await signInWithGoogle();
      soundEngine.play('shieldActivate');
      setUser(signedInUser);
      const admin = await checkIsAdmin(signedInUser);
      setIsAdmin(admin);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      setAuthError(msg);
      soundEngine.play('suspicious');
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setUser(null);
    setIsAdmin(false);
    setTickets(INITIAL_TICKETS);
    setTicketsUsingDb(false);
  };

  const handleSubmitReport = async (ticket: ReviewTicket): Promise<void> => {
    if (!user) {
      throw new Error('Sign in with Google to submit reports to the database.');
    }
    const category =
      ticket.category === 'Fake Internship' ||
      ticket.category === 'Tuition / Payment' ||
      ticket.category === 'Scholarship' ||
      ticket.category === 'SSO Phishing'
        ? ticket.category
        : 'SSO Phishing';

    await createReport({
      reporterId: user.uid,
      trackingCode: ticket.trackingCode || ticket.id,
      title: ticket.title,
      domain: ticket.domain,
      category,
      riskScore: ticket.riskScore,
      duplicateMatch: ticket.duplicateMatch,
      priorReports: ticket.priorReports,
      sender: ticket.sender,
      evidenceText: ticket.evidenceText,
      attachmentName: ticket.attachmentName,
    });
    await loadReports();
  };

  const handleAssignVerdict = async (
    ticketId: string,
    verdict: TicketVerdict,
    notes: string,
  ): Promise<void> => {
    const target = tickets.find((t) => t.id === ticketId);
    if (!target) return;

    if (!user || !isAdmin) {
      throw new Error('Admin privileges are required to assign triage verdicts.');
    }

    const reviewer = {
      uid: user.uid,
      displayName: user.displayName || user.email || 'Campus Analyst',
    };
    await updateReportVerdict(ticketId, verdict, notes, reviewer, target.threatGroupKey);

    if (verdict === 'Confirmed Scam' || verdict === 'Suspicious') {
      const { evaluateRules } = await import('./lib/ruleEngine');
      const rules = evaluateRules(target.domain, target.evidenceText);
      const warningSigns = rules.matches
        .filter((m) => m.severity !== 'safe')
        .map((m) => m.title)
        .slice(0, 5);
      await publishAlert({
        id: `alert-${ticketId}`,
        title: target.title,
        domain: target.domain,
        category: mapCategory(target.category),
        categoryLabel: target.category,
        severity: verdict === 'Confirmed Scam' ? 'critical' : 'medium',
        severityLabel:
          verdict === 'Confirmed Scam' ? 'Verified Alert · Confirmed Scam' : 'Medium · Suspicious',
        description: target.evidenceText.slice(0, 480),
        reports: Math.max(1, target.priorReports + 1),
        status: verdict === 'Confirmed Scam' ? 'Verified Alert · Confirmed' : 'Active Investigation',
        warningSigns: warningSigns.length > 0 ? warningSigns : ['Reported suspicious activity'],
        precautions: rules.recommendations.slice(0, 4),
        createdBy: user.uid,
      });
    }

    await Promise.all([loadReports(), loadAlerts()]);
  };

  const handleAssignGroupVerdict = async (
    groupKey: string,
    groupTickets: ReviewTicket[],
    verdict: TicketVerdict,
    notes: string,
  ): Promise<void> => {
    if (groupTickets.length === 0) return;
    if (!user || !isAdmin) {
      throw new Error('Admin privileges are required to assign group verdicts.');
    }

    const reviewer = {
      uid: user.uid,
      displayName: user.displayName || user.email || 'Campus Analyst',
    };

    await Promise.all(
      groupTickets.map((t) =>
        updateReportVerdict(t.id, verdict, notes, reviewer, t.threatGroupKey || groupKey),
      ),
    );

    if (verdict === 'Confirmed Scam' || verdict === 'Suspicious') {
      const lead = groupTickets[0];
      const { evaluateRules } = await import('./lib/ruleEngine');
      const rules = evaluateRules(lead.domain, lead.evidenceText);
      const warningSigns = rules.matches
        .filter((m) => m.severity !== 'safe')
        .map((m) => m.title)
        .slice(0, 5);
      await publishAlert({
        id: `alert-group-${groupKey}`,
        title: lead.title,
        domain: lead.domain,
        category: mapCategory(lead.category),
        categoryLabel: lead.category,
        severity: verdict === 'Confirmed Scam' ? 'critical' : 'medium',
        severityLabel:
          verdict === 'Confirmed Scam' ? 'Verified Alert · Confirmed Scam' : 'Medium · Suspicious',
        description: lead.evidenceText.slice(0, 480),
        reports: Math.max(groupTickets.length, lead.priorReports + groupTickets.length),
        status: verdict === 'Confirmed Scam' ? 'Verified Alert · Confirmed' : 'Active Investigation',
        warningSigns: warningSigns.length > 0 ? warningSigns : ['Multiple grouped reports'],
        precautions: rules.recommendations.slice(0, 4),
        createdBy: user.uid,
      });
    }

    await Promise.all([loadReports(), loadAlerts()]);
  };

  const handleSeedStarterData = async (): Promise<void> => {
    if (!user || !isAdmin) return;
    await seedStarterData(user.uid);
    soundEngine.play('shieldActivate');
    await Promise.all([loadAlerts(), loadReports()]);
  };

  const pendingCount = tickets.filter(
    (t) => t.verdict === 'Pending Review' || t.verdict === 'Under Investigation',
  ).length;

  const sharedProps = {
    soundEnabled,
    onToggleSound: handleToggleSound,
    volume,
    onVolumeChange: handleVolumeChange,
    user,
    isAdmin,
    onSignIn: handleSignIn,
    onSignOut: handleSignOut,
  };

  switch (page) {
    case 'dashboard':
      return (
        <DashboardPage
          onNavigate={handleNavigate}
          alerts={alerts}
          tickets={tickets}
          alertsUsingDb={alertsUsingDb}
          ticketsUsingDb={ticketsUsingDb}
          pendingCount={pendingCount}
          {...sharedProps}
        />
      );
    case 'analyzer':
      return (
        <AnalyzerPage
          onNavigate={handleNavigate}
          initialUrl={prefillUrl}
          pendingCount={pendingCount}
          {...sharedProps}
        />
      );
    case 'sandbox':
      return (
        <SandboxPage
          onNavigate={handleNavigate}
          alerts={alerts}
          tickets={tickets}
          pendingCount={pendingCount}
          {...sharedProps}
        />
      );
    case 'reporting':
      return (
        <ReportingPage
          onNavigate={handleNavigate}
          initialUrl={prefillUrl}
          tickets={tickets}
          alerts={alerts}
          onSubmitReport={handleSubmitReport}
          pendingCount={pendingCount}
          {...sharedProps}
        />
      );
    case 'tracking':
      return (
        <TrackReportPage
          onNavigate={handleNavigate}
          initialTrackingId={prefillUrl}
          tickets={tickets}
          alerts={alerts}
          ticketsUsingDb={ticketsUsingDb}
          loading={dbLoading}
          onRefresh={loadReports}
          pendingCount={pendingCount}
          {...sharedProps}
        />
      );
    case 'alerts':
      return (
        <AlertBoardPage
          onNavigate={handleNavigate}
          alerts={alerts}
          pendingCount={pendingCount}
          alertsUsingDb={alertsUsingDb}
          onSeedStarterData={handleSeedStarterData}
          {...sharedProps}
        />
      );
    case 'admin':
      return (
        <AdminReviewPage
          onNavigate={handleNavigate}
          tickets={tickets}
          ticketsUsingDb={ticketsUsingDb}
          loading={dbLoading}
          onAssignVerdict={handleAssignVerdict}
          onAssignGroupVerdict={handleAssignGroupVerdict}
          onSeedStarterData={handleSeedStarterData}
          {...sharedProps}
        />
      );
    case 'awareness':
      return (
        <AwarenessPage
          onNavigate={handleNavigate}
          pendingCount={pendingCount}
          {...sharedProps}
        />
      );
    case 'analytics':
      return (
        <AnalyticsPage
          onNavigate={handleNavigate}
          alerts={alerts}
          tickets={tickets}
          pendingCount={pendingCount}
          {...sharedProps}
        />
      );
    case 'selftest':
      return (
        <SelfTestPage
          onNavigate={handleNavigate}
          pendingCount={pendingCount}
          authReady={authReady}
          {...sharedProps}
        />
      );
    default:
      return (
        <LandingPage
          onNavigate={handleNavigate}
          authError={authError}
          {...sharedProps}
        />
      );
  }
}
