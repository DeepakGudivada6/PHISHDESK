export interface FlagChip {
  id: string;
  label: string;
  isRedFlag: boolean;
}

export interface PracticeScenario {
  id: string;
  channel: 'Email' | 'SMS' | 'WhatsApp';
  sender: string;
  subject?: string;
  message: string;
  isScam: boolean;
  category: 'Tuition / Payment' | 'Fake Internship' | 'Scholarship' | 'SSO Phishing' | 'Campus Notice';
  chips: FlagChip[];
  explanation: string;
}

/**
 * 20 realistic campus scenarios: 15 scams + 5 genuine messages.
 * Used completely offline inside Sandbox Scam Practice Mode and verified by /selftest.
 */
export const PRACTICE_SCENARIOS: PracticeScenario[] = [
  // --- 15 SCAM SCENARIOS ---
  {
    id: 'scam-1',
    channel: 'Email',
    sender: 'bursar-alerts@campus-pay-now.net',
    subject: 'URGENT: Fall Tuition Hold — Drop in 2 Hours',
    message:
      'Your student account has an unpaid balance of $1,450. To prevent automatic course drop within 2 hours, send payment via Zelle to bursar-portal-pay.net immediately.',
    isScam: true,
    category: 'Tuition / Payment',
    chips: [
      { id: 'c1', label: 'Non-.edu sender domain', isRedFlag: true },
      { id: 'c2', label: '2-hour course drop threat', isRedFlag: true },
      { id: 'c3', label: 'Payment via Zelle', isRedFlag: true },
      { id: 'c4', label: 'Mentions Fall tuition', isRedFlag: false },
    ],
    explanation:
      'Campus bursar offices never threaten a 2-hour course drop or demand tuition over Zelle through a .net lookalike portal.',
  },
  {
    id: 'scam-2',
    channel: 'WhatsApp',
    sender: '+1 (480) 555-0194',
    message:
      'Hi student! Selected for Remote Data Entry Intern ($40/hr, no interview). Pay a $120 refundable registration fee today via Cash App to reserve your onboarding slot.',
    isScam: true,
    category: 'Fake Internship',
    chips: [
      { id: 'c1', label: '$40/hr with no interview', isRedFlag: true },
      { id: 'c2', label: 'Upfront registration fee', isRedFlag: true },
      { id: 'c3', label: 'Cash App payment request', isRedFlag: true },
      { id: 'c4', label: 'Remote internship mention', isRedFlag: false },
    ],
    explanation:
      'Real internships do not hire without an interview or charge students an upfront registration fee over Cash App.',
  },
  {
    id: 'scam-3',
    channel: 'SMS',
    sender: 'IT-DESK-9021',
    message:
      'Campus IT Alert: Your NetID password expires tonight. Reply with the 6-digit Duo OTP verification code sent to your phone or visit http://192.168.1.5/login.',
    isScam: true,
    category: 'SSO Phishing',
    chips: [
      { id: 'c1', label: 'Asks for 6-digit OTP code', isRedFlag: true },
      { id: 'c2', label: 'Raw IP login link', isRedFlag: true },
      { id: 'c3', label: 'Expires tonight urgency', isRedFlag: true },
      { id: 'c4', label: 'Mentions Campus IT', isRedFlag: false },
    ],
    explanation:
      'IT helpdesks never ask for OTP/MFA codes via SMS, and official portals never use raw numeric IP addresses over HTTP.',
  },
  {
    id: 'scam-4',
    channel: 'Email',
    sender: 'awards.office@gmail.com',
    subject: 'Guaranteed $5,000 STEM Scholarship Winner!',
    message:
      'Congratulations! You won a guaranteed $5,000 grant you did not need to apply for. Pay a $45 processing fee at bit.ly/claim-stem-award before midnight.',
    isScam: true,
    category: 'Scholarship',
    chips: [
      { id: 'c1', label: 'Personal @gmail.com sender', isRedFlag: true },
      { id: 'c2', label: 'Fee to unlock grant', isRedFlag: true },
      { id: 'c3', label: 'Shortened bit.ly link', isRedFlag: true },
      { id: 'c4', label: 'STEM scholarship topic', isRedFlag: false },
    ],
    explanation:
      'Legitimate scholarships come from verified .edu or foundation domains and never charge a processing fee to release funds.',
  },
  {
    id: 'scam-5',
    channel: 'Email',
    sender: 'hr@northgate-research-jobs.xyz',
    subject: 'Professor Assistant Offer — $650/week Remote',
    message:
      'Dr. Miller selected you from the directory! We will email an e-check of $2,800; deposit it and buy a MacBook from our approved vendor via wire transfer.',
    isScam: true,
    category: 'Fake Internship',
    chips: [
      { id: 'c1', label: 'High-risk .xyz domain', isRedFlag: true },
      { id: 'c2', label: 'Deposit e-check + buy from vendor', isRedFlag: true },
      { id: 'c3', label: 'Wire transfer instruction', isRedFlag: true },
      { id: 'c4', label: 'Mentions Dr. Miller', isRedFlag: false },
    ],
    explanation:
      'This is the classic fake-check equipment scam. The e-check bounces days later after you wire real money to the scammer.',
  },
  {
    id: 'scam-6',
    channel: 'SMS',
    sender: '+91 98765 00112',
    message:
      'FINAL NOTICE: Library fine ₹1,850 pending. Update Aadhaar/PAN card and pay via UPI immediately at http://lib-fine-clear.top or exam hall ticket blocked.',
    isScam: true,
    category: 'Tuition / Payment',
    chips: [
      { id: 'c1', label: 'Requests Aadhaar/PAN over SMS', isRedFlag: true },
      { id: 'c2', label: 'Suspicious .top HTTP link', isRedFlag: true },
      { id: 'c3', label: 'Hall ticket block threat', isRedFlag: true },
      { id: 'c4', label: 'Mentions library fine', isRedFlag: false },
    ],
    explanation:
      'Libraries do not request Aadhaar/PAN details via SMS or threaten to block exam hall tickets through .top links.',
  },
  {
    id: 'scam-7',
    channel: 'Email',
    sender: 'security@xn--yourun-3va.edu.co',
    subject: 'Action Required: Two-Factor Account Re-Verification',
    message:
      'Unusual sign-in detected from overseas. Re-authenticate immediately using https://xn--yourun-3va.edu.co/sso to prevent email suspension.',
    isScam: true,
    category: 'SSO Phishing',
    chips: [
      { id: 'c1', label: 'Punycode xn-- characters', isRedFlag: true },
      { id: 'c2', label: 'Fake .edu.co ending (not .edu)', isRedFlag: true },
      { id: 'c3', label: 'Account suspension threat', isRedFlag: true },
      { id: 'c4', label: 'Mentions two-factor auth', isRedFlag: false },
    ],
    explanation:
      'Ending in ".edu.co" is NOT an official ".edu" domain, and punycode (xn--) disguises lookalike letters to steal SSO credentials.',
  },
  {
    id: 'scam-8',
    channel: 'Email',
    sender: 'dean.office@yahoo.com',
    subject: 'Need a quick favor (Confidential)',
    message:
      'Are you on campus right now? I am stuck in a faculty meeting. Please buy 4 Apple gift cards ($100 each) and email me the redemption codes. I will reimburse you today.',
    isScam: true,
    category: 'Tuition / Payment',
    chips: [
      { id: 'c1', label: 'Free @yahoo.com impersonating Dean', isRedFlag: true },
      { id: 'c2', label: 'Asks for Apple gift card codes', isRedFlag: true },
      { id: 'c3', label: 'Confidential / quick favor lure', isRedFlag: true },
      { id: 'c4', label: 'Faculty meeting context', isRedFlag: false },
    ],
    explanation:
      'Executives and deans never ask students to buy gift cards or send redemption codes privately over email.',
  },
  {
    id: 'scam-9',
    channel: 'WhatsApp',
    sender: 'Campus Housing Desk',
    message:
      'Off-campus studio near North Gate available! 50% below market rent. Send $400 security deposit via Venmo before tour or next student takes it tonight.',
    isScam: true,
    category: 'Tuition / Payment',
    chips: [
      { id: 'c1', label: '50% below market rent bait', isRedFlag: true },
      { id: 'c2', label: 'Venmo deposit before tour', isRedFlag: true },
      { id: 'c3', label: 'Taken tonight pressure', isRedFlag: true },
      { id: 'c4', label: 'Near campus location', isRedFlag: false },
    ],
    explanation:
      'Never send a deposit before touring the unit in person and signing a verified lease.',
  },
  {
    id: 'scam-10',
    channel: 'Email',
    sender: 'placement-cell@career-boost-india.online',
    subject: '100% Guaranteed Software Placement — Pay Token',
    message:
      'Your resume was shortlisted for 12 LPA package with NO coding test. Pay ₹2,999 onboarding fee within 30 minutes to download your offer letter.',
    isScam: true,
    category: 'Fake Internship',
    chips: [
      { id: 'c1', label: '100% guaranteed job, no test', isRedFlag: true },
      { id: 'c2', label: 'Paid onboarding fee for offer', isRedFlag: true },
      { id: 'c3', label: '30-minute countdown pressure', isRedFlag: true },
      { id: 'c4', label: 'Mentions resume shortlist', isRedFlag: false },
    ],
    explanation:
      'Genuine employers and college placement cells never sell offer letters or guarantee high packages without interviews.',
  },
  {
    id: 'scam-11',
    channel: 'Email',
    sender: 'grants@unclaimed-refund.info',
    subject: 'Unclaimed COVID / Student Relief Refund — $1,120',
    message:
      'Click https://youruni.edu@refund-claim-portal.info/bank and enter your debit card number, CVV, and bank routing number to receive your direct deposit.',
    isScam: true,
    category: 'Scholarship',
    chips: [
      { id: 'c1', label: 'Embedded @ redirect trick', isRedFlag: true },
      { id: 'c2', label: 'Asks for card number & CVV', isRedFlag: true },
      { id: 'c3', label: 'High-risk .info domain', isRedFlag: true },
      { id: 'c4', label: 'Mentions direct deposit', isRedFlag: false },
    ],
    explanation:
      'Browsers ignore "youruni.edu@" and send you to refund-claim-portal.info, where scammers harvest card and CVV details.',
  },
  {
    id: 'scam-12',
    channel: 'SMS',
    sender: 'HR-Recruit',
    message:
      'Earn $300/day liking YouTube videos part-time! Join our Telegram task group and send $50 in USDT crypto to unlock VIP paid tasks.',
    isScam: true,
    category: 'Fake Internship',
    chips: [
      { id: 'c1', label: 'Unrealistic pay for liking videos', isRedFlag: true },
      { id: 'c2', label: 'Send USDT crypto to unlock tasks', isRedFlag: true },
      { id: 'c3', label: 'Telegram task group redirect', isRedFlag: true },
      { id: 'c4', label: 'Part-time flexibility mention', isRedFlag: false },
    ],
    explanation:
      'This is a classic "task scam"—victims are lured with small payouts and then pressured to deposit crypto to withdraw earnings.',
  },
  {
    id: 'scam-13',
    channel: 'Email',
    sender: 'mail-admin@storage-quota-fix.click',
    subject: 'Mailbox 99.8% Full — Incoming Emails Blocked',
    message:
      'Your university mailbox will be deleted in 6 hours unless you verify your current password at https://storage-quota-fix.click/webmail.',
    isScam: true,
    category: 'SSO Phishing',
    chips: [
      { id: 'c1', label: 'High-risk .click domain', isRedFlag: true },
      { id: 'c2', label: '6-hour account deletion threat', isRedFlag: true },
      { id: 'c3', label: 'Asks to verify current password', isRedFlag: true },
      { id: 'c4', label: 'Mentions mailbox storage', isRedFlag: false },
    ],
    explanation:
      'Check storage directly inside your official webmail settings—never enter your password on an external .click link.',
  },
  {
    id: 'scam-14',
    channel: 'Email',
    sender: 'national-fellowship@student-grant.site',
    subject: 'Final Call: Claim Tuition Waiver Before 5 PM',
    message:
      'You are pre-approved for a full semester tuition waiver! Upload a copy of your passport and Social Security Number (SSN) via tinyurl.com/waiver-docs.',
    isScam: true,
    category: 'Scholarship',
    chips: [
      { id: 'c1', label: 'Requests passport + SSN', isRedFlag: true },
      { id: 'c2', label: 'Shortened tinyurl.com link', isRedFlag: true },
      { id: 'c3', label: 'Pre-approved unsolicited waiver', isRedFlag: true },
      { id: 'c4', label: 'Mentions semester tuition', isRedFlag: false },
    ],
    explanation:
      'Never send SSN or passport scans through a shortened link from an unverified .site domain.',
  },
  {
    id: 'scam-15',
    channel: 'WhatsApp',
    sender: 'Financial Aid Bot',
    message:
      'Notice: Student loan forgiveness portal opened early! Share the verification code we just texted you to reserve priority processing before slots close.',
    isScam: true,
    category: 'SSO Phishing',
    chips: [
      { id: 'c1', label: 'Asks to share SMS verification code', isRedFlag: true },
      { id: 'c2', label: 'Unofficial WhatsApp bot', isRedFlag: true },
      { id: 'c3', label: 'Priority slots closing urgency', isRedFlag: true },
      { id: 'c4', label: 'Mentions student loans', isRedFlag: false },
    ],
    explanation:
      'Sharing a texted verification code hands attackers instant access to reset your email or financial aid account.',
  },

  // --- 5 GENUINE CAMPUS SCENARIOS ---
  {
    id: 'safe-1',
    channel: 'Email',
    sender: 'circulation@library.youruni.edu',
    subject: 'Reminder: Library Book Due Friday',
    message:
      'Your borrowed copy of "Introduction to Algorithms" is due Friday, October 24. To renew, visit library.youruni.edu and sign in through your usual student portal. No payment is requested.',
    isScam: false,
    category: 'Campus Notice',
    chips: [
      { id: 'c1', label: 'Official .edu sender & link', isRedFlag: false },
      { id: 'c2', label: 'No payment or OTP requested', isRedFlag: false },
      { id: 'c3', label: 'Specific borrowed book title', isRedFlag: false },
      { id: 'c4', label: 'Normal due-date reminder', isRedFlag: false },
    ],
    explanation:
      'This is a genuine notice: official .edu domain, names the exact book, contains no threats, and asks for no payment or credentials.',
  },
  {
    id: 'safe-2',
    channel: 'Email',
    sender: 'advising@cs.youruni.edu',
    subject: 'Spring Academic Advising Appointments Open',
    message:
      'Hello students, spring course advising opens Monday. Book a 20-minute slot through advising.youruni.edu/schedule and bring your tentative degree plan. Reply with questions during office hours.',
    isScam: false,
    category: 'Campus Notice',
    chips: [
      { id: 'c1', label: 'Verified cs.youruni.edu domain', isRedFlag: false },
      { id: 'c2', label: 'No urgent threat or deadline trap', isRedFlag: false },
      { id: 'c3', label: 'Links directly to .edu portal', isRedFlag: false },
      { id: 'c4', label: 'No money or personal info asked', isRedFlag: false },
    ],
    explanation:
      'Genuine academic department communication: calm tone, verified .edu address, and zero requests for money or sensitive info.',
  },
  {
    id: 'safe-3',
    channel: 'Email',
    sender: 'careers@youruni.edu',
    subject: 'Annual Engineering Career Fair — Next Thursday',
    message:
      'Join 60+ employers in the Student Union Ballroom next Thursday from 10 AM to 3 PM. View attending companies and RSVP on careers.youruni.edu/fair. Bring printed resumes.',
    isScam: false,
    category: 'Campus Notice',
    chips: [
      { id: 'c1', label: 'On-campus physical location', isRedFlag: false },
      { id: 'c2', label: 'Official careers.youruni.edu link', isRedFlag: false },
      { id: 'c3', label: 'No fee or guaranteed offer claim', isRedFlag: false },
      { id: 'c4', label: 'Standard RSVP event notice', isRedFlag: false },
    ],
    explanation:
      'This is a legitimate campus event announcement with a real building location, official .edu URL, and no suspicious promises.',
  },
  {
    id: 'safe-4',
    channel: 'Email',
    sender: 'it-maintenance@youruni.edu',
    subject: 'Scheduled Wi-Fi Maintenance — Sunday 2–4 AM',
    message:
      'Campus IT will perform routine router maintenance this Sunday between 2:00 AM and 4:00 AM. Residence hall Wi-Fi may briefly disconnect. No action or login is required from you.',
    isScam: false,
    category: 'Campus Notice',
    chips: [
      { id: 'c1', label: 'Explicitly says no login required', isRedFlag: false },
      { id: 'c2', label: 'Official .edu IT sender', isRedFlag: false },
      { id: 'c3', label: 'No external links at all', isRedFlag: false },
      { id: 'c4', label: 'Routine maintenance window', isRedFlag: false },
    ],
    explanation:
      'Legitimate IT status notices inform students without demanding passwords, OTPs, or urgent clicks.',
  },
  {
    id: 'safe-5',
    channel: 'Email',
    sender: 'registrar@youruni.edu',
    subject: 'Midterm Grading Window Confirmation',
    message:
      'Midterm grades will be posted inside the official student portal by Friday at 5:00 PM. Log in directly at my.youruni.edu if you wish to review them, or email your instructor with grading questions.',
    isScam: false,
    category: 'Campus Notice',
    chips: [
      { id: 'c1', label: 'Official registrar@youruni.edu', isRedFlag: false },
      { id: 'c2', label: 'Normal grading schedule update', isRedFlag: false },
      { id: 'c3', label: 'No fear tactic or payment ask', isRedFlag: false },
      { id: 'c4', label: 'Direct my.youruni.edu link', isRedFlag: false },
    ],
    explanation:
      'This is a genuine registrar update: it directs you to the normal .edu portal and does not pressure you to click or share sensitive data.',
  },
];

export interface PracticeLocalStats {
  totalAnswered: number;
  correctCount: number;
  score: number;
  streak: number;
  bestStreak: number;
  answeredIds: string[];
  updatedAt: string;
}

export const PRACTICE_STORAGE_KEY = 'phishdesk_practice_stats_v1';

export function loadLocalPracticeStats(): PracticeLocalStats {
  try {
    const raw = localStorage.getItem(PRACTICE_STORAGE_KEY);
    if (!raw) {
      return {
        totalAnswered: 0,
        correctCount: 0,
        score: 0,
        streak: 0,
        bestStreak: 0,
        answeredIds: [],
        updatedAt: new Date().toISOString(),
      };
    }
    const parsed = JSON.parse(raw);
    return {
      totalAnswered: Number(parsed.totalAnswered) || 0,
      correctCount: Number(parsed.correctCount) || 0,
      score: Number(parsed.score) || 0,
      streak: Number(parsed.streak) || 0,
      bestStreak: Number(parsed.bestStreak) || 0,
      answeredIds: Array.isArray(parsed.answeredIds) ? parsed.answeredIds.map(String) : [],
      updatedAt: String(parsed.updatedAt || new Date().toISOString()),
    };
  } catch {
    return {
      totalAnswered: 0,
      correctCount: 0,
      score: 0,
      streak: 0,
      bestStreak: 0,
      answeredIds: [],
      updatedAt: new Date().toISOString(),
    };
  }
}

export function saveLocalPracticeStats(stats: PracticeLocalStats): void {
  try {
    localStorage.setItem(PRACTICE_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore quota errors
  }
}

export function applyPracticeAnswer(
  prev: PracticeLocalStats,
  scenario: PracticeScenario,
  guessedScam: boolean,
  selectedChipIds: string[],
): {
  nextStats: PracticeLocalStats;
  verdictCorrect: boolean;
  redFlagsMatched: number;
  redFlagsTotal: number;
  pointsEarned: number;
} {
  const verdictCorrect = guessedScam === scenario.isScam;
  const trueFlagIds = scenario.chips.filter((c) => c.isRedFlag).map((c) => c.id);
  const redFlagsMatched = selectedChipIds.filter((id) => trueFlagIds.includes(id)).length;
  const redFlagsTotal = trueFlagIds.length;

  const basePts = verdictCorrect ? 10 : 0;
  const flagBonus = verdictCorrect && scenario.isScam ? redFlagsMatched * 2 : 0;
  const nextStreak = verdictCorrect ? prev.streak + 1 : 0;
  const streakBonus = verdictCorrect && nextStreak >= 3 ? 5 : 0;
  const pointsEarned = basePts + flagBonus + streakBonus;

  const answeredIds = prev.answeredIds.includes(scenario.id)
    ? prev.answeredIds
    : [...prev.answeredIds, scenario.id];

  const nextStats: PracticeLocalStats = {
    totalAnswered: prev.totalAnswered + 1,
    correctCount: prev.correctCount + (verdictCorrect ? 1 : 0),
    score: prev.score + pointsEarned,
    streak: nextStreak,
    bestStreak: Math.max(prev.bestStreak, nextStreak),
    answeredIds,
    updatedAt: new Date().toISOString(),
  };

  return { nextStats, verdictCorrect, redFlagsMatched, redFlagsTotal, pointsEarned };
}
