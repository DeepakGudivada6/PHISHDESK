export type PageId =
  | 'landing'
  | 'dashboard'
  | 'analyzer'
  | 'sandbox'
  | 'reporting'
  | 'tracking'
  | 'alerts'
  | 'admin'
  | 'awareness'
  | 'analytics'
  | 'selftest';

export type Severity = 'critical' | 'high' | 'medium' | 'safe';
export type AlertCategory = 'tuition' | 'internship' | 'phishing' | 'scholarship';
export type TicketVerdict =
  | 'Pending Review'
  | 'Under Investigation'
  | 'Safe'
  | 'Suspicious'
  | 'Confirmed Scam'
  | 'Resolved';

export interface ScamAlert {
  id: string;
  title: string;
  domain: string;
  category: AlertCategory;
  categoryLabel: string;
  severity: Severity;
  severityLabel: string;
  description: string;
  reports: number;
  status: string;
  detected: string;
  confirmedAtMs?: number;
  warningSigns?: string[];
  precautions?: string[];
}

export interface ReviewTicket {
  id: string;
  trackingCode?: string;
  title: string;
  domain: string;
  category: string;
  riskScore: number;
  duplicateMatch: number;
  priorReports: number;
  evidenceText: string;
  sender: string;
  timestamp: string;
  createdAtMs?: number;
  reviewerNotes: string;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  verdict: TicketVerdict;
  threatGroupKey?: string;
  attachmentName?: string;
  screenshotDataUrl?: string;
}

export interface AnalysisFlag {
  icon: 'domain' | 'clock' | 'payments' | 'mail' | 'shield' | 'link' | 'alert';
  title: string;
  description: string;
}

export interface StructuredWarningSign {
  title: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  evidence: string;
  explanation: string;
  icon?: AnalysisFlag['icon'];
}

export interface AnalysisResult {
  score: number;
  level: 'safe' | 'suspicious' | 'high_risk';
  verdictLabel: string;
  title: string;
  summary: string;
  flags: AnalysisFlag[];
  actions: string[];
  extractedText?: string;
  // Extended master-prompt structured fields
  riskScore?: number;
  classification?: 'SAFE' | 'SUSPICIOUS' | 'SCAM';
  riskLevel?: 'LOW' | 'MEDIUM' | 'HIGH';
  confidence?: 'LOW' | 'MEDIUM' | 'HIGH';
  warningSigns?: StructuredWarningSign[];
  suspiciousPhrases?: string[];
  domainObservations?: string[];
  recommendations?: string[];
  limitations?: string;
  ruleScore?: number;
  aiScore?: number;
  mode?: 'gemini_plus_rules' | 'rules_only';
}

export const HERO_ASSETS = {
  shield: '/src/assets/images/hero_campus_shield_1797661468621.jpg',
  scanner: '/src/assets/images/how_url_scanner_1797661471136.jpg',
  riskNodes: '/src/assets/images/how_risk_nodes_1797661471683.jpg',
  alertTower: '/src/assets/images/how_alert_tower_1797661470083.jpg',
  briefingInternship: '/src/assets/images/briefing_internship_1797661470849.jpg',
  briefingTuition: '/src/assets/images/briefing_tuition_1797661473311.jpg',
};

export const INITIAL_ALERTS: ScamAlert[] = [
  {
    id: 'alert-1',
    title: 'Fake Bursar Tuition Wire Portal',
    domain: 'bursar-portal-pay[.]net',
    category: 'tuition',
    categoryLabel: 'Tuition / Payment',
    severity: 'critical',
    severityLabel: 'Critical · Confirmed Scam',
    description: 'Threatens immediate course drop unless Fall tuition is wired via Zelle within 2 hours.',
    reports: 42,
    status: 'Verified by Campus SOC',
    detected: '14m ago',
    warningSigns: ['Non-.edu domain impersonation', 'Artificial 2-hour course drop threat', 'Zelle payment demand'],
    precautions: ['Type your official .edu portal URL directly', 'Never pay tuition via Zelle or wire transfer'],
  },
  {
    id: 'alert-2',
    title: 'Remote Research Intern Check Scam',
    domain: 'careers-vertexlab[.]org',
    category: 'internship',
    categoryLabel: 'Fake Internship',
    severity: 'high',
    severityLabel: 'High · Confirmed Scam',
    description: 'Targets engineering students with a $45/hr offer and fraudulent MacBook equipment check.',
    reports: 29,
    status: 'Verified by Campus SOC',
    detected: '1h ago',
    warningSigns: ['No interview required', 'Counterfeit equipment e-check', 'Approved vendor wire trap'],
    precautions: ['Never deposit a check to buy work equipment', 'Confirm openings with your career center'],
  },
  {
    id: 'alert-3',
    title: 'Campus SSO MFA Reset Spoof',
    domain: 'login-sso-northgate[.]co',
    category: 'phishing',
    categoryLabel: 'Credential Phishing',
    severity: 'medium',
    severityLabel: 'Medium · Suspicious',
    description: 'Clones the university single sign-on screen to capture student passwords and Duo push codes.',
    reports: 17,
    status: 'Active Investigation',
    detected: '3h ago',
    warningSigns: ['High-risk .co lookalike TLD', 'Requests NetID & MFA re-authentication'],
    precautions: ['Never approve unexpected Duo push prompts', 'Verify SSO URL ends in your real .edu domain'],
  },
  {
    id: 'alert-4',
    title: 'Dorm Housing Deposit Zelle Trap',
    domain: 'housing-northgate-desk[.]com',
    category: 'tuition',
    categoryLabel: 'Tuition / Payment',
    severity: 'critical',
    severityLabel: 'Critical · Confirmed Scam',
    description: 'SMS blast claiming room assignments will be canceled unless $650 is sent via peer-to-peer transfer.',
    reports: 23,
    status: 'Verified by Campus SOC',
    detected: '5h ago',
    warningSigns: ['Urgent 5 PM deadline threat', 'Peer-to-peer Zelle transfer demand', 'Non-.edu SMS link'],
    precautions: ['Call campus housing using their published number', 'Pay housing fees only through official billing'],
  },
];

export const INITIAL_TICKETS: ReviewTicket[] = [
  {
    id: 'PD-2026-8492',
    title: 'Financial Aid Refund SMS Link',
    domain: 'aid-refund-northgate[.]net',
    category: 'Tuition / Payment',
    riskScore: 94,
    duplicateMatch: 94,
    priorReports: 11,
    sender: '+1 (555) 014-8922',
    timestamp: '9m ago',
    evidenceText: 'Northgate Financial Aid: Your $1,200 refund is ready. Claim within 4h at aid-refund-northgate.net/claim',
    reviewerNotes: 'Domain registered yesterday via privacy proxy. Matches active campus SMS campaign.',
    verdict: 'Pending Review',
  },
  {
    id: 'PD-2026-8489',
    title: 'Library E-Book Renewal Alert',
    domain: 'lib-proxy-renew[.]info',
    category: 'SSO Phishing',
    riskScore: 68,
    duplicateMatch: 72,
    priorReports: 4,
    sender: 'notices@lib-proxy-renew.info',
    timestamp: '41m ago',
    evidenceText: 'Your campus library proxy credentials expire tonight. Re-authenticate with your NetID and password to preserve journal access.',
    reviewerNotes: 'Non-.edu TLD impersonating university library gateway. Checking registrar records.',
    verdict: 'Pending Review',
  },
  {
    id: 'PD-2026-8481',
    title: 'Part-Time Lab Assistant Offer',
    domain: 'biolab-onboarding[.]org',
    category: 'Fake Internship',
    riskScore: 91,
    duplicateMatch: 88,
    priorReports: 7,
    sender: 'hr@biolab-onboarding.org',
    timestamp: '1h ago',
    evidenceText: 'Congratulations! Dr. Miller selected you for a remote research assistant role ($38/hr). Confirm your bank details to receive a supplies check.',
    reviewerNotes: 'Uses spoofed faculty name from public department directory. Matches advance-fee check kit.',
    verdict: 'Pending Review',
  },
];

export const ANALYZER_SAMPLES: Record<
  'internship' | 'tuition' | 'safe',
  { url: string; message: string; result: AnalysisResult }
> = {
  internship: {
    url: 'https://careers-vertexlab.org/onboarding-equipment',
    message:
      'Congrats! You are hired as a Remote Data Intern ($42/hr). Deposit the attached e-check and purchase your MacBook from our vendor today.',
    result: {
      score: 89,
      level: 'high_risk',
      verdictLabel: 'High-Risk Scam',
      title: 'Fake Internship Equipment Check Scam',
      summary: 'Classic advance-fee employment fraud targeting university students with counterfeit checks.',
      flags: [
        {
          icon: 'payments',
          title: 'Upfront Equipment Vendor Trap',
          description:
            'Legitimate employers never ask interns to deposit a check and wire funds to a third-party supplier.',
        },
        {
          icon: 'mail',
          title: 'No Interview / Instant Offer',
          description: 'High hourly pay offered without a technical or HR screening call.',
        },
      ],
      actions: [
        'Do not deposit the e-check or transfer funds to any vendor.',
        'Verify open roles directly through your campus career center portal.',
        'Report the sender domain to the Campus Alert Board.',
      ],
    },
  },
  tuition: {
    url: 'https://bursar-portal-pay.net/urgent-hold-clear',
    message:
      'URGENT: Your Fall 2026 tuition balance has a registrar hold. Pay $1,450 via Zelle or wire transfer within 2 hours at bursar-portal-pay.net to avoid course drop.',
    result: {
      score: 92,
      level: 'high_risk',
      verdictLabel: 'High-Risk Scam',
      title: 'Credential & Payment Phishing Detected',
      summary: 'This message impersonates a university bursar office and pressures immediate off-portal payment.',
      flags: [
        {
          icon: 'domain',
          title: 'Unverified Non-.edu Domain',
          description:
            'bursar-portal-pay.net was registered 4 days ago and is not affiliated with any university.',
        },
        {
          icon: 'clock',
          title: 'Artificial 2-Hour Deadline & Zelle Demand',
          description: 'Campus registrars never threaten same-day course drops or accept peer-to-peer transfers.',
        },
      ],
      actions: [
        'Do not click the link or enter your campus SSO credentials.',
        'Verify your tuition balance only by typing your university portal URL directly.',
        'Submit this message to the Campus Alert Board to warn other students.',
      ],
    },
  },
  safe: {
    url: 'https://registrar.northgate.edu/student-records',
    message:
      'Reminder: Fall 2026 course registration opens Monday at 8:00 AM via your official Northgate Student Portal.',
    result: {
      score: 6,
      level: 'safe',
      verdictLabel: 'Verified Safe',
      title: 'Official University Domain Verified',
      summary: 'Domain matches the authenticated .edu registry with no urgency or off-portal payment demands.',
      flags: [
        {
          icon: 'shield',
          title: 'Authenticated .edu SSL Certificate',
          description: 'northgate.edu is verified in the Campus Trust Registry.',
        },
      ],
      actions: [
        'Bookmark the official registrar portal for quick future access.',
        'Confirm your registration window inside your signed-in student account.',
      ],
    },
  },
};

export interface AwarenessTopic {
  id: 'internship' | 'scholarship' | 'phishing' | 'payment';
  label: string;
  quote: string;
  explain: string;
  tips: string[];
}

export const AWARENESS_TOPICS: AwarenessTopic[] = [
  {
    id: 'internship',
    label: 'Fake Internship',
    quote:
      '"Hi! Your resume from the University Career Fair was selected for our Remote Cloud Intern role ($45/hr). Deposit our $1,850 starter check and order your workstation from our approved supplier today."',
    explain:
      'The check will bounce 5–7 days later, leaving you personally liable for the funds wired to the fake vendor.',
    tips: [
      'Never deposit a check to buy work equipment.',
      "Verify recruiter emails on the company's official domain.",
      'Confirm career-fair listings with your campus career office.',
    ],
  },
  {
    id: 'scholarship',
    label: 'Scholarship',
    quote:
      '"Congratulations! You have been awarded the 2026 National STEM Grant ($3,000). Submit a $35 processing fee via gift card to unlock your disbursement."',
    explain:
      'Legitimate scholarships and university financial aid offices never charge an upfront release or processing fee.',
    tips: [
      'Never pay to receive a scholarship or grant.',
      'Check your official university financial aid portal directly.',
      'Report unsolicited award emails on PhishDesk.',
    ],
  },
  {
    id: 'phishing',
    label: 'Portal Phishing',
    quote:
      '"Action Required: Your Northgate SSO password expires in 4 hours. Sign in at login-northgate-verify[.]co to keep your email active."',
    explain:
      'Attackers clone the university single sign-on page to harvest student passwords and bypass two-factor authentication.',
    tips: [
      'Always verify the exact .edu domain in your browser bar.',
      'Never approve unexpected MFA push notifications.',
      'Use a password manager that only autofills on real domains.',
    ],
  },
  {
    id: 'payment',
    label: 'Payment Scam',
    quote:
      '"Campus Housing Notice: Your dorm deposit failed. Send $650 via Venmo/Zelle to @campus-housing-desk before 5 PM to keep your room assignment."',
    explain:
      'Universities process housing and tuition payments exclusively through official student billing portals, never peer-to-peer apps.',
    tips: [
      'Never pay university fees via Zelle, Venmo, or crypto.',
      'Call the campus housing office using their published number.',
      'Screenshot and report urgent payment demands immediately.',
    ],
  },
];

export interface QuizQuestion {
  prompt: string;
  highlight: string;
  options: { label: string; correct: boolean }[];
  correctFeedback: string;
  wrongFeedback: string;
}

export const QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    prompt:
      'You receive an email saying you won a $2,500 STEM scholarship, but you must pay a $45 verification fee via Zelle within 3 hours from',
    highlight: 'awards@campus-grant-release.com',
    options: [
      { label: "Send the $45 via Zelle so you don't miss the deadline.", correct: false },
      { label: 'Do not pay—scan the email in PhishDesk and report it to Campus Security.', correct: true },
      { label: 'Reply with your student ID and bank routing number instead.', correct: false },
    ],
    correctFeedback:
      'Correct! Never pay upfront fees for scholarships or grants. Scanning and reporting protects the entire campus.',
    wrongFeedback:
      'Not quite—legitimate scholarships never require Zelle fees or bank routing numbers via email. Always verify on your official .edu portal.',
  },
  {
    prompt:
      'An unexpected text urges you to reset your campus password immediately after clicking',
    highlight: 'https://login-sso-northgate.co/mfa-sync',
    options: [
      { label: 'Enter your NetID and approve the Duo push to check if it is real.', correct: false },
      { label: 'Close the message and open your bookmarked .edu portal directly.', correct: true },
      { label: 'Forward the link to your study group to see if they got it too.', correct: false },
    ],
    correctFeedback:
      'Correct! Never sign in through SMS links to non-.edu domains—always navigate via your trusted bookmark.',
    wrongFeedback:
      'Careful! Approving an unexpected MFA push or forwarding a phishing link puts your account and classmates at risk.',
  },
  {
    prompt:
      'A recruiter offers a $45/hr remote internship without an interview and emails a check to buy gear from',
    highlight: 'approved-vendor@vertexlab-supply.org',
    options: [
      { label: 'Deposit the check and wait until your bank shows funds before wiring money.', correct: false },
      { label: 'Ask them to send half now via Venmo instead of a check.', correct: false },
      { label: 'Stop responding—fake equipment checks bounce days after funds appear.', correct: true },
    ],
    correctFeedback:
      'Correct! Banks make check funds temporarily available before they clear; bounced checks leave you liable for the full amount.',
    wrongFeedback:
      'Careful! Even if funds appear available right away, counterfeit checks reverse days later after you wire money to the scammer.',
  },
  {
    prompt:
      'An urgent email threatens to drop your Fall classes within 2 hours unless you wire $1,450 via Zelle through',
    highlight: 'https://bursar-portal-pay.net/hold',
    options: [
      { label: 'Pay immediately to protect your class schedule, then email the bursar.', correct: false },
      { label: 'Ignore the link and check your balance inside the official .edu student portal.', correct: true },
      { label: 'Reply asking whether they accept Cash App instead.', correct: false },
    ],
    correctFeedback:
      'Correct! Registrars never threaten same-day course drops or demand peer-to-peer payment apps like Zelle or Cash App.',
    wrongFeedback:
      'Not quite—never pay tuition outside your official university billing portal or respond to artificial 2-hour threats.',
  },
  {
    prompt:
      'You spot a flyer on campus with a QR code promising free dorm parking permits that redirects to',
    highlight: 'http://198.51.100.42/campus-pass',
    options: [
      { label: 'Enter your card details since the QR code was posted inside a dorm hallway.', correct: false },
      { label: 'Close the browser—raw IP addresses and plain HTTP links are major red flags.', correct: true },
      { label: 'Share the photo in your class group chat to ask if others paid.', correct: false },
    ],
    correctFeedback:
      'Correct! Attackers place fake QR stickers over real flyers. Official campus services always use registered HTTPS .edu domains.',
    wrongFeedback:
      'Careful! Physical location does not guarantee a QR code is legitimate. Avoid entering payment info on raw IP or unencrypted HTTP pages.',
  },
  {
    prompt:
      'You receive an email with no fee request or urgency, reminding you that Fall advising hours are posted on',
    highlight: 'https://advising.northgate.edu/schedule',
    options: [
      { label: 'Treat it as legitimate—official .edu domain, no payment or credential request.', correct: true },
      { label: 'Immediately delete it and freeze your bank card.', correct: false },
      { label: 'Reply with your NetID password to confirm receipt.', correct: false },
    ],
    correctFeedback:
      'Correct! Official .edu announcements without urgency, payment demands, or password requests are generally low risk—still confirm via your bookmark when unsure.',
    wrongFeedback:
      'Not quite—this announcement has normal content on an official .edu domain and asks for no sensitive data or money.',
  },
];

export const BRIEFING_CARDS = [
  {
    id: 'internship',
    title: 'Fake Remote Internships',
    shortTitle: 'Spotting Fake Internships',
    duration: '02:45',
    description: 'How attackers spoof career-fair recruiters and send fraudulent equipment checks.',
    image: HERO_ASSETS.briefingInternship,
    alt: 'Student desk illustrating remote internship scam briefing',
    keyPoints: [
      'Instant high-pay offers with zero video or technical interviews',
      'Pressure to deposit an e-check and pay an "approved equipment vendor"',
      'Personal or lookalike recruiter domains outside official company sites',
    ],
  },
  {
    id: 'tuition',
    title: 'Spoofed Tuition Portals',
    shortTitle: 'SSO & Tuition Portal Clones',
    duration: '03:12',
    description: 'Spotting homoglyph .edu clones and urgent bursar wire-transfer deadlines.',
    image: HERO_ASSETS.briefingTuition,
    alt: 'Smartphone and bank card on dark slate representing digital payment security',
    keyPoints: [
      'Subtle domain substitutions like bursar-portal-pay.net instead of .edu',
      'Threats of same-day course drops or housing cancellation',
      'Requests for Zelle, wire transfers, or peer-to-peer payment apps',
    ],
  },
  {
    id: 'scholarship',
    title: 'Scholarship Processing Traps',
    shortTitle: 'Scholarship & Grant Traps',
    duration: '02:18',
    description: 'Why legitimate grants never ask for gift cards, crypto, or upfront release fees.',
    image: null,
    alt: 'Scholarship and grant verification defense briefing',
    keyPoints: [
      'Unexpected award notices for programs you never applied to',
      'Small upfront "verification" or "processing" fees via gift card',
      'Always confirm awards directly inside your financial aid dashboard',
    ],
  },
];
