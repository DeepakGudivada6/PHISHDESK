export type XrayVerdict = 'Safe' | 'Suspicious';

export interface XrayReason {
  severity: 'high' | 'medium' | 'safe';
  label: string;
  detail: string;
}

export interface LinkXrayResult {
  ok: true;
  rawInput: string;
  protocol: string;
  domain: string;
  defangedDomain: string;
  defangedFull: string;
  tld: string;
  subdomain: string;
  subdomainCount: number;
  path: string;
  port: string;
  queryParams: { key: string; value: string }[];
  isEdu: boolean;
  hasIpHost: boolean;
  hasPunycode: boolean;
  isShortener: boolean;
  hasRiskyTld: boolean;
  hasHyphenPattern: boolean;
  hasLookalikeBrand: boolean;
  hasAtTrick: boolean;
  hasInsecureHttp: boolean;
  hasEncodedChars: boolean;
  riskScore: number;
  verdict: XrayVerdict;
  reasons: XrayReason[];
}

export interface LinkXrayError {
  ok: false;
  error: string;
}

const URL_SHORTENERS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'rb.gy',
  'is.gd',
  'cutt.ly',
  'shorturl.at',
  'rebrand.ly',
  'ow.ly',
  'buff.ly',
  'tiny.cc',
  'soo.gd',
]);

const RISKY_TLDS = new Set([
  '.net',
  '.info',
  '.co',
  '.xyz',
  '.top',
  '.click',
  '.biz',
  '.online',
  '.site',
  '.vip',
  '.icu',
  '.buzz',
  '.link',
  '.tk',
  '.ml',
  '.ga',
  '.cf',
  '.gq',
  '.monster',
  '.rest',
]);

const CAMPUS_BRAND_KEYWORDS =
  /(bursar|tuition|portal|pay|login|signin|sso|verify|registrar|financial|aid|scholar|grant|refund|housing|dorm|campus|uni|university|college|netid|duo|mfa|payroll|career|intern)/i;

const IPV4_REGEX = /^(?:\d{1,3}\.){3}\d{1,3}$/;

function isValidIpv4(host: string): boolean {
  if (!IPV4_REGEX.test(host)) return false;
  return host.split('.').every((oct) => {
    const n = Number(oct);
    return Number.isInteger(n) && n >= 0 && n <= 255;
  });
}

function hasValidHostnameShape(host: string): boolean {
  if (!host || host.length > 253) return false;
  if (isValidIpv4(host)) return true;
  if (host.startsWith('[') && host.endsWith(']')) return true; // IPv6 literal
  if (!host.includes('.')) return false;
  const labels = host.split('.');
  if (labels.some((l) => !l || l.length > 63 || l.startsWith('-') || l.endsWith('-'))) {
    return false;
  }
  const tld = labels[labels.length - 1];
  return /^[a-z0-9-]{2,}$/i.test(tld) && !/^\d+$/.test(tld);
}

/**
 * Pure client-side URL X-Ray parser.
 * NEVER fetches, opens, prefetches, or resolves the target URL.
 */
export function inspectLinkLocally(rawUrl: string): LinkXrayResult | LinkXrayError {
  if (typeof rawUrl !== 'string') {
    return { ok: false, error: 'Please paste a URL to analyze.' };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'Please paste a URL (for example: https://portal-pay.net).' };
  }

  if (/\s/.test(trimmed)) {
    return { ok: false, error: 'That does not look like a valid URL — remove spaces and try again.' };
  }

  // Handle defanged links safely so analysts can paste them directly
  const cleaned = trimmed
    .replace(/\[\.\]/g, '.')
    .replace(/\(dot\)/gi, '.')
    .replace(/^hxxps:\/\//i, 'https://')
    .replace(/^hxxp:\/\//i, 'http://');

  if (/^https?:\/\/$/i.test(cleaned) || /^[a-z]+:$/i.test(cleaned)) {
    return { ok: false, error: 'Incomplete URL — include a domain name after the protocol (e.g. https://example.edu).' };
  }

  const hasExplicitProto = /^https?:\/\//i.test(cleaned);
  // Reject non-http(s) executable schemes cleanly with a warning
  if (/^(javascript|data|vbscript|file):/i.test(cleaned)) {
    return { ok: false, error: 'Dangerous URL scheme detected (javascript/data/file). Do not open it.' };
  }

  const candidate = hasExplicitProto ? cleaned : `https://${cleaned}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: 'Invalid URL format. Check the spelling and include a valid domain (e.g. example.com).' };
  }

  const domain = parsed.hostname.toLowerCase();
  if (!hasValidHostnameShape(domain)) {
    return {
      ok: false,
      error: `"${trimmed.slice(0, 60)}" is not a complete web link. Enter a domain like https://www.youruni.edu.`,
    };
  }

  const protocol = parsed.protocol.replace(':', '').toLowerCase();
  const port = parsed.port || (protocol === 'http' ? '80' : '443');
  const hasIpHost = isValidIpv4(domain) || (domain.startsWith('[') && domain.endsWith(']'));
  const hasPunycode = domain.includes('xn--');
  const isEdu = !hasIpHost && domain.endsWith('.edu');
  const isShortener = URL_SHORTENERS.has(domain.replace(/^www\./, ''));
  const hasAtTrick = cleaned.includes('@');
  const hasInsecureHttp = protocol === 'http';
  const hasEncodedChars = /%[0-9a-f]{2}/i.test(cleaned);

  const parts = hasIpHost ? [] : domain.split('.');
  const tld = hasIpHost ? '' : parts.length >= 2 ? `.${parts[parts.length - 1]}` : '';
  const rootDomain = hasIpHost ? domain : parts.length >= 2 ? parts.slice(-2).join('.') : domain;
  const subdomainParts = hasIpHost ? [] : parts.length > 2 ? parts.slice(0, -2) : [];
  const subdomain = subdomainParts.join('.');
  const subdomainCount = subdomainParts.length;

  const hasRiskyTld = Boolean(tld) && RISKY_TLDS.has(tld);
  const hyphenCount = (domain.match(/-/g) || []).length;
  const hasHyphenPattern = !hasIpHost && (hyphenCount >= 2 || (hyphenCount >= 1 && !isEdu && CAMPUS_BRAND_KEYWORDS.test(domain)));
  const hasLookalikeBrand =
    !isEdu &&
    !hasIpHost &&
    (CAMPUS_BRAND_KEYWORDS.test(domain) || /paypa1|g00gle|micr0soft|app1e|amaz0n|uni-?verify|bursar-/.test(domain));

  const queryParams = Array.from(parsed.searchParams.entries()).slice(0, 12).map(([key, value]) => ({
    key: key.slice(0, 60),
    value: value.slice(0, 100),
  }));

  const reasons: XrayReason[] = [];
  let riskScore = 0;

  if (hasPunycode) {
    riskScore += 55;
    reasons.push({
      severity: 'high',
      label: 'Punycode / Lookalike Characters (xn--)',
      detail: 'This domain uses internationalized punycode encoding (xn--), often used to mimic trusted brands like apple.com or university portals.',
    });
  }

  if (hasIpHost) {
    riskScore += 50;
    reasons.push({
      severity: 'high',
      label: 'Raw IP-Address Host',
      detail: `Points directly to a numeric IP (${domain}) instead of a registered domain name. Legitimate campus sites never ask you to log in at a bare IP.`,
    });
  }

  if (hasAtTrick) {
    riskScore += 45;
    reasons.push({
      severity: 'high',
      label: 'Embedded @ Redirect Trick',
      detail: 'Browsers ignore everything before the "@" symbol in a link, letting scammers disguise a fake destination behind a trusted name.',
    });
  }

  if (isShortener) {
    riskScore += 40;
    reasons.push({
      severity: 'medium',
      label: 'URL Shortener Hides Destination',
      detail: `${domain} conceals where the link really goes. Never click shortened links from unexpected messages about fees, jobs, or accounts.`,
    });
  }

  if (hasRiskyTld) {
    riskScore += isEdu ? 0 : 25;
    reasons.push({
      severity: 'medium',
      label: `Risky / High-Abuse TLD (${tld})`,
      detail: `Domains ending in ${tld} are cheap to register and frequently used for temporary phishing portals instead of official .edu addresses.`,
    });
  }

  if (hasHyphenPattern) {
    riskScore += 25;
    reasons.push({
      severity: 'medium',
      label: 'Hyphen / Compound Lookalike Pattern',
      detail: `${rootDomain} combines words with hyphens (${hyphenCount} hyphen${hyphenCount === 1 ? '' : 's'}). Compare carefully against an official .edu domain.`,
    });
  }

  if (hasLookalikeBrand && !hasHyphenPattern) {
    riskScore += 30;
    reasons.push({
      severity: 'high',
      label: 'Campus / Payment Keyword Outside .edu',
      detail: 'Uses words like portal, pay, login, bursar, or verify on a non-.edu domain—a classic spoofing sign.',
    });
  } else if (hasLookalikeBrand && hasHyphenPattern) {
    riskScore += 20;
  }

  if (hasInsecureHttp) {
    riskScore += 20;
    reasons.push({
      severity: 'medium',
      label: 'Unencrypted HTTP Connection',
      detail: 'Uses plain http:// instead of https://, meaning passwords or payment details could be intercepted in transit.',
    });
  }

  if (subdomainCount >= 3) {
    riskScore += 20;
    reasons.push({
      severity: 'medium',
      label: `Excessive Subdomains (${subdomainCount})`,
      detail: 'Attackers stack extra subdomains (like login.bursar.university.fake-host.net) to hide the real root domain on the far right.',
    });
  }

  if (hasEncodedChars) {
    riskScore += 10;
    reasons.push({
      severity: 'medium',
      label: 'Percent-Encoded Characters',
      detail: 'Contains encoded symbols (%xx) that can disguise redirect paths or tracking parameters.',
    });
  }

  if (queryParams.some((p) => /redirect|next|url|return|token|auth/i.test(p.key))) {
    riskScore += 15;
    reasons.push({
      severity: 'medium',
      label: 'Suspicious Redirect / Token Parameter',
      detail: 'Query parameters reference redirects or tokens, which can bounce victims to a second phishing page.',
    });
  }

  if (isEdu && riskScore === 0) {
    reasons.push({
      severity: 'safe',
      label: 'Official .edu Domain',
      detail: `${domain} uses the verified .edu educational top-level domain with HTTPS and no suspicious tricks detected.`,
    });
  } else if (reasons.length === 0) {
    reasons.push({
      severity: 'safe',
      label: 'No Obvious Structural Red Flags',
      detail: 'No punycode, IP host, shortener, risky TLD, or spoofing patterns were detected locally. Still verify the sender before trusting it.',
    });
  }

  const finalScore = Math.max(0, Math.min(100, riskScore));
  const verdict: XrayVerdict = finalScore >= 20 ? 'Suspicious' : 'Safe';

  const defangedDomain = domain.replace(/\./g, '[.]');
  const defangedProto = protocol === 'http' ? 'hxxp' : 'hxxps';
  const defangedFull = `${defangedProto}://${defangedDomain}${parsed.pathname || '/'}`;

  return {
    ok: true,
    rawInput: trimmed,
    protocol,
    domain,
    defangedDomain,
    defangedFull,
    tld,
    subdomain,
    subdomainCount,
    path: parsed.pathname || '/',
    port,
    queryParams,
    isEdu,
    hasIpHost,
    hasPunycode,
    isShortener,
    hasRiskyTld,
    hasHyphenPattern,
    hasLookalikeBrand,
    hasAtTrick,
    hasInsecureHttp,
    hasEncodedChars,
    riskScore: finalScore,
    verdict,
    reasons,
  };
}
