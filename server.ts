import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '15mb' }));

// Per-IP rate limiting for analysis endpoints
const scanRateMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_MAX = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = scanRateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    scanRateMap.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_LIMIT_MAX) {
    return false;
  }
  entry.count += 1;
  return true;
}

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Unexpected server error during threat scan.';
  return raw
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED]')
    .replace(/api[_-]?key[=:]\s*[^\s&"']+/gi, 'api_key=[REDACTED]')
    .slice(0, 320);
}

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const GEMINI_TIMEOUT_MS = 15_000;

const ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    riskScore: {
      type: 'integer',
      description: 'Risk score from 0 (completely harmless) to 100 (strong scam indicators). Do not exaggerate low-risk content.',
    },
    classification: {
      type: 'string',
      enum: ['SAFE', 'SUSPICIOUS', 'SCAM'],
      description: 'Overall classification based strictly on observed evidence.',
    },
    riskLevel: {
      type: 'string',
      enum: ['LOW', 'MEDIUM', 'HIGH'],
      description: 'Categorical risk level matching riskScore.',
    },
    confidence: {
      type: 'string',
      enum: ['LOW', 'MEDIUM', 'HIGH'],
      description: 'Confidence in the assessment given the available evidence.',
    },
    title: {
      type: 'string',
      description: 'Concise 4-8 word finding headline.',
    },
    summary: {
      type: 'string',
      description: '1-2 sentence objective, evidence-based summary. Do not present predictions as legal verdicts.',
    },
    warningSigns: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          severity: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'] },
          evidence: { type: 'string', description: 'Exact quote or observed indicator from the input. Do not invent.' },
          explanation: { type: 'string' },
          icon: {
            type: 'string',
            enum: ['domain', 'clock', 'payments', 'mail', 'shield', 'link', 'alert'],
          },
        },
        required: ['title', 'severity', 'evidence', 'explanation', 'icon'],
      },
      description: 'Specific warning signs or trust observations backed strictly by input evidence (0 to 5 items).',
    },
    suspiciousPhrases: {
      type: 'array',
      items: { type: 'string' },
      description: 'Exact suspicious phrases quoted from the message, or empty if none.',
    },
    domainObservations: {
      type: 'array',
      items: { type: 'string' },
      description: 'Observations about any URLs or sender domains present.',
    },
    recommendations: {
      type: 'array',
      items: { type: 'string' },
      description: '2 to 4 practical precautions for the student or reviewer.',
    },
    limitations: {
      type: 'string',
      description: 'Brief note explaining limitations of automated analysis (e.g., low risk does not guarantee safety).',
    },
    extractedText: {
      type: 'string',
      description: 'If a screenshot was uploaded, transcribe visible message content and links.',
    },
    isRelevantScreenshot: {
      type: 'boolean',
      description: 'True if no image was uploaded OR if the uploaded image clearly shows a message, email, SMS, WhatsApp/chat, webpage/login portal, payment prompt, document, or QR code. False for selfies, people, pets, landscapes, food, blank/solid images, or unrelated photos.',
    },
    rejectionReason: {
      type: 'string',
      description: 'If isRelevantScreenshot is false, explain briefly why the image cannot be scanned for phishing/scams.',
    },
  },
  required: [
    'riskScore',
    'classification',
    'riskLevel',
    'confidence',
    'title',
    'summary',
    'warningSigns',
    'suspiciousPhrases',
    'domainObservations',
    'recommendations',
    'limitations',
    'isRelevantScreenshot',
  ],
};

interface ServerRuleFinding {
  id: string;
  title: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  evidence: string;
  explanation: string;
  icon: 'domain' | 'clock' | 'payments' | 'mail' | 'shield' | 'link' | 'alert';
  weight: number;
}

function normalizeHost(rawUrl: string): string {
  const cleaned = rawUrl
    .trim()
    .toLowerCase()
    .replace(/\[\.\]/g, '.')
    .replace(/\(dot\)/gi, '.')
    .replace(/^hxxps?:\/\//i, 'https://');
  if (!cleaned) return '';
  if (cleaned.includes('@') && !cleaned.includes('/')) {
    return (cleaned.split('@')[1] || '').replace(/^www\./, '').trim();
  }
  const withProto = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  try {
    return new URL(withProto).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function runServerRuleChecks(url: string, message: string): {
  score: number;
  classification: 'SAFE' | 'SUSPICIOUS' | 'SCAM';
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  findings: ServerRuleFinding[];
} {
  const combined = `${url}\n${message}`.toLowerCase();
  const inlineUrlMatch = !url ? message.match(/https?:\/\/[^\s<>'"]+/i) : null;
  const effectiveUrl = url || (inlineUrlMatch ? inlineUrlMatch[0] : '');
  const host = normalizeHost(effectiveUrl);
  const findings: ServerRuleFinding[] = [];
  let score = 0;

  const isEdu = host.endsWith('.edu') && !host.includes('xn--') && !effectiveUrl.includes('@');
  const campusTerms = /(bursar|tuition|registrar|campus|university|college|financial.?aid|housing|dorm|sso|netid|duo|mfa|library|grant|scholar|award|placement)/i;

  if (/^http:\/\//i.test(effectiveUrl) && !isEdu) {
    findings.push({
      id: 'R-04-INSECURE-HTTP',
      title: 'Unencrypted HTTP Link',
      severity: 'MEDIUM',
      evidence: effectiveUrl.slice(0, 60),
      explanation: 'Uses plain HTTP instead of HTTPS, exposing any entered data in transit.',
      icon: 'link',
      weight: 14,
    });
    score += 14;
  }

  if (host && !isEdu && campusTerms.test(`${host} ${message}`)) {
    findings.push({
      id: 'R-02-CAMPUS-IMPERSONATION',
      title: 'University / Organization Impersonation',
      severity: 'HIGH',
      evidence: host.replace(/\./g, '[.]'),
      explanation: 'References university offices or programs outside an official .edu domain.',
      icon: 'domain',
      weight: 28,
    });
    score += 28;
  }

  if (host && /\.(net|info|co|xyz|top|click|biz|online|site|vip|icu|buzz|link)$/i.test(host)) {
    findings.push({
      id: 'R-03-RISKY-TLD',
      title: 'High-Risk Domain Extension',
      severity: 'MEDIUM',
      evidence: host.replace(/\./g, '[.]'),
      explanation: 'Uses a domain extension frequently abused for temporary phishing pages.',
      icon: 'domain',
      weight: 16,
    });
    score += 16;
  }

  if (host && /^(bit\.ly|tinyurl\.com|t\.co|rb\.gy|is\.gd|cutt\.ly|shorturl\.at|rebrand\.ly)$/i.test(host)) {
    findings.push({
      id: 'R-05-URL-SHORTENER',
      title: 'Suspicious Shortened Link',
      severity: 'MEDIUM',
      evidence: host,
      explanation: 'Shortened links hide the actual destination from inspection.',
      icon: 'link',
      weight: 22,
    });
    score += 22;
  }

  if (host && /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    findings.push({
      id: 'R-06-RAW-IP-URL',
      title: 'Direct IP Address URL',
      severity: 'HIGH',
      evidence: host,
      explanation: 'Legitimate portals use registered domain names rather than raw numeric IP addresses.',
      icon: 'link',
      weight: 28,
    });
    score += 28;
  }

  const fee = combined.match(/(registration\s*fee|security\s*deposit|training\s*fee|processing\s*fee|verification\s*fee|release\s*fee|upfront\s*(fee|payment))/i);
  if (fee) {
    findings.push({
      id: 'R-07-UPFRONT-FEE',
      title: 'Upfront Registration or Processing Fee',
      severity: 'HIGH',
      evidence: fee[0],
      explanation: 'Legitimate internships, jobs, and scholarships never require upfront release or registration fees.',
      icon: 'payments',
      weight: 32,
    });
    score += 32;
  }

  const guaranteed = combined.match(/(guaranteed\s*(internship|job|placement|selection|offer)|100%\s*(placement|guaranteed)|no\s*interview|equipment\s*(check|vendor)|e-?check)/i);
  if (guaranteed) {
    findings.push({
      id: 'R-08-GUARANTEED-OFFER',
      title: 'Guaranteed Offer / Equipment Check Pattern',
      severity: 'HIGH',
      evidence: guaranteed[0],
      explanation: 'Guaranteed offers without interviews or checks for equipment vendors are common scams.',
      icon: 'payments',
      weight: 30,
    });
    score += 30;
  }

  const scholar = combined.match(/(guaranteed\s+[^.!?\n]{0,30}(scholarship|grant)|unclaimed\s*(scholarship|grant|refund)|unlock\s*(your\s*)?(grant|award|scholarship)|claim\s*(your\s*)?(guaranteed\s+)?[^.!?\n]{0,25}(refund|grant|award|scholarship))/i);
  if (scholar) {
    findings.push({
      id: 'R-09-SCHOLARSHIP-PROMISE',
      title: 'Unrealistic Scholarship Promise',
      severity: 'HIGH',
      evidence: scholar[0],
      explanation: 'Unsolicited award notifications urging quick claims are commonly fraudulent.',
      icon: 'alert',
      weight: 26,
    });
    score += 26;
  }

  const urgent = combined.match(/(urgent|immediate(ly)?|within\s+\d+\s*(h|hr|hrs|hour|hours|min|mins|minutes)|course drop|expire(s)?\s+(tonight|today|in\s+\d+)|final notice|final deadline|last chance|act\s+now)/i);
  if (urgent) {
    findings.push({
      id: 'R-10-URGENCY-DEADLINE',
      title: 'Urgent Deadline & Pressure Tactics',
      severity: 'MEDIUM',
      evidence: urgent[0],
      explanation: 'Artificial deadlines push students into acting before verifying authenticity.',
      icon: 'clock',
      weight: 18,
    });
    score += 18;
  }

  const irrevPay = combined.match(/(\bzelle\b|\bvenmo\b|cash\s*app|gift\s*card|itunes|steam\s*card|crypto|bitcoin|\busdt\b|wire\s*transfer|western\s*union|\bupi\b)/i);
  if (irrevPay) {
    findings.push({
      id: 'R-11-IRREVERSIBLE-PAYMENT',
      title: 'Irreversible Payment Method Requested',
      severity: 'HIGH',
      evidence: irrevPay[0],
      explanation: 'Scammers demand Zelle, Venmo, Cash App, gift cards, wire transfers, or crypto because funds are difficult to recover.',
      icon: 'payments',
      weight: 28,
    });
    score += 28;
  }

  const otp = combined.match(/(\botp\b|one[- ]time\s*password|verification\s*code|share\s+(the|your)\s+code|netid|password|duo\s*push|mfa|2fa)/i);
  if (otp) {
    findings.push({
      id: 'R-12-OTP-CREDENTIALS',
      title: 'OTP or Credential Request',
      severity: 'HIGH',
      evidence: otp[0],
      explanation: 'Legitimate support desks never ask for OTPs, passwords, or MFA approvals over messages.',
      icon: 'mail',
      weight: 30,
    });
    score += 30;
  }

  const pii = combined.match(/(social\s+security|\bssn\b|aadhaar|pan\s*(card|number)|bank\s*(account|details|routing)|routing\s*number|cvv|card\s*number)/i);
  if (pii) {
    findings.push({
      id: 'R-13-SENSITIVE-PII',
      title: 'Sensitive Personal Information Request',
      severity: 'HIGH',
      evidence: pii[0],
      explanation: 'Requests for SSN, Aadhaar/PAN, CVV, or bank routing numbers carry severe identity theft risk.',
      icon: 'alert',
      weight: 28,
    });
    score += 28;
  }

  const clamped = Math.max(0, Math.min(100, isEdu && score === 0 ? 5 : score));
  const classification = clamped >= 55 ? 'SCAM' : clamped >= 20 ? 'SUSPICIOUS' : 'SAFE';
  const riskLevel = clamped >= 55 ? 'HIGH' : clamped >= 20 ? 'MEDIUM' : 'LOW';
  return { score: clamped, classification, riskLevel, findings };
}

function mergeWarningSigns(
  aiSigns: { title: string; severity: 'LOW' | 'MEDIUM' | 'HIGH'; evidence: string; explanation: string; icon?: string }[],
  ruleFindings: ServerRuleFinding[],
) {
  const merged = [...aiSigns];
  const seenTokens = new Set(
    aiSigns.map((s) => `${s.title.toLowerCase()} ${s.evidence.toLowerCase()}`),
  );

  for (const rf of ruleFindings) {
    const keyWords = rf.evidence.toLowerCase().slice(0, 12);
    const titleWords = rf.title.toLowerCase().split(' ').slice(0, 2).join(' ');
    const isDuplicate = Array.from(seenTokens).some(
      (existing) => (keyWords && existing.includes(keyWords)) || existing.includes(titleWords),
    );
    if (!isDuplicate) {
      merged.push({
        title: rf.title,
        severity: rf.severity,
        evidence: rf.evidence,
        explanation: rf.explanation,
        icon: rf.icon,
      });
      seenTokens.add(`${rf.title.toLowerCase()} ${rf.evidence.toLowerCase()}`);
    }
  }
  return merged;
}

async function runWithTimeoutAndRetry<T>(fn: () => Promise<T>, timeoutMs = GEMINI_TIMEOUT_MS): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      let timer: NodeJS.Timeout | undefined;
      const result = await Promise.race([
        fn(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('GEMINI_TIMEOUT')), timeoutMs);
        }),
      ]).finally(() => {
        if (timer) clearTimeout(timer);
      });
      return result;
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      const nonRetryable =
        msg.includes('gemini_timeout') ||
        msg.includes('timed out') ||
        msg.includes('400') ||
        msg.includes('401') ||
        msg.includes('403') ||
        msg.includes('429') ||
        msg.includes('api key');
      if (nonRetryable || attempt === 1) break;
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  throw lastErr;
}

// Safe static URL defanging & sandbox anatomy endpoint (never fetches the target URL)
app.post('/api/inspect-url', (req, res) => {
  const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim().slice(0, 500) : '';
  if (!rawUrl) {
    res.status(400).json({ error: 'Provide a URL string to inspect.' });
    return;
  }

  const sanitizedRaw = rawUrl
    .replace(/\[\.\]/g, '.')
    .replace(/\(dot\)/gi, '.')
    .replace(/^hxxps?:\/\//i, 'https://');

  const normalized =
    sanitizedRaw.startsWith('http://') || sanitizedRaw.startsWith('https://')
      ? sanitizedRaw
      : `https://${sanitizedRaw}`;

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    res.status(400).json({ error: 'Invalid URL syntax.' });
    return;
  }

  const protocol = parsed.protocol.replace(':', '');
  const hostname = parsed.hostname.toLowerCase();
  const parts = hostname.split('.');
  const isEdu = hostname.endsWith('.edu');
  const hasIpAddress = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname);
  const tld = !hasIpAddress && parts.length >= 2 ? `.${parts[parts.length - 1]}` : '';
  const subdomain = !hasIpAddress && parts.length > 2 ? parts.slice(0, -2).join('.') : '';
  const queryParams = Array.from(parsed.searchParams.entries()).map(([key, value]) => ({
    key: key.slice(0, 60),
    value: value.slice(0, 100),
  }));
  const hasPunycode = hostname.includes('xn--');
  const hasEncodedChars = /%[0-9a-f]{2}/i.test(rawUrl);
  const isShortener = /^(bit\.ly|tinyurl\.com|t\.co|rb\.gy|is\.gd|cutt\.ly|shorturl\.at|rebrand\.ly)$/i.test(hostname);
  const hasAtSymbol = rawUrl.includes('@');
  const hasRiskyTld = /\.(net|info|co|xyz|top|click|biz|online|site|vip|icu|buzz|link)$/i.test(hostname);
  const hasCampusKeyword = /(bursar|tuition|sso|login|refund|grant|award|housing|netid|registrar|scholar)/.test(hostname);

  const signals: { severity: 'high' | 'medium' | 'safe'; label: string; detail: string }[] = [];
  let riskScore = 0;

  if (isEdu && !hasAtSymbol && !hasPunycode) {
    signals.push({
      severity: 'safe',
      label: 'Official .edu Domain',
      detail: `${hostname} ends with the verified .edu educational top-level domain.`,
    });
  } else {
    signals.push({
      severity: hasCampusKeyword ? 'high' : 'medium',
      label: 'Non-.edu Domain',
      detail: hasCampusKeyword
        ? 'Uses university keywords outside an official .edu domain (likely impersonation).'
        : 'External domain not affiliated with an official .edu registry.',
    });
    riskScore += hasCampusKeyword ? 35 : 15;
  }

  if (protocol === 'http') {
    signals.push({
      severity: 'medium',
      label: 'Unencrypted HTTP',
      detail: 'Plain HTTP exposes credentials and payment data in transit.',
    });
    riskScore += 15;
  }

  if (hasIpAddress) {
    signals.push({
      severity: 'high',
      label: 'Direct IP Address Host',
      detail: 'Points straight to a numeric IP instead of a verified domain name.',
    });
    riskScore += 30;
  }

  if (hasPunycode) {
    signals.push({
      severity: 'high',
      label: 'Punycode / Lookalike Characters',
      detail: 'Uses xn-- encoding, often abused for visually spoofed homoglyph domains.',
    });
    riskScore += 30;
  }

  if (hasAtSymbol) {
    signals.push({
      severity: 'high',
      label: 'Embedded @ Redirect Trick',
      detail: 'Browsers ignore everything before @, hiding the real destination host.',
    });
    riskScore += 30;
  }

  if (isShortener) {
    signals.push({
      severity: 'medium',
      label: 'URL Shortener Service',
      detail: 'Masks the actual destination URL so users cannot inspect it before clicking.',
    });
    riskScore += 22;
  }

  if (hasRiskyTld) {
    signals.push({
      severity: 'medium',
      label: 'High-Frequency Phishing TLD',
      detail: `Domains ending in ${tld} are frequently registered for temporary campus scam portals.`,
    });
    riskScore += 16;
  }

  if (parts.join('.').split('-').length >= 3) {
    signals.push({
      severity: 'medium',
      label: 'Multi-Hyphenated Lookalike Host',
      detail: 'Chains multiple words with hyphens to impersonate official offices.',
    });
    riskScore += 14;
  }

  if (hasEncodedChars) {
    signals.push({
      severity: 'medium',
      label: 'URL-Encoded Characters',
      detail: 'Percent-encoded sequences can obfuscate redirects or phishing parameters.',
    });
    riskScore += 10;
  }

  res.json({
    protocol,
    hostname,
    defanged: hostname.replace(/\./g, '[.]'),
    defangedFull: `${protocol === 'https' ? 'hxxps' : 'hxxp'}://${hostname.replace(/\./g, '[.]')}${parsed.pathname}`,
    subdomain,
    tld,
    path: parsed.pathname || '/',
    port: parsed.port || (protocol === 'https' ? '443' : '80'),
    queryParams,
    isEdu,
    hasIpAddress,
    hasPunycode,
    hasEncodedChars,
    isShortener,
    riskScore: Math.min(100, riskScore),
    signals,
  });
});

app.post('/api/analyze', async (req, res) => {
  try {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Rate limit exceeded. Wait a moment before running another scan.' });
      return;
    }

    const body = req.body ?? {};
    const url = typeof body.url === 'string' ? body.url.trim().slice(0, 500) : '';
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 4000) : '';
    const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const imageMimeType = typeof body.imageMimeType === 'string' ? body.imageMimeType.trim().toLowerCase() : '';

    if (!url && !message && !imageBase64) {
      res.status(400).json({ error: 'Provide a URL, message text, or screenshot to inspect.' });
      return;
    }

    if (imageBase64) {
      if (!ALLOWED_IMAGE_MIMES.has(imageMimeType)) {
        res.status(400).json({ error: 'Unsupported screenshot format. Upload PNG, JPG, JPEG, or WebP.' });
        return;
      }
      const rawB64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
      const estimatedBytes = Math.floor((rawB64.length * 3) / 4);
      if (estimatedBytes === 0) {
        res.status(400).json({ error: 'Uploaded screenshot file is empty.' });
        return;
      }
      if (estimatedBytes > MAX_IMAGE_BYTES) {
        res.status(400).json({ error: 'Screenshot exceeds the 10MB upload limit.' });
        return;
      }
      // Verify real binary header (magic bytes) so renamed non-images cannot trigger scans
      const headerBuf = Buffer.from(rawB64.slice(0, 32), 'base64');
      const isPng =
        headerBuf.length >= 8 &&
        headerBuf[0] === 0x89 &&
        headerBuf[1] === 0x50 &&
        headerBuf[2] === 0x4e &&
        headerBuf[3] === 0x47;
      const isJpeg =
        headerBuf.length >= 3 &&
        headerBuf[0] === 0xff &&
        headerBuf[1] === 0xd8 &&
        headerBuf[2] === 0xff;
      const isWebp =
        headerBuf.length >= 12 &&
        headerBuf.toString('ascii', 0, 4) === 'RIFF' &&
        headerBuf.toString('ascii', 8, 12) === 'WEBP';
      if (!isPng && !isJpeg && !isWebp) {
        res.status(400).json({
          error: 'Uploaded file is not a valid PNG, JPG, or WebP image (corrupted or renamed file). Scan rejected.',
          code: 'INVALID_IMAGE',
        });
        return;
      }
    }

    const ruleAssessment = runServerRuleChecks(url, message);

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable AI analysis.',
        code: 'AI_KEY_MISSING',
        ruleAssessment,
      });
      return;
    }

    const textLines = [
      'Analyze the following campus communication objectively for scams, phishing, fake internships, scholarship fee traps, OTP theft, payment fraud, or legitimate announcements.',
      'Be calibrated: assign low risk scores (0-20) to genuinely harmless or legitimate announcements. Never invent evidence that is not present in the submitted input.',
      url ? `Submitted URL / Sender: ${url}` : '',
      message ? `Submitted Message Text: ${message}` : '',
      imageBase64
        ? 'FIRST check if the attached image is actually a screenshot/photo of a message, email, SMS, chat, webpage, payment screen, document, or QR code. If it is unrelated (e.g., selfie, person, pet, scenery, food, blank image, random photo), set isRelevantScreenshot to false and explain in rejectionReason without fabricating warning signs. Otherwise inspect it for visible text, hidden URLs, fake branding, QR codes, payment instructions, and impersonation cues.'
        : '',
    ].filter(Boolean);

    const promptText = textLines.join('\n\n');
    const cleanedBase64 =
      imageBase64 && imageMimeType
        ? imageBase64.includes(',')
          ? imageBase64.split(',')[1]
          : imageBase64
        : '';

    const normalizedMime = imageMimeType === 'image/jpg' ? 'image/jpeg' : imageMimeType;

    const inputPayload =
      cleanedBase64 && normalizedMime
        ? [
            { type: 'image' as const, mime_type: normalizedMime, data: cleanedBase64 },
            { type: 'text' as const, text: promptText },
          ]
        : promptText;

    const interaction = await runWithTimeoutAndRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        input: inputPayload,
        system_instruction:
          'You are PhishDesk, an objective university cybersecurity analyst. Evaluate only the actual submitted content (never fabricate evidence). If an uploaded image is NOT a message, email, SMS, chat, webpage, login/payment screen, notice, or QR code, set isRelevantScreenshot to false. Return calibrated structured JSON matching the schema: SAFE for ordinary or official .edu messages without red flags, SUSPICIOUS for ambiguous or mildly risky messages, SCAM for strong multi-indicator fraud. Always include a clear limitations note stating that automated predictions are not legal verdicts and low risk does not guarantee safety.',
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ANALYSIS_SCHEMA,
        },
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      }),
    );

    const raw = interaction.output_text?.trim();
    if (!raw) {
      res.status(502).json({ error: 'The analysis service returned an empty response.' });
      return;
    }

    const parsed = JSON.parse(raw);

    // Reject unrelated/non-screenshot images cleanly instead of running a bogus threat verdict
    if (imageBase64 && parsed.isRelevantScreenshot === false) {
      res.status(422).json({
        error:
          String(parsed.rejectionReason || '').trim() ||
          'This image does not appear to be a message, email, website, payment prompt, or QR screenshot. Please remove it or upload a valid screenshot for scanning.',
        code: 'INVALID_SCREENSHOT',
      });
      return;
    }

    const aiScore = Math.max(0, Math.min(100, Number(parsed.riskScore ?? 0)));
    const combinedScore = Math.max(
      0,
      Math.min(100, Math.round(aiScore * 0.7 + ruleAssessment.score * 0.3)),
    );
    const mergedWarnings = mergeWarningSigns(
      Array.isArray(parsed.warningSigns) ? parsed.warningSigns : [],
      ruleAssessment.findings,
    );

    const finalClassification: 'SAFE' | 'SUSPICIOUS' | 'SCAM' =
      parsed.classification === 'SCAM' || combinedScore >= 60
        ? 'SCAM'
        : parsed.classification === 'SUSPICIOUS' || combinedScore >= 25
          ? 'SUSPICIOUS'
          : 'SAFE';
    const finalRiskLevel: 'LOW' | 'MEDIUM' | 'HIGH' =
      finalClassification === 'SCAM'
        ? 'HIGH'
        : finalClassification === 'SUSPICIOUS'
          ? 'MEDIUM'
          : 'LOW';

    const level: 'safe' | 'suspicious' | 'high_risk' =
      finalClassification === 'SCAM'
        ? 'high_risk'
        : finalClassification === 'SUSPICIOUS'
          ? 'suspicious'
          : 'safe';

    const verdictLabel =
      finalClassification === 'SCAM'
        ? 'High-Risk Scam'
        : finalClassification === 'SUSPICIOUS'
          ? 'Suspicious'
          : 'Low Risk / Safe';

    res.json({
      // Master-prompt structured fields
      riskScore: combinedScore,
      classification: finalClassification,
      riskLevel: finalRiskLevel,
      confidence: parsed.confidence || 'MEDIUM',
      summary: String(parsed.summary || ''),
      warningSigns: mergedWarnings,
      suspiciousPhrases: Array.isArray(parsed.suspiciousPhrases) ? parsed.suspiciousPhrases : [],
      domainObservations: Array.isArray(parsed.domainObservations) ? parsed.domainObservations : [],
      recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
      limitations:
        String(
          parsed.limitations ||
            'Automated AI and rule-based assessments are advisory only—not legally verified verdicts. A low-risk result does not guarantee safety.',
        ),
      extractedText: parsed.extractedText ? String(parsed.extractedText) : undefined,
      ruleScore: ruleAssessment.score,
      aiScore,
      mode: 'gemini_plus_rules',
      // UI compatibility fields
      score: combinedScore,
      level,
      verdictLabel,
      title: String(parsed.title || `${verdictLabel} Assessment`),
      flags: mergedWarnings.map((w) => ({
        icon: (w.icon || 'alert') as 'domain' | 'clock' | 'payments' | 'mail' | 'shield' | 'link' | 'alert',
        title: w.title,
        description: w.evidence ? `${w.explanation} (Evidence: "${w.evidence}")` : w.explanation,
      })),
      actions: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : '';
    if (rawMsg === 'GEMINI_TIMEOUT') {
      res.status(504).json({
        error: 'Gemini AI analysis timed out. Showing local rule-based evaluation instead.',
        code: 'AI_TIMEOUT',
      });
      return;
    }
    const message = sanitizeErrorMessage(err);
    console.error('[PhishDesk /api/analyze error]', message);
    res.status(500).json({ error: message });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    aiConfigured: Boolean(getGeminiClient()),
    model: 'gemini-helium',
    uptimeSec: Math.round(process.uptime()),
  });
});

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PhishDesk server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start PhishDesk server:', err);
  process.exit(1);
});
