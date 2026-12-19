import { evaluateRules, type RuleAssessment, type RuleMatch } from './ruleEngine';

export type ScamRiskLabel = 'Low' | 'Suspicious' | 'High-Risk';

export interface ScamEngineResult {
  score: number;
  riskLabel: ScamRiskLabel;
  classification: RuleAssessment['classification'];
  verdictLabel: string;
  normalizedDomain: string;
  extractedUrls: string[];
  matches: RuleMatch[];
  recommendations: string[];
  elapsedMs: number;
  truncated: boolean;
}

const MAX_ANALYSIS_CHARS = 12_000;

/**
 * Extracts explicit URLs (http/https) or bare domain tokens (e.g. bursar-portal-pay.net,
 * library.youruni.edu) from free-form text so inline links are always scored accurately.
 */
export function extractInlineDomainsOrUrls(text: string): string[] {
  const sample = text.slice(0, MAX_ANALYSIS_CHARS);
  const found: string[] = [];
  const seen = new Set<string>();

  const push = (raw: string) => {
    const cleaned = raw.replace(/[),.;:!?\]"'>]+$/g, '').trim();
    const key = cleaned.toLowerCase();
    if (cleaned && !seen.has(key)) {
      seen.add(key);
      found.push(cleaned);
    }
  };

  // Full http(s) URLs first
  const fullUrlMatches = sample.match(/https?:\/\/[^\s"'<>]+/gi) || [];
  for (const m of fullUrlMatches) push(m);

  // Bare domain tokens (avoiding email addresses by negative lookbehind/check)
  const bareMatches =
    sample.match(/\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:edu|gov|org|com|net|info|co|xyz|top|click|biz|online|site|vip|icu|buzz|link|io|tk|ml|ga|cf|gq)(?:\/[^\s"'<>]*)?/gi) ||
    [];
  for (const m of bareMatches) {
    const idx = sample.indexOf(m);
    if (idx > 0 && sample[idx - 1] === '@') continue;
    push(m);
  }

  return found.slice(0, 10);
}

/**
 * Fully client-side Scam Engine with zero API calls or keys.
 * Safely handles empty input, very long text (10,000+ chars), and Unicode / Hindi / mixed-language text.
 */
export function analyzeWithScamEngine(rawMessage: string, rawUrl = ''): ScamEngineResult {
  const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const safeMessage = typeof rawMessage === 'string' ? rawMessage : '';
  const safeUrl = typeof rawUrl === 'string' ? rawUrl : '';

  const truncated = safeMessage.length > MAX_ANALYSIS_CHARS;
  const trimmedMsg = safeMessage.slice(0, MAX_ANALYSIS_CHARS).trim();
  const trimmedUrl = safeUrl.slice(0, 600).trim();

  if (!trimmedMsg && !trimmedUrl) {
    const elapsed = Math.max(0, (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started);
    return {
      score: 0,
      riskLabel: 'Low',
      classification: 'SAFE',
      verdictLabel: 'No Input Provided',
      normalizedDomain: '',
      extractedUrls: [],
      matches: [],
      recommendations: ['Paste a suspicious message or URL to analyze locally.'],
      elapsedMs: Number(elapsed.toFixed(2)),
      truncated: false,
    };
  }

  const extractedUrls = extractInlineDomainsOrUrls(trimmedMsg);
  const primaryUrl = trimmedUrl || extractedUrls[0] || '';

  const base = evaluateRules(primaryUrl, trimmedMsg);
  let score = base.score;
  const matches = [...base.matches];

  // Multilingual / transliterated Hindi & Hinglish scam cues (keeps Unicode safe with zero crash)
  const lower = trimmedMsg.toLowerCase();
  const hindiCue = trimmedMsg.match(
    /(तुरंत|अर्जेंट|रजिस्ट्रेशन\s*फीस|शुल्क|ओटीपी|खाता\s*बंद|छात्रवृत्ति|नौकरी\s*पक्की|पैसे\s*भेजें|बैंक\s*खाता|केवाईसी|वेरिफिकेशन|अंतिम\s*चेतावनी)/u,
  );
  const hinglishCue = lower.match(
    /(turant|paise\s*bhejo|otp\s*bhejo|khata\s*band|registration\s*fees?\s*bharo|scholarship\s*pakki|kyc\s*update|upi\s*se\s*pay)/i,
  );
  if (hindiCue || hinglishCue) {
    const evidence = (hindiCue?.[0] ?? hinglishCue?.[0] ?? '').slice(0, 60);
    if (!matches.some((m) => m.id === 'R-16-MULTILINGUAL-SCAM')) {
      matches.push({
        id: 'R-16-MULTILINGUAL-SCAM',
        category: 'urgency',
        severity: 'medium',
        weight: 20,
        icon: 'alert',
        title: 'Multilingual Scam Pressure Phrase',
        explanation:
          'Detected Hindi/Hinglish urgency, fee, scholarship, or OTP request phrasing commonly seen in student messaging scams.',
        evidence,
      });
      score += 20;
    }
  }

  // Also check explicit "via Zelle / pay $X" combination even if no fee keyword was present
  const currencyAmount = /\$\s*[0-9,]{2,7}|₹\s*[0-9,]{2,7}|rs\.?\s*[0-9,]{2,7}/i.test(lower);
  const hasPaymentRail = matches.some((m) => m.id === 'R-11-IRREVERSIBLE-PAYMENT');
  const hasUrgency = matches.some((m) => m.id === 'R-10-URGENCY-DEADLINE');
  if (currencyAmount && hasPaymentRail && hasUrgency && score < 80) {
    score += 12;
  }

  const finalScore = Math.max(0, Math.min(100, score));
  const riskLabel: ScamRiskLabel =
    finalScore >= 55 ? 'High-Risk' : finalScore >= 20 ? 'Suspicious' : 'Low';
  const classification: RuleAssessment['classification'] =
    riskLabel === 'High-Risk' ? 'SCAM' : riskLabel === 'Suspicious' ? 'SUSPICIOUS' : 'SAFE';
  const verdictLabel =
    riskLabel === 'High-Risk'
      ? 'High-Risk Scam'
      : riskLabel === 'Suspicious'
        ? 'Suspicious'
        : 'Low Risk / Safe';

  // Drop placeholder R-00 if real signals fired
  const cleanedMatches =
    matches.length > 1 ? matches.filter((m) => m.id !== 'R-00-NO-PATTERNS') : matches;

  const elapsed = Math.max(0, (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started);

  return {
    score: finalScore,
    riskLabel,
    classification,
    verdictLabel,
    normalizedDomain: base.normalizedDomain,
    extractedUrls,
    matches: cleanedMatches,
    recommendations: base.recommendations,
    elapsedMs: Number(elapsed.toFixed(2)),
    truncated,
  };
}
