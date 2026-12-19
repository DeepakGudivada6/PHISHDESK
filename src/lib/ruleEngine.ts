import type { AnalysisFlag, ReviewTicket } from '../data/mockData';

export interface RuleMatch {
  id: string;
  category: 'domain' | 'urgency' | 'payment' | 'credentials' | 'internship' | 'scholarship' | 'channel' | 'privacy';
  severity: 'high' | 'medium' | 'low' | 'safe';
  weight: number;
  icon: AnalysisFlag['icon'];
  title: string;
  explanation: string;
  evidence?: string;
}

export interface RuleAssessment {
  score: number;
  level: 'safe' | 'suspicious' | 'high_risk';
  classification: 'SAFE' | 'SUSPICIOUS' | 'SCAM';
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  verdictLabel: string;
  normalizedDomain: string;
  normalizedLink: string;
  suggestedCategory: 'Fake Internship' | 'Tuition / Payment' | 'Scholarship' | 'SSO Phishing';
  matches: RuleMatch[];
  recommendations: string[];
}

export interface ReportGroup {
  key: string;
  displayDomain: string;
  tickets: ReviewTicket[];
  highestRisk: number;
  categories: string[];
  latestTimestamp: string;
  pendingCount: number;
  confirmedCount: number;
  suspiciousCount: number;
  safeCount: number;
  summaryVerdict:
    | 'Pending Review'
    | 'Under Investigation'
    | 'Mixed Verdicts'
    | 'Safe'
    | 'Suspicious'
    | 'Confirmed Scam'
    | 'Resolved';
}

const HIGH_RISK_TLDS = /\.(net|info|co|xyz|top|click|biz|online|site|vip|icu|buzz|link)$/i;
const URL_SHORTENERS = /^(bit\.ly|tinyurl\.com|t\.co|rb\.gy|is\.gd|cutt\.ly|shorturl\.at|rebrand\.ly)$/i;
const IP_HOST = /^\d{1,3}(\.\d{1,3}){3}$/;
const CAMPUS_KEYWORDS = /(bursar|tuition|registrar|northgate|campus|university|college|financial.?aid|housing|dorm|sso|netid|duo|mfa|library|grant|scholar|award|placement)/i;

/**
 * Normalizes a URL, email, or defanged domain so identical phishing links
 * submitted in slightly different formats group reliably together.
 */
export function normalizeLink(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/\[\.\]/g, '.')
    .replace(/\(dot\)/gi, '.')
    .replace(/^hxxps?:\/\//i, 'https://');

  if (!cleaned) return '';

  if (cleaned.includes('@') && !cleaned.includes('/')) {
    const domainPart = cleaned.split('@')[1]?.trim() || cleaned;
    return domainPart.replace(/^www\./, '').replace(/\/+$/, '');
  }

  const withProto = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  try {
    const parsed = new URL(withProto);
    const host = parsed.hostname.replace(/^www\./, '');
    const pathPart = parsed.pathname.replace(/\/+$/, '');
    return pathPart && pathPart !== '/' ? `${host}${pathPart}` : host;
  } catch {
    return cleaned.replace(/^https?:\/\//i, '').replace(/^www\./, '').split('?')[0].replace(/\/+$/, '');
  }
}

export function normalizeDomain(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/\[\.\]/g, '.')
    .replace(/\(dot\)/gi, '.')
    .replace(/^hxxps?:\/\//i, 'https://');

  if (!cleaned) return '';

  if (cleaned.includes('@') && !cleaned.includes('/')) {
    return (cleaned.split('@')[1] || cleaned).replace(/^www\./, '').trim();
  }

  const withProto = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  try {
    return new URL(withProto).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return cleaned.replace(/^https?:\/\//i, '').replace(/^www\./, '').split('/')[0].split('?')[0].trim();
  }
}

export function defangDomain(raw: string): string {
  const domain = normalizeDomain(raw);
  if (!domain) return raw.trim() || 'no-link-provided';
  return domain.replace(/\./g, '[.]');
}

function detectSuggestedCategory(text: string, domain: string): RuleAssessment['suggestedCategory'] {
  const combined = `${text} ${domain}`.toLowerCase();
  if (/(intern|job|placement|recruiter|remote role|equipment check|hourly|hiring|resume|career fair|macbook|vendor)/.test(combined)) {
    return 'Fake Internship';
  }
  if (/(scholar|grant|fellowship|award|disbursement|processing fee|stem award)/.test(combined)) {
    return 'Scholarship';
  }
  if (/(tuition|bursar|housing|dorm|deposit|wire|zelle|venmo|upi|course drop|registrar hold|billing|refund|fee)/.test(combined)) {
    return 'Tuition / Payment';
  }
  return 'SSO Phishing';
}

/**
 * Deterministic rule-based warning sign evaluator for campus scam messages & links.
 * Every rule carries a unique id, condition, severity, explanation, and exact evidence.
 */
export function evaluateRules(rawUrl: string, rawMessage: string): RuleAssessment {
  const url = rawUrl.trim();
  const message = rawMessage.trim();
  const combined = `${url}\n${message}`.toLowerCase();
  const normalizedDomain = normalizeDomain(url);
  const normalizedLink = normalizeLink(url);

  const matches: RuleMatch[] = [];
  let score = 0;

  const isEdu = normalizedDomain.endsWith('.edu');
  const isOfficialLike =
    isEdu &&
    !normalizedDomain.includes('xn--') &&
    !url.includes('@') &&
    !/(verify|login|pay|refund|claim)-/.test(normalizedDomain);

  // R-01: Verified .edu trust signal
  if (normalizedDomain && isOfficialLike) {
    matches.push({
      id: 'R-01-VERIFIED-EDU',
      category: 'domain',
      severity: 'safe',
      weight: -15,
      icon: 'shield',
      title: 'Official .edu Top-Level Domain',
      explanation: `${normalizedDomain} uses an accredited .edu domain reserved for verified higher-education institutions.`,
      evidence: normalizedDomain,
    });
    score -= 10;
  }

  // R-02: Non-.edu campus impersonation
  if (normalizedDomain && !isEdu && CAMPUS_KEYWORDS.test(`${normalizedDomain} ${message}`)) {
    matches.push({
      id: 'R-02-CAMPUS-IMPERSONATION',
      category: 'domain',
      severity: 'high',
      weight: 28,
      icon: 'domain',
      title: 'University / Organization Impersonation',
      explanation:
        'References campus offices, placement cells, or aid portals, yet the link or sender is outside an official .edu domain.',
      evidence: defangDomain(normalizedDomain),
    });
    score += 28;
  }

  // R-03: Suspicious high-frequency phishing TLD
  if (normalizedDomain && HIGH_RISK_TLDS.test(normalizedDomain)) {
    matches.push({
      id: 'R-03-RISKY-TLD',
      category: 'domain',
      severity: 'medium',
      weight: 16,
      icon: 'domain',
      title: 'Unusual / High-Risk Domain Extension',
      explanation:
        'Temporary phishing portals frequently register low-cost domains ending in .net, .info, .co, .xyz, .top, or .click.',
      evidence: defangDomain(normalizedDomain),
    });
    score += 16;
  }

  // R-04: Multi-hyphenated lookalike hostname or punycode
  if (normalizedDomain && normalizedDomain.includes('xn--')) {
    matches.push({
      id: 'R-04-PUNYCODE',
      category: 'domain',
      severity: 'high',
      weight: 28,
      icon: 'link',
      title: 'Lookalike Punycode Characters',
      explanation:
        'Uses xn-- internationalized encoding, which attackers abuse to imitate trusted university or brand names visually.',
      evidence: defangDomain(normalizedDomain),
    });
    score += 28;
  } else if (normalizedDomain && normalizedDomain.split('-').length >= 3) {
    matches.push({
      id: 'R-04-HYPHENATED-HOST',
      category: 'domain',
      severity: 'medium',
      weight: 14,
      icon: 'link',
      title: 'Multi-Hyphenated Lookalike Hostname',
      explanation:
        'Combining multiple campus keywords with hyphens (e.g., bursar-portal-pay.net) disguises spoofed domains.',
      evidence: defangDomain(normalizedDomain),
    });
    score += 14;
  }

  // R-05: URL shortener hiding destination
  if (normalizedDomain && URL_SHORTENERS.test(normalizedDomain)) {
    matches.push({
      id: 'R-05-URL-SHORTENER',
      category: 'domain',
      severity: 'medium',
      weight: 22,
      icon: 'link',
      title: 'Suspicious Shortened Link',
      explanation:
        'Shortened URLs mask the real destination website so students cannot verify where the link leads before clicking.',
      evidence: normalizedDomain,
    });
    score += 22;
  }

  // R-06: Direct IP URL, @ redirect trick, or unencrypted HTTP
  if (url.includes('@') && /^https?:\/\//i.test(url)) {
    matches.push({
      id: 'R-06-AT-REDIRECT',
      category: 'domain',
      severity: 'high',
      weight: 28,
      icon: 'link',
      title: 'Embedded @ Redirect Trick',
      explanation:
        'Browsers ignore text before the @ symbol in a URL, allowing scammers to show a trusted name before redirecting elsewhere.',
      evidence: url.slice(0, 70),
    });
    score += 28;
  } else if (normalizedDomain && IP_HOST.test(normalizedDomain)) {
    matches.push({
      id: 'R-06-RAW-IP-URL',
      category: 'domain',
      severity: 'high',
      weight: 28,
      icon: 'link',
      title: 'Direct IP Address URL',
      explanation:
        'Official university portals and employers use registered domain names rather than raw numeric IP addresses.',
      evidence: normalizedDomain,
    });
    score += 28;
  } else if (/^http:\/\//i.test(url)) {
    matches.push({
      id: 'R-06-INSECURE-HTTP',
      category: 'domain',
      severity: 'medium',
      weight: 14,
      icon: 'link',
      title: 'Unencrypted HTTP Link',
      explanation:
        'Plain HTTP lacks TLS encryption, exposing any submitted passwords or payment data.',
      evidence: url.slice(0, 60),
    });
    score += 14;
  }

  // R-07: Upfront registration or processing fee request
  const feeMatch = combined.match(
    /(registration\s*fee|security\s*deposit|training\s*fee|processing\s*fee|verification\s*fee|release\s*fee|onboarding\s*fee|upfront\s*(fee|payment)|pay\s*(a|the|\$|\d+|rs\.?|inr|₹)?\s*[0-9,]{1,6}\s*(fee|deposit|registration))/i,
  );
  if (feeMatch) {
    matches.push({
      id: 'R-07-UPFRONT-FEE',
      category: 'payment',
      severity: 'high',
      weight: 32,
      icon: 'payments',
      title: 'Upfront Registration or Processing Fee',
      explanation:
        'Legitimate internships, placements, and scholarships do not ask students to pay upfront registration, verification, or release fees.',
      evidence: feeMatch[0],
    });
    score += 32;
  }

  // R-08: Guaranteed internship / job or instant no-interview high pay
  const guaranteeMatch = combined.match(
    /(guaranteed\s*(internship|job|placement|selection|offer)|100%\s*(placement|guaranteed|selection)|no\s*interview|without\s*(any\s*)?interview|selected\s+without\s+applying|e-?check|starter\s*check|equipment\s*(check|vendor)|approved\s*(vendor|supplier)|purchase\s*your\s*(macbook|laptop|equipment)|\$\s*[3-9]\d\s*\/\s*hr)/i,
  );
  if (guaranteeMatch) {
    matches.push({
      id: 'R-08-GUARANTEED-OFFER',
      category: 'internship',
      severity: 'high',
      weight: 30,
      icon: 'payments',
      title: 'Guaranteed Internship / Equipment Check Pattern',
      explanation:
        'Promises of guaranteed jobs without interviews, unrealistic hourly pay, or checks for third-party equipment vendors are strong employment-scam indicators.',
      evidence: guaranteeMatch[0],
    });
    score += 30;
  }

  // R-09: Unrealistic scholarship / prize promises
  const scholarMatch = combined.match(
    /(guaranteed\s*(scholarship|grant)|unclaimed\s*(scholarship|grant|refund)|unlock\s*(your\s*)?(grant|disbursement|award)|claim\s*(your\s*)?(refund|grant|award)|won\s+a\s+[\$₹]|congratulations[!,]?\s+you\s+(have\s+)?(been\s+selected|won))/i,
  );
  if (scholarMatch) {
    matches.push({
      id: 'R-09-SCHOLARSHIP-PROMISE',
      category: 'scholarship',
      severity: 'high',
      weight: 26,
      icon: 'alert',
      title: 'Unrealistic Scholarship or Award Promise',
      explanation:
        'Unexpected award claims for programs you never applied to—especially paired with urgency or fees—commonly target students.',
      evidence: scholarMatch[0],
    });
    score += 26;
  }

  // R-10: Urgent payment deadlines / threat language
  const urgencyMatch = combined.match(
    /(urgent|immediate(ly)?|within\s+\d+\s*(h|hr|hrs|hour|hours|min|mins|minutes)|course drop|expire(s)?\s+(tonight|today|soon)|before\s+\d+\s*(am|pm)|suspended|deactivated|last chance|final notice|action required|act\s+now|limited\s+slots)/i,
  );
  if (urgencyMatch) {
    matches.push({
      id: 'R-10-URGENCY-DEADLINE',
      category: 'urgency',
      severity: 'medium',
      weight: 18,
      icon: 'clock',
      title: 'Urgent Deadline & Pressure Tactics',
      explanation:
        'Artificial deadlines or threats of losing seats, accounts, or classes pressure students to act before verifying authenticity.',
      evidence: urgencyMatch[0],
    });
    score += 18;
  }

  // R-11: Irreversible payment rails (Zelle, Venmo, gift cards, crypto, wire, UPI personal)
  const paymentMatch = combined.match(
    /(zelle|venmo|cash\s*app|gift\s*card|itunes|apple\s*card|google\s*play\s*card|bitcoin|crypto|usdt|wire\s*transfer|western\s*union|moneygram|peer-to-peer|pay\s+via\s+upi)/i,
  );
  if (paymentMatch) {
    matches.push({
      id: 'R-11-IRREVERSIBLE-PAYMENT',
      category: 'payment',
      severity: 'high',
      weight: 28,
      icon: 'payments',
      title: 'Irreversible Payment Method Requested',
      explanation:
        'Universities and reputable organizations never demand tuition, deposits, or fees via gift cards, crypto, wire transfer, Zelle, or personal P2P apps.',
      evidence: paymentMatch[0],
    });
    score += 28;
  }

  // R-12: OTP, password, MFA, or NetID credential harvesting
  const otpMatch = combined.match(
    /(\botp\b|one[- ]time\s*password|verification\s*code|share\s+(the|your)\s+code|netid|password|duo\s*push|mfa|2fa|re-?authenticate|sign\s+in\s+at|login\s+now)/i,
  );
  if (otpMatch) {
    matches.push({
      id: 'R-12-OTP-CREDENTIALS',
      category: 'credentials',
      severity: 'high',
      weight: 30,
      icon: 'mail',
      title: 'OTP, Password, or Login Request',
      explanation:
        'Legitimate IT desks, banks, and faculty never ask you to share one-time passwords (OTPs), MFA push approvals, or account passwords via message.',
      evidence: otpMatch[0],
    });
    score += 30;
  }

  // R-13: Sensitive personal/banking info request
  const piiMatch = combined.match(
    /(social\s+security|\bssn\b|aadhaar|pan\s*(card|number)|bank\s*(account|details|routing)|routing\s*number|cvv|card\s*number|pin\s*number|passport\s*copy|debit\s*card|credit\s*card)/i,
  );
  if (piiMatch) {
    matches.push({
      id: 'R-13-SENSITIVE-PII',
      category: 'privacy',
      severity: 'high',
      weight: 28,
      icon: 'alert',
      title: 'Sensitive Personal or Banking Info Request',
      explanation:
        'Asking for SSN, Aadhaar/PAN, bank routing numbers, CVV, or card details over email/SMS/WhatsApp puts you at high risk of identity theft.',
      evidence: piiMatch[0],
    });
    score += 28;
  }

  // R-14: Personal free webmail impersonating official institution
  const personalEmailMatch = combined.match(
    /@(gmail|yahoo|hotmail|outlook|proton|icloud)\.(com|me|net)/i,
  );
  if (personalEmailMatch && CAMPUS_KEYWORDS.test(combined)) {
    matches.push({
      id: 'R-14-FREE-WEBMAIL',
      category: 'channel',
      severity: 'medium',
      weight: 18,
      icon: 'mail',
      title: 'Free Webmail Used for Official Claim',
      explanation:
        'Messages claiming to come from university offices or corporate recruiters should use verified institutional or company domains.',
      evidence: personalEmailMatch[0],
    });
    score += 18;
  }

  // R-15: Mismatched inline link domain
  if (message) {
    const inlineUrls = message.match(/https?:\/\/[^\s"'<>]+/gi) || [];
    if (inlineUrls.length > 0 && normalizedDomain) {
      const diffHost = inlineUrls.find((u) => {
        const d = normalizeDomain(u);
        return d && d !== normalizedDomain;
      });
      if (diffHost) {
        matches.push({
          id: 'R-15-MISMATCHED-DOMAIN',
          category: 'domain',
          severity: 'medium',
          weight: 15,
          icon: 'link',
          title: 'Mismatched Domains Inside Message',
          explanation:
            'The message body contains a link pointing to a different domain than the primary URL, which can mask redirects.',
          evidence: defangDomain(diffHost),
        });
        score += 15;
      }
    }
  }

  const finalScore = Math.max(0, Math.min(100, score));
  const level: RuleAssessment['level'] =
    finalScore >= 55 ? 'high_risk' : finalScore >= 20 ? 'suspicious' : 'safe';
  const classification: RuleAssessment['classification'] =
    level === 'high_risk' ? 'SCAM' : level === 'suspicious' ? 'SUSPICIOUS' : 'SAFE';
  const riskLevel: RuleAssessment['riskLevel'] =
    level === 'high_risk' ? 'HIGH' : level === 'suspicious' ? 'MEDIUM' : 'LOW';
  const verdictLabel =
    level === 'high_risk'
      ? 'High-Risk Scam'
      : level === 'suspicious'
        ? 'Suspicious'
        : 'Low Risk / Safe';

  if (matches.length === 0) {
    matches.push({
      id: 'R-00-NO-PATTERNS',
      category: 'domain',
      severity: 'safe',
      weight: 0,
      icon: 'shield',
      title: 'No High-Risk Rule Patterns Triggered',
      explanation:
        'Deterministic rules detected no OTP requests, upfront fees, urgent deadlines, or known spoofing patterns. A low-risk score does not guarantee safety.',
    });
  }

  const recommendations: string[] =
    level === 'high_risk'
      ? [
          'Do not click links, share OTPs, deposit checks, or send any payment.',
          'Verify the claim independently by typing your official .edu or company website directly.',
          'Submit this message to PhishDesk so reviewers can warn the campus community.',
        ]
      : level === 'suspicious'
        ? [
            'Pause before replying and carefully check the sender address and domain spelling.',
            'Confirm directly with the campus office or organization using an official contact number.',
            'Run a deep AI scan or submit a report if anything looks unusual.',
          ]
        : [
            'A low-risk result does not guarantee safety—still confirm unexpected requests through official portals.',
            'Never share OTPs, passwords, or payment details via chat or email.',
          ];

  return {
    score: finalScore,
    level,
    classification,
    riskLevel,
    verdictLabel,
    normalizedDomain,
    normalizedLink,
    suggestedCategory: detectSuggestedCategory(message, normalizedDomain),
    matches,
    recommendations,
  };
}

/**
 * Finds prior reports matching the same normalized link or domain to compute
 * real duplicate cluster metrics.
 */
export function computeDuplicateCluster(
  rawUrl: string,
  existingTickets: ReviewTicket[],
): { priorReports: number; duplicateMatch: number; matchedDomain: string } {
  const targetLink = normalizeLink(rawUrl);
  const targetDomain = normalizeDomain(rawUrl);
  if (!targetDomain && !targetLink) {
    return { priorReports: 0, duplicateMatch: 0, matchedDomain: '' };
  }

  let exactCount = 0;
  let domainCount = 0;

  for (const t of existingTickets) {
    const tLink = normalizeLink(t.domain);
    const tDomain = normalizeDomain(t.domain);
    if (targetLink && tLink && tLink === targetLink) {
      exactCount += 1;
    } else if (targetDomain && tDomain && tDomain === targetDomain) {
      domainCount += 1;
    }
  }

  const priorReports = exactCount + domainCount;
  const duplicateMatch = exactCount > 0 ? 96 : domainCount > 0 ? 84 : 0;
  return {
    priorReports,
    duplicateMatch,
    matchedDomain: defangDomain(targetDomain || targetLink),
  };
}

/**
 * Groups submitted reports by normalized domain/link for the Admin Review Dashboard.
 */
export function groupReportsByLink(tickets: ReviewTicket[]): ReportGroup[] {
  const map = new Map<string, ReviewTicket[]>();

  for (const ticket of tickets) {
    const domainKey = normalizeDomain(ticket.domain) || normalizeLink(ticket.domain) || ticket.id;
    const list = map.get(domainKey) ?? [];
    list.push(ticket);
    map.set(domainKey, list);
  }

  const groups: ReportGroup[] = [];
  for (const [key, list] of map.entries()) {
    const highestRisk = list.reduce((m, t) => Math.max(m, t.riskScore), 0);
    const categories = Array.from(new Set(list.map((t) => t.category)));
    const pendingCount = list.filter(
      (t) => t.verdict === 'Pending Review' || t.verdict === 'Under Investigation',
    ).length;
    const confirmedCount = list.filter((t) => t.verdict === 'Confirmed Scam').length;
    const suspiciousCount = list.filter((t) => t.verdict === 'Suspicious').length;
    const safeCount = list.filter((t) => t.verdict === 'Safe').length;
    const resolvedCount = list.filter((t) => t.verdict === 'Resolved').length;

    let summaryVerdict: ReportGroup['summaryVerdict'] = 'Pending Review';
    if (pendingCount === list.length) {
      summaryVerdict = list.some((t) => t.verdict === 'Under Investigation')
        ? 'Under Investigation'
        : 'Pending Review';
    } else if (confirmedCount === list.length) {
      summaryVerdict = 'Confirmed Scam';
    } else if (suspiciousCount === list.length) {
      summaryVerdict = 'Suspicious';
    } else if (safeCount === list.length) {
      summaryVerdict = 'Safe';
    } else if (resolvedCount === list.length) {
      summaryVerdict = 'Resolved';
    } else {
      summaryVerdict = 'Mixed Verdicts';
    }

    groups.push({
      key,
      displayDomain: defangDomain(key),
      tickets: list,
      highestRisk,
      categories,
      latestTimestamp: list[0]?.timestamp || 'Just now',
      pendingCount,
      confirmedCount,
      suspiciousCount,
      safeCount,
      summaryVerdict,
    });
  }

  return groups.sort((a, b) => {
    if (b.tickets.length !== a.tickets.length) return b.tickets.length - a.tickets.length;
    return b.highestRisk - a.highestRisk;
  });
}
